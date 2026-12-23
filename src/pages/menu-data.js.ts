import type { APIRoute } from 'astro';
import { toLegacyMenu } from '../lib/legacy-menu';
import { getMenu } from '../lib/menu-service';

export const GET: APIRoute = async () => {
  const payload = JSON.stringify(toLegacyMenu(await getMenu()));
  return new Response('window.YAPONO_DATA = ' + payload + ';\n', {
    headers: {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
};
