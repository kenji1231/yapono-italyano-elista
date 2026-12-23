import { expect, test, type Locator, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { qaOrder } from '../fixtures/publication';

const origin = 'http://127.0.0.1:4388';
const release = process.env.PLAYWRIGHT_PR6_RELEASE === '1';

test.skip(!release, 'The release fixture is started by npm run test:e2e');

type Entry = { channel: string; orderId: string; status: string; total: number; itemCount: number };
function notifications(): Entry[] {
  const file = process.env.PLAYWRIGHT_PR6_NOTIFICATION_LOG;
  if (!file) throw new Error('Missing local PR6 mock log');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Entry);
}

async function observe(page: Page) {
  const issues: string[] = [];
  await page.route(/^https?:/, async (route) => {
    if (new URL(route.request().url()).origin === origin) await route.continue();
    else await route.fulfill({ status: 204 });
  });
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') issues.push(message.text() + ' (' + message.location().url + ')'); });
  page.on('response', (response) => {
    if (response.status() >= 400 && new URL(response.url()).origin === origin) {
      issues.push(response.status() + ' ' + new URL(response.url()).pathname);
    }
  });
  return issues;
}

async function layout(page: Page, width: number, height: number) {
  const actual = await page.evaluate(() => ({
    width: innerWidth, height: innerHeight, docWidth: document.documentElement.scrollWidth,
    broken: Array.from(document.images).filter((img) => img.complete && img.currentSrc && !img.naturalWidth)
      .map((img) => img.currentSrc),
  }));
  expect(actual).toMatchObject({ width, height, broken: [] });
  expect(actual.docWidth).toBeLessThanOrEqual(width);
}

for (const setup of [
  { label: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { label: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
] as const) {
  test.describe('PR6 release ' + setup.label, () => {
    test.use({ viewport: setup.viewport, isMobile: setup.isMobile, hasTouch: setup.hasTouch });
    const act = (target: Locator) => setup.hasTouch ? target.tap() : target.click();
    const validate = (target: Page) => layout(target, setup.viewport.width, setup.viewport.height);
    const capture = (target: Page, screen: string) => target.screenshot({
      path: 'artifacts/qa/pr6-' + setup.label + '-' + screen + '.png', animations: 'disabled',
    });

    test('search, two products, two independent approvals, SQLite receipt, mock notification and operator status', async ({ browser, page }) => {
      const desk = await browser.newContext({ viewport: setup.viewport, isMobile: setup.isMobile, hasTouch: setup.hasTouch });
      const panel = await desk.newPage();
      const storefrontIssues = await observe(page);
      const adminIssues = await observe(panel);
      const baseline = notifications();
      const fakePassword = process.env.PLAYWRIGHT_PR3_FAKE_PASSWORD;
      if (!fakePassword) throw new Error('Missing synthetic operator password');
      try {
        expect((await desk.request.get(origin + '/api/admin/orders')).status()).toBe(401);
        await page.goto(origin + '/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const hero = page.locator('.hero-img');
        await expect.poll(() => hero.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
        await validate(page);
        await capture(page, 'hero');

        const search = page.locator('#menu-search-input');
        await search.fill('сорренто');
        const pizza = page.locator('[data-dish-card="pz-sorrento"]');
        await expect(pizza).toBeVisible();
        await act(pizza.locator('[data-tier="50"]'));
        await act(pizza.locator('[data-add-dish]'));
        await search.fill('калифорния тунец');
        const roll = page.locator('[data-dish-card="rl-california-mix"]');
        await expect(roll).toBeVisible();
        await act(roll.locator('[data-choice="тунец"]'));
        await act(roll.locator('[data-add-dish]'));
        await validate(page);
        await capture(page, 'menu');

        await act(page.locator('header [data-open-cart]'));
        const cart = page.getByRole('dialog');
        await expect(cart).toBeVisible();
        const name = 'QA PR6 ' + setup.label;
        await cart.locator('#order-name').fill(name);
        await cart.locator('#order-phone').fill('+7 (000) 000-00-00');
        if (setup.isMobile) {
          await cart.locator('#drawer-zone-select').selectOption('vostok');
          await cart.locator('#order-address').fill('Тестовый адрес QA, 0');
        } else {
          await cart.locator('#drawer-zone-select').selectOption('pickup29');
          await expect(cart.locator('#order-address')).toBeHidden();
        }
        await expect(cart.locator('#cart-breakdown')).toContainText('Коробки для пиццы (1 шт по 30 ₽)');
        await expect(cart.locator('#cart-breakdown')).toContainText(/1\s510\s*₽/);
        const confirm = cart.locator('#submit-order-btn');
        const personal = cart.locator('#order-consent');
        const offer = cart.locator('#order-offer-accept');
        let sent = 0;
        page.on('request', (call) => {
          if (call.method() === 'POST' && call.url() === origin + '/api/order') sent += 1;
        });
        await expect(personal).not.toBeChecked();
        await expect(offer).not.toBeChecked();
        await offer.check();
        await act(confirm);
        await expect(cart.locator('#order-consent:invalid')).toBeVisible();
        expect(sent).toBe(0);
        expect(notifications()).toEqual(baseline);
        await personal.check();
        await offer.uncheck();
        await act(confirm);
        await expect(cart.locator('#order-offer-accept:invalid')).toBeVisible();
        expect(sent).toBe(0);
        await offer.check();
        await offer.scrollIntoViewIfNeeded();
        await validate(page);
        await capture(page, 'cart');

        const receive = page.waitForResponse((response) =>
          response.url() === origin + '/api/order' && response.request().method() === 'POST');
        await act(confirm);
        const reply = await receive;
        expect(reply.status()).toBe(200);
        const data = await reply.json() as { orderId: string; items: unknown[] };
        expect(data).toMatchObject({ ok: true, total: 1510, boxSum: 30, deliveryFee: 0 });
        expect(data).not.toHaveProperty('phone');
        expect(data).not.toHaveProperty('customerName');
        expect(data.orderId).toMatch(/^YI-\d{4}$/);
        expect(data.items).toHaveLength(2);
        expect(sent).toBe(1);
        await expect(cart.getByRole('heading', { name: '#' + data.orderId })).toBeVisible();
        await expect(cart.locator('#order-receipt-items')).toContainText('50 см');
        await expect(cart.locator('#order-receipt-items')).toContainText('тунец');
        await expect(page.locator('#nav-cart-count')).toHaveText('0');
        expect(notifications()).toEqual([...baseline, {
          channel: 'telegram-mock', orderId: data.orderId, status: 'new', total: 1510, itemCount: 2,
        }]);
        await validate(page);
        await capture(page, 'receipt');

        await panel.goto(origin + '/admin');
        await expect(panel.getByRole('heading', { name: 'Вход для оператора' })).toBeVisible();
        await panel.getByLabel('Пароль').fill(fakePassword);
        await act(panel.getByRole('button', { name: 'Войти', exact: true }));
        await expect(panel.getByRole('heading', { name: 'Заказы кухни' })).toBeVisible();
        const cookie = (await desk.cookies()).find(({ name }) => name === 'yi_operator');
        expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
        const card = panel.locator('[data-order-number="' + data.orderId + '"]');
        await expect(card).toContainText(name);
        await expect(card.getByRole('link', { name: '+70000000000' })).toHaveAttribute('href', 'tel:+70000000000');
        const state = card.locator('[data-order-status]');
        await expect(state).toHaveText('Новый');
        await act(card.getByRole('button', { name: 'Принят', exact: true }));
        await expect(state).toHaveText('Принят');
        await act(card.getByRole('button', { name: 'Готовится', exact: true }));
        await expect(state).toHaveText('Готовится');
        await panel.reload();
        await expect(state).toHaveText('Готовится');
        await validate(panel);
        await capture(panel, 'admin');
        expect(storefrontIssues).toEqual([]);
        expect(adminIssues).toEqual([]);
      } finally { await desk.close(); }
    });
  });
}

test('PR6 rejects missing 152-ФЗ and a real catalogue ID in the mocked Sheets stop-list, with no notification', async ({ request }) => {
  const before = notifications();
  const catalog = await request.get(origin + '/menu-data.js');
  const js = await catalog.text();
  expect(catalog.ok()).toBe(true);
  expect(js).not.toContain('"id":"pz-margherita"');
  expect(js).toContain('"id":"pz-sorrento"');
  const headers = { Origin: origin };
  const withoutConsent = await request.post(origin + '/api/order', { headers, data: { ...qaOrder, consent152fz: false } });
  expect(withoutConsent.status()).toBe(400);
  expect(await withoutConsent.json()).toMatchObject({ fields: ['consent152fz'] });
  const blocked = await request.post(origin + '/api/order', { headers,
    data: { ...qaOrder, items: [{ dishId: 'pz-margherita', qty: 1, tier: '50' }] },
  });
  expect(blocked.status()).toBe(409);
  expect(await blocked.json()).toMatchObject({ ok: false, unavailable: [{ id: 'pz-margherita', name: expect.any(String) }] });
  expect(notifications()).toEqual(before);
});
