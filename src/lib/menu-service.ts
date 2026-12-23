import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import fallbackJson from '../../data/menu.fallback.json';
import { menuColumns, menuSchema, type MenuDish } from './menu-schema';

export const fallbackMenu = menuSchema.parse(fallbackJson);
const requiredIds = new Set(fallbackMenu.map(({ id }) => id));
const cacheMs = 60_000;
let cache: { url: string; expiresAt: number; items: Promise<MenuDish[]> } | undefined;

const asNumber = (raw: string) => raw === '' ? null : /^\d+$/.test(raw) ? Number(raw) : raw;
const asBool = (raw: string) => /^true$/i.test(raw) ? true : /^false$/i.test(raw) ? false : raw;

export function parseMenuCsv(csv: string): MenuDish[] {
  const columns = (header: string[]) => {
    if (
      header.length !== menuColumns.length ||
      new Set(header).size !== menuColumns.length ||
      menuColumns.some((name) => !header.includes(name))
    ) {
      throw new Error('Unexpected Google Sheets menu columns');
    }
    return header;
  };
  const input: unknown = parse(csv, { columns, bom: true, skip_empty_lines: true, trim: true });
  const rows = z.array(z.record(z.string())).parse(input);
  const items = menuSchema.parse(rows.map((row) => ({
    ...row,
    grams: asNumber(row.grams),
    price: asNumber(row.price),
    oldPrice: asNumber(row.oldPrice),
    isPizza: asBool(row.isPizza),
    isMargherita: asBool(row.isMargherita),
    inStock: asBool(row.inStock),
  })));
  const ids = new Set(items.map(({ id }) => id));
  if ([...requiredIds].some((id) => !ids.has(id))) {
    throw new Error('Google Sheets menu omits an existing dish');
  }
  return items;
}

async function fetchMenu(url: string): Promise<MenuDish[]> {
  const source = new URL(url);
  if (source.protocol !== 'https:' || source.hostname !== 'docs.google.com' || source.username || source.password) {
    throw new Error('Expected a published HTTPS Google Sheets URL');
  }
  const response = await fetch(source, { signal: AbortSignal.timeout(3500) });
  if (!response.ok) throw new Error('Google Sheets menu is unavailable');
  return parseMenuCsv(await response.text());
}

export function getMenu(): Promise<MenuDish[]> {
  const url = process.env.GOOGLE_SHEETS_CSV_URL?.trim();
  if (!url) return Promise.resolve(fallbackMenu);
  const now = Date.now();
  if (cache?.url === url && cache.expiresAt > now) return cache.items;
  // Share one refresh across parallel requests, including when Sheets is temporarily down.
  const items = fetchMenu(url).catch(() => fallbackMenu);
  cache = { url, expiresAt: now + cacheMs, items };
  return items;
}

export const inStockMenu = (catalog: readonly MenuDish[]) => catalog.filter(({ inStock }) => inStock);
