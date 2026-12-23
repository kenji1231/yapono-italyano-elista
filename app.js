/* Интерактивная логика сайта «Японо-Итальяно» (Элиста)
 * Меню 220+ позиций, выбор диаметра пиццы 30-50 см и начинок роллов,
 * расчёт доставки по микрорайонам Элисты, изометрический стенд Anatomy и мобильная корзина */

import { contactLimits, getKitchenStatus, indexStorefront, normalizeContactDraft, normalizeMenuText, pickDeliveryExtra, searchStorefront } from "./storefront-rules.mjs";

(function () {
  "use strict";

  const DATA = window.YAPONO_DATA;
  if (!DATA) return;

  const STORAGE_KEY = "yapono_elista_cart_v1";
  const ZONE_KEY = "yapono_elista_zone_v1";
  const CONTACT_KEY = "yapono_elista_contact_v1";
  const allDishes = getAllSearchableItems();
  const searchIndex = indexStorefront(allDishes);

  const state = {
    activeCat: "featured",
    activeSub: "all",
    activeTag: "all",
    search: "",
    defaultPizzaTier: "35",
    isoTier: "40",
    zoneId: loadSavedZone(),
    cart: loadSavedCart(),
    submitting: false,
    receipt: false,
    persons: 2,
    payment: "Картой или переводом",
    dishTierOverrides: {},
    dishChoiceOverrides: {}
  };

  function loadSavedZone() {
    try {
      const z = localStorage.getItem(ZONE_KEY);
      if (z && DATA.meta.zones.some((x) => x.id === z)) return z;
    } catch (_) {}
    return "vostok";
  }

  function loadSavedCart() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const available = new Map(allDishes.map((dish) => [dish.id, dish]));
      return parsed.flatMap((item) => {
        if (!item || typeof item.key !== "string" || !Number.isSafeInteger(item.qty) || item.qty < 1) return [];
        const dish = available.get(item.dishId);
        if (!dish) return [];
        const key = item.key;
        const qty = item.qty;
        const title = dish.isPizza && !dish.name.startsWith("Пицца") ? "Пицца «" + dish.name + "»" : dish.name;
        const current = { key, qty, dishId: dish.id, title };
        if (dish.isPizza) {
          const tier = DATA.meta.pizzaTiers.find((size) => key === dish.id + "::cm" + size.key);
          if (!tier) return [];
          return [{ ...current, option: tier.cm + " см", unitPrice: getPizzaPrice(dish, tier.key), grams: tier.grams, needsPizzaBox: true }];
        }
        const option = dish.choices?.length ? item.option : "";
        if (dish.choices?.length && !dish.choices.includes(option)) return [];
        if (key !== (option ? dish.id + "::ch_" + option : dish.id)) return [];
        return [{ ...current, option, unitPrice: dish.price, grams: dish.grams, needsPizzaBox: Boolean(dish.addBox) }];
      });
    } catch (_) {
      return [];
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cart));
      localStorage.setItem(ZONE_KEY, state.zoneId);
    } catch (_) {}
  }

  function formatRub(n) {
    return Number(n || 0).toLocaleString("ru-RU") + " \u20BD";
  }

  function getZone() {
    return DATA.meta.zones.find((z) => z.id === state.zoneId) || DATA.meta.zones[0];
  }

  function getPizzaTierObj(tierKey) {
    return DATA.meta.pizzaTiers.find((t) => t.key === tierKey) || DATA.meta.pizzaTiers[0];
  }

  function getPizzaPrice(dish, tierKey) {
    const t = getPizzaTierObj(tierKey);
    return dish.isMargherita ? t.margheritaPrice : t.price;
  }

  /* Собираем плоский индекс всех блюд по категориям */
  function getItemsForCategory(catId) {
    switch (catId) {
      case "featured":
        return DATA.featured;
      case "sets":
        return DATA.sets;
      case "pizza":
        return [
          ...DATA.pizzas.map((p) => ({ ...p, isPizza: true })),
          ...DATA.focaccia
        ];
      case "rolls":
        return DATA.rolls;
      case "sushi":
        return DATA.sushi;
      case "pasta-wok":
        return DATA.pastaWok;
      case "hot":
        return DATA.hot;
      case "burgers":
        return DATA.burgers;
      case "sides":
        return DATA.sides;
      default:
        return DATA.featured;
    }
  }

  function getAllSearchableItems() {
    const seen = new Set();
    const all = [];
    const order = ["featured", "sets", "pizza", "rolls", "sushi", "pasta-wok", "hot", "burgers", "sides"];
    order.forEach((cid) => {
      getItemsForCategory(cid).forEach((item) => {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          all.push({ ...item, _catId: cid });
        }
      });
    });
    return all;
  }

  function buildVariantKey(dish) {
    if (dish.isPizza) {
      const tKey = state.dishTierOverrides[dish.id] || state.defaultPizzaTier;
      return dish.id + "::cm" + tKey;
    }
    if (dish.choices && dish.choices.length) {
      const ch = state.dishChoiceOverrides[dish.id] || dish.choices[0];
      return dish.id + "::ch_" + ch;
    }
    return dish.id;
  }

  function getCartQtyForVariant(variantKey) {
    const found = state.cart.find((c) => c.key === variantKey);
    return found ? found.qty : 0;
  }

  function analyticsGoal(name) {
    document.dispatchEvent(new CustomEvent("yi-analytics", { detail: name }));
  }

  function addDishToCart(dish) {
    if (state.submitting) return;
    state.receipt = false;
    const key = buildVariantKey(dish);
    const existing = state.cart.find((c) => c.key === key);
    if (existing) {
      existing.qty += 1;
    } else {
      let unitPrice = dish.price;
      let grams = dish.grams;
      let optionLabel = "";
      let needsPizzaBox = Boolean(dish.addBox);

      if (dish.isPizza) {
        const tKey = state.dishTierOverrides[dish.id] || state.defaultPizzaTier;
        const t = getPizzaTierObj(tKey);
        unitPrice = getPizzaPrice(dish, tKey);
        grams = t.grams;
        optionLabel = t.cm + " см";
        needsPizzaBox = true;
      } else if (dish.choices && dish.choices.length) {
        optionLabel = state.dishChoiceOverrides[dish.id] || dish.choices[0];
      }

      const titleClean = dish.name.indexOf("Пицца") === 0 || !dish.isPizza
        ? dish.name
        : "Пицца «" + dish.name + "»";

      state.cart.push({
        key,
        dishId: dish.id,
        title: titleClean,
        option: optionLabel,
        grams,
        unitPrice,
        needsPizzaBox,
        qty: 1
      });
    }
    saveState();
    renderAll();
    analyticsGoal("add_to_cart");
  }

  function changeCartQty(variantKey, delta) {
    if (state.submitting) return;
    const idx = state.cart.findIndex((c) => c.key === variantKey);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    saveState();
    renderAll();
  }

  function computeTotals() {
    let foodSum = 0;
    let totalItems = 0;
    let pizzaBoxes = 0;
    let totalGrams = 0;

    state.cart.forEach((item) => {
      foodSum += item.unitPrice * item.qty;
      totalItems += item.qty;
      if (item.needsPizzaBox) pizzaBoxes += item.qty;
      if (item.grams) totalGrams += item.grams * item.qty;
    });

    const boxSum = pizzaBoxes * DATA.meta.pizzaBoxFee;
    const kitchenPlusBox = foodSum + boxSum;
    const zone = getZone();

    let deliveryFee = 0;
    let belowMinOrder = false;
    let remainingForFree = 0;
    let remainingForMin = 0;

    if (totalItems > 0 && !zone.isPickup) {
      if (zone.minOrder > 0 && foodSum < zone.minOrder) {
        belowMinOrder = true;
        remainingForMin = zone.minOrder - foodSum;
      }
      if (foodSum < zone.freeFrom) {
        deliveryFee = zone.feeBelow;
        remainingForFree = zone.freeFrom - foodSum;
      } else {
        deliveryFee = 0;
      }
    }

    const grandTotal = kitchenPlusBox + (belowMinOrder ? 0 : deliveryFee);

    return {
      foodSum,
      boxSum,
      pizzaBoxes,
      totalItems,
      totalGrams,
      deliveryFee,
      belowMinOrder,
      remainingForFree,
      remainingForMin,
      grandTotal,
      zone
    };
  }

  /* Время кухни не зависит от часового пояса устройства гостя. */
  function renderLiveHoursStatus() {
    const live = getKitchenStatus();
    const chip = document.getElementById("live-hours-chip");
    if (chip && chip.textContent !== live.short) chip.textContent = live.short;
    for (const id of ["hero-kitchen-status", "cart-kitchen-status"]) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (el.textContent !== live.message) el.textContent = live.message;
      el.dataset.open = live.isPreorder ? "wait" : "true";
    }
    const dialog = document.getElementById("cart-drawer");
    const cartBanner = document.getElementById("cart-kitchen-status");
    if (cartBanner) cartBanner.hidden = !live.isPreorder;
    const preorder = String(live.isPreorder);
    if (dialog) dialog.dataset.preorder = preorder;
  }

  function initIsoBench() {
    const mount = document.getElementById("iso-bench-mount");
    if (!mount || !window.YAPONO_ISO) return;
    mount.innerHTML = window.YAPONO_ISO.svg;
    updateIsoBench(state.isoTier);

    document.querySelectorAll("[data-iso-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tier = btn.getAttribute("data-iso-btn");
        state.isoTier = tier;
        state.defaultPizzaTier = tier;
        updateIsoBench(tier);
        renderMenuSection();
      });
    });

    const jumpBtn = document.getElementById("iso-pick-pizza-btn");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", () => {
        state.defaultPizzaTier = state.isoTier;
        state.activeCat = "pizza";
        state.activeSub = "all";
        state.search = "";
        const searchInput = document.getElementById("menu-search-input");
        if (searchInput) searchInput.value = "";
        renderAll();
        const menuEl = document.getElementById("menu-workbench");
        if (menuEl) menuEl.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function updateIsoBench(tierKey) {
    const tier = getPizzaTierObj(tierKey);
    document.querySelectorAll("[data-iso-btn]").forEach((b) => {
      const active = b.getAttribute("data-iso-btn") === tierKey;
      b.setAttribute("aria-pressed", active ? "true" : "false");
      b.classList.toggle("is-active", active);
    });

    document.querySelectorAll("[data-iso-tier]").forEach((g) => {
      g.style.display = g.getAttribute("data-iso-tier") === tierKey ? "" : "none";
    });

    const needle = document.querySelector('[data-part="iso-needle"]');
    if (needle && window.YAPONO_ISO && window.YAPONO_ISO.needles[tierKey]) {
      needle.setAttribute("d", window.YAPONO_ISO.needles[tierKey]);
    }

    const readout = document.getElementById("iso-live-readout");
    if (readout) {
      readout.textContent =
        "Диаметр " + tier.cm + " см, вес " + tier.grams + " г, цена " + tier.price + " \u20BD (Маргарита " + tier.margheritaPrice + " \u20BD)";
    }
    const jumpBtn = document.getElementById("iso-pick-pizza-btn");
    if (jumpBtn) {
      jumpBtn.textContent = "Выбрать пиццу " + tier.cm + " см за " + tier.price + " \u20BD";
    }
  }

  /* Переключатели микрорайонов Элисты */
  function bindZoneSelectors() {
    document.querySelectorAll("[data-zone-select]").forEach((sel) => {
      sel.value = state.zoneId;
      sel.addEventListener("change", (e) => {
        state.zoneId = e.target.value;
        saveState();
        renderAll();
      });
    });

    document.querySelectorAll("[data-zone-pill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.zoneId = btn.getAttribute("data-zone-pill");
        saveState();
        renderAll();
      });
    });
  }

  function renderZoneStatus() {
    const totals = computeTotals();
    const zone = totals.zone;

    document.querySelectorAll("[data-zone-select]").forEach((sel) => {
      if (sel.value !== state.zoneId) sel.value = state.zoneId;
    });
    document.querySelectorAll("[data-zone-pill]").forEach((btn) => {
      const active = btn.getAttribute("data-zone-pill") === state.zoneId;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const summaryEl = document.getElementById("zone-live-summary");
    if (summaryEl) {
      if (zone.isPickup) {
        summaryEl.textContent = zone.name + ": " + zone.eta + ", без доплаты за курьера.";
      } else if (totals.totalItems === 0) {
        summaryEl.textContent = zone.name + ": " + zone.hint + " (" + zone.eta + ").";
      } else if (totals.belowMinOrder) {
        summaryEl.textContent =
          "Для доставки в пригород добавьте ещё на " + formatRub(totals.remainingForMin) + " (минимум " + formatRub(zone.minOrder) + ").";
      } else if (totals.remainingForFree > 0) {
        summaryEl.textContent =
          "До бесплатной доставки (" + zone.shortName + ") осталось " + formatRub(totals.remainingForFree) + ", сейчас доставка " + formatRub(zone.feeBelow) + ".";
      } else {
        summaryEl.textContent =
          "Бесплатная доставка (" + zone.shortName + ") уже включена, привезём горячим в термосумке.";
      }
    }

    const addrWrap = document.getElementById("checkout-address-group");
    const address = document.getElementById("order-address");
    if (addrWrap) addrWrap.hidden = Boolean(zone.isPickup);
    if (address) address.disabled = Boolean(zone.isPickup);
  }

  /* Рендер вкладок категорий, подкатегорий и карточек блюд */
  function renderCategoryTabs() {
    const nav = document.getElementById("menu-category-tabs");
    if (!nav) return;

    nav.innerHTML = DATA.categories
      .map((c) => {
        const count = getItemsForCategory(c.id).length;
        const active = !state.search && state.activeCat === c.id;
        return (
          '<button type="button" role="tab" class="cat-tab' +
          (active ? " is-active" : "") +
          '" aria-selected="' +
          (active ? "true" : "false") +
          '" data-cat-tab="' +
          c.id +
          '">' +
          '<span class="cat-tab-label">' +
          escapeHtml(c.label) +
          "</span>" +
          '<span class="cat-tab-count num">' +
          count +
          "</span>" +
          "</button>"
        );
      })
      .join("");

    nav.querySelectorAll("[data-cat-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCat = btn.getAttribute("data-cat-tab");
        state.activeSub = "all";
        state.search = "";
        const inp = document.getElementById("menu-search-input");
        if (inp) inp.value = "";
        renderMenuSection();
      });
    });
  }

  function renderSubFilters(items) {
    const bar = document.getElementById("menu-subfilters");
    if (!bar) return;

    const subs = [];
    items.forEach((it) => {
      if (it.sub && subs.indexOf(it.sub) === -1) subs.push(it.sub);
    });

    let html = "";

    // Глобальный переключатель диаметра пиццы на вкладке «Пицца»
    if (!state.search && state.activeCat === "pizza") {
      html += '<div class="pizza-size-global" role="group" aria-label="Размер пиццы по умолчанию">';
      html += '<span class="filter-group-caption">Диаметр пиццы:</span>';
      DATA.meta.pizzaTiers.forEach((t) => {
        const act = state.defaultPizzaTier === t.key;
        html +=
          '<button type="button" class="size-chip' +
          (act ? " is-active" : "") +
          '" data-global-pizza-tier="' +
          t.key +
          '" aria-pressed="' +
          (act ? "true" : "false") +
          '">' +
          t.cm +
          " см (" +
          t.grams +
          " г)" +
          "</button>";
      });
      html += "</div>";
    }

    if (!state.search && subs.length > 1) {
      html += '<div class="sub-chip-row" role="group" aria-label="Подкатегория">';
      html +=
        '<button type="button" class="sub-chip' +
        (state.activeSub === "all" ? " is-active" : "") +
        '" data-sub-chip="all">Все разделы (' +
        items.length +
        ")</button>";
      subs.forEach((s) => {
        const cnt = items.filter((x) => x.sub === s).length;
        const act = state.activeSub === s;
        html +=
          '<button type="button" class="sub-chip' +
          (act ? " is-active" : "") +
          '" data-sub-chip="' +
          escapeAttr(s) +
          '">' +
          escapeHtml(s) +
          " (" +
          cnt +
          ")</button>";
      });
      html += "</div>";
    }

    // Быстрые вкусовые фильтры
    const tagDefs = [
      { id: "all", label: "Любые блюда" },
      { id: "hit", label: "Хиты гостей" },
      { id: "hot", label: "Горячие" },
      { id: "spicy", label: "Острые" },
      { id: "seafood", label: "Рыба и морепродукты" },
      { id: "veg", label: "Без мяса" }
    ];
    html += '<div class="tag-chip-row" role="group" aria-label="Фильтр по составу">';
    tagDefs.forEach((tg) => {
      const act = state.activeTag === tg.id;
      html +=
        '<button type="button" class="tag-chip' +
        (act ? " is-active" : "") +
        '" data-tag-chip="' +
        tg.id +
        '" aria-pressed="' +
        (act ? "true" : "false") +
        '">' +
        escapeHtml(tg.label) +
        "</button>";
    });
    html += "</div>";

    bar.innerHTML = html;

    bar.querySelectorAll("[data-global-pizza-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.getAttribute("data-global-pizza-tier");
        state.defaultPizzaTier = t;
        state.dishTierOverrides = {};
        renderMenuSection();
      });
    });

    bar.querySelectorAll("[data-sub-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeSub = btn.getAttribute("data-sub-chip");
        renderMenuGrid();
        renderSubFilters(items);
      });
    });

    bar.querySelectorAll("[data-tag-chip]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTag = btn.getAttribute("data-tag-chip");
        renderMenuGrid();
        renderSubFilters(items);
      });
    });
  }

  function renderDishCard(dish) {
    const isPizza = Boolean(dish.isPizza);
    const activeTierKey = isPizza ? state.dishTierOverrides[dish.id] || state.defaultPizzaTier : null;
    const tierObj = isPizza ? getPizzaTierObj(activeTierKey) : null;
    const price = isPizza ? getPizzaPrice(dish, activeTierKey) : dish.price;
    const grams = isPizza ? tierObj.grams : dish.grams;

    const hasChoices = Array.isArray(dish.choices) && dish.choices.length > 0;
    const activeChoice = hasChoices ? state.dishChoiceOverrides[dish.id] || dish.choices[0] : "";

    const variantKey = buildVariantKey(dish);
    const qtyInCart = getCartQtyForVariant(variantKey);

    let mediaHtml = "";
    if (dish.photo) {
      mediaHtml =
        '<div class="dish-photo-wrap">' +
        "<picture>" +
        '<source type="image/webp" srcset="assets/web/' +
        dish.photo +
        "-640.webp 640w, assets/web/" +
        dish.photo +
        '-1200.webp 1200w" sizes="(max-width: 768px) 92vw, 380px">' +
        '<img src="assets/photos/' +
        dish.photo +
        '.jpg" alt="' +
        escapeAttr(dish.name) +
        '" loading="lazy" width="640" height="480" class="dish-photo">' +
        "</picture>" +
        "</div>";
    } else if (dish.photoPath) {
      mediaHtml = '<div class="dish-photo-wrap"><img src="' +
        escapeAttr(dish.photoPath) + '" alt="' + escapeAttr(dish.name) +
        '" loading="lazy" width="640" height="480" class="dish-photo"></div>';
    }

    let badgesHtml = "";
    const badges = [];
    if (dish.tags && dish.tags.indexOf("promo") !== -1) {
      badges.push('<span class="dish-tag dish-tag-promo">Акция дня</span>');
    } else if (dish.tags && dish.tags.indexOf("hit") !== -1) {
      badges.push('<span class="dish-tag dish-tag-hit">Хит Элисты</span>');
    }
    if (dish.tags && dish.tags.indexOf("spicy") !== -1) {
      badges.push('<span class="dish-tag dish-tag-spicy">Острое</span>');
    }
    if (dish.sub) {
      badges.push('<span class="dish-sub-note">' + escapeHtml(dish.sub) + "</span>");
    }
    if (badges.length) {
      badgesHtml = '<div class="dish-meta-top">' + badges.join("") + "</div>";
    }

    let optionsHtml = "";
    if (isPizza) {
      optionsHtml =
        '<div class="dish-options" role="group" aria-label="Выберите диаметр пиццы">' +
        DATA.meta.pizzaTiers
          .map((t) => {
            const isAct = t.key === activeTierKey;
            return (
              '<button type="button" class="opt-pill' +
              (isAct ? " is-active" : "") +
              '" data-dish-pizza="' +
              dish.id +
              '" data-tier="' +
              t.key +
              '" aria-pressed="' +
              (isAct ? "true" : "false") +
              '">' +
              t.cm +
              " см" +
              "</button>"
            );
          })
          .join("") +
        "</div>";
    } else if (hasChoices) {
      optionsHtml =
        '<div class="dish-options" role="group" aria-label="Выберите начинку">' +
        dish.choices
          .map((ch) => {
            const isAct = ch === activeChoice;
            return (
              '<button type="button" class="opt-pill' +
              (isAct ? " is-active" : "") +
              '" data-dish-choice="' +
              dish.id +
              '" data-choice="' +
              escapeAttr(ch) +
              '" aria-pressed="' +
              (isAct ? "true" : "false") +
              '">' +
              escapeHtml(ch) +
              "</button>"
            );
          })
          .join("") +
        "</div>";
    }

    const oldPriceHtml = dish.oldPrice
      ? '<s class="dish-old-price num">' + formatRub(dish.oldPrice) + "</s>"
      : "";

    const weightHtml = grams ? '<span class="dish-weight num">' + grams + " г</span>" : "";

    let actionHtml = "";
    if (qtyInCart > 0) {
      actionHtml =
        '<div class="qty-stepper" role="group" aria-label="Количество в заказе">' +
        '<button type="button" class="qty-btn" data-cart-dec="' +
        escapeAttr(variantKey) +
        '" aria-label="Уменьшить количество">−</button>' +
        '<span class="qty-val num">' +
        qtyInCart +
        "</span>" +
        '<button type="button" class="qty-btn" data-cart-inc="' +
        escapeAttr(variantKey) +
        '" aria-label="Увеличить количество">+</button>' +
        "</div>";
    } else {
      actionHtml =
        '<button type="button" class="btn-add-dish" data-add-dish="' +
        escapeAttr(dish.id) +
        '">В заказ</button>';
    }

    const displayTitle =
      isPizza && dish.name.indexOf("Пицца") !== 0 ? "Пицца «" + dish.name + "»" : dish.name;

    return (
      '<article class="dish-row' +
      (dish.photo || dish.photoPath ? " has-photo" : "") +
      '" data-dish-card="' +
      escapeAttr(dish.id) +
      '">' +
      mediaHtml +
      '<div class="dish-body">' +
      badgesHtml +
      '<div class="dish-title-line">' +
      '<h3 class="dish-title">' +
      escapeHtml(displayTitle) +
      "</h3>" +
      weightHtml +
      "</div>" +
      '<p class="dish-desc">' +
      escapeHtml(dish.desc) +
      "</p>" +
      optionsHtml +
      '<div class="dish-foot">' +
      '<div class="dish-price-block">' +
      '<span class="dish-price num">' +
      formatRub(price) +
      "</span>" +
      oldPriceHtml +
      "</div>" +
      actionHtml +
      "</div>" +
      "</div>" +
      "</article>"
    );
  }

  function renderMenuGrid() {
    const grid = document.getElementById("menu-items-grid");
    const heading = document.getElementById("menu-active-heading");
    const note = document.getElementById("menu-active-note");
    const clearBtn = document.getElementById("menu-search-clear");
    if (!grid) return;

    const q = normalizeMenuText(state.search);
    if (clearBtn) clearBtn.hidden = q.length === 0;

    let pool = q ? searchStorefront(searchIndex, q) : getItemsForCategory(state.activeCat);
    if (!q && state.activeSub !== "all") {
      pool = pool.filter((item) => item.sub === state.activeSub);
    }

    if (state.activeTag !== "all") {
      pool = pool.filter((item) => Array.isArray(item.tags) && item.tags.indexOf(state.activeTag) !== -1);
    }

    if (heading && note) {
      if (q) {
        heading.textContent = "Результаты поиска: «" + state.search.trim() + "»";
        note.textContent = "Найдено позиций в меню: " + pool.length;
      } else {
        const catObj = DATA.categories.find((c) => c.id === state.activeCat) || DATA.categories[0];
        heading.textContent = catObj.label;
        note.textContent = catObj.note + " (показано: " + pool.length + ")";
      }
    }

    if (pool.length === 0) {
      grid.innerHTML =
        '<div class="menu-empty-state">' +
        '<p class="menu-empty-title">По этому фильтру блюд не нашлось</p>' +
        '<p class="menu-empty-copy">Сбросьте фильтр по составу или проверьте другой раздел меню.</p>' +
        '<button type="button" class="btn-secondary" id="reset-menu-filters-btn">Показать все блюда раздела</button>' +
        "</div>";
      const rst = document.getElementById("reset-menu-filters-btn");
      if (rst) {
        rst.addEventListener("click", () => {
          state.activeSub = "all";
          state.activeTag = "all";
          state.search = "";
          const inp = document.getElementById("menu-search-input");
          if (inp) inp.value = "";
          renderMenuSection();
        });
      }
      return;
    }

    const itemLookup = new Map();
    pool.forEach((d) => itemLookup.set(d.id, d));

    grid.innerHTML = pool.map((d) => renderDishCard(d)).join("");

    grid.querySelectorAll("[data-dish-pizza]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-dish-pizza");
        const tier = btn.getAttribute("data-tier");
        state.dishTierOverrides[id] = tier;
        renderMenuGrid();
      });
    });

    grid.querySelectorAll("[data-dish-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-dish-choice");
        const ch = btn.getAttribute("data-choice");
        state.dishChoiceOverrides[id] = ch;
        renderMenuGrid();
      });
    });

    grid.querySelectorAll("[data-add-dish]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-add-dish");
        const dish = itemLookup.get(id);
        if (dish) addDishToCart(dish);
      });
    });

    grid.querySelectorAll("[data-cart-inc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        changeCartQty(btn.getAttribute("data-cart-inc"), 1);
      });
    });

    grid.querySelectorAll("[data-cart-dec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        changeCartQty(btn.getAttribute("data-cart-dec"), -1);
      });
    });
  }

  function renderMenuSection() {
    renderCategoryTabs();
    const baseItems = normalizeMenuText(state.search) ? allDishes : getItemsForCategory(state.activeCat);
    renderSubFilters(baseItems);
    renderMenuGrid();
  }

  /* Мобильный бар корзины + выдвижная шторка заказа (<dialog>) */
  function bindContactDraft() {
    const fields = Object.keys(contactLimits).map((id) => document.getElementById(id)).filter(Boolean);
    const clear = document.getElementById("clear-contact-draft");
    let draft = normalizeContactDraft(null);
    try {
      draft = normalizeContactDraft(JSON.parse(localStorage.getItem(CONTACT_KEY) || "null"));
    } catch { /* The cart works even if storage is unavailable or invalid. */ }
    fields.forEach((field) => { field.value = draft[field.id]; });
    if (clear) clear.hidden = !Object.values(draft).some(Boolean);

    function saveDraft() {
      draft = normalizeContactDraft(Object.fromEntries(fields.map((field) => [field.id, field.value])));
      const hasContact = Object.values(draft).some(Boolean);
      if (clear) clear.hidden = !hasContact;
      try {
        if (hasContact) localStorage.setItem(CONTACT_KEY, JSON.stringify(draft));
        else localStorage.removeItem(CONTACT_KEY);
      } catch { /* Keep the form usable without storage permission. */ }
    }
    fields.forEach((field) => field.addEventListener("input", saveDraft));
    clear?.addEventListener("click", () => {
      fields.forEach((field) => { field.value = ""; });
      saveDraft();
      fields[0]?.focus();
    });
  }

  function renderReceipt(data) {
    const number = document.getElementById("order-receipt-number");
    const timing = document.getElementById("order-receipt-eta");
    const items = document.getElementById("order-receipt-items");
    const amount = document.getElementById("order-receipt-total");
    number.textContent = "#" + data.orderId;
    timing.textContent = (data.isPreorder ? "Предзаказ к открытию кухни в 09:30. Ориентир после открытия: " : "Ориентир: ") + data.eta;
    items.replaceChildren(...data.items.map((dish) => {
      const row = document.createElement("li");
      const option = dish.tier ? dish.tier + " см" : dish.choice;
      row.textContent = dish.qty + " × " + dish.name + (option ? " (" + option + ")" : "");
      return row;
    }));
    amount.textContent = "Итого: " + formatRub(data.total) + (data.boxSum ? ", включая коробки " + formatRub(data.boxSum) : "")
      + (data.deliveryFee ? " и доставку " + formatRub(data.deliveryFee) : "");
    number.focus();
  }

  async function submitOrder(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const totals = computeTotals();
    if (state.submitting || !state.cart.length || totals.belowMinOrder || !form.reportValidity()) return;
    const field = (id) => document.getElementById(id);
    const consent = field("order-consent");
    const offer = field("order-offer-accept");
    if (!consent.checked || !offer.checked || !form.dataset.orderVersion) return;
    const status = field("order-action-feedback");
    const say = (text, error = false) => {
      status.textContent = text;
      status.dataset.error = String(error);
    };
    const body = {
      items: state.cart.map((line) => ({
        dishId: line.dishId,
        qty: line.qty,
        tier: /::cm(30|35|40|50)$/.exec(line.key)?.[1],
        choice: line.key.includes("::ch_") ? line.option : undefined
      })),
      zoneId: state.zoneId,
      persons: state.persons,
      payment: field("order-payment").value,
      customerName: field("order-name").value,
      phone: field("order-phone").value,
      address: totals.zone.isPickup ? "" : field("order-address").value,
      comment: field("order-comment").value,
      consent152fz: consent.checked,
      acceptOffer: offer.checked,
      legalVersion: form.dataset.orderVersion,
      honeypot: field("order-website").value
    };
    state.submitting = true;
    form.setAttribute("aria-busy", "true");
    field("submit-order-btn").disabled = true;
    say("Передаём заказ на кухню…");

    try {
      const response = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (response.status !== 200 || data.ok !== true) {
        const names = Array.isArray(data.unavailable) ? data.unavailable.map((dish) => dish.name || dish.id).join(", ") : "";
        const message = names ? "Сейчас нет: " + names + ". Уберите эти блюда и повторите." : data.message;
        say(message || "Заказ не подтверждён. Корзина сохранена.", true);
        return;
      }
      if (!/^YI-\d{4,}$/.test(data.orderId) || !Array.isArray(data.items)) {
        throw new Error("Unconfirmed receipt");
      }
      state.receipt = true;
      state.cart = [];
      consent.checked = false;
      offer.checked = false;
      field("order-comment").value = "";
      say("");
      saveState();
      renderAll();
      renderReceipt(data);
      analyticsGoal("order_submit_success");
    } catch {
      say("Ответ о заказе не получен. Перед повтором уточните у оператора. Корзина сохранена.", true);
    } finally {
      state.submitting = false;
      form.removeAttribute("aria-busy");
      field("submit-order-btn").disabled = !form.dataset.orderVersion || computeTotals().belowMinOrder;
    }
  }

  function renderCartUI() {
    const totals = computeTotals();

    // Счётчик в шапке
    const headerCount = document.getElementById("nav-cart-count");
    const headerSum = document.getElementById("nav-cart-sum");
    if (headerCount) headerCount.textContent = String(totals.totalItems);
    if (headerSum) {
      headerSum.textContent = totals.totalItems > 0 ? formatRub(totals.grandTotal) : "Заказ";
    }

    // Нижняя мобильная плашка под большой палец
    const bottomBar = document.getElementById("mobile-cart-bar");
    const barTitle = document.getElementById("mobile-bar-title");
    const barHint = document.getElementById("mobile-bar-hint");
    const barPrice = document.getElementById("mobile-bar-price");
    if (bottomBar) {
      bottomBar.hidden = totals.totalItems === 0;
      if (totals.totalItems > 0) {
        if (barTitle) {
          barTitle.textContent =
            "В заказе " + totals.totalItems + " поз. (" + (totals.totalGrams / 1000).toFixed(2) + " кг)";
        }
        if (barHint) {
          if (totals.zone.isPickup) {
            barHint.textContent = totals.zone.shortName + ", без ожидания курьера";
          } else if (totals.belowMinOrder) {
            barHint.textContent = "Ещё " + formatRub(totals.remainingForMin) + " до мин. суммы";
          } else if (totals.remainingForFree > 0) {
            barHint.textContent = "Ещё " + formatRub(totals.remainingForFree) + " до бесплатной доставки";
          } else {
            barHint.textContent = "Доставка в термосумке бесплатна";
          }
        }
        if (barPrice) barPrice.textContent = formatRub(totals.grandTotal);
      }
    }

    // Содержимое шторки корзины
    const listEl = document.getElementById("cart-items-list");
    const emptyEl = document.getElementById("cart-empty-box");
    const filledEl = document.getElementById("cart-filled-box");
    const progressEl = document.getElementById("cart-delivery-progress");
    const upsellEl = document.getElementById("cart-upsell-box");
    const breakdownEl = document.getElementById("cart-breakdown");
    const receipt = document.getElementById("order-receipt");
    const submit = document.getElementById("submit-order-btn");
    const personsValEl = document.getElementById("persons-count-val");

    if (personsValEl) personsValEl.textContent = String(state.persons);

    if (submit) submit.disabled = !filledEl?.dataset.orderVersion || totals.belowMinOrder || state.submitting;
    if (receipt) receipt.hidden = !state.receipt;
    if (!listEl || !emptyEl || !filledEl) return;

    if (totals.totalItems === 0) {
      emptyEl.hidden = state.receipt;
      filledEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    filledEl.hidden = false;

    if (progressEl) {
      if (totals.zone.isPickup) {
        progressEl.innerHTML =
          '<div class="delivery-banner is-free">Выбран самовывоз (' +
          escapeHtml(totals.zone.shortName) +
          "): приготовим за 20-30 минут к вашему приходу.</div>";
      } else if (totals.belowMinOrder) {
        const pct = Math.min(100, Math.round((totals.foodSum / totals.zone.minOrder) * 100));
        progressEl.innerHTML =
          '<div class="delivery-banner is-warn">' +
          "<p>Минимальный заказ в " +
          escapeHtml(totals.zone.shortName) +
          ": " +
          formatRub(totals.zone.minOrder) +
          " (осталось " +
          formatRub(totals.remainingForMin) +
          ")</p>" +
          '<div class="progress-track"><div class="progress-fill" style="transform:scaleX(' +
          pct / 100 +
          ')"></div></div>' +
          "</div>";
      } else if (totals.remainingForFree > 0) {
        const pct = Math.min(100, Math.round((totals.foodSum / totals.zone.freeFrom) * 100));
        progressEl.innerHTML =
          '<div class="delivery-banner">' +
          "<p>Добавьте ещё на <strong>" +
          formatRub(totals.remainingForFree) +
          "</strong> для бесплатной доставки (" +
          escapeHtml(totals.zone.shortName) +
          ")</p>" +
          '<div class="progress-track"><div class="progress-fill" style="transform:scaleX(' +
          pct / 100 +
          ')"></div></div>' +
          "</div>";
      } else {
        progressEl.innerHTML =
          '<div class="delivery-banner is-free">Бесплатная доставка в ' +
          escapeHtml(totals.zone.shortName) +
          " включена. Горячее везём в термосумке.</div>";
      }
    }

    if (upsellEl) {
      const picked = new Set(state.cart.map(({ dishId }) => dishId));
      const upsell = !totals.zone.isPickup && !totals.belowMinOrder
        ? pickDeliveryExtra(allDishes, totals.remainingForFree, picked)
        : undefined;
      upsellEl.hidden = !upsell;
      upsellEl.innerHTML = upsell
        ? '<div class="upsell-row"><div class="upsell-text"><strong>Доставка станет бесплатной</strong><span>Добавьте ' +
          escapeHtml(upsell.name) + '</span></div><button type="button" class="btn-upsell" data-upsell-id="' +
          escapeAttr(upsell.id) + '" aria-label="' + escapeAttr("Добавить: " + upsell.name + " за " + formatRub(upsell.price)) +
          '">+ ' + formatRub(upsell.price) + '</button></div>'
        : "";
      if (upsell) {
        upsellEl.querySelector("[data-upsell-id]")?.addEventListener("click", () => {
          const wasFocused = document.activeElement?.matches(":focus-visible");
          addDishToCart(upsell);
          if (wasFocused) document.querySelector("[data-close-cart]")?.focus({ preventScroll: true });
        });
      }
    }

    listEl.innerHTML = state.cart
      .map((item) => {
        const subLine = [item.option, item.grams ? item.grams + " г" : ""].filter(Boolean).join(", ");
        return (
          '<div class="cart-line">' +
          '<div class="cart-line-info">' +
          '<div class="cart-line-title">' +
          escapeHtml(item.title) +
          "</div>" +
          (subLine ? '<div class="cart-line-sub">' + escapeHtml(subLine) + "</div>" : "") +
          "</div>" +
          '<div class="cart-line-controls">' +
          '<div class="qty-stepper is-compact">' +
          '<button type="button" class="qty-btn" data-drawer-dec="' +
          escapeAttr(item.key) +
          '" aria-label="Уменьшить">−</button>' +
          '<span class="qty-val num">' +
          item.qty +
          "</span>" +
          '<button type="button" class="qty-btn" data-drawer-inc="' +
          escapeAttr(item.key) +
          '" aria-label="Увеличить">+</button>' +
          "</div>" +
          '<span class="cart-line-sum num">' +
          formatRub(item.unitPrice * item.qty) +
          "</span>" +
          "</div>" +
          "</div>"
        );
      })
      .join("");

    listEl.querySelectorAll("[data-drawer-inc]").forEach((b) => {
      b.addEventListener("click", () => changeCartQty(b.getAttribute("data-drawer-inc"), 1));
    });
    listEl.querySelectorAll("[data-drawer-dec]").forEach((b) => {
      b.addEventListener("click", () => changeCartQty(b.getAttribute("data-drawer-dec"), -1));
    });

    if (breakdownEl) {
      let rows =
        '<div class="sum-row"><span>Блюда (' +
        totals.totalItems +
        " поз., " +
        (totals.totalGrams / 1000).toFixed(2) +
        ' кг)</span><span class="num">' +
        formatRub(totals.foodSum) +
        "</span></div>";
      if (totals.pizzaBoxes > 0) {
        rows +=
          '<div class="sum-row"><span>Коробки для пиццы (' +
          totals.pizzaBoxes +
          ' шт по 30 \u20BD)</span><span class="num">' +
          formatRub(totals.boxSum) +
          "</span></div>";
      }
      const delivText = totals.zone.isPickup
        ? "0 \u20BD (самовывоз)"
        : totals.belowMinOrder
        ? "Нужно от " + formatRub(totals.zone.minOrder)
        : totals.deliveryFee === 0
        ? "Бесплатно"
        : formatRub(totals.deliveryFee);
      rows += '<div class="sum-row"><span>Доставка</span><span class="num">' + delivText + "</span></div>";
      rows +=
        '<div class="sum-row is-total"><span>' +
        (totals.belowMinOrder ? "Сумма без доставки" : "Итого к оплате") +
        '</span><span class="num">' +
        formatRub(totals.grandTotal) +
        "</span></div>";
      breakdownEl.innerHTML = rows;
    }

  }

  function renderAll() {
    renderZoneStatus();
    renderMenuSection();
    renderCartUI();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  function initDrawerAndControls() {
    const dialog = document.getElementById("cart-drawer");
    const openBtns = document.querySelectorAll("[data-open-cart]");
    const closeBtns = document.querySelectorAll("[data-close-cart]");

    function openCart() {
      if (!dialog) return;
      renderCartUI();
      if (dialog.hasAttribute("open")) return;
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
      analyticsGoal("open_cart");
    }

    function closeCart() {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }

    openBtns.forEach((b) => b.addEventListener("click", openCart));
    closeBtns.forEach((b) => b.addEventListener("click", closeCart));

    if (dialog) {
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) closeCart();
      });
    }

    // Поиск по меню
    const searchInp = document.getElementById("menu-search-input");
    const clearBtn = document.getElementById("menu-search-clear");
    if (searchInp) {
      searchInp.addEventListener("input", () => {
        state.search = searchInp.value;
        renderMenuSection();
      });
    }
    if (clearBtn && searchInp) {
      clearBtn.addEventListener("click", () => {
        state.search = "";
        searchInp.value = "";
        searchInp.focus();
        renderMenuSection();
      });
    }

    // Счётчик приборов и поля формы заказа
    document.getElementById("persons-dec")?.addEventListener("click", () => {
      if (state.persons > 1) {
        state.persons -= 1;
        renderCartUI();
      }
    });
    document.getElementById("persons-inc")?.addEventListener("click", () => {
      if (state.persons < 20) {
        state.persons += 1;
        renderCartUI();
      }
    });

    document.getElementById("clear-cart-btn")?.addEventListener("click", () => {
      if (state.submitting) return;
      state.cart = [];
      saveState();
      renderAll();
    });

    const paymentSel = document.getElementById("order-payment");
    if (paymentSel) {
      paymentSel.addEventListener("change", () => {
        state.payment = paymentSel.value;
        renderCartUI();
      });
    }

    document.getElementById("cart-filled-box")?.addEventListener("submit", submitOrder);

    // Быстрый переход к пустому меню из пустой корзины
    document.getElementById("empty-go-menu-btn")?.addEventListener("click", () => {
      closeCart();
      document.getElementById("menu-workbench")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindZoneSelectors();
    initIsoBench();
    bindContactDraft();
    initDrawerAndControls();
    renderAll();
    renderLiveHoursStatus();
    window.setInterval(renderLiveHoursStatus, 15000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) renderLiveHoursStatus();
    });
  });

  // Мост для добавления пиццы прямо из 3D-студии в реальную корзину
  window.YAPONO_ADD_PIZZA = function (pizzaId, tierKey) {
    const found = DATA.pizzas.find((p) => p.id === pizzaId);
    if (!found) return;
    if (tierKey) {
      state.dishTierOverrides[pizzaId] = tierKey;
      state.defaultPizzaTier = tierKey;
    }
    addDishToCart({ ...found, isPizza: true });
    const dialog = document.getElementById("cart-drawer");
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) {
      dialog.showModal();
      analyticsGoal("open_cart");
    }
  };
})();
