import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Kind } from '../src/config';
import { createBooking, setPaid } from '../src/db/bookings';

async function book(name: string, kind: Kind, phone = '+393381234567') {
  const r = await createBooking(env.DB, { name, phone, kind });
  if (r.status !== 'created') throw new Error(r.status);
  return r.booking;
}
const get = (path: string) => SELF.fetch(`https://x${path}`, { redirect: 'manual' });
const html = async (path: string) => (await (await get(path)).text()).replace(/\u00a0|&nbsp;/g, ' ');
const row = (page: string, name: string) => page.match(/<li[\s\S]*?<\/li>/g)!.find((li) => li.includes(name))!;

describe('GET /giro/:direction/:n', () => {
  it('lists only the people of that trip, each with the link for their price', async () => {
    await book('Anna Andata', 'out');
    await book('Rita Ritorno', 'ret');
    await book('Bea Entrambi', 'both');
    const out = await html('/giro/andata/1');
    expect(out).toContain('Andata, giro 1');
    expect(row(out, 'Anna Andata')).toContain('href="https://paypal.me/amico/10EUR"');
    expect(row(out, 'Bea Entrambi')).toContain('href="https://paypal.me/amico/20EUR"');
    expect(out).not.toContain('Rita Ritorno');
    const ret = await html('/giro/ritorno/1');
    expect(ret).toContain('Ritorno, giro 1');
    expect(row(ret, 'Rita Ritorno')).toContain('href="https://paypal.me/amico/15EUR"');
    expect(ret).toContain('Bea Entrambi');
    expect(ret).not.toContain('Anna Andata');
  });

  it('shows who paid instead of the link', async () => {
    await setPaid(env.DB, (await book('Anna Andata', 'out')).id, true);
    const r = row(await html('/giro/andata/1'), 'Anna Andata');
    expect(r).toContain('Pagato');
    expect(r).not.toContain('paypal.me');
  });

  it('never reveals phone numbers or tokens, and escapes names', async () => {
    const b = await book('<b>Ugo</b>', 'out');
    const page = await html('/giro/andata/1');
    expect(page).not.toContain('3381234567');
    expect(page).not.toContain(b.token);
    expect(page).toContain('&lt;b&gt;Ugo&lt;/b&gt;');
  });

  it('says when nobody is in the trip yet', async () => {
    expect(await html('/giro/andata/2')).toContain('Ancora nessuno in questo giro.');
  });

  it('goes back home for trips that do not exist', async () => {
    for (const p of ['/giro/andata/5', '/giro/andata/0', '/giro/andata/x', '/giro/altrove/1']) {
      const r = await get(p);
      expect(r.status).toBe(302);
      expect(r.headers.get('location')).toBe('/');
    }
  });
});

describe('GET /p/:token', () => {
  it('opens the trip of that booking with the own seat marked', async () => {
    await book('Anna Andata', 'out');
    const b = await book('Rita Ritorno', 'ret');
    await book('Bea Entrambi', 'both');
    const page = await html(`/p/${b.token}`);
    expect(page).toContain('Ritorno, giro 1');
    expect(page).toContain('Il tuo posto è in questo giro.');
    expect(row(page, 'Rita Ritorno')).toContain('class="own"');
    expect(row(page, 'Bea Entrambi')).not.toContain('class="own"');
  });

  it('goes back home when the booking no longer exists', async () => {
    const r = await get('/p/sconosciuto');
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/');
  });
});

it('addresses never reach a public page', async () => {
  const r = await createBooking(env.DB, {
    name: 'Anna Privata', phone: '+393381234567', kind: 'both', pickup: 'Via Segreta 9', dropoff: 'Via Nascosta 8',
  });
  if (r.status !== 'created') throw new Error(r.status);
  for (const path of ['/', '/giro/andata/1', '/giro/ritorno/1', `/p/${r.booking.token}`]) {
    const page = await html(path);
    expect(page).not.toMatch(/Segreta|Nascosta/);
  }
});
