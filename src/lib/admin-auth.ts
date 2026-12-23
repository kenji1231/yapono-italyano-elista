import type { APIContext, AstroCookies } from 'astro';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { json, secureCookie } from './order-http';

const cookieName = 'yi_operator';
const sessionMs = 8 * 60 * 60 * 1000;
const sessions = new Map<string, number>();
const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();
const keyFor = (value: string) => digest(value).toString('hex');

export const passwordMatches = (offered: string, configured: string) =>
  Boolean(configured) && timingSafeEqual(digest(offered), digest(configured));

export function operatorSignedIn(cookies: AstroCookies, time = Date.now()) {
  const token = cookies.get(cookieName)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const key = keyFor(token);
  const end = sessions.get(key);
  if (!end || end <= time) {
    sessions.delete(key);
    return false;
  }
  return true;
}

export function signInOperator({ cookies, url }: Pick<APIContext, 'cookies' | 'url'>, now = Date.now()) {
  const previous = cookies.get(cookieName)?.value;
  if (previous) sessions.delete(keyFor(previous));
  for (const [key, expires] of sessions) if (expires <= now) sessions.delete(key);
  if (sessions.size >= 128) return false;
  const token = randomBytes(32).toString('base64url');
  sessions.set(keyFor(token), now + sessionMs);
  cookies.set(cookieName, token, { httpOnly: true, sameSite: 'strict', secure: secureCookie(url), path: '/', maxAge: sessionMs / 1000 });
  return true;
}

export function signOutOperator({ cookies, url }: Pick<APIContext, 'cookies' | 'url'>) {
  const token = cookies.get(cookieName)?.value;
  if (token) sessions.delete(keyFor(token));
  cookies.delete(cookieName, { path: '/', httpOnly: true, sameSite: 'strict', secure: secureCookie(url) });
}

export const loginRequired = () => json({ ok: false, message: 'Войдите в панель оператора.' }, 401);
