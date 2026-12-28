import { describe, expect, it } from 'vitest';
import type { Booking } from '../src/db/bookings';
import { buildExport, missingAddresses } from '../src/lib/plan';

const settings = { outTrips: 4, retTrips: 4, bookingsOpen: false };
const route = { start: 'Via Casa 1', party: 'Via Festa 2' };
const booking = (b: Partial<Booking>): Booking => ({
  id: 1, token: 't', name: 'Marco Rossi', phone: '+393381234567', outTrip: 1, retTrip: 1, pickup: null, dropoff: null,
  outStop: null, retStop: null, paid: false, createdAt: '2026-12-17 10:00:00.000', paidAt: null, ...b,
});

describe('buildExport', () => {
  it('has the prompt first and everyone\'s data', () => {
    const file = buildExport([booking({ id: 12, retTrip: null, pickup: 'Via Uno 1' })], settings, route);
    expect(Object.keys(file)).toEqual(
      ['prompt', 'partenza', 'festa', 'posti_per_giro', 'max_giri_andata', 'max_giri_ritorno', 'persone']);
    expect(file).toMatchObject({ partenza: 'Via Casa 1', festa: 'Via Festa 2', posti_per_giro: 6, max_giri_andata: 4, max_giri_ritorno: 4 });
    expect(file.persone[0]).toEqual({
      id: 12, nome: 'Marco Rossi', telefono: '+393381234567', biglietto: 'solo andata',
      via_carico: 'Via Uno 1', via_scarico: null, giro_andata: 1, giro_ritorno: null,
    });
    expect(file.prompt).toContain('Google Maps');
    expect(file.prompt).toContain('"fermate"');
  });
});

it('missingAddresses looks only at the booked directions', () => {
  expect(missingAddresses([
    booking({ name: 'A', retTrip: null }), booking({ name: 'B', pickup: 'Via Uno 1' }),
    booking({ name: 'C', pickup: 'Via Uno 1', dropoff: 'Via Due 2' }), booking({ name: 'D' }),
  ])).toEqual([{ name: 'A', dirs: ['out'] }, { name: 'B', dirs: ['ret'] }, { name: 'D', dirs: ['out', 'ret'] }]);
});
