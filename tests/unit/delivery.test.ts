import { describe, expect, it } from 'vitest';
import { calculateDelivery, type ZoneId } from '../../src/lib/delivery';

describe('delivery and packaging', () => {
  it.each([
    ['vostok', 999, 70, false], ['vostok', 1000, 0, false],
    ['city', 1199, 120, false], ['city', 1200, 0, false],
    ['suburb', 2799, 300, true], ['suburb', 2800, 300, false],
    ['suburb', 3499, 300, false], ['suburb', 3500, 0, false],
    ['pickup29', 700, 0, false], ['pickup21', 700, 0, false],
  ] satisfies [ZoneId, number, number, boolean][])(
    '%s at %i rubles uses %i delivery rubles and below-minimum=%s',
    (zone, amount, fee, blocked) => {
      expect(calculateDelivery(amount, 2, zone)).toEqual({
        boxSum: 60, deliveryFee: fee, belowMinOrder: blocked, total: amount + fee + 60,
      });
    },
  );

  it('does not count boxes towards free delivery and leaves empty totals zero', () => {
    expect(calculateDelivery(950, 2, 'vostok')).toMatchObject({ boxSum: 60, deliveryFee: 70 });
    expect(calculateDelivery(0, 0, 'city')).toEqual({ boxSum: 0, deliveryFee: 0, belowMinOrder: false, total: 0 });
  });

  it('rejects invalid quantities and amounts', () => {
    expect(() => calculateDelivery(100, 1.5, 'city')).toThrow();
    expect(() => calculateDelivery(-100, 1, 'city')).toThrow();
  });
});
