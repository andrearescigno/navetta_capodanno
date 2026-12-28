import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Kind } from '../src/config';
import { createBooking, listBookings, setPaid } from '../src/db/bookings';
import { updateSettings } from '../src/db/settings';

const ORIGIN = 'https://x';
const get = (path: string, cookie = '') => SELF.fetch(ORIGIN + path, { redirect: 'manual', headers: { cookie } });
const html = async (path: string, cookie = '') => (await get(path, cookie)).text();
const cancel = (token: string, headers: Record<string, string> = {}) =>
  SELF.fetch(`${ORIGIN}/p/${token}/annulla`, { method: 'POST', redirect: 'manual', headers: { origin: ORIGIN, ...headers } });
const post = (body: Record<string, unknown>, cookie = '') => SELF.fetch(`${ORIGIN}/api/bookings`, {
  method: 'POST', headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify({ kind: 'both', pickup: 'Via Uno 1', dropoff: 'Via Due 2', ...body }),
});
const jar = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0];
let n = 0;
async function book(name: string, kind: Kind = 'both') {
  const r = await createBooking(env.DB, { name, phone: `+39333111${String(n++).padStart(4, '0')}`, kind });
  if (r.status !== 'created') throw new Error(r.status);
  return r.booking;
}
const close = () => updateSettings(env.DB, { outTrips: 4, retTrips: 4, bookingsOpen: false });
const names = async () => (await listBookings(env.DB)).map((b) => b.name).sort();
const BUTTON = 'Annulla prenotazione';

describe('the phone remembers its bookings', () => {
  it('booking sets a private cookie that lists every booking made there', async () => {
    const a = await post({ name: 'Anna Prova', phone: '3331110001' });
    const set = a.headers.get('set-cookie')!;
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=5184000']) expect(set).toContain(part);
    const b = await post({ name: 'Bruno Prova', phone: '3331110002' }, jar(a));
    const home = await html('/', jar(b));
    expect(home).toContain('Le tue prenotazioni');
    expect(home).toContain('Anna Prova');
    expect(home).toContain('Bruno Prova');
    expect(home).toContain(`href="/p/${(await b.json<any>()).booking.token}"`);
  });

  it('shows nothing to a phone without bookings or with made-up codes', async () => {
    await book('Anna Prova');
    for (const cookie of ['', 'prenotazioni=boh', `prenotazioni=${'a'.repeat(22)}`, "prenotazioni=' OR 1=1"]) {
      const home = await html('/', cookie);
      expect(home).not.toContain('href="/p/');
      expect(home).not.toContain('Anna Prova');
    }
  });

  it('opening the personal link remembers it, an unknown one does not', async () => {
    const a = await book('Anna Prova');
    expect(jar(await get(`/p/${a.token}`))).toBe(`prenotazioni=${a.token}`);
    expect((await get('/p/sconosciuto')).headers.get('set-cookie')).toBeNull();
  });

  it('same person with another ticket is not handed the booking', async () => {
    await post({ name: 'Anna Prova', phone: '3331110001' });
    expect((await post({ name: 'Anna Prova', phone: '3331110001', kind: 'out' })).headers.get('set-cookie')).toBeNull();
    expect(jar(await post({ name: 'Anna Prova', phone: '3331110001' }))).toMatch(/^prenotazioni=.{22}$/);
  });

  it('keeps the list when bookings are closed', async () => {
    const a = await book('Anna Prova');
    await close();
    expect(await html('/', `prenotazioni=${a.token}`)).toContain('La tua prenotazione');
  });

  it('pages with own bookings are never cached', async () => {
    const a = await book('Anna Prova');
    for (const p of ['/', `/p/${a.token}`]) expect((await get(p)).headers.get('cache-control')).toBe('private, no-cache');
  });
});

describe('cancelling', () => {
  it('removes that booking only, frees the seat and forgets it', async () => {
    const a = await book('Anna Prova'); const b = await book('Bruno Prova');
    expect(await html(`/p/${a.token}`)).toContain(BUTTON);
    const r = await cancel(a.token, { cookie: `prenotazioni=${a.token}.${b.token}` });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/?m=annullata#booking');
    expect(jar(r)).toBe(`prenotazioni=${b.token}`);
    expect(await names()).toEqual(['Bruno Prova']);
    expect(await html('/?m=annullata', jar(r))).toContain('Prenotazione annullata.');
  });

  it('a second tap says it is already gone', async () => {
    const a = await book('Anna Prova'); await book('Bruno Prova');
    await cancel(a.token);
    const r = await cancel(a.token);
    expect(r.headers.get('location')).toBe('/?m=assente#booking');
    expect(await names()).toEqual(['Bruno Prova']);
  });

  it('whoever paid must ask the organiser', async () => {
    const a = await book('Anna Prova');
    await setPaid(env.DB, a.id, true);
    const page = await html(`/p/${a.token}`);
    expect(page).not.toContain(BUTTON);
    expect(page).toContain('Hai già pagato: per annullare scrivi all&#39;organizzatore.');
    expect((await cancel(a.token)).headers.get('location')).toBe(`/p/${a.token}`);
    expect(await names()).toEqual(['Anna Prova']);
  });

  it('with bookings closed one must ask the organiser', async () => {
    const a = await book('Anna Prova');
    await close();
    const page = await html(`/p/${a.token}`);
    expect(page).not.toContain(BUTTON);
    expect(page).toContain('Le prenotazioni sono chiuse: per annullare scrivi all&#39;organizzatore.');
    await cancel(a.token);
    expect(await names()).toEqual(['Anna Prova']);
  });

  it('never happens by opening a link or from another site', async () => {
    const a = await book('Anna Prova');
    expect((await get(`/p/${a.token}/annulla`)).status).not.toBe(303);
    expect((await cancel(a.token, { origin: 'https://evil.example' })).status).toBe(403);
    expect(await names()).toEqual(['Anna Prova']);
  });

  it('public trip pages never offer it, not even to the owner', async () => {
    const a = await book('Anna Prova');
    const page = await html('/giro/andata/1', `prenotazioni=${a.token}`);
    expect(page).not.toContain(BUTTON);
    expect(page).not.toContain(a.token);
  });
});
