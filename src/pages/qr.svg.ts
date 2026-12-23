import type { APIRoute } from 'astro';
import { boxQrUrl, publicationSettings } from '../lib/publication';
import { makePrintQr } from '../lib/print-qr';

export const GET: APIRoute = () => {
  const target = boxQrUrl(publicationSettings());
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' };
  if (!target) return new Response('QR не доступен: публичный адрес сайта не утверждён.', {
    status: 503, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
  });
  return new Response(makePrintQr(target), {
    headers: { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'none'; object-src 'none'" },
  });
};
