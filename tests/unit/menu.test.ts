import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toLegacyMenu } from '../../src/lib/legacy-menu';
import { menuColumns, menuSchema, type MenuDish } from '../../src/lib/menu-schema';
import { fallbackMenu, getMenu, inStockMenu, parseMenuCsv } from '../../src/lib/menu-service';

const csv = (items: readonly MenuDish[]) => {
  const quote = (value: string | number | boolean | null) =>
    '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return '\uFEFF' + menuColumns.join(',') + '\r\n' + items.map((item) =>
    menuColumns.map((column) => quote(item[column as keyof MenuDish])).join(',')
  ).join('\r\n');
};

const changed = fallbackMenu.map((dish) => dish.id === 'sn-fries' ? {
  ...dish, price: 250, inStock: false, desc: 'Текст с запятой, "кавычками"\nи второй строкой',
} : dish);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('menu migration and schema', () => {
  it('keeps the complete unique ID set from the existing static menu', () => {
    const sandbox: { window: { YAPONO_DATA?: Record<string, unknown> } } = { window: {} };
    runInNewContext(readFileSync(new URL('../../menu-data.js', import.meta.url), 'utf8'), sandbox, { timeout: 1000 });
    const data = sandbox.window.YAPONO_DATA ?? {};
    const legacy = Object.entries(data).flatMap(([key, value]) => key !== 'categories' && Array.isArray(value) ? value : []);
    expect(fallbackMenu.length).toBeGreaterThanOrEqual(219);
    expect(menuSchema.safeParse(fallbackMenu).success).toBe(true);
    expect(fallbackMenu.map((dish) => dish.id).sort()).toEqual(legacy.map((row: { id: string }) => row.id).sort());
    expect(new Set(fallbackMenu.map((dish) => dish.id)).size).toBe(legacy.length);
  });

  it('preserves the original storefront category shape, pizza sizes and promo boxes', () => {
    const payload = toLegacyMenu(fallbackMenu);
    expect(payload.pizzas).toHaveLength(72);
    expect(payload.focaccia).toHaveLength(6);
    expect(payload.rolls).toHaveLength(78);
    expect(payload.meta.pizzaTiers.map((tier) => tier.cm)).toEqual([30, 35, 40, 50]);
    expect(payload.featured.filter((dish) => dish.addBox).map((dish) => dish.id))
      .toEqual(['promo-shashlyk', 'promo-salmon-pizza']);
  });

  it('accepts a published CSV with BOM, numeric price, quoted multiline text and a stop flag', () => {
    const parsed = parseMenuCsv(csv(changed));
    expect(parsed.find((dish) => dish.id === 'sn-fries')).toMatchObject({
      price: 250, inStock: false, desc: 'Текст с запятой, "кавычками"\nи второй строкой',
    });
    expect(inStockMenu(parsed)).toHaveLength(fallbackMenu.length - 1);
    expect(toLegacyMenu(parsed).sides.some((dish) => dish.id === 'sn-fries')).toBe(false);
  });

  it('rejects short catalogs, omitted legacy IDs, duplicate IDs and invalid columns/booleans', () => {
    expect(() => parseMenuCsv(csv(fallbackMenu.slice(0, 219)))).toThrow('omits');
    expect(() => parseMenuCsv(csv(fallbackMenu.slice(0, 218)))).toThrow();
    expect(() => parseMenuCsv(csv([...fallbackMenu, fallbackMenu[0]]))).toThrow('Duplicate');
    expect(() => parseMenuCsv(csv(fallbackMenu).replace('inStock', 'available'))).toThrow('columns');
    expect(() => parseMenuCsv(csv(fallbackMenu).replace(/,"true"\r\n/, ',"maybe"\r\n'))).toThrow();
  });
});

describe('Sheets refresh', () => {
  it('returns local fallback without a URL, without a network request', async () => {
    const remote = vi.fn();
    vi.stubEnv('GOOGLE_SHEETS_CSV_URL', '');
    vi.stubGlobal('fetch', remote);
    expect(await getMenu()).toBe(fallbackMenu);
    expect(remote).not.toHaveBeenCalled();
  });

  it('deduplicates parallel requests, respects TTL, and picks up remote prices and stop flags', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    const remote = vi.fn()
      .mockResolvedValueOnce(new Response(csv(fallbackMenu)))
      .mockResolvedValueOnce(new Response(csv(changed)));
    vi.stubGlobal('fetch', remote);
    vi.stubEnv('GOOGLE_SHEETS_CSV_URL', 'https://docs.google.com/spreadsheets/d/demo/export?format=csv');
    await Promise.all([getMenu(), getMenu()]);
    expect(remote).toHaveBeenCalledTimes(1);
    now.mockReturnValue(69_999);
    expect((await getMenu()).find(({ id }) => id === 'sn-fries')?.inStock).toBe(true);
    expect(remote).toHaveBeenCalledTimes(1);
    now.mockReturnValue(70_000);
    const next = await getMenu();
    expect(remote).toHaveBeenCalledTimes(2);
    expect(next.find(({ id }) => id === 'sn-fries')).toMatchObject({ price: 250, inStock: false });
  });

  it('keeps the complete fallback on network error, HTTP error and invalid CSV', async () => {
    const remote = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('not a menu'));
    vi.stubGlobal('fetch', remote);
    for (const tag of ['network-error', 'http-error', 'invalid-csv']) {
      vi.stubEnv('GOOGLE_SHEETS_CSV_URL', 'https://docs.google.com/spreadsheets/d/' + tag + '/export?format=csv');
      expect(await getMenu()).toBe(fallbackMenu);
    }
    expect(remote).toHaveBeenCalledTimes(3);
  });
});
