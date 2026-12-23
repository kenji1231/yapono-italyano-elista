import siteData from '../../data/menu.site.json';

export type ZoneId = 'vostok' | 'city' | 'suburb' | 'pickup29' | 'pickup21';

export function calculateDelivery(foodSum: number, pizzas: number, zoneId: ZoneId) {
  const zone = siteData.meta.zones.find((item) => item.id === zoneId);
  if (!zone) throw new Error('Unknown delivery zone');
  if (![foodSum, pizzas].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    throw new Error('Expected non-negative integer rubles and pizza count');
  }
  const boxSum = pizzas * siteData.meta.pizzaBoxFee;
  const deliveryFee = foodSum > 0 && foodSum < zone.freeFrom ? zone.feeBelow : 0;
  return {
    boxSum,
    deliveryFee,
    belowMinOrder: foodSum < zone.minOrder,
    total: foodSum + boxSum + deliveryFee,
  };
}
