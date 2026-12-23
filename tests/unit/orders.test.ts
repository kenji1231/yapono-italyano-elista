import type { APIContext } from 'astro';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fallbackMenu } from '../../src/lib/menu-service';
import { orderInput, priceOrder } from '../../src/lib/order-schema';
import { canMoveOrder, openOrders, parseOrderNumber } from '../../src/lib/orders-store';
import { onOrderCreated } from '../../src/lib/order-hooks';
import { clientKey, rateWindow, readJson, sameOrigin, secureCookie } from '../../src/lib/order-http';
import { operatorSignedIn, passwordMatches } from '../../src/lib/admin-auth';
import { GET as adminList } from '../../src/pages/api/admin/orders/index';
import { PATCH as adminMove } from '../../src/pages/api/admin/orders/[id]';

const demo = {
  items: [{ dishId: 'pz-sorrento', qty: 1, tier: '50' }, { dishId: 'rl-california-mix', qty: 1, choice: 'тунец' }],
  zoneId: 'vostok', persons: 2, customerName: 'QA Гость', phone: '+7 (000) 000-00-00',
  address: 'Тест, 0', payment: 'Наличными', consent152fz: true, acceptOffer: true, legalVersion: '2026-12-01', honeypot: '',
};
const when = new Date('2026-12-22T23:00:00Z');

function priced() {
  const result = priceOrder(orderInput.parse(demo), fallbackMenu, when);
  if (!result.ok) throw new Error('Bad test fixture');
  return result.order;
}

afterEach(() => vi.unstubAllEnvs());

describe('order input and authoritative pricing', () => {
  it('strips supplied prices and builds the real 1 510 ₽ order with its 30 ₽ box', () => {
    const input = orderInput.parse({
      ...demo, total: 1, boxSum: 0, items: demo.items.map((row) => ({ ...row, unitPrice: 1 })),
    });
    expect(input).not.toHaveProperty('total');
    expect(input.items[0]).not.toHaveProperty('unitPrice');
    const outcome = priceOrder(input, fallbackMenu, when);
    expect(outcome).toMatchObject({ ok: true, order: {
      foodSum: 1480, boxSum: 30, deliveryFee: 0, total: 1510, phone: '+70000000000', isPreorder: true,
      consentVersion: '2026-12-01', offerVersion: '2026-12-01', acceptedOffer: true,
      items: [{ tier: '50', unitPrice: 1090, grams: 1500 }, { choice: 'тунец', unitPrice: 390, grams: 230 }],
    } });
  });

  it.each([{ consent152fz: false }, { consent152fz: undefined }, { honeypot: 'filled' }, { address: ' ' }, { phone: 'не телефон' }])(
    'rejects invalid customer input %j',
    (change) => expect(orderInput.safeParse({ ...demo, ...change }).success).toBe(false),
  );

  it('rejects stopped and missing dishes without quoting a price', () => {
    const catalog = fallbackMenu.map((dish) => dish.id === 'pz-sorrento' ? { ...dish, inStock: false } : dish)
      .filter(({ id }) => id !== 'rl-california-mix');
    expect(priceOrder(orderInput.parse(demo), catalog)).toMatchObject({
      ok: false, code: 'unavailable', unavailable: [{ id: 'pz-sorrento' }, { id: 'rl-california-mix' }],
    });
  });

  it('rejects invalid variants, enforces the suburb minimum and does not store a pickup address', () => {
    const invalid = orderInput.parse({ ...demo, items: [{ dishId: 'rl-california-mix', qty: 1, choice: 'нет в меню' }] });
    expect(priceOrder(invalid, fallbackMenu)).toMatchObject({ ok: false, code: 'variant' });
    expect(priceOrder(orderInput.parse({ ...demo, zoneId: 'suburb' }), fallbackMenu)).toEqual({ ok: false, code: 'minimum', minimum: 2800 });
    expect(priceOrder(orderInput.parse({ ...demo, zoneId: 'pickup21' }), fallbackMenu)).toMatchObject({
      ok: true, order: { address: '', deliveryFee: 0, pickup: true, total: 1510 },
    });
  });

  it('uses the Margherita price, adds each box and charges the agreed delivery fee', () => {
    const input = orderInput.parse({ ...demo, items: [{ dishId: 'pz-margherita', qty: 2, tier: '30' }] });
    expect(priceOrder(input, fallbackMenu)).toMatchObject({
      ok: true, order: { foodSum: 660, pizzaBoxes: 2, boxSum: 60, deliveryFee: 70, total: 790 },
    });
  });
});

describe('SQLite store and protected API', () => {
  it('persists and advances a synthetic order across database reopen, retaining Elista dates and money', () => {
    const scratch = resolve('.pr1-generated/pr3-qa');
    mkdirSync(scratch, { recursive: true });
    const path = join(mkdtempSync(join(scratch, 'unit-')), 'orders.sqlite');
    const first = openOrders(path);
    const order = first.add(priced());
    expect(order.orderId).toBe('YI-0001');
    expect(order.status).toBe('new');
    expect(onOrderCreated(order)).toBeUndefined();
    first.close();
    const second = openOrders(path);
    try {
      expect(second.list('today', when)).toMatchObject({ count: 1, revenue: 0, latestNew: 1 });
      expect(second.list('yesterday', when).count).toBe(0);
      expect(second.move(1, 'completed')).toMatchObject({ result: 'conflict' });
      for (const stage of ['accepted', 'cooking', 'in_transit', 'completed'] as const) {
        expect(second.move(1, stage)).toMatchObject({ result: 'ok', order: { orderId: 'YI-0001', status: stage } });
      }
      expect(second.move(1, 'new')).toMatchObject({ result: 'conflict' });
      expect(second.list('all', when)).toMatchObject({ count: 1, revenue: 1510, latestNew: 0 });
      expect(second.add(priced()).orderId).toBe('YI-0002');
      expect(parseOrderNumber('YI-0002')).toBe(2);
      expect(parseOrderNumber('YI-00002')).toBeNull();
      expect(canMoveOrder('cooking', 'completed', true)).toBe(true);
    } finally { second.close(); }
  });

  it('rejects protected reads and updates without a valid operator cookie', async () => {
    const ctx = { cookies: { get: () => undefined } } as unknown as APIContext;
    expect(operatorSignedIn(ctx.cookies)).toBe(false);
    expect((await adminList(ctx)).status).toBe(401);
    expect((await adminMove(ctx)).status).toBe(401);
  });

  it('accepts only configured credentials and uses Secure cookies outside local HTTP', () => {
    vi.stubEnv('APP_ORIGIN', '');
    expect(passwordMatches('not-the-password', 'unit-only')).toBe(false);
    expect(passwordMatches('unit-only', 'unit-only')).toBe(true);
    expect(passwordMatches('', '')).toBe(false);
    expect(secureCookie(new URL('http://127.0.0.1:4387'))).toBe(false);
    expect(secureCookie(new URL('http://site.example'))).toBe(true);
    expect(secureCookie(new URL('https://localhost'))).toBe(true);
  });

  it('requires the real origin, rejects untrusted forwarding, bounds request size and expires rate limits', async () => {
    vi.stubEnv('APP_ORIGIN', '');
    vi.stubEnv('TRUSTED_PROXY', '0');
    const url = new URL('http://127.0.0.1:4387/api/order');
    const request = new Request(url, { method: 'POST', headers: { Origin: url.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ value: 'sample'.repeat(12) }) });
    expect(sameOrigin({ request, url })).toBe(true);
    expect(sameOrigin({ request: new Request(url), url })).toBe(false);
    expect(clientKey({ request, clientAddress: '127.0.0.1' })).toBe('127.0.0.1');
    expect(clientKey({ request: new Request(url, { headers: { 'X-Forwarded-For': '203.0.113.1' } }), clientAddress: '127.0.0.1' })).toBeNull();
    const body = await readJson(request, 32);
    expect(body.ok ? 200 : body.response.status).toBe(413);
    const allow = rateWindow(5, 600000);
    expect(new Array(5).fill(null).map(() => allow('client', 1000))).toEqual([0, 0, 0, 0, 0]);
    expect(allow('client', 1000)).toBe(600);
    expect(allow('other', 1000)).toBe(0);
    expect(allow('client', 601000)).toBe(0);
  });
});
