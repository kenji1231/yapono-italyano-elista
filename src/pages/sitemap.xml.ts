import type { APIRoute } from 'astro';
import { escapeMarkup, publicationSettings, sitemapUrls } from '../lib/publication';

export const GET: APIRoute = () => {
  const config = publicationSettings();
  const links = sitemapUrls(config).map((href) => `  <url><loc>${escapeMarkup(href)}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${links}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
};
