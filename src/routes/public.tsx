import { Hono, type Context } from 'hono';
import type { Bindings } from '../env';
import { createBooking, getBoard, getBookingByToken, listTrip, type Booking, type Direction } from '../db/bookings';
import { getContact, getSettings } from '../db/settings';
import { cleanAddress, cleanName, normalizePhone } from '../lib/normalize';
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
  phone: 'Il numero deve avere 10 cifre, ad esempio 338 123 4567. Se è estero, scrivi anche il prefisso con il +.',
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
  if (r.status === 'created') c.executionCtx.waitUntil(notifyOrganiser(c.env, r.booking));
  return c.json({ created: r.status === 'created', booking: toView(r.booking) }, r.status === 'created' ? 201 : 200);
});

publicApi.get('/', async (c) => {
  const [board, contact] = await Promise.all([getBoard(c.env.DB), getContact(c.env.DB)]);
  return c.html('<!DOCTYPE html>' + (<PublicPage board={board} contact={contact} />).toString());
});

async function renderTrip(c: Context<{ Bindings: Bindings }>, dir: Direction, n: number, own?: Booking) {
  const [people, contact] = await Promise.all([listTrip(c.env.DB, dir, n), getContact(c.env.DB)]);
  const page = <TripPage dir={dir} n={n} people={people} paypal={paypalBase(c.env.PAYPAL_ME_USER)} own={own} contact={contact} />;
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
  return b.outTrip !== null ? renderTrip(c, 'out', b.outTrip, b) : renderTrip(c, 'ret', b.retTrip!, b);
});
