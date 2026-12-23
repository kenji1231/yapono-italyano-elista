import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

const origin = 'http://127.0.0.1:4387';
const threeFiles = /\.glb(?:$|\?)|\/(?:models\/|assets\/vendor\/)|pizza-viewer|pizza-3d\.js|draco/i;

async function observe(page: Page) {
  const paths: string[] = [];
  const errors: string[] = [];
  await page.route(/^https?:/, async (route) => {
    if (new URL(route.request().url()).origin === origin) await route.continue();
    else await route.fulfill({ status: 204 });
  });
  page.on('request', (request) => paths.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  return { paths, errors };
}

async function start(page: Page, beforeScroll?: () => Promise<void>) {
  await page.goto('/');
  await beforeScroll?.();
  const stage = page.locator('#pizza-showcase-stage');
  await stage.scrollIntoViewIfNeeded();
  const poster = stage.locator('img');
  await expect(poster).toBeVisible();
  await expect.poll(() => poster.evaluate((picture: HTMLImageElement) => picture.naturalWidth)).toBeGreaterThan(0);
  expect(await poster.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/rolls-baked-(640|1200)\.webp$/);
  return stage;
}

async function open(page: Page) {
  await page.locator('#pizza-showcase-open').click();
  const stage = page.locator('#pizza-showcase-stage');
  await expect(stage).toHaveAttribute('data-viewer', /^(glb|legacy|no-webgl)$/, { timeout: 18000 });
  const problem = await page.locator('#pizza-showcase-render').getAttribute('data-viewer-problem');
  expect(await stage.getAttribute('data-viewer'), problem || 'Studio should not fall back').toBe('glb');
  await expect(page.locator('#pizza-showcase-render canvas')).toBeVisible();
}

async function expectContent(screenshot: Buffer) {
  const stats = await sharp(screenshot).stats();
  expect(stats.channels[0].stdev).toBeGreaterThan(14);
  expect(stats.channels[1].stdev).toBeGreaterThan(12);
}

test('PR4 @budget: no WebGL/Three/model before click; Draco renders, rotates and closes on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const metric = await observe(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Reflect.set(window, 'qaWebGLContexts', 0);
    Reflect.set(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, type: string, attrs: unknown) {
      if (/^webgl/.test(type)) Reflect.set(window, 'qaWebGLContexts', Number(Reflect.get(window, 'qaWebGLContexts')) + 1);
      return Reflect.apply(original, this, [type, attrs]);
    });
  });
  const stage = await start(page, async () => {
    await expect(page.locator('html')).not.toHaveClass(/\blenis\b/);
    expect(metric.paths.some((path) => path.includes('pizza-motion'))).toBe(false);
  });
  await expect(page.locator('html')).toHaveClass(/\blenis\b/);
  await page.waitForLoadState('networkidle');
  expect(metric.paths.filter((path) => threeFiles.test(path))).toEqual([]);
  expect(await page.evaluate(() => Reflect.get(window, 'qaWebGLContexts'))).toBe(0);
  await expect(stage.locator('canvas')).toHaveCount(0);
  await page.locator('.pizza-showcase-figure').screenshot({ path: 'artifacts/qa/pizza-poster-desktop.png', animations: 'disabled' });

  const model = page.waitForResponse((response) => response.url() === origin + '/models/pizza-sorrento.glb');
  await open(page);
  expect((await model).status()).toBe(200);
  expect(metric.paths.some((path) => path.endsWith('/models/draco/draco_decoder.wasm'))).toBe(true);
  expect(metric.paths.some((path) => path.endsWith('/pizza-3d.js'))).toBe(false);
  expect(await page.evaluate(() => Reflect.get(window, 'qaWebGLContexts'))).toBeGreaterThan(0);
  const rendered = await stage.screenshot({ path: 'artifacts/qa/pizza-3d-desktop.png', animations: 'disabled' });
  await expectContent(rendered);
  await page.locator('[data-pizza-action="top"]').click();
  const top = await stage.screenshot({ path: 'artifacts/qa/pizza-3d-top.png', animations: 'disabled' });
  expect(top.equals(rendered)).toBe(false);
  await page.locator('#pizza-showcase-open').click();
  await expect(stage).toHaveAttribute('data-viewer', 'poster');
  await expect(stage.locator('canvas')).toHaveCount(0);
  await expect(stage.locator('img')).toBeVisible();
  expect(metric.errors).toEqual([]);
});

test.describe('PR4 mobile and recovery', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

  test('phone draws studio model without smooth motion and adds the selected diameter to the cart', async ({ page }) => {
    const metric = await observe(page);
    const stage = await start(page);
    await expect(page.locator('html')).not.toHaveClass(/\blenis\b/);
    await page.locator('.pizza-showcase-figure').screenshot({ path: 'artifacts/qa/pizza-poster-mobile.png', animations: 'disabled' });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expectContent(await stage.screenshot({ path: 'artifacts/qa/pizza-3d-mobile.png', animations: 'disabled' }));
    await page.locator('[data-showcase-tier="50"]').tap();
    await expect(page.locator('#pizza-showcase-size')).toContainText('50 см');
    await page.locator('#pizza-showcase-add').tap();
    const cart = page.getByRole('dialog');
    await expect(cart).toBeVisible();
    await expect(cart.locator('#cart-items-list')).toContainText('50 см');
    await expect(cart.locator('#cart-breakdown')).toContainText(/1\s120\s*₽/);
    expect(metric.errors).toEqual([]);
  });

  test('malformed local GLB opens the unchanged procedural oven lazily', async ({ page }) => {
    const metric = await observe(page);
    await page.route('**/models/pizza-sorrento.glb', (route) => route.fulfill({
      status: 200, contentType: 'model/gltf-binary', body: 'fixture: unusable model',
    }));
    const stage = await start(page);
    expect(metric.paths.some((path) => path.endsWith('/pizza-3d.js'))).toBe(false);
    await page.locator('#pizza-showcase-open').tap();
    await expect(stage).toHaveAttribute('data-viewer', 'legacy', { timeout: 20000 });
    await expect(page.locator('#pizza-legacy-panel')).toBeVisible();
    await expect(page.locator('#pizza-3d-canvas-wrap canvas')).toBeVisible({ timeout: 20000 });
    expect(metric.paths.some((path) => path.endsWith('/models/pizza-sorrento.glb'))).toBe(true);
    expect(metric.paths.some((path) => path.endsWith('/pizza-3d.js'))).toBe(true);
    expect(metric.errors).toEqual([]);
  });

  test('without WebGL2 the poster and cart remain usable; no decoder or model is loaded', async ({ page }) => {
    const metric = await observe(page);
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      Reflect.set(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement, type: string, attrs: unknown) {
        return /^webgl/.test(type) ? null : Reflect.apply(original, this, [type, attrs]);
      });
    });
    const stage = await start(page);
    await page.locator('#pizza-showcase-open').tap();
    await expect(stage).toHaveAttribute('data-viewer', 'no-webgl');
    await expect(page.locator('#pizza-view-status')).toContainText('WebGL недоступен');
    await expect(stage.locator('img')).toBeVisible();
    expect(metric.paths.filter((path) => threeFiles.test(path))).toEqual([]);
    await page.locator('#pizza-showcase-add').tap();
    await expect(page.getByRole('dialog').locator('#cart-items-list')).toContainText('40 см');
    expect(metric.errors).toEqual([]);
  });
});
