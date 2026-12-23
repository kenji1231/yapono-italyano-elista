import { readFileSync } from 'node:fs';

const sheets = 'https://docs.google.com/spreadsheets/d/e/PR6_TEST/pub?output=csv';
if (process.env.PLAYWRIGHT_PR6_MOCK !== '1' || process.env.GOOGLE_SHEETS_CSV_URL !== sheets
  || process.env.HOST !== '127.0.0.1' || process.env.PORT !== '4388') {
  throw new Error('Incorrect environment for the loopback-only PR6 fixture');
}

const columns = 'id,category,sub,name,desc,grams,price,oldPrice,isPizza,isMargherita,choices,tags,photo,inStock'.split(',');
const catalog = JSON.parse(readFileSync(new URL('../../data/menu.fallback.json', import.meta.url), 'utf8'));
if (!catalog.some((row) => row.id === 'pz-margherita' && row.inStock)) throw new Error('Missing stop-list test dish');
/** @param {unknown} value */
const field = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const csv = columns.join(',') + '\n' + catalog.map((row) => columns.map((col) =>
  field(row.id === 'pz-margherita' && col === 'inStock' ? false : row[col])).join(',')).join('\n');

// Real HTTPS validation, CSV parser, cache and stop-list still run in the SSR app; no egress.
globalThis.fetch = async (input) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url !== sheets) throw new Error('PR6 fixture blocked outbound fetch');
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
};
