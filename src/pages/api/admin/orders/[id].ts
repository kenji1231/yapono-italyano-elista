import type { APIRoute } from 'astro';
import { z } from 'zod';
import { loginRequired, operatorSignedIn } from '../../../../lib/admin-auth';
import { allowMutation, json, readJson } from '../../../../lib/order-http';
import { ordersStore, orderStatuses, parseOrderNumber } from '../../../../lib/orders-store';

const change = z.object({ status: z.enum(orderStatuses) }).strict();

export const PATCH: APIRoute = async (ctx) => {
  if (!operatorSignedIn(ctx.cookies)) return loginRequired();
  const guard = allowMutation(ctx);
  if (!guard.ok) return guard.response;
  const id = parseOrderNumber(ctx.params.id ?? '');
  if (!id) return json({ ok: false, message: 'Заказ не найден.' }, 404);
  const body = await readJson(ctx.request, 2048);
  if (!body.ok) return body.response;
  const input = change.safeParse(body.value);
  if (!input.success) return json({ ok: false, message: 'Неизвестный статус.' }, 400);
  try {
    const updated = ordersStore().move(id, input.data.status);
    if (updated.result === 'missing') return json({ ok: false, message: 'Заказ не найден.' }, 404);
    if (updated.result === 'conflict') return json({ ok: false, message: 'Заказ уже изменился или переход недоступен. Обновите список.' }, 409);
    return json({ ok: true, status: updated.order.status });
  } catch {
    return json({ ok: false, message: 'Не удалось сохранить статус.' }, 503);
  }
};
