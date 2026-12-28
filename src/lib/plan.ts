import { CAPACITY, KIND_LABEL, kindOf } from '../config';
import type { Booking, Direction } from '../db/bookings';
import type { Route, Settings } from '../db/settings';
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
