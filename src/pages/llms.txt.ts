import type { APIRoute } from 'astro';
import { publicationSettings } from '../lib/publication';

export const GET: APIRoute = () => {
  const config = publicationSettings();
  const body = config.ready ? [
    '# Японо-Итальяно',
    '',
    '> Кафе и доставка в Элисте. Основной зал: 9-й микрорайон, д. 29Б, стр. 9.',
    '',
    '## Страницы',
    '- [Меню с текущими ценами](' + config.origin + '/#menu-workbench)',
    '- [Зоны доставки и самовывоз](' + config.origin + '/#delivery-zones)',
    '- [Условия заказа](' + config.origin + '/offer)',
    '- [Политика обработки данных](' + config.origin + '/privacy)',
    '',
    'Доставка: 09:30–02:00 по Элисте. Телефон оператора: +7 (906) 176-13-73.',
    '',
  ].join('\n') : '# Японо-Итальяно\n\nЧерновик; публичная версия сайта не настроена.\n';
  return new Response(body, { headers: {
    'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
  } });
};
