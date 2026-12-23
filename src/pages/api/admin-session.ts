import type { APIRoute } from 'astro';
import { z } from 'zod';
import { loginRequired, operatorSignedIn, passwordMatches, signInOperator, signOutOperator } from '../../lib/admin-auth';
import { allowMutation, json, rateWindow, readJson, throttled } from '../../lib/order-http';

const loginInput = z.object({ password: z.string().min(1).max(256) }).strict();
const failLogin = rateWindow(5, 900000);

export const POST: APIRoute = async (ctx) => {
  const guard = allowMutation(ctx);
  if (!guard.ok) return guard.response;
  const configured = process.env.ADMIN_PASSWORD;
  if (!configured) return json({ ok: false, message: 'Вход ещё не настроен.' }, 503);
  const retry = failLogin(guard.ip);
  if (retry) return throttled(retry);
  const body = await readJson(ctx.request, 2048);
  if (!body.ok) return body.response;
  const input = loginInput.safeParse(body.value);
  if (!input.success || !passwordMatches(input.data.password, configured)) {
    return json({ ok: false, message: 'Пароль не подходит.' }, 401);
  }
  if (!signInOperator(ctx)) return json({ ok: false, message: 'Слишком много активных входов.' }, 503);
  return json({ ok: true });
};

export const DELETE: APIRoute = (ctx) => {
  if (!operatorSignedIn(ctx.cookies)) return loginRequired();
  const guard = allowMutation(ctx);
  if (!guard.ok) return guard.response;
  signOutOperator(ctx);
  return json({ ok: true });
};
