// Shared, side-effect-free rules for the local storefront. No network or browser storage.
const elistaTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

export function getKitchenStatus(now = new Date()) {
  const parts = elistaTime.formatToParts(now);
  const at = Number(parts.find(({ type }) => type === "hour")?.value) * 60
    + Number(parts.find(({ type }) => type === "minute")?.value);
  if (at >= 600) return { mode: "hall", isPreorder: false, short: "Зал до 00:00, доставка до 02:00", message: "Зал открыт до 00:00, доставка до 02:00." };
  if (at < 120) return { mode: "night", isPreorder: false, short: "Ночная доставка до 02:00", message: "Зал закрыт. Ночная доставка работает до 02:00." };
  if (at >= 570) return { mode: "delivery", isPreorder: false, short: "Доставка работает, зал с 10:00", message: "Доставка уже работает, зал откроется в 10:00." };
  return { mode: "preorder", isPreorder: true, short: "Предзаказ к 09:30", message: "Кухня откроется в 09:30 — можно оформить предзаказ к открытию." };
}

/** @param {unknown} value */
export function normalizeMenuText(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase("ru")
    .replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * @template {{name: string, desc: string, sub: string, choices?: readonly string[], inStock?: boolean}} Dish
 * @param {readonly Dish[]} catalog
 */
export function indexStorefront(catalog) {
  return catalog.filter(({ inStock }) => inStock !== false).map((dish) => ({
    dish,
    text: normalizeMenuText([dish.name, dish.desc, dish.sub, ...(dish.choices || [])].join(" "))
  }));
}

/**
 * @template Dish
 * @param {readonly {dish: Dish, text: string}[]} indexed
 * @param {string} query
 */
export function searchStorefront(indexed, query) {
  const terms = normalizeMenuText(query).split(" ").filter(Boolean);
  return indexed.filter(({ text }) => terms.every((term) => text.includes(term))).map(({ dish }) => dish);
}

const extras = new Set([
  "rl-cucumber", "sn-fries", "sn-croutons", "sn-wedges", "sn-nuggets", "sn-cheesesticks",
  "sn-onionrings", "sn-calamari", "ds-tiramisu", "ds-ny", "fc-pesto", "sn-buffalo", "sn-chili-fries"
]);

/**
 * @template {{id: string, price: number|null, isPizza?: boolean, addBox?: boolean, inStock?: boolean, choices?: readonly string[]}} Dish
 * @param {readonly Dish[]} catalog
 * @param {number} shortfall
 * @param {ReadonlySet<string>} alreadyInCart
 */
export function pickDeliveryExtra(catalog, shortfall, alreadyInCart) {
  if (shortfall <= 0 || !Number.isSafeInteger(shortfall)) return undefined;
  return catalog.filter((dish) => extras.has(dish.id)
    && !alreadyInCart.has(dish.id)
    && dish.inStock !== false && !dish.isPizza && !dish.addBox && !dish.choices?.length
    && typeof dish.price === "number" && dish.price >= shortfall && dish.price <= 500)
    .sort((a, b) => Number(a.price) - Number(b.price))[0];
}

export const contactLimits = Object.freeze({ "order-name": 80, "order-phone": 32, "order-address": 220 });

/** @param {unknown} value */
export function normalizeContactDraft(value) {
  const source = value && typeof value === "object" ? /** @type {Record<string, unknown>} */ (value) : {};
  return Object.fromEntries(Object.entries(contactLimits).map(([field, limit]) => {
    const input = source[field];
    return [field, typeof input === "string" ? input.slice(0, limit) : ""];
  }));
}
