import type { APIRoute } from 'astro';
import { getMenu } from '../../lib/menu-service';
import { orderInput, priceOrder } from '../../lib/order-schema';
import { ordersStore } from '../../lib/orders-store';
import { onOrderCreated } from '../../lib/order-hooks';
import { publicationSettings } from '../../lib/publication';
import { allowMutation, json, rateWindow, readJson, throttled } from '../../lib/order-http';

const limitOrder = rateWindow(5, 600000);

export const POST: APIRoute = async (ctx) => {
  const guard = allowMutation(ctx);
  if (!guard.ok) return guard.response;
  const retry = limitOrder(guard.ip);
  if (retry) return throttled(retry);
  const body = await readJson(ctx.request, 16384);
  if (!body.ok) return body.response;
  const input = orderInput.safeParse(body.value);
  if (!input.success) {
    const fields = [...new Set(input.error.issues.map(({ path }) => String(path[0] || 'form')))];
    return json({ ok: false, fields, message: fields.includes('consent152fz')
      ? 'Подтвердите согласие на обработку данных.'
      : fields.includes('acceptOffer') ? 'Подтвердите принятие условий заказа.'
        : 'Проверьте телефон, способ получения и данные заказа.' }, 400);
  }
  const publication = publicationSettings();
  if (!publication.ready) return json({ ok: false, message: 'Онлайн-оформление пока недоступно.' }, 503);
  if (input.data.legalVersion !== publication.version) return json({
    ok: false, message: 'Условия заказа обновились. Обновите страницу и прочитайте их перед отправкой.',
  }, 409);
  try {
    const priced = priceOrder(input.data, await getMenu());
    if (!priced.ok) {
      if (priced.code === 'unavailable') return json({
        ok: false, unavailable: priced.unavailable, message: 'Часть блюд сейчас недоступна.',
      }, 409);
      if (priced.code === 'minimum') return json({
        ok: false, minimum: priced.minimum, message: 'Для доставки в эту зону не хватает суммы блюд.',
      }, 400);
      return json({ ok: false, message: 'Проверьте размеры и начинки блюд.' }, 400);
    }
    const saved = ordersStore().add(priced.order);
    onOrderCreated(saved);
    const { orderId, total, eta, isPreorder, items, foodSum, pizzaBoxes, boxSum, deliveryFee } = saved;
    return json({ ok: true, orderId, total, eta, isPreorder, items, foodSum, pizzaBoxes, boxSum, deliveryFee });
  } catch {
    return json({ ok: false, message: 'Не удалось подтвердить приём заказа. Уточните у оператора по телефону.' }, 503);
  }
};
