import type { APIContext } from 'astro';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boxQrUrl, escapeMarkup, publicationSettings, restaurantData, sitemapUrls } from '../../src/lib/publication';
import { makePrintQr } from '../../src/lib/print-qr';
import { POST as submitOrder } from '../../src/pages/api/order';
import { qaDraftPublication, qaOrder, qaPublication, qaSite } from '../fixtures/publication';

afterEach(() => vi.unstubAllEnvs());

describe('publication settings and clean SEO metadata', () => {
  it('uses the approved HTTPS origin for every public URL, no guessed geo or duplicate branches', () => {
    const config = publicationSettings(qaPublication);
    expect(config).toMatchObject({ origin: qaSite, ready: true, registration: '9900000000000', metrika: 900000001 });
    expect(sitemapUrls(config)).toEqual([qaSite + '/', qaSite + '/privacy', qaSite + '/offer']);
    const data = restaurantData(config.origin);
    expect(data).toMatchObject({ '@type': 'Restaurant', url: qaSite + '/', telephone: '+79061761373' });
    expect(data.address).toMatchObject({ addressLocality: 'Элиста', streetAddress: '9-й микрорайон, д. 29Б, стр. 9' });
    expect(data).not.toHaveProperty('geo');
    expect(data).not.toHaveProperty('aggregateRating');
    expect(data.image.every((image) => image.startsWith(qaSite + '/assets/web/'))).toBe(true);
    expect(escapeMarkup('<img title="a&b">')).toBe('&lt;img title=&quot;a&amp;b&quot;&gt;');
  });

  it.each([
    { SITE_URL: 'http://example.test' }, { SITE_URL: 'https://u:p@example.test' },
    { SITE_URL: 'https://example.test/?phone=0000' }, { SITE_URL: 'https://example.test/path' },
    { SITE_URL: 'https://127.0.0.1' }, { LEGAL_DOC_VERSION: '2026-02-31' }, { LEGAL_INN: '0000000000' },
    { LEGAL_EMAIL: 'invalid' }, { LEGAL_APPROVED: '0' }, { LEGAL_DATA_HANDLING: '' },
  ])('does not expose crawl targets, analytics or a box QR with invalid config %j', (override) => {
    const config = publicationSettings({ ...qaPublication, ...override });
    expect(config.ready).toBe(false);
    expect(config.metrika).toBe(0);
    expect(sitemapUrls(config)).toEqual([]);
    expect(boxQrUrl(config)).toBe('');
  });

  it.each([{ YANDEX_METRIKA_ID: '' }, { YANDEX_METRIKA_ID: '1.2' }, { LEGAL_ANALYTICS_APPROVED: '0' }])(
    'orders and publication do not depend on analytics %j', (override) => {
      expect(publicationSettings({ ...qaPublication, ...override })).toMatchObject({ ready: true, metrika: 0 });
    },
  );

  it('embeds a scalable, machine-readable QR with exact offline campaign and a quiet zone', async () => {
    const target = boxQrUrl(publicationSettings(qaPublication));
    expect(target).toBe(qaSite + '/?utm_source=box_qr&utm_medium=offline');
    const svg = makePrintQr(target);
    expect(svg).toContain('width="46mm" height="46mm"');
    expect(svg).toMatch(/<path fill="#000" d="M4 4h7/);
    const { data, info } = await sharp(Buffer.from(svg)).resize(512, 512, { kernel: 'nearest' }).ensureAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    expect(decoded?.data).toBe(target);
  });
});

describe('the order server requires separate and current approvals', () => {
  const local = 'http://127.0.0.1:4387';
  async function send(change: object, ip: string) {
    const url = new URL('/api/order', local);
    const request = new Request(url, { method: 'POST', headers: { Origin: local, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...qaOrder, ...change }) });
    return submitOrder({ request, url, clientAddress: ip } as APIContext);
  }

  it('rejects missing offer assent with 400 and a stale version with 409 before opening the database', async () => {
    for (const [key, value] of Object.entries(qaPublication)) vi.stubEnv(key, value);
    vi.stubEnv('APP_ORIGIN', local);
    const noOffer = await send({ acceptOffer: false }, '127.0.0.2');
    expect(noOffer.status).toBe(400);
    expect(await noOffer.json()).toMatchObject({ fields: ['acceptOffer'] });
    const old = await send({ legalVersion: '2026-11-30' }, '127.0.0.3');
    expect(old.status).toBe(409);
    expect(await old.json()).toMatchObject({ message: expect.stringContaining('обновились') });
  });

  it('does not take an order at all without approved configuration', async () => {
    for (const [key, value] of Object.entries(qaDraftPublication)) vi.stubEnv(key, value);
    vi.stubEnv('APP_ORIGIN', local);
    const blocked = await send({}, '127.0.0.4');
    expect(blocked.status).toBe(503);
  });
});
