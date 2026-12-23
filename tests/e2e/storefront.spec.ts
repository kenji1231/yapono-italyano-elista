import { expect, test, type Page } from '@playwright/test';

async function isolateAndWatch(page: Page) {
  const errors: string[] = [];
  await page.route(/^https?:/, async (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === '127.0.0.1') await route.continue();
    else await route.fulfill({ status: 204 });
  });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

async function assertRendered(page: Page) {
  await expect(page.locator('.hero-title')).toBeVisible();
  await expect.poll(() => page.locator('.hero-img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  expect(await page.evaluate(() => [...document.images].filter((image) => image.complete && image.currentSrc && image.naturalWidth === 0).map((image) => image.currentSrc))).toEqual([]);
}

async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `artifacts/qa/${name}.png`, animations: 'disabled' });
}

test('production Node SSR serves the storefront, catalog and public CSS', async ({ request }) => {
  const page = await request.get('/');
  expect(page.ok()).toBe(true);
  expect(await page.text()).toContain('id="menu-search-input"');
  const menu = await request.get('/menu-data.js');
  expect(menu.ok()).toBe(true);
  expect(menu.headers()['content-type']).toContain('text/javascript');
  expect(await menu.text()).toContain('"id":"pz-sorrento"');
  expect((await request.get('/styles.css')).ok()).toBe(true);
  expect((await request.get('/assets/photos/logo.jpg')).ok()).toBe(true);
});

test('PR1 desktop SSR hero loads at 1440 × 900', async ({ page }) => {
  const runtimeErrors = await isolateAndWatch(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await assertRendered(page);
  await screenshot(page, 'desktop-hero');
  expect(runtimeErrors).toEqual([]);
});

test.describe('PR1 mobile SSR', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('opens the menu and local cart, without placing an order', async ({ page }) => {
    const runtimeErrors = await isolateAndWatch(page);
    await page.goto('/');
    await assertRendered(page);
    await screenshot(page, 'mobile-hero');
    await page.locator('#menu-search-input').fill('Сорренто');
    const firstHit = page.locator('[data-dish-card="pz-sorrento"]');
    await expect(firstHit).toBeVisible();
    await firstHit.scrollIntoViewIfNeeded();
    await screenshot(page, 'mobile-menu');
    await firstHit.locator('[data-tier="50"]').tap();
    await firstHit.locator('[data-add-dish]').tap();
    await page.locator('header [data-open-cart]').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('50 см');
    await expect(page.getByRole('dialog')).toContainText('Коробки для пиццы');
    await screenshot(page, 'mobile-cart');
    expect(runtimeErrors).toEqual([]);
  });
});
