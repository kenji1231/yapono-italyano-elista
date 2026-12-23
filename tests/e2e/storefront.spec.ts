import { expect, test, type Page } from '@playwright/test';

async function isolateAndWatch(page: Page) {
  const errors: string[] = [];
  await page.route(/^https?:/, async (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1') await route.continue();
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
  expect(await page.locator('.hero-img').evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/\.webp$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await assertImages(page);
}

async function assertImages(page: Page) {
  expect(await page.evaluate(() => [...document.images].filter(
    (image) => image.complete && image.currentSrc && image.naturalWidth === 0,
  ).map((image) => image.currentSrc))).toEqual([]);
}

async function assertTouchTargets(page: Page) {
  const tiny = await page.evaluate(() => [...document.querySelectorAll('button, [role=tab], a.btn-primary, a.btn-secondary')]
    .filter((node) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.width < 48 || box.height < 48);
    }).map((node) => ({ id: node.id, label: node.textContent?.trim() })));
  expect(tiny).toEqual([]);
  const smallFields = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')]
    .filter((node) => node.getClientRects().length > 0 && Number.parseFloat(getComputedStyle(node).fontSize) < 16)
    .map((node) => node.id));
  expect(smallFields).toEqual([]);
}

async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `artifacts/qa/${name}.png`, animations: 'disabled' });
}

async function findDish(page: Page, query: string, id: string) {
  await page.locator('#menu-search-input').fill(query);
  const card = page.locator(`[data-dish-card="${id}"]`);
  await expect(card).toBeVisible();
  return card;
}

async function openCart(page: Page) {
  await page.locator('header [data-open-cart]').tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('Node SSR serves all 264 menu rows and the inherited design system', async ({ request }) => {
  const page = await request.get('/');
  expect(page.ok()).toBe(true);
  expect(await page.text()).toContain('id="menu-search-input"');
  const menu = await request.get('/menu-data.js');
  expect(menu.ok()).toBe(true);
  expect(menu.headers()['content-type']).toContain('text/javascript');
  const raw = await menu.text();
  expect(raw).toMatch(/^window\.YAPONO_DATA = /);
  const catalog = JSON.parse(raw.slice('window.YAPONO_DATA = '.length, -2));
  const records = ['featured', 'sets', 'pizzas', 'focaccia', 'rolls', 'sushi', 'pastaWok', 'hot', 'burgers', 'sides']
    .flatMap((key) => catalog[key] as { id: string }[]);
  expect(records).toHaveLength(264);
  expect(new Set(records.map(({ id }) => id)).size).toBe(264);
  for (const asset of ['tokens.css', 'base.css', 'styles.css', 'storefront-rules.mjs', 'assets/photos/logo.jpg']) {
    expect((await request.get('/' + asset)).ok()).toBe(true);
  }
});

test('PR2 desktop layout at 1440 × 900', async ({ page }) => {
  const errors = await isolateAndWatch(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await assertRendered(page);
  await screenshot(page, 'desktop-hero');
  expect(errors).toEqual([]);
});

test.describe('PR2 mobile touch · real Node SSR entry', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });

  test('search, tags, four pizza sizes, roll and sushi fillings, contacts and pickup', async ({ page }) => {
    const errors = await isolateAndWatch(page);
    await page.clock.setFixedTime(new Date('2026-12-22T13:00:00Z'));
    await page.goto('/');
    await assertRendered(page);
    for (const width of [320, 375, 390, 412, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await screenshot(page, 'mobile-hero');
    const pizza = await findDish(page, '  СОРРЕНТО ', 'pz-sorrento');
    for (const size of ['30', '35', '40', '50']) {
      const choice = pizza.locator(`[data-tier="${size}"]`);
      await choice.tap();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
    }
    await assertTouchTargets(page);
    await pizza.scrollIntoViewIfNeeded();
    await expect.poll(() => pizza.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await screenshot(page, 'mobile-menu');
    await pizza.locator('[data-add-dish]').tap();
    const roll = await findDish(page, 'тунец калифорния', 'rl-california-mix');
    await page.locator('[data-tag-chip="seafood"]').tap();
    await expect(page.locator('[data-tag-chip="seafood"]')).toHaveAttribute('aria-pressed', 'true');
    await roll.locator('[data-choice="тунец"]').tap();
    await roll.locator('[data-add-dish]').tap();

    const sushi = await findDish(page, 'угорь запеченные', 'su-baked');
    await sushi.locator('[data-choice="угорь"]').tap();
    await sushi.locator('[data-add-dish]').tap();
    const cart = await openCart(page);
    await expect(cart.locator('#cart-items-list')).toContainText('50 см');
    await expect(cart.locator('#cart-items-list')).toContainText('тунец');
    await expect(cart.locator('#cart-items-list')).toContainText('угорь');
    await expect(cart.locator('#cart-breakdown')).toContainText('Коробки для пиццы (1 шт по 30 ₽)');
    await expect(cart.locator('#cart-breakdown')).toContainText('Бесплатно');
    await assertTouchTargets(page);
    await screenshot(page, 'mobile-cart');
    await cart.locator('#order-name').fill('Тестовый гость');
    await cart.locator('#order-phone').fill('+7 000 000-00-00');
    await cart.locator('#order-address').fill('Тестовая улица, 0');
    await cart.locator('#order-comment').fill('Не сохранять');
    for (const pickup of ['pickup29', 'pickup21']) {
      await cart.locator('#drawer-zone-select').selectOption(pickup);
      await expect(cart.locator('#order-address')).toBeHidden();
      await expect(cart.locator('#order-address')).toBeDisabled();
    }
    // Simulate prices saved by an older visit. The current catalog must win.
    await page.evaluate(() => {
      const key = 'yapono_elista_cart_v1';
      const lines = JSON.parse(localStorage.getItem(key) || '[]') as { unitPrice: number }[];
      for (const line of lines) line.unitPrice = 1;
      localStorage.setItem(key, JSON.stringify(lines));
    });
    await page.reload();
    await openCart(page);
    await expect(cart.locator('#drawer-zone-select')).toHaveValue('pickup21');
    await expect(cart.locator('#order-address')).toBeHidden();
    await expect(cart.locator('#order-name')).toHaveValue('Тестовый гость');
    await expect(cart.locator('#order-phone')).toHaveValue('+7 000 000-00-00');
    await expect(cart.locator('#order-comment')).toHaveValue('');
    await expect(cart.locator('#cart-items-list > .cart-line')).toHaveCount(3);
    await expect(cart.locator('#cart-breakdown')).toContainText(/1\s640\s*₽/);
    await cart.locator('#drawer-zone-select').selectOption('city');
    await expect(cart.locator('#order-address')).toHaveValue('Тестовая улица, 0');
    await expect(cart.locator('#order-address')).toBeEnabled();
    await cart.locator('#clear-contact-draft').tap();
    await expect(cart.locator('#order-name')).toHaveValue('');
    await expect(cart.locator('#order-address')).toHaveValue('');
    expect(await page.evaluate(() => localStorage.getItem('yapono_elista_contact_v1'))).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await assertImages(page);
    expect(errors).toEqual([]);
  });

  test('one real product reaches the free-delivery threshold; unmet suburb minimum is not payable', async ({ page }) => {
    const errors = await isolateAndWatch(page);
    await page.goto('/');
    const pizza = await findDish(page, 'сорренто', 'pz-sorrento');
    await pizza.locator('[data-tier="50"]').tap();
    await pizza.locator('[data-add-dish]').tap();
    const cart = await openCart(page);
    await cart.locator('#drawer-zone-select').selectOption('city');
    await expect(cart.locator('#cart-delivery-progress')).toContainText(/110\s*₽/);
    const extra = cart.locator('#cart-upsell-box [data-upsell-id="rl-cucumber"]');
    await expect(extra).toContainText(/130\s*₽/);
    await extra.tap();
    await expect(cart.locator('#cart-items-list')).toContainText('Ролл с огурцом');
    await expect(cart.locator('#cart-delivery-progress')).toContainText('Бесплатная доставка');
    await expect(cart.locator('#cart-upsell-box')).toBeHidden();
    await cart.locator('#drawer-zone-select').selectOption('suburb');
    await expect(cart.locator('#cart-delivery-progress')).toContainText(/2\s800\s*₽/);
    await expect(cart.locator('#cart-upsell-box')).toBeHidden();
    await expect(cart.locator('#submit-order-btn')).toBeDisabled();
    await expect(cart.locator('#cart-breakdown')).toContainText('Сумма без доставки');
    expect(errors).toEqual([]);
  });

  test('preorder turns on at 02:00 and off at 09:30 Elista time without a reload', async ({ page }) => {
    const errors = await isolateAndWatch(page);
    await page.clock.install({ time: new Date('2026-12-22T22:59:55Z') });
    await page.goto('/');
    await expect(page.locator('#hero-kitchen-status')).toContainText('Ночная доставка');
    await page.clock.fastForward(16000);
    await expect(page.locator('#hero-kitchen-status')).toContainText('можно оформить предзаказ');
    const pizza = await findDish(page, 'сорренто', 'pz-sorrento');
    await pizza.locator('[data-add-dish]').tap();
    const cart = await openCart(page);
    await expect(cart).toHaveAttribute('data-preorder', 'true');
    await expect(cart.locator('#cart-kitchen-status')).toBeVisible();
    await expect(cart.locator('#cart-kitchen-status')).toContainText('предзаказ');
    await page.clock.setSystemTime(new Date('2026-12-23T06:30:00Z'));
    await page.clock.fastForward(16000);
    await expect(cart).toHaveAttribute('data-preorder', 'false');
    await expect(cart.locator('#cart-kitchen-status')).toBeHidden();
    await expect(cart.locator('#submit-order-btn')).toBeEnabled();
    expect(errors).toEqual([]);
  });
});
