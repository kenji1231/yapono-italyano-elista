import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import 'lenis/dist/lenis.css';

export function initPizzaMotion(section: HTMLElement, preference: MediaQueryList) {
  if (preference.matches) return;
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ autoRaf: false, anchors: true, syncTouch: false, respectReducedMotion: true });
  const unsubscribe = lenis.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  const figure = section.querySelector<HTMLElement>('.pizza-showcase-figure');
  const label = section.querySelector<HTMLElement>('.pizza-showcase-caption');
  const reveal = figure && label ? gsap.fromTo(label, { y: 7 }, {
    y: 0, duration: 0.4, ease: 'power2.out', overwrite: true, immediateRender: false,
    scrollTrigger: { trigger: figure, start: 'clamp(top 89%)', once: true },
  }) : undefined;
  const refresh = () => ScrollTrigger.refresh();
  section.addEventListener('pizza-view-changed', refresh);

  function cleanup() {
    gsap.ticker.remove(tick);
    unsubscribe();
    lenis.destroy();
    reveal?.scrollTrigger?.kill();
    reveal?.revert();
    section.removeEventListener('pizza-view-changed', refresh);
    window.removeEventListener('pagehide', cleanup);
    preference.removeEventListener('change', cleanup);
  }
  window.addEventListener('pagehide', cleanup, { once: true });
  preference.addEventListener('change', cleanup, { once: true });
}
