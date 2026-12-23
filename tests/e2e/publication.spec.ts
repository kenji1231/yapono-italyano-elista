import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { qaOrder, qaSite } from '../fixtures/publication';

const live = 'http://127.0.0.1:4387';
const draft = 'http://127.0.0.1:4386';
const tracked = qaSite + '/?utm_source=box_qr&utm_medium=offline';
const tag = 'https://mc.yandex.ru/metrika/tag.js';
const goals = ['add_to_cart', 'open_cart', 'order_submit_success', 'click_phone', 'open_3d'];
const mockTag = [
  'window.qaMetrika = (window.ym.a || []).map((a) => Array.from(a));',
  'window.ym = (...a) => { window.qaMetrika.push(a); };',
].join('\n');

async function observe(page: Page) {
  const messages: string[] = [];
  page.on('pageerror', (err) => messages.push(err.message));
  page.on('console', (m) => { if (m.type() === 'error') messages.push(m.text() + ' (' + m.location().url + ')'); });
  return messages;
}

test('PR5 emits canonical metadata, crawl rules, Restaurant, approved legal pages and no private sitemap entries', async ({ request, page }) => {
  const errors = await observe(page);
  await page.route(/^https?:/, (route) => new URL(route.request().url()).origin === live
    ? route.continue() : route.fulfill({ status: 204 }));
  await page.goto('/?utm_source=box_qr&utm_medium=offline');
  await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', qaSite + '/');
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(data).toMatchObject({ '@type': 'Restaurant', telephone: '+79061761373', url: qaSite + '/',
    address: { addressLocality: 'Элиста', streetAddress: '9-й микрорайон, д. 29Б, стр. 9' } });
  expect(data).not.toHaveProperty('geo');
  expect(data).not.toHaveProperty('aggregateRating');
  for (const url of data.image as string[]) expect((await request.get(new URL(url).pathname)).ok()).toBe(true);
  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.headers()['content-type']).toContain('application/xml');
  expect([...((await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g))].map((hit) => hit[1]))
    .toEqual([qaSite + '/', qaSite + '/privacy', qaSite + '/offer']);
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /admin');
  expect(robots).toContain('Sitemap: ' + qaSite + '/sitemap.xml');
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain(qaSite + '/privacy');
  expect(llms).not.toContain('/admin');
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, name] of [['/privacy', 'Политика конфиденциальности'], ['/offer', 'Условия заказа'], ['/consent', 'Согласие на обработку персональных данных']]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.getByText('ООО «Демонстрационные реквизиты»', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'qa@example.test' })).toHaveAttribute('href', 'mailto:qa@example.test');
    if (path === '/consent') {
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
    } else await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', qaSite + path);
    if (path === '/privacy') await page.screenshot({ path: 'artifacts/qa/pr5-privacy-desktop.png', animations: 'disabled', fullPage: true });
    if (path === '/offer') {
      await page.setViewportSize({ width: 390, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.screenshot({ path: 'artifacts/qa/pr5-offer-mobile.png', animations: 'disabled', fullPage: true });
    }
  }
  expect(errors).toEqual([]);
});

test('PR5 draft disables order and analytics, suppresses indexing and does not manufacture a QR', async ({ request, page }) => {
  await page.route(/^https?:/, (route) => new URL(route.request().url()).origin === draft
    ? route.continue() : route.fulfill({ status: 204 }));
  const main = await page.goto(draft + '/');
  expect(main?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
  await expect(page.locator('#analytics-choice')).toBeHidden();
  await page.locator('#menu-search-input').fill('сорренто');
  await page.locator('[data-dish-card="pz-sorrento"] [data-tier="50"]').click();
  await page.locator('[data-dish-card="pz-sorrento"] [data-add-dish]').click();
  await page.locator('header [data-open-cart]').click();
  await expect(page.locator('#order-publication-notice')).toBeVisible();
  await expect(page.locator('#submit-order-btn')).toBeDisabled();
  const response = await request.post(draft + '/api/order', { headers: { Origin: draft }, data: qaOrder });
  expect(response.status()).toBe(503);
  expect((await (await request.get(draft + '/robots.txt')).text()).trim()).toBe('User-agent: *\nDisallow: /');
  expect(await (await request.get(draft + '/sitemap.xml')).text()).not.toContain('<loc>');
  const policy = await page.goto(draft + '/privacy');
  expect(policy?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.getByText('Черновик, не действует для реальных заказов.')).toBeVisible();
  await page.goto(draft + '/qr');
  await expect(page.getByRole('status')).toContainText('QR для печати недоступен');
  await expect(page.locator('img[src="/qr.svg"]')).toHaveCount(0);
  expect((await request.get(draft + '/qr.svg')).status()).toBe(503);
});

test('PR5 decodes the served QR and prepares a correctly scaled, one-page print label', async ({ page, request }) => {
  const errors = await observe(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { window.print = () => { document.documentElement.dataset.printRequested = 'yes'; }; });
  const result = await page.goto('/qr');
  expect(result?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('.print-sheet img')).toBeVisible();
  expect(await page.locator('.print-sheet img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.locator('.qr-target')).toHaveAttribute('href', tracked);
  await expect(page.getByRole('link', { name: 'Скачать SVG' })).toHaveAttribute('download', 'yapono-italyano-qr.svg');
  await page.getByRole('button', { name: 'Распечатать' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-print-requested', 'yes');

  const svg = await request.get('/qr.svg');
  expect(svg.headers()['content-type']).toContain('image/svg+xml');
  const { data, info } = await sharp(await svg.body()).resize(512, 512, { kernel: 'nearest' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(tracked);

  await page.screenshot({ path: 'artifacts/qa/pr5-qr-mobile.png', animations: 'disabled', fullPage: true });
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Распечатать' })).toBeHidden();
  await expect(page.locator('.pub-header')).toBeHidden();
  await expect(page.locator('.print-sheet img')).toBeVisible();
  const frame = await page.locator('.print-sheet img').boundingBox();
  expect(frame?.width).toBeCloseTo(46 * 96 / 25.4, 1);
  expect(frame?.height).toBeCloseTo(46 * 96 / 25.4, 1);
  const pdf = await page.pdf({ path: 'artifacts/qa/pr5-qr-print.pdf', preferCSSPageSize: true });
  const pdfSource = pdf.toString('latin1');
  expect(pdfSource.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  const mediaBox = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdfSource);
  expect(Math.abs(Number(mediaBox?.[1]) - 60 * 72 / 25.4)).toBeLessThan(1);
  expect(Math.abs(Number(mediaBox?.[2]) - 70 * 72 / 25.4)).toBeLessThan(1);
  expect(errors).toEqual([]);
});

test('PR5 Metrica is off by default, fires the five actual UI goals only after opt-in and stops after revoke', async ({ page }) => {
  test.setTimeout(80000);
  const errors = await observe(page);
  let tagRequests = 0;
  let mockOrderRequests = 0;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    document.addEventListener('click', (evt) => {
      if (evt.target instanceof Element && evt.target.closest('a[href^="tel:"]')) evt.preventDefault();
    });
  });
  await page.route(/^https?:/, async (route) => {
    const url = new URL(route.request().url());
    if (url.href === tag) {
      tagRequests++;
      expect(route.request().headers().referer).toBeUndefined();
      return route.fulfill({ contentType: 'text/javascript', body: mockTag });
    }
    if (url.origin !== qaSite) return route.fulfill({ status: 204 });
    if (url.pathname === '/api/order') {
      mockOrderRequests++;
      return route.fulfill({ json: { ok: true, orderId: 'YI-9999', total: 1120, boxSum: 30, deliveryFee: 0,
        isPreorder: false, eta: 'QA', items: [{ qty: 1, name: 'QA пицца', unitPrice: 1090, grams: 1500 }] } });
    }
    const response = await route.fetch({ url: live + url.pathname + url.search, maxRedirects: 0 });
    return route.fulfill({ response });
  });

  await page.goto(tracked + '&test_probe=FAKE_NO_TRACK#FAKE_NO_TRACK');
  const choice = page.locator('#analytics-choice');
  await expect(choice).toBeVisible();
  const openCart = page.locator('header [data-open-cart]');
  const cart = page.getByRole('dialog');
  await openCart.click();
  await expect(cart).toBeVisible();
  expect(tagRequests).toBe(0);
  expect(await page.evaluate(() => Reflect.get(window, 'ym'))).toBeUndefined();
  await cart.locator('[data-close-cart]').first().click();

  await choice.getByRole('button', { name: 'Разрешить аналитику' }).click();
  await expect.poll(() => tagRequests).toBe(1);
  const calls = () => page.evaluate(() => (Reflect.get(window, 'qaMetrika') || []) as unknown[][]);
  await expect.poll(async () => (await calls()).length).toBe(2);
  expect(await calls()).toEqual([
    [900000001, 'init', { defer: true, clickmap: false, trackLinks: false, accurateTrackBounce: false,
      webvisor: false, ecommerce: false, trackHash: false, sendTitle: false, disableYtm: true }],
    [900000001, 'hit', tracked, { referer: '' }],
  ]);
  expect(page.url()).toBe(tracked);
  await page.locator('.hero-actions a[href^="tel:"]').first().click();
  await page.locator('#pizza-showcase-open').click();
  await expect(page.locator('#pizza-showcase-stage')).toHaveAttribute('data-viewer', 'glb', { timeout: 18000 });
  await page.locator('#pizza-showcase-open').click();
  await page.locator('#menu-search-input').fill('сорренто');
  const pizza = page.locator('[data-dish-card="pz-sorrento"]');
  await pizza.locator('[data-tier="50"]').click();
  await pizza.locator('[data-add-dish]').click();
  await openCart.click();
  await cart.locator('#order-name').fill('FAKE_NO_TRACK');
  await cart.locator('#order-phone').fill('+70000000000');
  await cart.locator('#order-address').fill('FAKE_NO_TRACK');
  await cart.locator('#order-consent').check();
  await cart.locator('#order-offer-accept').check();
  await cart.locator('#submit-order-btn').click();
  await expect(cart.getByRole('heading', { name: '#YI-9999' })).toBeVisible();
  expect(mockOrderRequests).toBe(1);
  await cart.locator('[data-close-cart]').first().click();
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('yi-analytics', { detail: 'FAKE_NO_TRACK' })));
  const recordings = await calls();
  expect(recordings.filter((row) => row[1] === 'reachGoal').map((row) => row.slice(2)))
    .toEqual(['click_phone', 'open_3d', 'add_to_cart', 'open_cart', 'order_submit_success'].map((name) => [name]));
  expect(new Set(recordings.filter((row) => row[1] === 'reachGoal').map((row) => row[2]))).toEqual(new Set(goals));
  expect(JSON.stringify(recordings)).not.toContain('FAKE_NO_TRACK');
  expect(JSON.stringify(recordings)).not.toContain('+70000000000');
  await Promise.all([page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame()), choice.getByRole('button', { name: 'Отключить аналитику' }).click()]);
  await expect(choice.getByRole('status')).toHaveText('Аналитика отключена.');
  await openCart.click();
  await expect(cart).toBeVisible();
  expect(tagRequests).toBe(1);
  expect(await calls()).toEqual([]);
  expect(errors).toEqual([]);
});
