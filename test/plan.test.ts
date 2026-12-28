import { describe, expect, it } from 'vitest';
import type { Booking } from '../src/db/bookings';
import { buildExport, missingAddresses, parsePlan } from '../src/lib/plan';

const settings = { outTrips: 4, retTrips: 4, bookingsOpen: false };
const party = 'Via Festa 2';
const booking = (b: Partial<Booking>): Booking => ({
  id: 1, token: 't', name: 'Marco Rossi', phone: '+393381234567', outTrip: 1, retTrip: 1, pickup: null, dropoff: null,
  outStop: null, retStop: null, paid: false, createdAt: '2026-12-17 10:00:00.000', paidAt: null, ...b,
});

describe('buildExport', () => {
  it('has the prompt first and everyone\'s data', () => {
    const file = buildExport([booking({ id: 12, retTrip: null, pickup: 'Via Uno 1' })], settings, party);
    expect(Object.keys(file)).toEqual(
      ['prompt', 'festa', 'posti_per_giro', 'max_giri_andata', 'max_giri_ritorno', 'persone']);
    expect(file).toMatchObject({ festa: 'Via Festa 2', posti_per_giro: 6, max_giri_andata: 4, max_giri_ritorno: 4 });
    expect(file.persone[0]).toEqual({
      id: 12, nome: 'Marco Rossi', telefono: '+393381234567', biglietto: 'solo andata',
      via_carico: 'Via Uno 1', via_scarico: null, giro_andata: 1, giro_ritorno: null,
    });
    expect(file.prompt).toContain('ogni giro parte dalla festa e torna alla festa');
    expect(file.prompt).not.toMatch(/partenza/);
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

describe('parsePlan', () => {
  const people = [booking({ id: 1, name: 'Uno' }), booking({ id: 2, name: 'Due' }), booking({ id: 3, name: 'Tre', retTrip: null })];
  const trip = (giro: unknown, ...ids: unknown[]) => ({ giro, fermate: ids.map((id) => ({ id })) });
  const good = { andata: [trip(1, 2, 1), trip(2, 3)], ritorno: [trip(1, 1, 2)], note: ['ok'] };
  const parse = (v: unknown, list = people) => parsePlan(typeof v === 'string' ? v : JSON.stringify(v), list, settings);
  const plan = {
    out: [{ id: 2, trip: 1, stop: 1 }, { id: 1, trip: 1, stop: 2 }, { id: 3, trip: 2, stop: 1 }],
    ret: [{ id: 1, trip: 1, stop: 1 }, { id: 2, trip: 1, stop: 2 }],
    notes: ['ok'],
  };

  it('reads trips and stop order', () => expect(parse(good)).toEqual({ ok: true, plan }));

  it('forgives a code fence, text around it and numbers written as text', () => {
    expect(parse('Ecco:\n```json\n' + JSON.stringify(good) + '\n```\nCiao')).toEqual({ ok: true, plan });
    expect(parse({ ...good, andata: [trip('1', '2', '1'), trip('2', '3')] })).toEqual({ ok: true, plan });
  });

  it('keeps only the notes that are text', () => {
    expect(parse({ ...good, note: undefined })).toMatchObject({ ok: true, plan: { notes: [] } });
    expect(parse({ ...good, note: ['a', 3, null] })).toMatchObject({ ok: true, plan: { notes: ['a'] } });
  });

  it('checks the name when given: ids are reused after a deletion', () => {
    const named = (nome: string) => ({ ...good, ritorno: [{ giro: 1, fermate: [{ id: 1, nome }, { id: 2 }] }] });
    expect(parse(named(' uno '))).toEqual({ ok: true, plan });
    expect(parse(named('Altro'))).toEqual({ ok: false, error: 'Nella risposta l\'id 1 è di Altro, ma ora è di Uno. Scarica di nuovo il JSON.' });
  });

  const format = 'Il file non è nel formato previsto. Chiedi all\'agente di restituire solo il JSON richiesto.';
  const seven = Array.from({ length: 7 }, (_, i) => booking({ id: i + 1, name: `P${i + 1}`, retTrip: null }));
  it.each<[string, unknown, string, Booking[]?]>([
    ['not JSON', 'ciao', format],
    ['broken JSON', '{"andata": [', format],
    ['no ritorno', { andata: good.andata }, format],
    ['odd shapes', { andata: [null], ritorno: [] }, format],
    ['odd stops', { andata: [{ giro: 1, fermate: [null] }], ritorno: [] }, format],
    ['the exported file', buildExport(people, settings, party), 'Questo è il file scaricato dal sito, non la risposta dell\'agente.'],
    ['someone missing', { ...good, ritorno: [trip(1, 1)] }, 'Manca Due (ritorno). Se hai cambiato le prenotazioni, scarica di nuovo il JSON.'],
    ['unknown id', { ...good, ritorno: [trip(1, 1, 2, 99)] }, 'La persona con id 99 non è tra i prenotati. Se hai cambiato le prenotazioni, scarica di nuovo il JSON.'],
    ['someone twice', { ...good, andata: [trip(1, 2, 1), trip(2, 3, '1')] }, 'Uno compare più volte all\'andata.'],
    ['someone twice on the way back', { ...good, ritorno: [trip(1, 1, 2, 1)] }, 'Uno compare più volte al ritorno.'],
    ['direction not booked', { ...good, ritorno: [trip(1, 1, 2, 3)] }, 'Tre non ha prenotato il ritorno.'],
    ['seven in a trip', { andata: [trip(1, 1, 2, 3, 4, 5, 6, 7)], ritorno: [] }, 'Il giro 1 di andata ha 7 persone: il massimo è 6.', seven],
    ['trip 5 of 4', { ...good, andata: [trip(1, 2, 1), trip(5, 3)] }, 'Il giro 5 di andata non esiste: puoi usare i giri da 1 a 4.'],
    ['trip 0', { ...good, andata: [trip(1, 2, 1), trip(0, 3)] }, 'Il giro 0 di andata non esiste: puoi usare i giri da 1 a 4.'],
    ['trip 1.5', { ...good, andata: [trip(1, 2, 1), trip(1.5, 3)] }, 'Il giro 1.5 di andata non esiste: puoi usare i giri da 1 a 4.'],
    ['same trip twice', { ...good, andata: [trip(1, 2, 1), trip(1, 3)] }, 'Il giro 1 di andata compare più volte.'],
  ])('refuses %s', (_, value, error, list) => expect(parse(value, list)).toEqual({ ok: false, error }));
});
