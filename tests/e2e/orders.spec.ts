import { expect, test, type Page } from '@playwright/test';
import { qaOrder as demo } from '../fixtures/publication';

const origin = 'http://127.0.0.1:4387';
const headers = { Origin: origin };
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function monitor(page: Page) {
  const errors: string[] = [];
  await page.route(/^https?:/, async (route) => {
    if (new URL(route.request().url()).origin === origin) await route.continue();
    else await route.fulfill({ status: 204 });
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  return errors;
}

test('buy from touch storefront, get a real local receipt and hear new order in operator UI', async ({ browser, page }) => {
  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const panel = await admin.newPage();
  const customerErrors = await monitor(page);
  const adminErrors = await monitor(panel);
  const password = process.env.PLAYWRIGHT_PR3_FAKE_PASSWORD;
  if (!password) throw new Error('Isolated Playwright credential was not generated');
  try {
    await panel.addInitScript(() => {
      const original = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function () {
        const node = original.call(this);
        document.documentElement.dataset.qaBeeps = String(Number(document.documentElement.dataset.qaBeeps || 0) + 1);
        return node;
      };
    });
    await panel.clock.install({ time: new Date() });
    await panel.goto(origin + '/admin');
    await expect(panel.getByRole('heading', { name: 'Вход для оператора' })).toBeVisible();
    await expect(panel.locator('#operator-orders')).toHaveCount(0);
    await panel.getByLabel('Пароль').fill(password);
    await panel.getByRole('button', { name: 'Войти', exact: true }).tap();
    await expect(panel.getByRole('heading', { name: 'Заказы кухни' })).toBeVisible();
    await expect(panel.getByText('За этот период заказов нет.')).toBeVisible();
    const cookie = (await admin.cookies()).find(({ name }) => name === 'yi_operator');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', secure: false, path: '/' });
    expect(await panel.evaluate(() => document.cookie.includes('yi_operator'))).toBe(false);
    await panel.getByRole('button', { name: 'Включить звук' }).tap();
    await expect(panel.locator('#operator-sound')).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/');
    const search = page.locator('#menu-search-input');
    await search.fill('сорренто');
    const pizza = page.locator('[data-dish-card="pz-sorrento"]');
    await pizza.locator('[data-tier="50"]').tap();
    await pizza.locator('[data-add-dish]').tap();
    await search.fill('калифорния тунец');
    const roll = page.locator('[data-dish-card="rl-california-mix"]');
    await roll.locator('[data-choice="тунец"]').tap();
    await roll.locator('[data-add-dish]').tap();
    await page.locator('header [data-open-cart]').tap();
    const cart = page.getByRole('dialog');
    await expect(cart.locator('#cart-breakdown')).toContainText('Коробки для пиццы (1 шт по 30 ₽)');
    await expect(cart.locator('#cart-breakdown')).toContainText('Бесплатно');
    await cart.locator('#order-name').fill('QA Покупатель');
    await cart.locator('#order-phone').fill('+7 (000) 000-00-00');
    await cart.locator('#order-address').fill('Тестовая улица, 0');
    // Benign markup confirms that customer comments are rendered as text in the operator UI.
    await cart.locator('#order-comment').fill('QA <b>текст</b>');
    const submit = cart.getByRole('button', { name: 'Подтвердить заказ' });
    let requests = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url() === origin + '/api/order') requests += 1;
    });
    await submit.tap();
    await expect(cart.locator('#order-consent:invalid')).toBeVisible();
    expect(requests).toBe(0);
    await expect(cart.locator('#order-receipt')).toBeHidden();
    await cart.locator('#order-consent').check();
    await submit.tap();
    await expect(cart.locator('#order-offer-accept:invalid')).toBeVisible();
    expect(requests).toBe(0);
    await cart.locator('#order-offer-accept').check();
    await cart.locator('#order-offer-accept').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'artifacts/qa/pr5-mobile-consents.png', animations: 'disabled' });

    const send = page.waitForResponse((response) => response.url() === origin + '/api/order' && response.request().method() === 'POST');
    await submit.tap();
    const reply = await send;
    expect(reply.status()).toBe(200);
    const received = await reply.json() as { orderId: string; total: number; boxSum: number };
    expect(received).toMatchObject({ total: 1510, boxSum: 30 });
    expect(received).not.toHaveProperty('phone');
    expect(received).not.toHaveProperty('address');
    expect(requests).toBe(1);
    expect(received.orderId).toMatch(/^YI-\d{4}$/);
    await expect(cart.getByRole('heading', { name: '#' + received.orderId })).toBeVisible();
    await expect(cart.locator('#order-receipt-items')).toContainText('тунец');
    await expect(cart.locator('#order-receipt-items')).toContainText('50 см');
    await expect(cart.locator('#order-receipt-total')).toContainText(/1\s510\s*₽/);
    await expect(page.locator('#nav-cart-count')).toHaveText('0');
    await page.screenshot({ path: 'artifacts/qa/order-receipt.png', animations: 'disabled' });

    await panel.clock.fastForward(11000);
    const order = panel.locator('[data-order-number="' + received.orderId + '"]');
    await expect(order).toBeVisible();
    await expect(panel.locator('html')).toHaveAttribute('data-qa-beeps', '1');
    await expect(order.getByRole('link', { name: '+70000000000' })).toHaveAttribute('href', 'tel:+70000000000');
    await expect(order).toContainText('QA <b>текст</b>');
    await expect(order.locator('.order-meta b')).toHaveCount(0);
    await expect(order).toContainText('Тестовая улица, 0');
    await expect(order).toContainText('коробки (1): 30 ₽');
    const status = order.locator('[data-order-status]');
    await expect(status).toHaveText('Новый');
    const foreign = await admin.request.patch(origin + '/api/admin/orders/' + received.orderId, {
      headers: { Origin: 'https://other.invalid' }, data: { status: 'accepted' },
    });
    expect(foreign.status()).toBe(403);
    await order.getByRole('button', { name: 'Принят', exact: true }).tap();
    await expect(status).toHaveText('Принят');
    await order.getByRole('button', { name: 'Готовится', exact: true }).tap();
    await expect(status).toHaveText('Готовится');
    await panel.locator('#order-period').selectOption('yesterday');
    await expect(order).toHaveCount(0);
    await panel.locator('#order-period').selectOption('all');
    await expect(order).toBeVisible();
    for (const active of [panel, page]) {
      expect(await active.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await active.evaluate(() => [...document.images].filter((img) => img.complete && img.currentSrc && !img.naturalWidth).length)).toBe(0);
    }
    await panel.screenshot({ path: 'artifacts/qa/admin-orders.png', animations: 'disabled' });
    await panel.getByRole('button', { name: 'Выйти' }).tap();
    await expect(panel.getByRole('heading', { name: 'Вход для оператора' })).toBeVisible();
    expect((await admin.request.get(origin + '/api/admin/orders')).status()).toBe(401);
    expect(customerErrors).toEqual([]);
    expect(adminErrors).toEqual([]);
  } finally { await admin.close(); }
});

test('server rejects unauthenticated access, wrong origin, invalid consent and excess requests', async ({ request }) => {
  expect((await request.get('/api/admin/orders')).status()).toBe(401);
  expect((await request.patch('/api/admin/orders/YI-0001', { headers, data: { status: 'cooking' } })).status()).toBe(401);
  expect((await request.post('/api/admin-session', { headers, data: { password: 'invalid-test-password' } })).status()).toBe(401);
  expect((await request.post('/api/order', { data: demo })).status()).toBe(403);
  expect((await request.post('/api/order', { headers: { Origin: 'https://other.invalid' }, data: demo })).status()).toBe(403);
  expect((await request.post('/api/order', {
    headers: { ...headers, 'X-Forwarded-For': '203.0.113.1' }, data: demo,
  })).status()).toBe(400);
  const noConsent = await request.post('/api/order', { headers, data: { ...demo, consent152fz: false } });
  expect(noConsent.status()).toBe(400);
  expect(await noConsent.json()).toMatchObject({ fields: ['consent152fz'] });
  const spamField = await request.post('/api/order', { headers, data: { ...demo, honeypot: 'filled' } });
  expect(spamField.status()).toBe(400);
  const missing = await request.post('/api/order', { headers, data: {
    ...demo, items: [{ dishId: 'fixture-not-available', qty: 1 }],
  } });
  expect(missing.status()).toBe(409);
  expect(await missing.json()).toMatchObject({ unavailable: [{ id: 'fixture-not-available' }] });

  const fakePrice = await request.post('/api/order', { headers, data: {
    ...demo, boxSum: 0, total: 1, items: [{ ...demo.items[0], unitPrice: 1 }],
  } });
  expect(fakePrice.status()).toBe(200);
  expect(await fakePrice.json()).toMatchObject({ foodSum: 1090, boxSum: 30, deliveryFee: 0, total: 1120 });
  const limited = await request.post('/api/order', { headers, data: demo });
  expect(limited.status()).toBe(429);
  expect(Number(limited.headers()['retry-after'])).toBeGreaterThan(0);
});
