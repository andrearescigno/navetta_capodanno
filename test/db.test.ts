import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  applyPlan, createBooking, deleteBooking, getBoard, getBookingByToken, listBookings, moveBooking, setAddress, setPaid,
} from '../src/db/bookings';
import { getRoute, getSettings, setRoute, updateSettings } from '../src/db/settings';

const db = () => env.DB;
let seq = 0;
const person = () => {
  seq++;
  return { name: `Persona ${seq}`, phone: `+39333000${String(seq).padStart(4, '0')}` };
};
async function book(n: number) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await createBooking(db(), person()));
  return out;
}
const created = (r: Awaited<ReturnType<typeof createBooking>>) => {
  if (r.status !== 'created' && r.status !== 'existing') throw new Error(`unexpected ${r.status}`);
  return r.booking;
};

describe('createBooking', () => {
  it('assigns lowest free trip in each direction', async () => {
    const r = await book(7);
    for (const x of r.slice(0, 6)) expect(created(x)).toMatchObject({ outTrip: 1, retTrip: 1 });
    expect(created(r[6])).toMatchObject({ outTrip: 2, retTrip: 2 });
  });

  it('never exceeds capacity under concurrency', async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => createBooking(db(), person())));
    expect(results.filter((r) => r.status === 'created')).toHaveLength(24);
    expect(results.filter((r) => r.status === 'sold_out')).toHaveLength(6);
    const board = await getBoard(db());
    expect(board.out).toEqual([6, 6, 6, 6]);
    expect(board.ret).toEqual([6, 6, 6, 6]);
  });

  it('same phone different name is allowed, same name+phone returns existing', async () => {
    const a = await createBooking(db(), { name: 'Marco Rossi', phone: '+393381234567' });
    const b = await createBooking(db(), { name: 'Giulia Bianchi', phone: '+393381234567' });
    const c = await createBooking(db(), { name: 'marco  rossi', phone: '+393381234567' });
    expect(a.status).toBe('created');
    expect(b.status).toBe('created');
    expect(c.status).toBe('existing');
    expect(created(c).token).toBe(created(a).token);
  });

  it('double tap creates one booking', async () => {
    const input = { name: 'Ugo Tocco', phone: '+393470000001' };
    const [x, y] = await Promise.all([createBooking(db(), input), createBooking(db(), input)]);
    expect([x.status, y.status].sort()).toEqual(['created', 'existing']);
    expect(created(x).token).toBe(created(y).token);
    expect(await listBookings(db())).toHaveLength(1);
  });

  it('refuses when closed unless ignoreClosed', async () => {
    await updateSettings(db(), { outTrips: 4, retTrips: 4, bookingsOpen: false });
    expect((await createBooking(db(), person())).status).toBe('closed');
    expect((await createBooking(db(), { ...person(), ignoreClosed: true })).status).toBe('created');
  });

  it('allows admin bookings without phone, deduplicated by name', async () => {
    const a = await createBooking(db(), { name: 'Nonna Pina', phone: null, ignoreClosed: true });
    const b = await createBooking(db(), { name: 'nonna pina', phone: null, ignoreClosed: true });
    expect(a.status).toBe('created');
    expect(b.status).toBe('existing');
    expect(created(a).phone).toBeNull();
  });

  it('deleted seat is reused by next booking', async () => {
    const r = await book(7);
    expect(await deleteBooking(db(), created(r[2]).id)).toBe(true);
    expect(created(await createBooking(db(), person()))).toMatchObject({ outTrip: 1, retTrip: 1 });
  });

  it('getBookingByToken returns booking or null', async () => {
    const [r] = await book(1);
    expect(await getBookingByToken(db(), created(r).token)).toMatchObject({ name: created(r).name, paid: false });
    expect(await getBookingByToken(db(), 'nope')).toBeNull();
  });
});

describe('one-way bookings', () => {
  it('take a seat only in their direction', async () => {
    const out = created(await createBooking(db(), { ...person(), kind: 'out' }));
    const ret = created(await createBooking(db(), { ...person(), kind: 'ret' }));
    expect(out).toMatchObject({ outTrip: 1, retTrip: null });
    expect(ret).toMatchObject({ outTrip: null, retTrip: 1 });
    const board = await getBoard(db());
    expect(board.out).toEqual([1, 0, 0, 0]);
    expect(board.ret).toEqual([1, 0, 0, 0]);
  });

  it('are still accepted when only the other direction is full', async () => {
    await updateSettings(db(), { outTrips: 1, retTrips: 1, bookingsOpen: true });
    for (let i = 0; i < 6; i++) await createBooking(db(), { ...person(), kind: 'out' });
    expect((await createBooking(db(), { ...person(), kind: 'out' })).status).toBe('sold_out');
    expect((await createBooking(db(), { ...person(), kind: 'both' })).status).toBe('sold_out');
    expect(created(await createBooking(db(), { ...person(), kind: 'ret' }))).toMatchObject({ outTrip: null, retTrip: 1 });
  });

  it('never exceed capacity when mixed and concurrent', async () => {
    await updateSettings(db(), { outTrips: 1, retTrips: 1, bookingsOpen: true });
    const kinds = ['out', 'ret', 'both'] as const;
    await Promise.all(Array.from({ length: 30 }, (_, i) => createBooking(db(), { ...person(), kind: kinds[i % 3] })));
    const board = await getBoard(db());
    expect(board.out).toEqual([6]);
    expect(board.ret).toEqual([6]);
  });

  it('cannot be moved in the direction they do not have', async () => {
    const b = created(await createBooking(db(), { ...person(), kind: 'out' }));
    expect(await moveBooking(db(), b.id, 'ret', 2)).toBe('invalid');
    expect(await moveBooking(db(), b.id, 'out', 2)).toBe('ok');
    expect(await getBookingByToken(db(), b.token)).toMatchObject({ outTrip: 2, retTrip: null });
  });
});

describe('moveBooking', () => {
  it('moves into a trip with a free seat', async () => {
    const [r] = await book(1);
    expect(await moveBooking(db(), created(r).id, 'out', 3)).toBe('ok');
    expect(await getBookingByToken(db(), created(r).token)).toMatchObject({ outTrip: 3, retTrip: 1 });
  });

  it('refuses full, unconfigured and missing, leaving data unchanged', async () => {
    const r = await book(7);
    const last = created(r[6]);
    expect(await moveBooking(db(), last.id, 'ret', 1)).toBe('full');
    expect(await moveBooking(db(), last.id, 'ret', 9)).toBe('invalid');
    expect(await moveBooking(db(), last.id, 'ret', 0)).toBe('invalid');
    expect(await moveBooking(db(), 99999, 'ret', 2)).toBe('not_found');
    expect(await getBookingByToken(db(), last.token)).toMatchObject({ outTrip: 2, retTrip: 2 });
  });
});

describe('settings', () => {
  it('updateSettings refuses going below an occupied trip', async () => {
    const [r] = await book(1);
    await moveBooking(db(), created(r).id, 'out', 3);
    expect(await updateSettings(db(), { outTrips: 2, retTrips: 4, bookingsOpen: true }))
      .toEqual({ ok: false, dir: 'out', minTrips: 3 });
    expect((await getSettings(db())).outTrips).toBe(4);
    expect(await updateSettings(db(), { outTrips: 3, retTrips: 1, bookingsOpen: true })).toEqual({ ok: true });
    expect(await getSettings(db())).toEqual({ outTrips: 3, retTrips: 1, bookingsOpen: true });
  });

  it('getBoard sizes arrays by configured trips', async () => {
    await book(7);
    await updateSettings(db(), { outTrips: 3, retTrips: 2, bookingsOpen: true });
    const b = await getBoard(db());
    expect(b.out).toEqual([6, 1, 0]);
    expect(b.ret).toEqual([6, 1]);
  });
});

describe('setPaid', () => {
  it('toggles paid and paid_at', async () => {
    const [r] = await book(1);
    const id = created(r).id;
    expect(await setPaid(db(), id, true)).toBe(true);
    const paid = (await listBookings(db()))[0];
    expect(paid.paid).toBe(true);
    expect(paid.paidAt).not.toBeNull();
    await setPaid(db(), id, false);
    expect((await listBookings(db()))[0]).toMatchObject({ paid: false, paidAt: null });
    expect(await setPaid(db(), 99999, true)).toBe(false);
  });
});

describe('addresses', () => {
  it('stores only the addresses the ticket covers', async () => {
    const b = created(await createBooking(db(), { ...person(), kind: 'out', pickup: 'Via Uno 1', dropoff: 'Via Due 2' }));
    expect(b).toMatchObject({ pickup: 'Via Uno 1', dropoff: null, outStop: null, retStop: null });
    const r = created(await createBooking(db(), { ...person(), kind: 'ret', pickup: 'Via Uno 1', dropoff: 'Via Due 2' }));
    expect(r).toMatchObject({ pickup: null, dropoff: 'Via Due 2' });
  });

  it('setAddress edits one direction and refuses the one not booked', async () => {
    const b = created(await createBooking(db(), { ...person(), kind: 'out', pickup: 'Via Uno 1' }));
    expect(await setAddress(db(), b.id, 'out', 'Via Tre 3')).toBe(true);
    expect((await getBookingByToken(db(), b.token))!.pickup).toBe('Via Tre 3');
    expect(await setAddress(db(), b.id, 'ret', 'Via Tre 3')).toBe(false);
    expect(await setAddress(db(), 99999, 'out', 'Via Tre 3')).toBe(false);
    expect(await setAddress(db(), b.id, 'out', null)).toBe(true);
    expect((await getBookingByToken(db(), b.token))!.pickup).toBeNull();
  });

  it('stores the start and party addresses', async () => {
    expect(await getRoute(db())).toEqual({ start: '', party: '' });
    await setRoute(db(), { start: 'Via Casa 1', party: 'Via Festa 2' });
    expect(await getRoute(db())).toEqual({ start: 'Via Casa 1', party: 'Via Festa 2' });
  });

  it('moving someone by hand clears the stop of that direction only', async () => {
    const [r] = await book(1);
    await db().prepare('UPDATE bookings SET out_stop = 1, ret_stop = 4').run();
    await moveBooking(db(), created(r).id, 'out', 2);
    expect(await getBookingByToken(db(), created(r).token)).toMatchObject({ outTrip: 2, outStop: null, retStop: 4 });
  });
});

describe('applyPlan', () => {
  const swap = (list: Awaited<ReturnType<typeof listBookings>>) => {
    const next = { 1: 0, 2: 0 } as Record<number, number>;
    return {
      out: list.map((b) => { const trip = 3 - b.outTrip!; return { id: b.id, trip, stop: ++next[trip] }; }),
      ret: list.filter((b) => b.retTrip !== null).map((b, i) => ({ id: b.id, trip: b.retTrip!, stop: i + 1 })),
      notes: [],
    };
  };

  it('swaps two full trips and touches nothing else', async () => {
    await book(12);
    await setPaid(db(), (await listBookings(db()))[0].id, true);
    const before = await listBookings(db());
    const plan = swap(before);
    expect(await applyPlan(db(), plan, before)).toBe(true);
    const byId = (l: typeof before) => [...l].sort((a, b) => a.id - b.id);
    expect(byId(await listBookings(db()))).toEqual(byId(before.map((b) => ({
      ...b,
      outTrip: 3 - b.outTrip!, outStop: plan.out.find((s) => s.id === b.id)!.stop,
      retStop: plan.ret.find((s) => s.id === b.id)!.stop,
    }))));
  });

  it('changes nothing if a booking was added or deleted meanwhile', async () => {
    await book(12);
    const seen = await listBookings(db());
    await book(1);
    const added = await listBookings(db());
    expect(await applyPlan(db(), swap(seen), seen)).toBe(false);
    expect(await listBookings(db())).toEqual(added);
    await deleteBooking(db(), seen[0].id);
    const deleted = await listBookings(db());
    expect(await applyPlan(db(), swap(added.filter((b) => b.outTrip! < 3)), added)).toBe(false);
    expect(await listBookings(db())).toEqual(deleted);
  });

  it('keeps one-way tickets one-way', async () => {
    const b = created(await createBooking(db(), { ...person(), kind: 'out' }));
    expect(await applyPlan(db(), { out: [{ id: b.id, trip: 3, stop: 1 }], ret: [], notes: [] }, [b])).toBe(true);
    expect((await listBookings(db()))[0]).toMatchObject({ outTrip: 3, outStop: 1, retTrip: null, retStop: null });
  });
});
