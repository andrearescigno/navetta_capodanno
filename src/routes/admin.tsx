import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Bindings } from '../env';
import { createBooking, deleteBooking, getBoard, listBookings, moveBooking, setAddress, setPaid, type Direction } from '../db/bookings';
import { getRoute, getSettings, setRoute, updateSettings } from '../db/settings';
import { DIR_WORD, isKind, MAX_TRIPS } from '../config';
import { cleanAddress, cleanName, normalizePhone } from '../lib/normalize';
import { buildExport } from '../lib/plan';
import { createSession, passwordMatches, verifySession } from '../lib/session';
import { MESSAGES } from './public';
import { AdminPage } from '../views/AdminPage';
import { LoginPage } from '../views/LoginPage';

const COOKIE = 'admin_session';

/** Message codes carried in the redirect query; text is built here, never taken from the URL. */
function messageFor(q: URLSearchParams): { text: string; ok: boolean } | undefined {
  const n = Number(q.get('n'));
  const d = q.get('d') === 'ret' ? 'ret' : 'out';
  switch (q.get('m')) {
    case 'added': return { text: 'Prenotazione aggiunta.', ok: true };
    case 'exists': return { text: 'Questa persona è già prenotata.', ok: false };
    case 'sold_out': return { text: MESSAGES.sold_out, ok: false };
    case 'name': return { text: MESSAGES.name, ok: false };
    case 'phone': return { text: MESSAGES.phone, ok: false };
    case 'kind': return { text: MESSAGES.kind, ok: false };
    case 'address': return { text: MESSAGES.address, ok: false };
    case 'address_saved': return { text: 'Via salvata.', ok: true };
    case 'route': return { text: 'Prima scrivi nelle impostazioni gli indirizzi di partenza e della festa.', ok: false };
    case 'moved': return { text: 'Spostamento fatto.', ok: true };
    case 'full': return { text: `Il giro ${n} di ${DIR_WORD[d]} è pieno.`, ok: false };
    case 'invalid': return { text: 'Giro non valido.', ok: false };
    case 'not_found': return { text: 'Prenotazione non trovata.', ok: false };
    case 'paid': return { text: 'Pagamento aggiornato.', ok: true };
    case 'deleted': return { text: 'Prenotazione eliminata.', ok: true };
    case 'saved': return { text: 'Impostazioni salvate.', ok: true };
    case 'range': return { text: `Il numero di giri va da 1 a ${MAX_TRIPS}.`, ok: false };
    case 'below': return { text: `Ci sono persone nel giro ${n} di ${DIR_WORD[d]}: non puoi scendere sotto ${n} giri.`, ok: false };
    default: return undefined;
  }
}

const back = (params: Record<string, string | number> = {}) => {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return `/admin${q.size ? `?${q}` : ''}`;
};

/** null = left empty, undefined = not valid. */
function optionalAddress(v: unknown): string | null | undefined {
  if (typeof v !== 'string' || v.trim() === '') return null;
  return cleanAddress(v) ?? undefined;
}

export const admin = new Hono<{ Bindings: Bindings }>();

// Every state-changing request: same origin (CSRF) and, except login, a valid session.
admin.post('/admin/*', async (c, next) => {
  const origin = c.req.header('origin');
  if (origin && origin !== new URL(c.req.url).origin) return c.text('Origine non valida', 403);
  if (c.req.path !== '/admin/login') {
    const ok = await verifySession(getCookie(c, COOKIE), c.env.SESSION_SECRET, Date.now());
    if (!ok) return c.text('Accesso richiesto', 401);
  }
  await next();
});

admin.get('/admin', async (c) => {
  const ok = await verifySession(getCookie(c, COOKIE), c.env.SESSION_SECRET, Date.now());
  if (!ok) return c.html('<!DOCTYPE html>' + (<LoginPage />).toString());
  const [board, bookings, route] = await Promise.all([getBoard(c.env.DB), listBookings(c.env.DB), getRoute(c.env.DB)]);
  const message = messageFor(new URL(c.req.url).searchParams);
  return c.html('<!DOCTYPE html>' + (<AdminPage board={board} bookings={bookings} route={route} message={message} />).toString());
});

admin.get('/admin/export', async (c) => {
  const ok = await verifySession(getCookie(c, COOKIE), c.env.SESSION_SECRET, Date.now());
  if (!ok) return c.redirect('/admin', 303);
  const [bookings, settings, route] = await Promise.all([listBookings(c.env.DB), getSettings(c.env.DB), getRoute(c.env.DB)]);
  if (!route.start || !route.party) return c.redirect(back({ m: 'route' }) + '#settings', 303);
  return c.body(JSON.stringify(buildExport(bookings, settings, route), null, 2), 200, {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': 'attachment; filename="navetta-giri.json"',
    'cache-control': 'no-store',
  });
});

admin.post('/admin/login', async (c) => {
  const body = await c.req.parseBody();
  const given = typeof body.password === 'string' ? body.password : '';
  if (!(await passwordMatches(given, c.env.ADMIN_PASSWORD, c.env.SESSION_SECRET))) {
    return c.html('<!DOCTYPE html>' + (<LoginPage error="Password sbagliata." />).toString(), 401);
  }
  setCookie(c, COOKIE, await createSession(c.env.SESSION_SECRET, Date.now()), {
    httpOnly: true, secure: true, sameSite: 'Strict', path: '/admin', maxAge: 30 * 24 * 3600,
  });
  return c.redirect('/admin', 303);
});

admin.post('/admin/logout', (c) => {
  deleteCookie(c, COOKIE, { path: '/admin', secure: true, httpOnly: true, sameSite: 'Strict' });
  return c.redirect('/admin', 303);
});

admin.post('/admin/bookings', async (c) => {
  const body = await c.req.parseBody();
  const name = typeof body.name === 'string' ? cleanName(body.name) : null;
  if (!name) return c.redirect(back({ m: 'name' }), 303);
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const phone = rawPhone === '' ? null : normalizePhone(rawPhone);
  if (rawPhone !== '' && !phone) return c.redirect(back({ m: 'phone' }), 303);
  if (!isKind(body.kind)) return c.redirect(back({ m: 'kind' }), 303);
  const pickup = optionalAddress(body.pickup), dropoff = optionalAddress(body.dropoff);
  if (pickup === undefined || dropoff === undefined) return c.redirect(back({ m: 'address' }), 303);
  const r = await createBooking(c.env.DB, { name, phone, kind: body.kind, ignoreClosed: true, pickup, dropoff });
  const m = r.status === 'created' ? 'added' : r.status === 'existing' ? 'exists' : 'sold_out';
  return c.redirect(back({ m }), 303);
});

const idOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : -1);
const dirOf = (v: unknown): Direction => (v === 'ret' ? 'ret' : 'out');

admin.post('/admin/bookings/:id/paid', async (c) => {
  const body = await c.req.parseBody();
  const id = idOf(c.req.param('id'));
  const ok = await setPaid(c.env.DB, id, body.paid === '1');
  return c.redirect(back({ m: ok ? 'paid' : 'not_found' }) + `#${dirOf(body.dir)}-${id}`, 303);
});

admin.post('/admin/bookings/:id/address', async (c) => {
  const body = await c.req.parseBody();
  const dir = dirOf(body.dir);
  const id = idOf(c.req.param('id'));
  const address = optionalAddress(body.address);
  if (address === undefined) return c.redirect(back({ m: 'address' }) + `#${dir}-${id}`, 303);
  const ok = await setAddress(c.env.DB, id, dir, address);
  return c.redirect(back({ m: ok ? 'address_saved' : 'not_found' }) + `#${dir}-${id}`, 303);
});

admin.post('/admin/bookings/:id/move', async (c) => {
  const body = await c.req.parseBody();
  const dir = dirOf(body.dir);
  const id = idOf(c.req.param('id'));
  const trip = typeof body.trip === 'string' && /^\d+$/.test(body.trip) ? Number(body.trip) : -1;
  const r = await moveBooking(c.env.DB, id, dir, trip);
  return c.redirect(back(r === 'ok' ? { m: 'moved' } : { m: r, n: trip, d: dir }) + `#${dir}-${id}`, 303);
});

admin.post('/admin/bookings/:id/delete', async (c) => {
  const ok = await deleteBooking(c.env.DB, idOf(c.req.param('id')));
  return c.redirect(back({ m: ok ? 'deleted' : 'not_found' }), 303);
});

admin.post('/admin/settings', async (c) => {
  const body = await c.req.parseBody();
  const num = (v: unknown) => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN);
  const outTrips = num(body.outTrips), retTrips = num(body.retTrips);
  const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_TRIPS;
  if (!inRange(outTrips) || !inRange(retTrips)) return c.redirect(back({ m: 'range' }), 303);
  const start = optionalAddress(body.startAddress), party = optionalAddress(body.partyAddress);
  if (start === undefined || party === undefined) return c.redirect(back({ m: 'address' }), 303);
  const r = await updateSettings(c.env.DB, { outTrips, retTrips, bookingsOpen: body.bookingsOpen === 'on' });
  if (r.ok && typeof body.startAddress === 'string' && typeof body.partyAddress === 'string') {
    await setRoute(c.env.DB, { start: start ?? '', party: party ?? '' });
  }
  return c.redirect(back(r.ok ? { m: 'saved' } : { m: 'below', n: r.minTrips, d: r.dir }), 303);
});
