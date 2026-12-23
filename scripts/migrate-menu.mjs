import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('menu-data.js', root), 'utf8');
const sandbox = { window: {} };
runInNewContext(source, sandbox, { timeout: 1000 });
const legacy = sandbox.window.YAPONO_DATA;

const groups = {
  featured: 'featured', sets: 'sets', pizzas: 'pizza', focaccia: 'pizza',
  rolls: 'rolls', sushi: 'sushi', pastaWok: 'pasta-wok',
  hot: 'hot', burgers: 'burgers', sides: 'sides',
};
const rows = Object.entries(groups).flatMap(([group, category]) =>
  legacy[group].map((dish) => ({
    id: dish.id,
    category,
    sub: dish.sub,
    name: dish.name,
    desc: dish.desc,
    grams: dish.grams ?? null,
    price: dish.price ?? null,
    oldPrice: dish.oldPrice ?? null,
    isPizza: group === 'pizzas' || dish.isPizza === true,
    isMargherita: dish.isMargherita === true,
    choices: (dish.choices ?? []).join('|'),
    tags: (dish.tags ?? []).join(','),
    photo: dish.photo ? 'assets/web/' + dish.photo + '-640.webp' : '',
    inStock: true,
  }))
);
const ids = new Set(rows.map(({ id }) => id));
const sourceLists = Object.entries(legacy).filter(([key, value]) => key !== 'categories' && Array.isArray(value));
if (rows.length < 219 || ids.size !== rows.length || sourceLists.reduce((n, [, list]) => n + list.length, 0) !== rows.length) {
  throw new Error('Legacy menu count/IDs do not match the generated catalog');
}

const site = {
  meta: legacy.meta,
  categories: Array.from(legacy.categories),
  extraBoxIds: Object.keys(groups).flatMap((key) => legacy[key].filter((dish) => dish.addBox).map((dish) => dish.id)),
};
await mkdir(new URL('data/', root), { recursive: true });
await writeFile(new URL('data/menu.fallback.json', root), '[\n' + rows.map((row) => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n');
await writeFile(new URL('data/menu.site.json', root), JSON.stringify(site, null, 2) + '\n');
console.log(rows.length + ' unique menu items preserved');
