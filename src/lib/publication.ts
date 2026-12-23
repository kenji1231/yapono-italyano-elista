import { isIP } from 'node:net';

type Settings = Readonly<Record<string, string | undefined>>;

function textValue(raw: string | undefined, limit: number) {
  const value = raw?.trim() ?? '';
  return value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value) ? value : '';
}

function siteOrigin(raw: string | undefined) {
  try {
    const url = new URL(raw ?? '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
      || url.pathname !== '/' || !url.hostname.includes('.') || isIP(url.hostname)) return '';
    return url.origin;
  } catch { return ''; }
}

function registry(raw: string | undefined, sizes: readonly number[]) {
  const result = textValue(raw, 15);
  return sizes.includes(result.length) && /^\d+$/.test(result) && !/^(\d)\1+$/.test(result) ? result : '';
}

export function publicationSettings(env: Settings = process.env) {
  const origin = siteOrigin(env.SITE_URL);
  const entity = textValue(env.LEGAL_ENTITY_NAME, 180);
  const inn = registry(env.LEGAL_INN, [10, 12]);
  const registration = registry(env.LEGAL_OGRN || env.LEGAL_OGRNIP, [13, 15]);
  const address = textValue(env.LEGAL_ADDRESS, 250);
  const emailCandidate = textValue(env.LEGAL_EMAIL, 180);
  const email = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(emailCandidate) ? emailCandidate : '';
  const retention = textValue(env.LEGAL_RETENTION, 350);
  const handling = textValue(env.LEGAL_DATA_HANDLING, 500);
  const date = textValue(env.LEGAL_DOC_VERSION, 10);
  const time = Date.parse(date);
  const version = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(time)
    && new Date(time).toISOString().slice(0, 10) === date ? date : '';
  const ready = env.LEGAL_APPROVED === '1' && Boolean(origin && entity && inn && registration && address && email && retention && handling && version);
  const counter = textValue(env.YANDEX_METRIKA_ID, 12);
  const metrika = ready && env.LEGAL_ANALYTICS_APPROVED === '1' && /^[1-9]\d{0,11}$/.test(counter) ? Number(counter) : 0;
  return { origin, ready, entity, inn, registration, address, email, retention, handling, version, metrika };
}

export type Publication = ReturnType<typeof publicationSettings>;

export const escapeMarkup = (value: string) => value.replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function restaurantData(origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    '@id': origin + '/#restaurant',
    name: 'Японо-Итальяно',
    url: origin + '/',
    image: [origin + '/assets/web/roll-chopsticks-1200.webp', origin + '/assets/web/rolls-baked-1200.webp'],
    telephone: '+79061761373',
    hasMenu: origin + '/#menu-workbench',
    servesCuisine: ['Японская', 'Итальянская', 'Паназиатская'],
    address: {
      '@type': 'PostalAddress', streetAddress: '9-й микрорайон, д. 29Б, стр. 9',
      addressLocality: 'Элиста', addressRegion: 'Республика Калмыкия', addressCountry: 'RU',
    },
    openingHoursSpecification: [{
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '10:00', closes: '00:00',
    }],
  };
}

const publicPages = ['/', '/privacy', '/offer'] as const;
export const sitemapUrls = (config: Publication) => config.ready ? publicPages.map((path) => config.origin + path) : [];

export function boxQrUrl(config: Publication) {
  if (!config.ready) return '';
  const target = new URL('/', config.origin);
  target.searchParams.set('utm_source', 'box_qr');
  target.searchParams.set('utm_medium', 'offline');
  return target.href;
}
