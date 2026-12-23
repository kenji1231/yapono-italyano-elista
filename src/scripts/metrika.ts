const names = new Set(['add_to_cart', 'open_cart', 'order_submit_success', 'click_phone', 'open_3d']);
type MetrikaFn = ((id: number, method: string, ...args: unknown[]) => void) & { a?: unknown[][]; l?: number };
const options = document.querySelector<HTMLElement>('#analytics-choice[data-counter][data-origin][data-version]');

if (options && location.origin === options.dataset.origin) {
  const id = Number(options.dataset.counter);
  const key = 'yi-analytics-' + id + '-' + options.dataset.version;
  const allow = options.querySelector<HTMLButtonElement>('[data-analytics-allow]')!;
  const deny = options.querySelector<HTMLButtonElement>('[data-analytics-deny]')!;
  const status = options.querySelector<HTMLElement>('#analytics-choice-feedback')!;
  const w: Window & { ym?: MetrikaFn } = window;
  const flag = 'disableYaCounter' + id;
  let active = false;
  let tag: HTMLScriptElement | undefined;

  function saved() {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function save(value: 'allow' | 'deny') {
    try {
      localStorage.removeItem(key);
      localStorage.setItem(key, value);
      return true;
    } catch { return false; }
  }

  function start() {
    if (active || !Number.isSafeInteger(id) || id < 1) return;
    const incoming = new URL(location.href);
    const safe = new URL('/', location.origin);
    if (incoming.searchParams.get('utm_source') === 'box_qr' && incoming.searchParams.get('utm_medium') === 'offline') {
      safe.searchParams.set('utm_source', 'box_qr');
      safe.searchParams.set('utm_medium', 'offline');
    }
    const hit = safe.href;
    if (['#top', '#menu-workbench', '#delivery-zones', '#oven-station'].includes(incoming.hash)) safe.hash = incoming.hash;
    // Do not hand the counter URLs with pasted contact details, unrecognized query/fragment, or a full referrer.
    try { history.replaceState(history.state, '', safe.href); } catch { return; }
    Reflect.set(w, flag, false);
    const queue: MetrikaFn = w.ym = function queued(...args: unknown[]) {
      const entries = queue.a ??= [];
      if (entries.length < 50) entries.push(args);
    };
    queue.l = Date.now();
    w.ym(id, 'init', {
      defer: true, clickmap: false, trackLinks: false, accurateTrackBounce: false,
      webvisor: false, ecommerce: false, trackHash: false, sendTitle: false, disableYtm: true,
    });
    w.ym(id, 'hit', hit, { referer: '' });
    tag = document.createElement('script');
    tag.async = true;
    tag.referrerPolicy = 'no-referrer';
    tag.src = 'https://mc.yandex.ru/metrika/tag.js';
    tag.addEventListener('error', () => {
      active = false;
      Reflect.set(w, flag, true);
      queue.a = [];
      tag?.remove();
      allow.disabled = false;
      deny.textContent = 'Не разрешать';
      status.textContent = 'Счётчик сейчас недоступен. Меню и заказ работают без него.';
    }, { once: true });
    active = true;
    allow.disabled = true;
    deny.textContent = 'Отключить аналитику';
    status.textContent = 'Аналитика разрешена.';
    document.head.append(tag);
  }

  function goal(name: string) {
    const ym = w.ym;
    if (active && !Reflect.get(w, flag) && ym && names.has(name)) ym(id, 'reachGoal', name);
  }

  document.addEventListener('yi-analytics', (evt) => {
    const detail: unknown = (evt as CustomEvent<unknown>).detail;
    if (typeof detail === 'string') goal(detail);
  });
  document.addEventListener('click', (evt) => {
    if (evt.target instanceof Element && evt.target.closest('a[href^="tel:"]')) goal('click_phone');
  }, { capture: true });
  allow.addEventListener('click', () => { save('allow'); start(); });
  deny.addEventListener('click', () => {
    const wasActive = active;
    active = false;
    Reflect.set(w, flag, true);
    if (w.ym?.a) w.ym.a.length = 0;
    tag?.remove();
    const recorded = save('deny');
    allow.disabled = false;
    deny.textContent = 'Не разрешать';
    status.textContent = 'Аналитика отключена.';
    // Stop evaluated third-party code as well. If storage is unavailable, the next visit is off by default.
    if (wasActive && recorded) location.reload();
  });
  options.hidden = false;
  if (saved() === 'allow') start();
  else if (saved() === 'deny') status.textContent = 'Аналитика отключена.';
}
