import { z } from 'zod';
import menuSite from '../../data/menu.site.json';
import { getKitchenStatus } from '../../storefront-rules.mjs';
import { calculateDelivery } from './delivery';
import type { MenuDish } from './menu-schema';

const zoneId = z.enum(['vostok', 'city', 'suburb', 'pickup29', 'pickup21']);
const pickup = (id: string) => id === 'pickup29' || id === 'pickup21';

export const orderInput = z.object({
  items: z.array(z.object({
    dishId: z.string().min(1).max(100),
    qty: z.number().int().min(1).max(50),
    tier: z.enum(['30', '35', '40', '50']).optional(),
    choice: z.string().trim().min(1).max(120).optional(),
  })).min(1).max(50),
  zoneId,
  persons: z.number().int().min(1).max(20),
  customerName: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(32).regex(/^\+?[\d\s()-]+$/).transform((number) => number.replace(/\D/g, ''))
    .refine((number) => /^(?:[78]\d{10}|\d{10})$/.test(number))
    .transform((number) => '+7' + number.slice(-10)),
  address: z.string().trim().max(220).default(''),
  payment: z.enum(['Картой или переводом', 'Наличными', 'Плати частями']),
  comment: z.string().trim().max(280).default(''),
  consent152fz: z.literal(true),
  acceptOffer: z.literal(true),
  legalVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  honeypot: z.literal(''),
}).superRefine((data, ctx) => {
  if (!pickup(data.zoneId) && !data.address) {
    ctx.addIssue({ code: 'custom', path: ['address'], message: 'Delivery address required' });
  }
  if (data.items.reduce((sum, item) => sum + item.qty, 0) > 100) {
    ctx.addIssue({ code: 'custom', path: ['items'], message: 'Cart quantity exceeds limit' });
  }
});

export type OrderInput = z.output<typeof orderInput>;

type OrderLine = {
  dishId: string; name: string; qty: number; unitPrice: number; grams: number | null;
  tier?: string; choice?: string;
};

export function priceOrder(input: OrderInput, menu: readonly MenuDish[], now = new Date()) {
  const dishes = new Map(menu.map((dish) => [dish.id, dish]));
  const unavailable = [...new Set(input.items.map(({ dishId }) => dishId))]
    .filter((id) => !dishes.get(id)?.inStock)
    .map((id) => ({ id, name: dishes.get(id)?.name }));
  if (unavailable.length) return { ok: false, code: 'unavailable', unavailable } as const;

  let foodSum = 0;
  let pizzaBoxes = 0;
  const items: OrderLine[] = [];
  for (const { dishId, qty, tier, choice } of input.items) {
    const dish = dishes.get(dishId)!;
    const size = menuSite.meta.pizzaTiers.find(({ key }) => key === tier);
    const choices = dish.choices.split('|').map((part) => part.trim()).filter(Boolean);
    if (dish.isPizza ? !size || choice : tier || (choices.length ? !choice || !choices.includes(choice) : choice)) {
      return { ok: false, code: 'variant' } as const;
    }
    const unitPrice = size ? (dish.isMargherita ? size.margheritaPrice : size.price) : dish.price;
    if (typeof unitPrice !== 'number' || unitPrice < 0 || !Number.isSafeInteger(foodSum + unitPrice * qty)) {
      return { ok: false, code: 'variant' } as const;
    }
    foodSum += unitPrice * qty;
    if (dish.isPizza || menuSite.extraBoxIds.includes(dishId)) pizzaBoxes += qty;
    const name = dish.isPizza && !dish.name.startsWith('Пицца') ? 'Пицца «' + dish.name + '»' : dish.name;
    items.push({ dishId, name, qty, unitPrice, grams: size?.grams ?? dish.grams, tier, choice });
  }

  const zone = menuSite.meta.zones.find(({ id }) => id === input.zoneId)!;
  const { boxSum, deliveryFee, belowMinOrder, total } = calculateDelivery(foodSum, pizzaBoxes, zone.id as OrderInput['zoneId']);
  if (belowMinOrder) return { ok: false, code: 'minimum', minimum: zone.minOrder } as const;
  if (!Number.isSafeInteger(total)) return { ok: false, code: 'variant' } as const;
  return { ok: true, order: {
    items, foodSum, pizzaBoxes, boxSum, deliveryFee, total,
    zoneId: input.zoneId, zoneName: zone.name, eta: zone.eta,
    pickup: pickup(zone.id), address: pickup(zone.id) ? '' : input.address,
    customerName: input.customerName, phone: input.phone, persons: input.persons, payment: input.payment,
    comment: input.comment, isPreorder: getKitchenStatus(now).isPreorder,
    consent152fz: true as const, consentVersion: input.legalVersion,
    acceptedOffer: true as const, offerVersion: input.legalVersion, createdAt: now.toISOString(),
  } } as const;
}

export type PricedOrder = Extract<ReturnType<typeof priceOrder>, { ok: true }>['order'];
