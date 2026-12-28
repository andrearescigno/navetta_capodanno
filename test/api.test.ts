import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { listBookings } from '../src/db/bookings';
import { MESSAGES } from '../src/routes/public';
import { updateSettings } from '../src/db/settings';

const post = (body: Record<string, unknown>) =>
  SELF.fetch('https://x/api/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'both', pickup: 'Via Uno 1', dropoff: 'Via Due 2', ...body }),
  });

describe('POST /api/bookings', () => {
  it('creates booking and returns view without phone', async () => {
    const r = await post({ name: 'Marco Rossi', phone: '338 123 4567' });
    expect(r.status).toBe(201);
    const j = await r.json<any>();
    expect(j.created).toBe(true);
    expect(Object.keys(j.booking).sort()).toEqual(['kind', 'name', 'outTrip', 'paid', 'price', 'retTrip', 'token']);
    expect(j.booking).toMatchObject({ name: 'Marco Rossi', outTrip: 1, retTrip: 1, paid: false, kind: 'both', price: 20 });
  });

  it('books one way at its own price', async () => {
    const a = await (await post({ name: 'Solo Andata', phone: '3381234567', kind: 'out' })).json<any>();
    const b = await (await post({ name: 'Solo Ritorno', phone: '3381234567', kind: 'ret' })).json<any>();
    expect(a.booking).toMatchObject({ kind: 'out', price: 10, outTrip: 1, retTrip: null });
    expect(b.booking).toMatchObject({ kind: 'ret', price: 15, outTrip: null, retTrip: 1 });
  });

  it('asks for the ticket kind when missing or unknown', async () => {
    for (const kind of [undefined, 'toString', 3]) {
      const r = await post({ name: 'Marco Rossi', phone: '3381234567', kind });
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ errors: { kind: 'Scegli andata, ritorno o entrambi.' } });
    }
    expect(await listBookings(env.DB)).toHaveLength(0);
  });

  it('requires only the addresses the ticket covers', async () => {
    expect((await post({ name: 'A Uno', phone: '3381234567', kind: 'out', dropoff: '' })).status).toBe(201);
    expect((await post({ name: 'B Due', phone: '3381234567', kind: 'ret', pickup: '' })).status).toBe(201);
    expect(await listBookings(env.DB)).toMatchObject([
      { name: 'B Due', pickup: null, dropoff: 'Via Due 2' }, { name: 'A Uno', pickup: 'Via Uno 1', dropoff: null },
    ]);
    const r = await post({ name: 'C Tre', phone: '3381234567', kind: 'both', pickup: '', dropoff: 'Via' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ errors: { pickup: MESSAGES.address, dropoff: MESSAGES.address } });
  });

  it('validation errors in Italian', async () => {
    const r = await post({ name: ' ', phone: 'abc' });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({
      errors: {
        name: 'Scrivi nome e cognome (da 2 a 60 caratteri).',
        phone: 'Il numero deve avere 10 cifre, ad esempio 338 123 4567. Se è estero, scrivi anche il prefisso con il +.',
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
    expect(await r.json()).toEqual({ error: 'sold_out', message: 'Posti esauriti per questo biglietto.' });
  });

  it('honeypot does not store', async () => {
    const r = await post({ name: 'Bot Bot', phone: '3381234567', website: 'x' });
    expect(r.status).toBe(400);
    expect(await listBookings(env.DB)).toHaveLength(0);
  });

  it('stores HTML-looking names verbatim', async () => {
    await post({ name: '<b>Ugo</b>', phone: '3381234567' });
    expect((await listBookings(env.DB))[0].name).toBe('<b>Ugo</b>');
  });
});
