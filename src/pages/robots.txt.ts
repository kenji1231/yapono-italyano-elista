import type { APIRoute } from 'astro';
import { publicationSettings } from '../lib/publication';

export const GET: APIRoute = () => {
  const config = publicationSettings();
  const body = config.ready
    ? 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /data/private/\n\nSitemap: ' + config.origin + '/sitemap.xml\n'
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
};
