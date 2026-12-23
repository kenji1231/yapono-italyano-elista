import siteData from '../../data/menu.site.json';
import { inStockMenu } from './menu-service';
import type { MenuDish } from './menu-schema';

const groups = {
  featured: 'featured', sets: 'sets', rolls: 'rolls',
  sushi: 'sushi', 'pasta-wok': 'pastaWok', hot: 'hot', burgers: 'burgers', sides: 'sides',
} as const;

export function toLegacyMenu(catalog: readonly MenuDish[]) {
  const rows = inStockMenu(catalog).map((dish) => ({
    ...dish,
    cat: dish.category,
    choices: dish.choices.split('|').map((part) => part.trim()).filter(Boolean),
    tags: dish.tags.split(',').map((part) => part.trim()).filter(Boolean),
    photo: /^assets\/web\/([a-z0-9-]+)-640\.webp$/i.exec(dish.photo)?.[1],
    photoPath: dish.photo,
    addBox: siteData.extraBoxIds.includes(dish.id),
  }));
  type LegacyDish = (typeof rows)[number];
  const output = {
    featured: [], sets: [], pizzas: [], focaccia: [], rolls: [], sushi: [],
    pastaWok: [], hot: [], burgers: [], sides: [],
  } satisfies Record<string, LegacyDish[]>;
  const lists: Record<keyof typeof output, LegacyDish[]> = output;
  for (const dish of rows) {
    const { category } = dish;
    if (category === 'pizza') lists[dish.isPizza ? 'pizzas' : 'focaccia'].push(dish);
    else lists[groups[category]].push(dish);
  }
  return { meta: siteData.meta, categories: siteData.categories, ...lists };
}
