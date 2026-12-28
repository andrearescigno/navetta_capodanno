import { Hono, type Context } from 'hono';
import type { Bindings } from '../env';
import { cancelBooking, createBooking, getBoard, getBookingByToken, getBookingsByTokens, listTrip, type Booking, type Direction } from '../db/bookings';
import { getSettings } from '../db/settings';
import { cleanAddress, cleanName, normalizePhone } from '../lib/normalize';
import { forgetBooking, ownTokens, rememberBooking } from '../lib/own';
import { notifyOrganiser } from '../lib/telegram';
import { DIR_WORD, isKind, kindOf, paypalBase, PRICES, type Kind } from '../config';
import { PublicPage } from '../views/PublicPage';
import { TripPage } from '../views/TripPage';

export type BookingView = {
  token: string; name: string; kind: Kind; price: number;
  outTrip: number | null; retTrip: number | null; paid: boolean;
};

export const toView = (b: Booking): BookingView => ({
  token: b.token, name: b.name, kind: kindOf(b), price: PRICES[kindOf(b)], outTrip: b.outTrip, retTrip: b.retTrip, paid: b.paid,
});

export const MESSAGES = {
  name: 'Scrivi nome e cognome (da 2 a 60 caratteri).',
  phone: 'Scrivi un numero di telefono valido, ad esempio 338 123 4567.',
  kind: 'Scegli andata, ritorno o entrambi.',
  address: 'Scrivi via, numero civico e comune (da 5 a 120 caratteri).',
  sold_out: 'Posti esauriti per questo biglietto.',
  closed: 'Prenotazioni chiuse.',
} as const;

export const publicApi = new Hono<{ Bindings: Bindings }>();

publicApi.post('/api/bookings', async (c) => {
  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ errors: {} }, 400);
  }
  if (typeof body !== 'object' || body === null) return c.json({ errors: {} }, 400);
  if (typeof body.website === 'string' && body.website !== '') return c.json({ errors: {} }, 400);

  const name = typeof body.name === 'string' ? cleanName(body.name) : null;
  const phone = typeof body.phone === 'string' ? normalizePhone(body.phone) : null;
  const kind = isKind(body.kind) ? body.kind : null;
  const pickup = typeof body.pickup === 'string' ? cleanAddress(body.pickup) : null;
  const dropoff = typeof body.dropoff === 'string' ? cleanAddress(body.dropoff) : null;
  const errors: { name?: string; phone?: string; kind?: string; pickup?: string; dropoff?: string } = {};
  if (!name) errors.name = MESSAGES.name;
  if (!phone) errors.phone = MESSAGES.phone;
  if (!kind) errors.kind = MESSAGES.kind;
  if (kind && kind !== 'ret' && !pickup) errors.pickup = MESSAGES.address;
  if (kind && kind !== 'out' && !dropoff) errors.dropoff = MESSAGES.address;
  if (!name || !phone || !kind || errors.pickup || errors.dropoff) return c.json({ errors }, 400);

  const r = await createBooking(c.env.DB, { name, phone, kind, pickup, dropoff });
  if (!('booking' in r)) {
    return c.json({ error: r.status, message: MESSAGES[r.status] }, 409);
  }
  if (r.status === 'created') c.executionCtx.waitUntil(notifyOrganiser(c.env, 'Nuova prenotazione', r.booking));
  if (kindOf(r.booking) === kind) rememberBooking(c, r.booking.token);
  return c.json({ created: r.status === 'created', booking: toView(r.booking) }, r.status === 'created' ? 201 : 200);
});

// Text is built here, never taken from the URL.
const NOTICES: Record<string, string> = {
  annullata: 'Prenotazione annullata. Il posto è di nuovo libero.',
  assente: "Questa prenotazione non c'è più.",
};

publicApi.get('/', async (c) => {
  const [board, own] = await Promise.all([getBoard(c.env.DB), getBookingsByTokens(c.env.DB, ownTokens(c))]);
  c.header('cache-control', 'private, no-cache');
  return c.html('<!DOCTYPE html>' + (<PublicPage board={board} own={own} notice={NOTICES[c.req.query('m') ?? '']} />).toString());
});

async function renderTrip(c: Context<{ Bindings: Bindings }>, dir: Direction, n: number, own?: Booking) {
  const [people, settings] = await Promise.all([listTrip(c.env.DB, dir, n), getSettings(c.env.DB)]);
  const page = <TripPage dir={dir} n={n} people={people} paypal={paypalBase(c.env.PAYPAL_ME_USER)} own={own} bookingsOpen={settings.bookingsOpen} />;
  return c.html('<!DOCTYPE html>' + page.toString());
}

publicApi.get('/giro/:direction/:n', async (c) => {
  const { direction, n: raw } = c.req.param();
  const dir: Direction | null = direction === DIR_WORD.out ? 'out' : direction === DIR_WORD.ret ? 'ret' : null;
  const n = /^\d{1,2}$/.test(raw) ? Number(raw) : 0;
  if (!dir || n < 1) return c.redirect('/');
  const s = await getSettings(c.env.DB);
  if (n > (dir === 'out' ? s.outTrips : s.retTrips)) return c.redirect('/');
  return renderTrip(c, dir, n);
});

/** Personal link: opens the trip the booking is in now, with the own seat marked. */
publicApi.get('/p/:token', async (c) => {
  const b = await getBookingByToken(c.env.DB, c.req.param('token'));
  if (!b) return c.redirect('/');
  rememberBooking(c, b.token);
  c.header('cache-control', 'private, no-cache');
  return b.outTrip !== null ? renderTrip(c, 'out', b.outTrip, b) : renderTrip(c, 'ret', b.retTrip!, b);
});

/** Whoever has the token owns the booking. POST only: a link preview must not cancel anything. */
publicApi.post('/p/:token/annulla', async (c) => {
  const origin = c.req.header('origin');
  if (origin && origin !== new URL(c.req.url).origin) return c.text('Origine non valida', 403);
  const token = c.req.param('token');
  const r = await cancelBooking(c.env.DB, token);
  if (r === 'refused') return c.redirect(`/p/${encodeURIComponent(token)}`, 303); // the page says why
  forgetBooking(c, token);
  if (r !== 'not_found') c.executionCtx.waitUntil(notifyOrganiser(c.env, 'Prenotazione annullata', r));
  return c.redirect(`/?m=${r === 'not_found' ? 'assente' : 'annullata'}#booking`, 303);
});
