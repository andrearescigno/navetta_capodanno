import { CAPACITY, DIR_WORD, KIND_LABEL, kindOf } from '../config';
import type { Booking, Direction } from '../db/bookings';
import type { Route, Settings } from '../db/settings';
import { nameKey } from './normalize';
import { PROMPT } from './prompt';

/** People with no address for a direction they booked. */
export function missingAddresses(bookings: Booking[]): { name: string; dirs: Direction[] }[] {
  return bookings
    .map((b) => {
      const dirs: Direction[] = [];
      if (b.outTrip !== null && !b.pickup) dirs.push('out');
      if (b.retTrip !== null && !b.dropoff) dirs.push('ret');
      return { name: b.name, dirs };
    })
    .filter((m) => m.dirs.length > 0);
}

export function buildExport(bookings: Booking[], settings: Settings, route: Route) {
  return {
    prompt: PROMPT,
    partenza: route.start,
    festa: route.party,
    posti_per_giro: CAPACITY,
    max_giri_andata: settings.outTrips,
    max_giri_ritorno: settings.retTrips,
    persone: bookings.map((b) => ({
      id: b.id, nome: b.name, telefono: b.phone, biglietto: KIND_LABEL[kindOf(b)].toLowerCase(),
      via_carico: b.pickup, via_scarico: b.dropoff, giro_andata: b.outTrip, giro_ritorno: b.retTrip,
    })),
  };
}

export type Stop = { id: number; trip: number; stop: number };
export type Plan = { out: Stop[]; ret: Stop[]; notes: string[] };

const BAD_FORMAT = 'Il file non è nel formato previsto. Chiedi all\'agente di restituire solo il JSON richiesto.';
const STALE = 'Se hai cambiato le prenotazioni, scarica di nuovo il JSON.';
const AT: Record<Direction, string> = { out: 'all\'andata', ret: 'al ritorno' };
const THE: Record<Direction, string> = { out: 'l\'andata', ret: 'il ritorno' };

class PlanError extends Error {}
const fail = (message: string): never => { throw new PlanError(message); };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Agents sometimes write numbers as text. */
const toNumber = (v: unknown): number =>
  typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : fail(BAD_FORMAT);

function readJson(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return fail(BAD_FORMAT);
  }
  return isObject(value) ? value : fail(BAD_FORMAT);
}

function readDirection(dir: Direction, value: unknown, bookings: Booking[], maxTrips: number): Stop[] {
  if (!Array.isArray(value)) return fail(BAD_FORMAT);
  const word = DIR_WORD[dir];
  const people = new Map(bookings.map((b) => [b.id, b]));
  const trips = new Set<number>();
  const placed = new Set<number>();
  const stops: Stop[] = [];
  for (const entry of value) {
    if (!isObject(entry) || !Array.isArray(entry.fermate)) return fail(BAD_FORMAT);
    const trip = toNumber(entry.giro);
    if (!Number.isInteger(trip) || trip < 1 || trip > maxTrips) {
      fail(`Il giro ${trip} di ${word} non esiste: puoi usare i giri da 1 a ${maxTrips}.`);
    }
    if (trips.has(trip)) fail(`Il giro ${trip} di ${word} compare più volte.`);
    trips.add(trip);
    entry.fermate.forEach((item: unknown, i: number) => {
      const id = toNumber(isObject(item) ? item.id : undefined);
      const person = people.get(id) ?? fail(`La persona con id ${id} non è tra i prenotati. ${STALE}`);
      // The id of a deleted booking can be given to the next one: the name tells them apart.
      if (isObject(item) && typeof item.nome === 'string' && nameKey(item.nome.normalize()) !== nameKey(person.name.normalize())) {
        fail(`Nella risposta l'id ${id} è di ${item.nome}, ma ora è di ${person.name}. Scarica di nuovo il JSON.`);
      }
      if ((dir === 'out' ? person.outTrip : person.retTrip) === null) fail(`${person.name} non ha prenotato ${THE[dir]}.`);
      if (placed.has(id)) fail(`${person.name} compare più volte ${AT[dir]}.`);
      placed.add(id);
      stops.push({ id, trip, stop: i + 1 });
    });
    if (entry.fermate.length > CAPACITY) {
      fail(`Il giro ${trip} di ${word} ha ${entry.fermate.length} persone: il massimo è ${CAPACITY}.`);
    }
  }
  for (const b of bookings) {
    if ((dir === 'out' ? b.outTrip : b.retTrip) !== null && !placed.has(b.id)) fail(`Manca ${b.name} (${word}). ${STALE}`);
  }
  return stops;
}

/** Checks the agent's answer against the current bookings: everyone exactly once, no trip over capacity. */
export function parsePlan(
  text: string, bookings: Booking[], settings: Settings,
): { ok: true; plan: Plan } | { ok: false; error: string } {
  try {
    const json = readJson(text);
    if ('persone' in json) fail('Questo è il file scaricato dal sito, non la risposta dell\'agente.');
    if (!Array.isArray(json.andata) || !Array.isArray(json.ritorno)) fail(BAD_FORMAT);
    return {
      ok: true,
      plan: {
        out: readDirection('out', json.andata, bookings, settings.outTrips),
        ret: readDirection('ret', json.ritorno, bookings, settings.retTrips),
        notes: Array.isArray(json.note) ? json.note.filter((n): n is string => typeof n === 'string') : [],
      },
    };
  } catch (e) {
    if (e instanceof PlanError) return { ok: false, error: e.message };
    throw e;
  }
}
