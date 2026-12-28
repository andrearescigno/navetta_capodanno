import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createBooking } from '../src/db/bookings';
import type { Kind } from '../src/config';
import { updateSettings } from '../src/db/settings';

async function book(n: number, name = (i: number) => `Persona ${i}`, kind: Kind = 'both') {
  for (let i = 0; i < n; i++) await createBooking(env.DB, { name: name(i), phone: `+3933300000${String(i).padStart(2, '0')}`, kind });
}
const page = async (path = '/') => (await SELF.fetch(`https://x${path}`)).text();

describe('GET /', () => {
  it('renders trips with states', async () => {
    await book(8);
    const html = await page();
    expect(html).toContain('Navetta per');
    expect(html).toContain('Andata');
    expect(html).toContain('Ritorno');
    expect(html).toContain('Completo');
    expect(html).toContain('4 posti liberi');
    expect(html).toContain('Si apre quando il giro 2 è pieno');
    expect(html).toContain('Prendi il tuo posto');
    expect(html).toContain('data-state="open"');
    expect(html).toContain('href="/giro/andata/1"');
    expect(html).toContain('href="/giro/andata/2"');
    expect(html).toContain('href="/giro/ritorno/1"');
    expect(html).not.toContain('href="/giro/andata/3"'); // not open yet
  });

  it('asks for the addresses and says they stay private', async () => {
    const html = await page();
    expect(html).toContain('name="pickup"');
    expect(html).toContain('name="dropoff"');
    expect(html).toContain('Serve per organizzare i giri. Non compare sul sito.');
  });

  it('uses singular for one free seat', async () => {
    await book(5);
    expect(await page()).toContain('1 posto libero');
  });

  it('never shows passenger names', async () => {
    await book(1, () => 'Zebedeo Unico');
    expect(await page()).not.toContain('Zebedeo');
  });

  it('closed state', async () => {
    await updateSettings(env.DB, { outTrips: 4, retTrips: 4, bookingsOpen: false });
    const html = await page();
    expect(html).toContain('Prenotazioni chiuse');
    expect(html).toContain('data-state="closed"');
    expect(html).not.toContain('Prendi il tuo posto');
  });

  it('sold out state', async () => {
    await updateSettings(env.DB, { outTrips: 1, retTrips: 1, bookingsOpen: true });
    await book(6);
    const html = await page();
    expect(html).toContain('Posti esauriti');
    expect(html).toContain('data-state="sold_out"');
  });
});

describe('price list and ticket choice', () => {
  const radio = (html: string, value: string) => html.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))![0];

  it('shows the price list menu with the three prices', async () => {
    const menu = (await page()).match(/<details[\s\S]*?<\/details>/)![0].replace(/\u00a0|&nbsp;/g, ' ');
    expect(menu).toContain('Listino prezzi');
    for (const t of ['Solo andata', '10 €', 'Solo ritorno', '15 €', 'Andata e ritorno', '20 €']) expect(menu).toContain(t);
  });

  it('offers the three tickets, with the round trip preselected', async () => {
    const html = await page();
    expect(radio(html, 'both')).toContain('checked');
    for (const k of ['out', 'ret', 'both']) expect(radio(html, k)).not.toContain('disabled');
  });

  it('keeps booking open for the direction that still has seats', async () => {
    await updateSettings(env.DB, { outTrips: 1, retTrips: 1, bookingsOpen: true });
    await book(6, undefined, 'out');
    const html = await page();
    expect(html).toContain('data-state="open"');
    expect(radio(html, 'out')).toContain('disabled');
    expect(radio(html, 'both')).toContain('disabled');
    expect(radio(html, 'ret')).not.toContain('disabled');
    expect(radio(html, 'ret')).toContain('checked');
  });

  it('has no tagline under the title and ends with the footer', async () => {
    const html = await page();
    expect(html).not.toContain('Ti porto alla festa');
    expect(html.match(/<footer[\s\S]*<\/footer>/)![0]).toContain('RESCIO NAVETTA');
  });
});

describe('3D intro wiring', () => {
  it('loads the scene separately and decides the fallback before paint', async () => {
    const html = await page();
    expect(html).toContain('<script type="module" src="/js/scene.js">');
    expect(html).toContain('<script type="module" src="/js/booking.js">');
    expect(html.indexOf("classList.add('no-3d')")).toBeGreaterThan(-1);
    expect(html.indexOf("classList.add('no-3d')")).toBeLessThan(html.indexOf('<body'));
    expect(html).toContain('/img/hero-fallback.webp');
  });
});
