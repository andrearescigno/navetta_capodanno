import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Bindings } from '../env';
import { applyPlan, createBooking, deleteBooking, getBoard, listBookings, moveBooking, setAddress, setPaid, type Direction } from '../db/bookings';
import { getContact, getPartyAddress, getSettings, setContact, setPartyAddress, updateSettings } from '../db/settings';
import { getNotify, setChat, setNotifyOn, startLink } from '../db/notify';
import { DIR_WORD, isKind, MAX_TRIPS } from '../config';
import { cleanAddress, cleanName, normalizePhone } from '../lib/normalize';
import { buildExport, parsePlan } from '../lib/plan';
import { createSession, passwordMatches, verifySession } from '../lib/session';
import { botUsername, findChat, sendMessage } from '../lib/telegram';
import { newToken } from '../lib/token';
import { MESSAGES } from './public';
import { AdminPage } from '../views/AdminPage';
import { LoginPage } from '../views/LoginPage';
import { PlanPreview } from '../views/PlanPreview';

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
    case 'contact': return { text: 'Numero per gli annullamenti non valido. Le impostazioni non sono state salvate.', ok: false };
    case 'party': return { text: "Prima scrivi nelle impostazioni l'indirizzo della festa.", ok: false };
    case 'imported': return { text: 'Giri riorganizzati.', ok: true };
    case 'tg_token': return { text: 'Telegram non accetta il token del bot. Controlla TELEGRAM_BOT_TOKEN su Cloudflare.', ok: false };
    case 'tg_waiting': return { text: 'Non ho ancora trovato il tuo messaggio. Apri il bot, premi Avvia e riprova.', ok: false };
    case 'tg_linked': return { text: 'Telegram collegato.', ok: true };
    case 'tg_sent': return { text: 'Prova inviata.', ok: true };
    case 'tg_failed': return { text: 'Telegram non ha consegnato la prova. Prova a ricollegarlo.', ok: false };
    case 'tg_on': return { text: 'Notifiche accese.', ok: true };
    case 'tg_off': return { text: 'Notifiche spente.', ok: true };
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

async function renderPanel(c: Context<{ Bindings: Bindings }>, message?: { text: string; ok: boolean }, status: 200 | 400 = 200) {
  const [board, bookings, party, notify, contact] = await Promise.all([
    getBoard(c.env.DB), listBookings(c.env.DB), getPartyAddress(c.env.DB), getNotify(c.env.DB), getContact(c.env.DB)]);
  const page = <AdminPage board={board} bookings={bookings} party={party} contact={contact} notify={notify} hasToken={!!c.env.TELEGRAM_BOT_TOKEN} message={message} />;
  return c.html('<!DOCTYPE html>' + page.toString(), status);
}

export const admin = new Hono<{ Bindings: Bindings }>();

// Names, phones and addresses change all the time: the browser must always ask for a fresh page.
admin.use('/admin/*', async (c, next) => {
  await next();
  c.header('cache-control', 'no-store');
});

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
  return renderPanel(c, messageFor(new URL(c.req.url).searchParams));
});

admin.get('/admin/export', async (c) => {
  const ok = await verifySession(getCookie(c, COOKIE), c.env.SESSION_SECRET, Date.now());
  if (!ok) return c.redirect('/admin', 303);
  const [bookings, settings, party] = await Promise.all([listBookings(c.env.DB), getSettings(c.env.DB), getPartyAddress(c.env.DB)]);
  if (!party) return c.redirect(back({ m: 'party' }) + '#settings', 303);
  return c.body(JSON.stringify(buildExport(bookings, settings, party), null, 2), 200, {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': 'attachment; filename="navetta-giri.json"',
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
  if (!inRange(outTrips) || !inRange(retTrips)) return c.redirect(back({ m: 'range' }) + '#settings', 303);
  const party = optionalAddress(body.partyAddress);
  if (party === undefined) return c.redirect(back({ m: 'address' }) + '#settings', 303);
  const rawContact = typeof body.contactPhone === 'string' ? body.contactPhone.trim() : null; // null: field absent
  const contact = rawContact && normalizePhone(rawContact);
  if (rawContact && !contact) return c.redirect(back({ m: 'contact' }) + '#settings', 303);
  const r = await updateSettings(c.env.DB, { outTrips, retTrips, bookingsOpen: body.bookingsOpen === 'on' });
  if (r.ok && typeof body.partyAddress === 'string') await setPartyAddress(c.env.DB, party ?? '');
  if (r.ok && rawContact !== null) await setContact(c.env.DB, contact || '');
  return c.redirect(back(r.ok ? { m: 'saved' } : { m: 'below', n: r.minTrips, d: r.dir }) + '#settings', 303);
});

const toNotify = (m?: string) => back(m ? { m } : {}) + '#notify';

admin.post('/admin/telegram/start', async (c) => {
  const bot = await botUsername(c.env.TELEGRAM_BOT_TOKEN);
  if (!bot) return c.redirect(toNotify('tg_token'), 303);
  await startLink(c.env.DB, newToken(), bot);
  return c.redirect(toNotify(), 303);
});

admin.post('/admin/telegram/check', async (c) => {
  const { code } = await getNotify(c.env.DB);
  const found = code && (await findChat(c.env.TELEGRAM_BOT_TOKEN, code));
  if (!found) return c.redirect(toNotify('tg_waiting'), 303);
  await setChat(c.env.DB, found.chat, found.name);
  await sendMessage(c.env.TELEGRAM_BOT_TOKEN, found.chat, 'Notifiche della navetta collegate.');
  return c.redirect(toNotify('tg_linked'), 303);
});

admin.post('/admin/telegram/test', async (c) => {
  const { chat } = await getNotify(c.env.DB);
  const ok = chat !== null && (await sendMessage(c.env.TELEGRAM_BOT_TOKEN, chat, 'Prova: le notifiche della navetta funzionano.'));
  return c.redirect(toNotify(ok ? 'tg_sent' : 'tg_failed'), 303);
});

admin.post('/admin/telegram/toggle', async (c) => {
  const on = (await c.req.parseBody()).on === '1';
  await setNotifyOn(c.env.DB, on);
  return c.redirect(toNotify(on ? 'tg_on' : 'tg_off'), 303);
});

const MAX_FILE = 200 * 1024;

admin.post('/admin/import', async (c) => {
  const { file } = await c.req.parseBody();
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_FILE) {
    return renderPanel(c, { text: "Scegli il file JSON con la risposta dell'agente (massimo 200 KB).", ok: false }, 400);
  }
  const [raw, bookings, settings] = await Promise.all([file.text(), listBookings(c.env.DB), getSettings(c.env.DB)]);
  const r = parsePlan(raw, bookings, settings);
  if (!r.ok) return renderPanel(c, { text: r.error, ok: false }, 400);
  return c.html('<!DOCTYPE html>' + (<PlanPreview plan={r.plan} raw={raw} bookings={bookings} />).toString());
});

admin.post('/admin/import/apply', async (c) => {
  const { plan: raw } = await c.req.parseBody();
  const [bookings, settings] = await Promise.all([listBookings(c.env.DB), getSettings(c.env.DB)]);
  const r = parsePlan(typeof raw === 'string' ? raw : '', bookings, settings);
  if (!r.ok) return renderPanel(c, { text: r.error, ok: false }, 400);
  if (!(await applyPlan(c.env.DB, r.plan, bookings))) {
    return renderPanel(c, { text: 'Le prenotazioni sono cambiate. Scarica di nuovo il JSON.', ok: false }, 400);
  }
  return c.redirect(back({ m: 'imported' }) + '#out', 303);
});
