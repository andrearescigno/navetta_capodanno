import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeEach } from 'vitest';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Storage is shared between tests in this plugin version: start every test from a clean slate.
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bookings'),
    env.DB.prepare("UPDATE settings SET out_trips = 4, ret_trips = 4, bookings_open = 1, start_address = '', party_address = '' WHERE id = 1"),
  ]);
});
