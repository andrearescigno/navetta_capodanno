import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createBooking } from '../src/db/bookings';
import { updateSettings } from '../src/db/settings';

async function book(n: number, name = (i: number) => `Persona ${i}`) {
  for (let i = 0; i < n; i++) await createBooking(env.DB, { name: name(i), phone: `+3933300000${String(i).padStart(2, '0')}` });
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
    expect(html).toContain('data-paypal="https://paypal.me/amico/20EUR"');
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

describe('GET /p/:token', () => {
  it('sets data-token', async () => {
    const html = await page('/p/abc_DEF-123');
    expect(html).toContain('data-token="abc_DEF-123"');
  });
});
