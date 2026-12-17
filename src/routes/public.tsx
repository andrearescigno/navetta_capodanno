import { Hono } from 'hono';
import type { Bindings } from '../env';
import { createBooking, getBookingByToken, type Booking } from '../db/bookings';
import { getBoard } from '../db/bookings';
import { cleanName, normalizePhone } from '../lib/normalize';
import { paypalUrl } from '../config';
import { PublicPage } from '../views/PublicPage';

export type BookingView = { token: string; name: string; outTrip: number; retTrip: number; paid: boolean };

export const toView = (b: Booking): BookingView => ({
  token: b.token, name: b.name, outTrip: b.outTrip, retTrip: b.retTrip, paid: b.paid,
});

export const MESSAGES = {
  name: 'Scrivi nome e cognome (da 2 a 60 caratteri).',
  phone: 'Scrivi un numero di telefono valido, ad esempio 338 123 4567.',
  sold_out: 'Posti esauriti.',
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
  const errors: { name?: string; phone?: string } = {};
  if (!name) errors.name = MESSAGES.name;
  if (!phone) errors.phone = MESSAGES.phone;
  if (!name || !phone) return c.json({ errors }, 400);

  const r = await createBooking(c.env.DB, { name, phone });
  if (r.status === 'sold_out' || r.status === 'closed') {
    return c.json({ error: r.status, message: MESSAGES[r.status] }, 409);
  }
  return c.json({ created: r.status === 'created', booking: toView(r.booking) }, r.status === 'created' ? 201 : 200);
});

publicApi.get('/api/bookings/:token', async (c) => {
  const b = await getBookingByToken(c.env.DB, c.req.param('token'));
  if (!b) return c.json({ error: 'not_found' }, 404);
  return c.json(toView(b));
});

const TOKEN_RE = /^[A-Za-z0-9_-]{1,64}$/;

async function renderPage(c: { env: Bindings; html: (h: string) => Response }, token?: string) {
  const board = await getBoard(c.env.DB);
  const page = <PublicPage board={board} paypal={paypalUrl(c.env.PAYPAL_ME_USER)} token={token} />;
  return c.html('<!DOCTYPE html>' + page.toString());
}

publicApi.get('/', (c) => renderPage(c));
publicApi.get('/p/:token', (c) => {
  const t = c.req.param('token');
  return renderPage(c, TOKEN_RE.test(t) ? t : undefined);
});
