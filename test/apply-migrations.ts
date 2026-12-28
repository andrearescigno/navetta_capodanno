import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeEach } from 'vitest';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Storage is shared between tests in this plugin version: start every test from a clean slate.
beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bookings'),
    env.DB.prepare("UPDATE settings SET out_trips = 4, ret_trips = 4, bookings_open = 1, start_address = '', party_address = '', telegram_chat = NULL, telegram_name = NULL, telegram_code = NULL, telegram_bot = NULL, telegram_on = 1, contact_phone = '' WHERE id = 1"),
  ]);
});
