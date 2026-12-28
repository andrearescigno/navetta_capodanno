import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('0002 keeps existing bookings and allows one-way ones', async () => {
  const [init, oneWay, ...later] = env.TEST_MIGRATIONS;
  const run = async (queries: string[]) => { for (const q of queries) await env.DB.prepare(q).run(); };
  await run(['DROP TABLE bookings', 'DROP TABLE settings']);
  await run(init.queries);
  await env.DB.prepare(
    `INSERT INTO bookings (id, token, name, name_key, phone, out_trip, ret_trip, paid, created_at, paid_at)
     VALUES (7, 'tok', 'Marco Rossi', 'marco rossi', '+393381234567', 2, 3, 1, '2026-12-17 10:00:00.000', '2026-12-18 10:00:00.000')`,
  ).run();

  await run(oneWay.queries);

  expect(await env.DB.prepare('SELECT * FROM bookings').first()).toEqual({
    id: 7, token: 'tok', name: 'Marco Rossi', name_key: 'marco rossi', phone: '+393381234567',
    out_trip: 2, ret_trip: 3, paid: 1, created_at: '2026-12-17 10:00:00.000', paid_at: '2026-12-18 10:00:00.000',
  });
  const insert = (token: string, out: number | null, ret: number | null) =>
    env.DB.prepare('INSERT INTO bookings (token, name, name_key, out_trip, ret_trip) VALUES (?1, ?1, ?1, ?2, ?3)')
      .bind(token, out, ret).run();
  await insert('a', 1, null);
  await insert('b', null, 1);
  await expect(insert('c', null, null)).rejects.toThrow(/CHECK/);
  await expect(insert('a', 1, 1)).rejects.toThrow(/UNIQUE/);
  for (const m of later) await run(m.queries); // leave the current schema to the next test
});

it('0003 keeps existing bookings and adds empty address columns', async () => {
  const [init, oneWay, addresses] = env.TEST_MIGRATIONS;
  const run = async (queries: string[]) => { for (const q of queries) await env.DB.prepare(q).run(); };
  await run(['DROP TABLE bookings', 'DROP TABLE settings']);
  await run(init.queries);
  await run(oneWay.queries);
  await env.DB.prepare("INSERT INTO bookings (token, name, name_key, out_trip, ret_trip, paid) VALUES ('tok', 'Marco', 'marco', 2, NULL, 1)").run();
  const before = await env.DB.prepare('SELECT * FROM bookings').first();

  await run(addresses.queries);

  expect(await env.DB.prepare('SELECT * FROM bookings').first())
    .toEqual({ ...before, pickup: null, dropoff: null, out_stop: null, ret_stop: null });
  expect(await env.DB.prepare('SELECT * FROM settings').first())
    .toMatchObject({ out_trips: 4, start_address: '', party_address: '' });
});
