import type { mountPizzaViewer, ViewAction } from './pizza-viewer';

type Tier = { key: string; cm: number; grams: number; price: number };
declare global {
  interface Window {
    YAPONO_DATA?: { meta?: { pizzaTiers?: Tier[] }; pizzas?: { id: string }[] };
    YAPONO_ADD_PIZZA?: (dish: string, tier: string) => void;
  }
}

function supportsWebGL2() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return false;
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

const section = document.querySelector<HTMLElement>('[data-pizza-showcase]');
if (section) {
  const stage = section.querySelector<HTMLElement>('#pizza-showcase-stage')!;
  const holder = section.querySelector<HTMLElement>('#pizza-showcase-render')!;
  const status = section.querySelector<HTMLElement>('#pizza-view-status')!;
  const open = section.querySelector<HTMLButtonElement>('#pizza-showcase-open')!;
  const add = section.querySelector<HTMLButtonElement>('#pizza-showcase-add')!;
  const readout = section.querySelector<HTMLElement>('#pizza-showcase-size')!;
  const actions = section.querySelector<HTMLElement>('#pizza-showcase-actions')!;
  const legacy = section.querySelector<HTMLElement>('#pizza-legacy-panel')!;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let viewer: ReturnType<typeof mountPizzaViewer> | undefined;
  let mode = 'poster';
  let tier = '40';
  let generation = 0;
  let expiry = 0;

  const money = (value: number) => value.toLocaleString('ru-RU');
  function pick(key: string) {
    const info = window.YAPONO_DATA?.meta?.pizzaTiers?.find((row) => row.key === key);
    if (!info) return;
    tier = info.key;
    for (const button of section!.querySelectorAll<HTMLButtonElement>('[data-showcase-tier]')) {
      const chosen = button.dataset.showcaseTier === tier;
      button.setAttribute('aria-pressed', String(chosen));
      button.classList.toggle('is-active', chosen);
    }
    const available = window.YAPONO_DATA?.pizzas?.some(({ id }) => id === 'pz-pepperoni') === true;
    readout.textContent = `${info.cm} см, ${money(info.grams)} г. ${money(info.price)} ₽ + 30 ₽ за коробку.`;
    add.disabled = !available;
    add.textContent = available ? `Добавить «Пепперони» ${info.cm} см` : 'Пепперони временно нет';
  }

  function show(next: string, message: string) {
    mode = next;
    stage.dataset.viewer = next;
    status.textContent = message;
    actions.hidden = next !== 'glb';
    open.setAttribute('aria-expanded', String(next === 'glb' || next === 'legacy'));
    open.disabled = next === 'loading' || next === 'legacy' || next === 'no-webgl';
    open.textContent = next === 'glb' ? 'Закрыть 3D'
      : next === 'loading' ? 'Открываем 3D…'
      : next === 'legacy' ? 'Резервная печь открыта'
      : next === 'no-webgl' ? '3D недоступно'
      : 'Открыть 3D-печь и покрутить (360°)';
    section!.dispatchEvent(new Event('pizza-view-changed'));
  }

  function release() {
    window.clearTimeout(expiry);
    viewer?.close();
    viewer = undefined;
  }

  async function fallback(attempt: number) {
    if (attempt !== generation || (mode !== 'loading' && mode !== 'glb')) return;
    generation += 1;
    release();
    legacy.hidden = false;
    show('legacy', 'Основная модель не открылась. Ниже работает запасная 3D-печь.');
    try {
      const url = new URL('./pizza-3d.js', document.baseURI).href;
      await import(/* @vite-ignore */ url);
      if (!legacy.querySelector('canvas')) throw new Error('Legacy renderer did not open');
      document.dispatchEvent(new CustomEvent('yi-analytics', { detail: 'open_3d' }));
    } catch {
      legacy.hidden = true;
      show('no-webgl', 'Печь не открылась. Можно посмотреть фото и добавить пиццу в заказ.');
    }
  }

  function begin() {
    if (mode === 'glb') {
      generation += 1;
      release();
      show('poster', '');
      return;
    }
    if (mode !== 'poster') return;
    if (!supportsWebGL2()) {
      show('no-webgl', 'WebGL недоступен. Посмотрите фото или выберите размер пиццы.');
      return;
    }
    show('loading', 'Загружаем студийную 3D-модель…');
    const attempt = ++generation;
    expiry = window.setTimeout(() => { void fallback(attempt); }, 14000);
    void import('./pizza-viewer').then(({ mountPizzaViewer }) => {
      if (attempt !== generation) return;
      viewer = mountPizzaViewer({
        holder, reduced: preference.matches,
        modelUrl: new URL('./models/pizza-sorrento.glb', document.baseURI).href,
        decoderPath: new URL('./models/draco/', document.baseURI).href,
        ready: () => {
          if (attempt !== generation || mode !== 'loading') return;
          window.clearTimeout(expiry);
          show('glb', '3D-модель открыта. Поверните её пальцем, мышью или кнопками.');
          document.dispatchEvent(new CustomEvent('yi-analytics', { detail: 'open_3d' }));
        },
        failed: (error) => { holder.dataset.viewerProblem = String(error); void fallback(attempt); },
      });
    }).catch((error: unknown) => { holder.dataset.viewerProblem = String(error); void fallback(attempt); });
  }

  pick(tier);
  for (const button of section.querySelectorAll<HTMLButtonElement>('[data-showcase-tier]')) {
    button.addEventListener('click', () => pick(button.dataset.showcaseTier || tier));
  }
  for (const action of actions.querySelectorAll<HTMLButtonElement>('[data-pizza-action]')) {
    action.addEventListener('click', () => viewer?.act(action.dataset.pizzaAction as ViewAction));
  }
  add.addEventListener('click', () => window.YAPONO_ADD_PIZZA?.('pz-pepperoni', tier));
  open.addEventListener('click', begin);
  window.addEventListener('pagehide', release, { once: true });
  if (!preference.matches) {
    // Smooth motion has no visual work before interaction. Keep it off the initial load path.
    const listeners = new AbortController();
    const start = () => {
      listeners.abort();
      if (!preference.matches) void import('./pizza-motion').then((motion) => motion.initPizzaMotion(section, preference)).catch(() => {});
    };
    for (const kind of ['scroll', 'pointerdown', 'keydown']) {
      window.addEventListener(kind, start, { passive: true, once: true, signal: listeners.signal });
    }
    window.addEventListener('pagehide', () => listeners.abort(), { once: true, signal: listeners.signal });
  }
}
