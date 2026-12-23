import type { APIRoute } from 'astro';
import { loginRequired, operatorSignedIn } from '../../../../lib/admin-auth';
import { json } from '../../../../lib/order-http';
import { ordersStore } from '../../../../lib/orders-store';

export const GET: APIRoute = (ctx) => {
  if (!operatorSignedIn(ctx.cookies)) return loginRequired();
  const period = ctx.url.searchParams.get('period') ?? 'today';
  if (period !== 'today' && period !== 'yesterday' && period !== 'all') {
    return json({ ok: false, message: 'Неизвестный период.' }, 400);
  }
  try { return json({ ok: true, ...ordersStore().list(period) }); }
  catch { return json({ ok: false, message: 'Не удалось обновить список заказов.' }, 503); }
};
