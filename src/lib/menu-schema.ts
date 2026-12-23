import { z } from 'zod';

export const menuCategory = z.enum([
  'featured', 'sets', 'pizza', 'rolls', 'sushi', 'pasta-wok', 'hot', 'burgers', 'sides',
]);

const nullableInt = z.number().int().safe().nonnegative().nullable();
const nonblank = z.string().trim().min(1);

const menuFields = z.object({
  // Preserve the one historical ID with a space so existing menu and cart links survive.
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).or(z.literal('promo-eel- roll')),
  category: menuCategory,
  sub: nonblank,
  name: nonblank,
  desc: nonblank,
  grams: nullableInt,
  price: nullableInt,
  oldPrice: nullableInt,
  isPizza: z.boolean(),
  isMargherita: z.boolean(),
  choices: z.string(),
  tags: z.string(),
  photo: z.string().regex(/^(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.webp$/i).or(z.literal('')),
  inStock: z.boolean(),
}).strict();

export const menuColumns = Object.keys(menuFields.shape);
export const menuDishSchema = menuFields.superRefine((dish, ctx) => {
  if (!dish.isPizza && dish.price === null) {
    ctx.addIssue({ code: 'custom', path: ['price'], message: 'A non-pizza dish needs a price' });
  }
  if (dish.isMargherita && !dish.isPizza) {
    ctx.addIssue({ code: 'custom', path: ['isMargherita'], message: 'Only a pizza can use Margherita tiers' });
  }
});

export const menuSchema = z.array(menuDishSchema).min(219).superRefine((rows, ctx) => {
  const ids = new Set<string>();
  rows.forEach((dish, index) => {
    if (ids.has(dish.id)) {
      ctx.addIssue({ code: 'custom', path: [index, 'id'], message: 'Duplicate dish ID' });
    }
    ids.add(dish.id);
  });
});

export type MenuDish = z.infer<typeof menuDishSchema>;
