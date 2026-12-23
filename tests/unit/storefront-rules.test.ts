import { describe, expect, it } from 'vitest';
import { fallbackMenu } from '../../src/lib/menu-service';
import { getKitchenStatus, indexStorefront, normalizeContactDraft, pickDeliveryExtra, searchStorefront } from '../../storefront-rules.mjs';

const catalog = fallbackMenu.map(({ choices, ...dish }) => ({
  ...dish, choices: choices.split('|').filter(Boolean),
}));

describe('Elista kitchen clock (UTC+3)', () => {
  it.each([
    ['2026-12-22T20:59:00Z', 'hall'],
    ['2026-12-22T21:00:00Z', 'night'],
    ['2026-12-22T22:59:00Z', 'night'],
    ['2026-12-22T23:00:00Z', 'preorder'],
    ['2026-12-23T06:29:00Z', 'preorder'],
    ['2026-12-23T06:30:00Z', 'delivery'],
    ['2026-12-23T06:59:00Z', 'delivery'],
    ['2026-12-23T07:00:00Z', 'hall'],
  ])('%s → %s', (instant, expected) => {
    const status = getKitchenStatus(new Date(instant));
    expect(status.mode).toBe(expected);
    expect(status.isPreorder).toBe(expected === 'preorder');
  });
});

describe('storefront menu and local contacts', () => {
  it('indexes all 264 original IDs and matches Russian case, ё and selectable fillings', () => {
    const indexed = indexStorefront(catalog);
    expect(new Set(indexed.map(({ dish }) => dish.id)).size).toBe(264);
    expect(searchStorefront(indexed, '  УГОРЬ, запеченные ').map(({ id }) => id)).toContain('su-baked');
    expect(searchStorefront(indexed, 'КАЛИФОРНИЯ тунец').map(({ id }) => id)).toContain('rl-california-mix');
    expect(searchStorefront(indexed, 'строка-которой-нет')).toEqual([]);
  });

  it('does not index unavailable items', () => {
    expect(searchStorefront(indexStorefront(catalog.map((dish) => ({
      ...dish, inStock: dish.id !== 'pz-sorrento',
    }))), 'сорренто').map(({ id }) => id)).not.toContain('pz-sorrento');
  });

  it('recommends an in-stock extra using the current price, or none when one dish cannot cover the gap', () => {
    expect(pickDeliveryExtra(catalog, 151, new Set())?.id).toBe('sn-fries');
    expect(pickDeliveryExtra(catalog, 151, new Set(['sn-fries']))?.id).toBe('sn-croutons');
    expect(pickDeliveryExtra(catalog, 451, new Set())).toBeUndefined();
    expect(pickDeliveryExtra(catalog, 0, new Set())).toBeUndefined();
    const adjusted = catalog.map((dish) => dish.id === 'sn-fries'
      ? { ...dish, price: 180, inStock: false }
      : dish.id === 'sn-croutons' ? { ...dish, price: 219 } : dish);
    expect(pickDeliveryExtra(adjusted, 151, new Set())?.price).toBe(219);
  });

  it('keeps only bounded contact text and drops other data', () => {
    expect(normalizeContactDraft({
      'order-name': 'ф'.repeat(100),
      'order-phone': 123,
      'order-address': 'Тест, 0',
      'order-comment': 'never saved',
      tracking: 'never saved',
    })).toEqual({ 'order-name': 'ф'.repeat(80), 'order-phone': '', 'order-address': 'Тест, 0' });
    expect(normalizeContactDraft(null)).toEqual({ 'order-name': '', 'order-phone': '', 'order-address': '' });
  });
});
