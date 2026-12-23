import type { APIContext } from 'astro';
import { isIP } from 'node:net';

export function json(data: object, status = 200, extra?: Record<string, string>) {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra,
  } });
}

export function sameOrigin(ctx: Pick<APIContext, 'request' | 'url'>) {
  const configured = process.env.APP_ORIGIN;
  try {
    const expected = new URL(configured || ctx.url.origin);
    return ['https:', 'http:'].includes(expected.protocol) && ctx.request.headers.get('origin') === expected.origin;
  } catch {
    return false;
  }
}

export function secureCookie(url: URL) {
  // Plain HTTP cookies are allowed only for a direct, local development origin.
  return Boolean(process.env.APP_ORIGIN?.startsWith('https:')) || url.protocol === 'https:'
    || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

export function clientKey(ctx: Pick<APIContext, 'request' | 'clientAddress'>) {
  // Astro Node uses X-Forwarded-For for clientAddress. Only a configured, sanitizing proxy can provide it.
  if (process.env.TRUSTED_PROXY !== '1' &&
    (ctx.request.headers.has('x-forwarded-for') || ctx.request.headers.has('forwarded'))) return null;
  try { return isIP(ctx.clientAddress) ? ctx.clientAddress : null; } catch { return null; }
}

export function allowMutation(ctx: Pick<APIContext, 'request' | 'url' | 'clientAddress'>) {
  if (!sameOrigin(ctx)) return { ok: false, response: json({ ok: false, message: 'Запрос не с этого сайта.' }, 403) } as const;
  const ip = clientKey(ctx);
  return ip ? { ok: true, ip } as const
    : { ok: false, response: json({ ok: false, message: 'Не удалось определить источник запроса.' }, 400) } as const;
}

export async function readJson(request: Request, limit: number) {
  const bad = (status: number, message: string) => ({ ok: false, response: json({ ok: false, message }, status) } as const);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return bad(415, 'Ожидается JSON.');
  }
  if (!request.body) return bad(400, 'Пустой запрос.');
  if (Number(request.headers.get('content-length')) > limit) return bad(413, 'Слишком большой запрос.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (true) {
      const entry = await reader.read();
      if (entry.done) break;
      size += entry.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return bad(413, 'Слишком большой запрос.');
      }
      text += decoder.decode(entry.value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    return { ok: true, value } as const;
  } catch {
    return bad(400, 'Не удалось прочитать запрос.');
  } finally {
    reader.releaseLock();
  }
}

export function rateWindow(max: number, durationMs: number) {
  const entries = new Map<string, { count: number; until: number }>();
  return (key: string, now = Date.now()) => {
    let entry = entries.get(key);
    if (!entry || entry.until <= now) {
      if (entries.size >= 4096) {
        for (const [ip, period] of entries) if (period.until <= now) entries.delete(ip);
        if (entries.size >= 4096 && !entries.has(key)) return Math.ceil(durationMs / 1000);
      }
      entry = { count: 0, until: now + durationMs };
      entries.set(key, entry);
    }
    if (entry.count >= max) return Math.ceil((entry.until - now) / 1000);
    entry.count += 1;
    return 0;
  };
}

export const throttled = (retry: number) => json({ ok: false, message: 'Слишком много попыток. Попробуйте чуть позже.' }, 429, { 'Retry-After': String(retry) });
