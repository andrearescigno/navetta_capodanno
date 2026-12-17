import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { listBookings } from '../src/db/bookings';
import { updateSettings } from '../src/db/settings';

const post = (body: unknown) =>
  SELF.fetch('https://x/api/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });

describe('POST /api/bookings', () => {
  it('creates booking and returns view without phone', async () => {
    const r = await post({ name: 'Marco Rossi', phone: '338 123 4567' });
    expect(r.status).toBe(201);
    const j = await r.json<any>();
    expect(j.created).toBe(true);
    expect(Object.keys(j.booking).sort()).toEqual(['name', 'outTrip', 'paid', 'retTrip', 'token']);
    expect(j.booking).toMatchObject({ name: 'Marco Rossi', outTrip: 1, retTrip: 1, paid: false });
  });

  it('validation errors in Italian', async () => {
    const r = await post({ name: ' ', phone: 'abc' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({
      errors: {
        name: 'Scrivi nome e cognome (da 2 a 60 caratteri).',
        phone: 'Scrivi un numero di telefono valido, ad esempio 338 123 4567.',
      },
    });
  });

  it('rejects malformed bodies', async () => {
    const r = await SELF.fetch('https://x/api/bookings', { method: 'POST', body: 'not json' });
    expect(r.status).toBe(400);
  });

  it('duplicate returns 200 with same token', async () => {
    const a = await (await post({ name: 'Marco Rossi', phone: '3381234567' })).json<any>();
    const r = await post({ name: 'marco rossi', phone: '+39 338 123 4567' });
    expect(r.status).toBe(200);
    const b = await r.json<any>();
    expect(b.created).toBe(false);
    expect(b.booking.token).toBe(a.booking.token);
  });

  it('closed returns 409 with message', async () => {
    await updateSettings(env.DB, { outTrips: 4, retTrips: 4, bookingsOpen: false });
    const r = await post({ name: 'Marco Rossi', phone: '3381234567' });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: 'closed', message: 'Prenotazioni chiuse.' });
  });

  it('sold out returns 409 with message', async () => {
    await updateSettings(env.DB, { outTrips: 1, retTrips: 1, bookingsOpen: true });
    for (let i = 0; i < 6; i++) await post({ name: `P ${i}x`, phone: `33300000${i}0` });
    const r = await post({ name: 'Ultimo Arrivato', phone: '3381234567' });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: 'sold_out', message: 'Posti esauriti.' });
  });

  it('honeypot does not store', async () => {
    const r = await post({ name: 'Bot Bot', phone: '3381234567', website: 'x' });
    expect(r.status).toBe(400);
    expect(await listBookings(env.DB)).toHaveLength(0);
  });

  it('stores HTML-looking names verbatim', async () => {
    const a = await (await post({ name: '<b>Ugo</b>', phone: '3381234567' })).json<any>();
    const r = await SELF.fetch(`https://x/api/bookings/${a.booking.token}`);
    expect((await r.json<any>()).name).toBe('<b>Ugo</b>');
  });
});

describe('GET /api/bookings/:token', () => {
  it('returns the booking view', async () => {
    const a = await (await post({ name: 'Marco Rossi', phone: '3381234567' })).json<any>();
    const r = await SELF.fetch(`https://x/api/bookings/${a.booking.token}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(a.booking);
  });

  it('unknown token is 404', async () => {
    expect((await SELF.fetch('https://x/api/bookings/sconosciuto')).status).toBe(404);
  });
});
