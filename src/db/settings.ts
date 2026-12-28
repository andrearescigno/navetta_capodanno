import type { Direction } from './bookings';

export type Settings = { outTrips: number; retTrips: number; bookingsOpen: boolean };

export async function getSettings(db: D1Database): Promise<Settings> {
  const r = await db
    .prepare('SELECT out_trips, ret_trips, bookings_open FROM settings WHERE id = 1')
    .first<{ out_trips: number; ret_trips: number; bookings_open: number }>();
  if (!r) throw new Error('settings row missing');
  return { outTrips: r.out_trips, retTrips: r.ret_trips, bookingsOpen: r.bookings_open === 1 };
}

/** Refuses to drop below the highest occupied trip in either direction. */
export async function updateSettings(
  db: D1Database,
  s: Settings,
): Promise<{ ok: true } | { ok: false; dir: Direction; minTrips: number }> {
  const max = await db
    .prepare('SELECT COALESCE(MAX(out_trip), 0) AS o, COALESCE(MAX(ret_trip), 0) AS r FROM bookings')
    .first<{ o: number; r: number }>();
  if (max && s.outTrips < max.o) return { ok: false, dir: 'out', minTrips: max.o };
  if (max && s.retTrips < max.r) return { ok: false, dir: 'ret', minTrips: max.r };
  await db
    .prepare('UPDATE settings SET out_trips = ?1, ret_trips = ?2, bookings_open = ?3 WHERE id = 1')
    .bind(s.outTrips, s.retTrips, s.bookingsOpen ? 1 : 0)
    .run();
  return { ok: true };
}

/** Every ride starts and ends here; '' = not set yet. (The start_address column is unused.) */
export async function getPartyAddress(db: D1Database): Promise<string> {
  return (await db.prepare('SELECT party_address FROM settings WHERE id = 1').first<string>('party_address')) ?? '';
}

/** The organiser's number as +<digits>, public on purpose; '' = not set, nothing is shown. */
export async function getContact(db: D1Database): Promise<string> {
  return (await db.prepare('SELECT contact_phone FROM settings WHERE id = 1').first<string>('contact_phone')) ?? '';
}

export async function setContact(db: D1Database, phone: string): Promise<void> {
  await db.prepare('UPDATE settings SET contact_phone = ?1 WHERE id = 1').bind(phone).run();
}

export async function setPartyAddress(db: D1Database, address: string): Promise<void> {
  await db.prepare('UPDATE settings SET party_address = ?1 WHERE id = 1').bind(address).run();
}
