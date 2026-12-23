const byId = (id) => document.getElementById(id);
const notice = byId("operator-notice");
const rubles = new Intl.NumberFormat("ru-RU");
const timestamp = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
});

function say(message, error = false) {
  notice.textContent = message;
  notice.dataset.error = String(error);
}

async function request(path, method = "GET", data) {
  const hasData = data !== undefined;
  const response = await fetch(path, {
    method,
    headers: hasData ? { "Content-Type": "application/json" } : undefined,
    body: hasData ? JSON.stringify(data) : undefined,
    cache: "no-store"
  });
  const result = response.headers.get("content-type")?.includes("application/json") ? await response.json() : {};
  if (response.status === 401 && byId("operator-dashboard")) {
    location.reload();
    throw new Error("Сессия истекла.");
  }
  if (!response.ok || !result.ok) throw new Error(result.message || "Запрос не выполнен.");
  return result;
}

const login = byId("operator-login");
if (login) {
  login.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = login.querySelector("button");
    button.disabled = true;
    try {
      await request("/api/admin-session", "POST", { password: byId("operator-password").value });
      location.reload();
    } catch (error) {
      say(error.message, true);
      byId("operator-password").select();
      button.disabled = false;
    }
  });
}

const statusText = {
  new: "Новый", accepted: "Принят", cooking: "Готовится",
  in_transit: "В пути", completed: "Выполнен", cancelled: "Отменён"
};

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function orderCard(order, move) {
  const card = element("article", "", "operator-order");
  card.dataset.orderNumber = order.orderId;
  const header = element("div", "", "order-heading");
  const chip = element("span", statusText[order.status], "order-state");
  chip.dataset.orderStatus = order.status;
  header.append(element("h2", "#" + order.orderId), chip,
    element("time", timestamp.format(new Date(order.createdAt)), "order-stamp"));
  if (order.isPreorder) header.append(element("span", "Предзаказ к 09:30", "order-state"));

  const info = element("dl", "", "order-meta");
  function row(label, value) {
    if (!value) return;
    const field = element("dd");
    if (typeof value === "string") field.textContent = value;
    else field.append(value);
    info.append(element("dt", label), field);
  }
  row("Имя", order.customerName);
  if (/^\+7\d{10}$/.test(order.phone)) {
    const link = element("a", order.phone);
    link.href = "tel:" + order.phone;
    row("Телефон", link);
  }
  row("Получение", order.zoneName);
  row("Адрес", order.address);
  row("Оплата", order.payment);
  row("Приборы", String(order.persons));
  row("Комментарий", order.comment);

  const items = element("ul", "", "order-items");
  for (const dish of order.items) {
    const details = [dish.choice, dish.tier && dish.tier + " см", dish.grams && dish.grams + " г"].filter(Boolean);
    items.append(element("li", dish.qty + " × " + dish.name + (details.length ? " (" + details.join(", ") + ")" : "")));
  }
  const total = element("p", "Итого: " + rubles.format(order.total) + " ₽", "order-price");
  const fees = element("p", "Доставка: " + rubles.format(order.deliveryFee) + " ₽" +
    (order.pizzaBoxes ? "; коробки (" + order.pizzaBoxes + "): " + rubles.format(order.boxSum) + " ₽" : ""));
  card.append(header, info, items, fees, total);

  const next = { new: "accepted", accepted: "cooking", cooking: order.pickup ? "completed" : "in_transit", in_transit: "completed" }[order.status];
  if (next) {
    const actions = element("div", "", "order-actions");
    for (const stage of [next, "cancelled"]) {
      const button = element("button", statusText[stage], stage === "cancelled" ? "operator-subtle" : "");
      button.type = "button";
      button.dataset.moveTo = stage;
      button.addEventListener("click", async () => {
        for (const control of actions.querySelectorAll("button")) control.disabled = true;
        await move(order.orderId, stage);
        for (const control of actions.querySelectorAll("button")) control.disabled = false;
      });
      actions.append(button);
    }
    card.append(actions);
  }
  return card;
}

const dashboard = byId("operator-dashboard");
if (dashboard) {
  const selector = byId("order-period");
  const list = byId("operator-orders");
  const revenue = byId("operator-revenue");
  const sound = byId("operator-sound");
  let audio;
  let latest;
  let drawn = "";
  let refreshId = 0;
  let busy = false;

  function beep() {
    if (!audio || audio.state !== "running") return;
    const start = audio.currentTime;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = 760;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.075, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.23);
  }

  sound.addEventListener("click", async () => {
    try {
      audio ??= new AudioContext();
      if (sound.getAttribute("aria-pressed") === "true") {
        await audio.suspend();
        sound.setAttribute("aria-pressed", "false");
        sound.textContent = "Включить звук";
      } else {
        await audio.resume();
        sound.setAttribute("aria-pressed", "true");
        sound.textContent = "Звук включён";
      }
    } catch { say("Этот браузер не разрешил включить звук.", true); }
  });

  async function move(number, status) {
    try {
      await request("/api/admin/orders/" + encodeURIComponent(number), "PATCH", { status });
      await refresh();
      say("#" + number + ": " + statusText[status]);
    } catch (error) { say(error.message, true); }
  }

  async function refresh() {
    const generation = ++refreshId;
    try {
      const period = selector.value;
      const data = await request("/api/admin/orders?period=" + encodeURIComponent(period));
      if (generation !== refreshId) return;
      if (latest !== undefined && data.latestNew > latest) {
        beep();
        say("Поступил новый заказ.");
      }
      latest = Math.max(latest ?? 0, data.latestNew);
      revenue.textContent = "Выполнено на сумму: " + rubles.format(data.revenue) + " ₽. Заказов: " + data.count +
        (data.count > data.orders.length ? " (показано " + data.orders.length + ")" : "") + ".";
      const signature = period + ":" + data.orders.map(({ orderId, status }) => orderId + status).join(",");
      if (signature !== drawn) {
        list.replaceChildren(...data.orders.map((order) => orderCard(order, move)));
        if (!data.orders.length) list.append(element("p", "За этот период заказов нет."));
        drawn = signature;
      }
    } catch (error) {
      if (generation === refreshId) say(error.message || "Не удалось обновить заказы.", true);
    }
  }

  selector.addEventListener("change", refresh);
  byId("operator-logout").addEventListener("click", async () => {
    try { await request("/api/admin-session", "DELETE", {}); location.reload(); }
    catch (error) { say(error.message, true); }
  });
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await refresh(); } finally { busy = false; }
  };
  tick();
  setInterval(tick, 10000);
}
