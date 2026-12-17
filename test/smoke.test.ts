import { env, SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';

it('settings row exists with defaults', async () => {
  const s = await env.DB.prepare('SELECT out_trips, ret_trips, bookings_open FROM settings WHERE id = 1').first();
  expect(s).toEqual({ out_trips: 4, ret_trips: 4, bookings_open: 1 });
});

it('GET /health responds ok', async () => {
  const r = await SELF.fetch('https://x/health');
  expect(r.status).toBe(200);
});
