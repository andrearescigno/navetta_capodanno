import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';

// Which bookings belong to this browser. There are no accounts: knowing the token is owning the booking.
const COOKIE = 'prenotazioni';
const MAX_OWN = 20;

export function ownTokens(c: Context): string[] {
  return (getCookie(c, COOKIE) ?? '').split('.').filter((t) => /^[\w-]{22}$/.test(t)).slice(0, MAX_OWN);
}

function save(c: Context, tokens: string[]): void {
  setCookie(c, COOKIE, tokens.slice(0, MAX_OWN).join('.'), {
    path: '/', maxAge: 60 * 24 * 3600, httpOnly: true, secure: true, sameSite: 'Lax',
  });
}

export const rememberBooking = (c: Context, token: string) => save(c, [token, ...ownTokens(c).filter((t) => t !== token)]);
export const forgetBooking = (c: Context, token: string) => save(c, ownTokens(c).filter((t) => t !== token));
