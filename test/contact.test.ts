import { SELF, env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { createBooking, listBookings } from '../src/db/bookings';
import { getContact, setContact, updateSettings } from '../src/db/settings';
import { createSession } from '../src/lib/session';

const ORIGIN = 'https://x';
const get = (path: string) => SELF.fetch(ORIGIN + path, { redirect: 'manual' });
const html = async (path: string) => (await get(path)).text();
const LINK = '<a href="https://wa.me/393331234567"';
const save = async (fields: Record<string, string>) => SELF.fetch(`${ORIGIN}/admin/settings`, {
  method: 'POST', redirect: 'manual', body: new URLSearchParams({ outTrips: '4', retTrips: '4', bookingsOpen: 'on', ...fields }),
  headers: { origin: ORIGIN, cookie: `admin_session=${await createSession('test-secret', Date.now())}` },
});
async function book() {
  const r = await createBooking(env.DB, { name: 'Anna Prova', phone: '+393380000000', kind: 'both' });
  if (r.status !== 'created') throw new Error(r.status);
  return r.booking;
}

it('home, trips and personal page say whom to write to for cancelling', async () => {
  const b = await book();
  await setContact(env.DB, '+393331234567');
  for (const p of ['/', '/giro/andata/1', `/p/${b.token}`]) {
    const page = await html(p);
    expect(page).toContain('I giri di andata iniziano dopo la mezzanotte, quelli di ritorno a fine festa.');
    expect(page).toContain('Una volta prenotato, il posto è tuo. A prenotazioni chiuse può cambiare solo l&#39;ordine dei giri.');
    expect(page).toContain('Devi annullare o hai esigenze particolari?');
    expect(page).toContain(LINK);
    expect(page).toContain('+39 333 123 4567');
    expect(page).not.toContain('Annulla prenotazione');
    expect(page).not.toContain('Copia il tuo link');
  }
  await updateSettings(env.DB, { outTrips: 4, retTrips: 4, bookingsOpen: false });
  expect(await html('/')).toContain(LINK);
});

it('says nothing until the number is set', async () => {
  expect(await html('/')).not.toContain('Devi annullare');
});

it('the site itself no longer cancels nor sets cookies', async () => {
  const b = await book();
  const r = await SELF.fetch(`${ORIGIN}/p/${b.token}/annulla`, { method: 'POST', headers: { origin: ORIGIN } });
  expect(r.status).toBe(404);
  expect(await listBookings(env.DB)).toHaveLength(1);
  expect((await get(`/p/${b.token}`)).headers.get('set-cookie')).toBeNull();
});

it('settings save, keep, refuse and clear the number', async () => {
  await save({ contactPhone: '333 123 4567' });
  expect(await getContact(env.DB)).toBe('+393331234567');
  await save({});
  expect(await getContact(env.DB)).toBe('+393331234567');
  const bad = await save({ contactPhone: '12', outTrips: '6' });
  expect(bad.headers.get('location')).toBe('/admin?m=contact#settings');
  expect(await getContact(env.DB)).toBe('+393331234567');
  await save({ contactPhone: ' ' });
  expect(await getContact(env.DB)).toBe('');
});
