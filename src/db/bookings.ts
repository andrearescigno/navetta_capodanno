import { CAPACITY, MAX_TRIPS, type Kind } from '../config';
import type { Plan } from '../lib/plan';
import { nameKey } from '../lib/normalize';
import { newToken } from '../lib/token';
import { getSettings, type Settings } from './settings';

export type Direction = 'out' | 'ret';
export type Booking = {
  id: number; token: string; name: string; phone: string | null;
  /** null = the ticket does not cover that direction */
  outTrip: number | null; retTrip: number | null;
  /** private: shown to the admin only */
  pickup: string | null; dropoff: string | null;
  /** position along the route, null = not planned yet */
  outStop: number | null; retStop: number | null;
  paid: boolean; createdAt: string; paidAt: string | null;
};
export type Board = { settings: Settings; out: number[]; ret: number[] };
export type CreateResult =
  | { status: 'created' | 'existing'; booking: Booking }
  | { status: 'sold_out' | 'closed' };

type Row = {
  id: number; token: string; name: string; phone: string | null; out_trip: number | null; ret_trip: number | null;
  pickup: string | null; dropoff: string | null; out_stop: number | null; ret_stop: number | null;
  paid: number; created_at: string; paid_at: string | null;
};
const COLS = 'id, token, name, phone, out_trip, ret_trip, pickup, dropoff, out_stop, ret_stop, paid, created_at, paid_at';
const toBooking = (r: Row): Booking => ({
  id: r.id, token: r.token, name: r.name, phone: r.phone, outTrip: r.out_trip, retTrip: r.ret_trip,
  pickup: r.pickup, dropoff: r.dropoff, outStop: r.out_stop, retStop: r.ret_stop,
  paid: r.paid === 1, createdAt: r.created_at, paidAt: r.paid_at,
});

async function findDuplicate(db: D1Database, key: string, phone: string | null): Promise<Booking | null> {
  const r = phone === null
    ? await db.prepare(`SELECT ${COLS} FROM bookings WHERE name_key = ?1 AND phone IS NULL`).bind(key).first<Row>()
    : await db.prepare(`SELECT ${COLS} FROM bookings WHERE name_key = ?1 AND phone = ?2`).bind(key, phone).first<Row>();
  return r ? toBooking(r) : null;
}

// Single statement: computes the lowest trip with a free seat in each wanted direction and inserts
// atomically (D1 serialises writes), so no trip can ever exceed CAPACITY.
const INSERT_SQL = `
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${MAX_TRIPS}),
s AS (SELECT out_trips, ret_trips, bookings_open FROM settings WHERE id = 1),
o AS (SELECT MIN(n) AS n FROM seq, s WHERE n <= s.out_trips
        AND (SELECT COUNT(*) FROM bookings WHERE out_trip = seq.n) < ${CAPACITY}),
r AS (SELECT MIN(n) AS n FROM seq, s WHERE n <= s.ret_trips
        AND (SELECT COUNT(*) FROM bookings WHERE ret_trip = seq.n) < ${CAPACITY})
INSERT INTO bookings (token, name, name_key, phone, out_trip, ret_trip, pickup, dropoff)
SELECT ?1, ?2, ?3, ?4, CASE WHEN ?6 = 1 THEN o.n END, CASE WHEN ?7 = 1 THEN r.n END,
  CASE WHEN ?6 = 1 THEN ?8 END, CASE WHEN ?7 = 1 THEN ?9 END FROM o, r, s
WHERE (?6 = 0 OR o.n IS NOT NULL) AND (?7 = 0 OR r.n IS NOT NULL) AND (s.bookings_open = 1 OR ?5 = 1)`;

/** `name` and addresses must already be cleaned, `phone` normalised (or null, admin only). */
export async function createBooking(
  db: D1Database,
  input: { name: string; phone: string | null; kind?: Kind; ignoreClosed?: boolean; pickup?: string | null; dropoff?: string | null },
): Promise<CreateResult> {
  const key = nameKey(input.name);
  const kind = input.kind ?? 'both';
  const dup = await findDuplicate(db, key, input.phone);
  if (dup) return { status: 'existing', booking: dup };

  const token = newToken();
  try {
    const res = await db.prepare(INSERT_SQL)
      .bind(token, input.name, key, input.phone, input.ignoreClosed ? 1 : 0, kind === 'ret' ? 0 : 1, kind === 'out' ? 0 : 1,
        input.pickup ?? null, input.dropoff ?? null)
      .run();
    if (res.meta.changes === 0) {
      const s = await getSettings(db);
      return { status: !s.bookingsOpen && !input.ignoreClosed ? 'closed' : 'sold_out' };
    }
  } catch (e) {
    if (String(e).includes('UNIQUE')) {
      const again = await findDuplicate(db, key, input.phone);
      if (again) return { status: 'existing', booking: again };
    }
    throw e;
  }
  const booking = await getBookingByToken(db, token);
  if (!booking) throw new Error('booking vanished after insert');
  return { status: 'created', booking };
}

export async function getBookingByToken(db: D1Database, token: string): Promise<Booking | null> {
  const r = await db.prepare(`SELECT ${COLS} FROM bookings WHERE token = ?1`).bind(token).first<Row>();
  return r ? toBooking(r) : null;
}

/** The bookings with these tokens, skipping the ones that no longer exist. */
export async function getBookingsByTokens(db: D1Database, tokens: string[]): Promise<Booking[]> {
  if (tokens.length === 0) return [];
  const { results } = await db.prepare(
    `SELECT ${COLS} FROM bookings WHERE token IN (SELECT value FROM json_each(?1)) ORDER BY created_at, id`,
  ).bind(JSON.stringify(tokens)).all<Row>();
  return results.map(toBooking);
}

/** Cancelled by the passenger. The conditions are in the statement: a payment marked meanwhile is never lost. */
export async function cancelBooking(db: D1Database, token: string): Promise<Booking | 'refused' | 'not_found'> {
  const gone = await db.prepare(
    `DELETE FROM bookings WHERE token = ?1 AND paid = 0 AND (SELECT bookings_open FROM settings WHERE id = 1) = 1 RETURNING ${COLS}`,
  ).bind(token).first<Row>();
  if (gone) return toBooking(gone);
  return (await getBookingByToken(db, token)) ? 'refused' : 'not_found';
}

export async function listBookings(db: D1Database): Promise<Booking[]> {
  const { results } = await db.prepare(`SELECT ${COLS} FROM bookings ORDER BY out_trip, created_at, id`).all<Row>();
  return results.map(toBooking);
}

/** People on one trip, in booking order. */
export async function listTrip(db: D1Database, dir: Direction, n: number): Promise<Booking[]> {
  const col = dir === 'out' ? 'out_trip' : 'ret_trip';
  const { results } = await db.prepare(`SELECT ${COLS} FROM bookings WHERE ${col} = ?1 ORDER BY created_at, id`).bind(n).all<Row>();
  return results.map(toBooking);
}

export async function getBoard(db: D1Database): Promise<Board> {
  const settings = await getSettings(db);
  const out = new Array<number>(settings.outTrips).fill(0);
  const ret = new Array<number>(settings.retTrips).fill(0);
  const { results } = await db.prepare(
    `SELECT 'out' AS d, out_trip AS n, COUNT(*) AS c FROM bookings WHERE out_trip IS NOT NULL GROUP BY out_trip
     UNION ALL SELECT 'ret', ret_trip, COUNT(*) FROM bookings WHERE ret_trip IS NOT NULL GROUP BY ret_trip`,
  ).all<{ d: Direction; n: number; c: number }>();
  for (const { d, n, c } of results) {
    const arr = d === 'out' ? out : ret;
    if (n >= 1 && n <= arr.length) arr[n - 1] = c;
  }
  return { settings, out, ret };
}

export async function setPaid(db: D1Database, id: number, paid: boolean): Promise<boolean> {
  const res = await db.prepare(
    `UPDATE bookings SET paid = ?2, paid_at = CASE WHEN ?2 = 1 THEN strftime('%Y-%m-%d %H:%M:%f', 'now') END WHERE id = ?1`,
  ).bind(id, paid ? 1 : 0).run();
  return res.meta.changes > 0;
}

export async function moveBooking(
  db: D1Database, id: number, dir: Direction, toTrip: number,
): Promise<'ok' | 'full' | 'invalid' | 'not_found'> {
  const col = dir === 'out' ? 'out_trip' : 'ret_trip';
  const stop = dir === 'out' ? 'out_stop' : 'ret_stop';
  const limit = dir === 'out' ? 'out_trips' : 'ret_trips';
  const res = await db.prepare(
    `UPDATE bookings SET ${col} = ?2, ${stop} = NULL WHERE id = ?1 AND ${col} IS NOT NULL AND ?2 >= 1
       AND ?2 <= (SELECT ${limit} FROM settings WHERE id = 1)
       AND (SELECT COUNT(*) FROM bookings WHERE ${col} = ?2) < ${CAPACITY}`,
  ).bind(id, toTrip).run();
  if (res.meta.changes > 0) return 'ok';
  const row = await db.prepare(`SELECT ${col} AS trip FROM bookings WHERE id = ?1`).bind(id).first<{ trip: number | null }>();
  if (!row) return 'not_found';
  if (row.trip === null) return 'invalid'; // one-way ticket in the other direction
  const s = await getSettings(db);
  const max = dir === 'out' ? s.outTrips : s.retTrips;
  if (!Number.isInteger(toTrip) || toTrip < 1 || toTrip > max) return 'invalid';
  return 'full';
}

const signature = (list: Booking[]) => [...list].sort((a, b) => a.id - b.id)
  .map((b) => `${b.id}:${b.outTrip === null ? 0 : 1}:${b.retTrip === null ? 0 : 1}`).join(',');

/**
 * Rewrites every trip from a plan already checked against `seen`. One statement, so it is all or nothing;
 * false, with nothing changed, when bookings were added or deleted after `seen` was read.
 */
export async function applyPlan(db: D1Database, plan: Plan, seen: Booking[]): Promise<boolean> {
  const out = new Map(plan.out.map((s) => [s.id, s]));
  const ret = new Map(plan.ret.map((s) => [s.id, s]));
  const rows = seen.map(({ id }) => ({
    id, out: out.get(id)?.trip ?? null, outStop: out.get(id)?.stop ?? null,
    ret: ret.get(id)?.trip ?? null, retStop: ret.get(id)?.stop ?? null,
  }));
  const res = await db.prepare(
    `UPDATE bookings SET (out_trip, out_stop, ret_trip, ret_stop) = (
       SELECT value ->> 'out', value ->> 'outStop', value ->> 'ret', value ->> 'retStop'
       FROM json_each(?1) WHERE value ->> 'id' = bookings.id)
     WHERE (SELECT group_concat(k) FROM (
       SELECT id || ':' || (out_trip IS NOT NULL) || ':' || (ret_trip IS NOT NULL) AS k FROM bookings ORDER BY id)) = ?2`,
  ).bind(JSON.stringify(rows), signature(seen)).run();
  return res.meta.changes > 0;
}

/** False when the person does not exist or has no ticket for that direction. */
export async function setAddress(db: D1Database, id: number, dir: Direction, address: string | null): Promise<boolean> {
  const [col, trip] = dir === 'out' ? ['pickup', 'out_trip'] : ['dropoff', 'ret_trip'];
  const res = await db.prepare(`UPDATE bookings SET ${col} = ?2 WHERE id = ?1 AND ${trip} IS NOT NULL`).bind(id, address).run();
  return res.meta.changes > 0;
}

export async function deleteBooking(db: D1Database, id: number): Promise<boolean> {
  const res = await db.prepare('DELETE FROM bookings WHERE id = ?1').bind(id).run();
  return res.meta.changes > 0;
}
