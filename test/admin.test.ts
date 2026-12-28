import { SELF, env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createBooking, getBookingByToken, listBookings, moveBooking } from '../src/db/bookings';
import { MESSAGES } from '../src/routes/public';
import { getPartyAddress, getSettings, setPartyAddress } from '../src/db/settings';

const ORIGIN = 'https://x';
const form = (data: Record<string, string>) => new URLSearchParams(data).toString();

async function login(password = 'test-pass') {
  return SELF.fetch(`${ORIGIN}/admin/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
    body: form({ password }),
  });
}
async function cookie() {
  const set = (await login()).headers.get('set-cookie') ?? '';
  return set.split(';')[0];
}
async function adminPost(path: string, data: Record<string, string>, extra: Record<string, string> = {}) {
  return SELF.fetch(`${ORIGIN}${path}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN, cookie: await cookie(), ...extra },
    body: form(data),
  });
}
async function panel(query = '') {
  return (await SELF.fetch(`${ORIGIN}/admin${query}`, { headers: { cookie: await cookie() } })).text();
}
async function follow(r: Response) {
  return panel(new URL(r.headers.get('location')!, ORIGIN).search);
}
const add = (name: string, phone: string) => createBooking(env.DB, { name, phone });

describe('login', () => {
  it('shows the login form without a session', async () => {
    const html = await (await SELF.fetch(`${ORIGIN}/admin`)).text();
    expect(html).toContain('Password');
    expect(html).toContain('Entra');
  });

  it('wrong password shows "Password sbagliata." and sets no cookie', async () => {
    const r = await login('nope');
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(await r.text()).toContain('Password sbagliata.');
  });

  it('right password sets a strict, http-only cookie scoped to /admin', async () => {
    const r = await login();
    expect(r.status).toBe(303);
    const c = r.headers.get('set-cookie')!;
    expect(c).toMatch(/^admin_session=/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/Secure/i);
    expect(c).toMatch(/SameSite=Strict/i);
    expect(c).toMatch(/Path=\/admin/);
  });

  it('logout clears the cookie', async () => {
    const r = await adminPost('/admin/logout', {});
    expect(r.headers.get('set-cookie')).toMatch(/admin_session=;/);
  });
});

describe('protection', () => {
  it('actions require session', async () => {
    const r = await SELF.fetch(`${ORIGIN}/admin/settings`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ outTrips: '1', retTrips: '1' }),
    });
    expect(r.status).toBe(401);
  });

  it('cross-origin POST is rejected', async () => {
    const r = await adminPost('/admin/settings', { outTrips: '1', retTrips: '1' }, { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
    expect((await getSettings(env.DB)).outTrips).toBe(4);
  });
});

describe('panel', () => {
  it('lists people by trip and escapes names', async () => {
    await add('<script>x</script>', '+393330000001');
    await add('Marco Rossi', '+393330000002');
    const html = await panel();
    expect(html).toContain('Marco Rossi');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('tel:+393330000002');
    expect(html).toContain('https://wa.me/393330000002');
    expect(html).toContain('Andata');
    expect(html).toContain('Ritorno');
  });

  it('shows booking time in Italian time', async () => {
    await add('Uno Uno', '+393330000001');
    await env.DB.prepare("UPDATE bookings SET created_at = '2026-12-17 16:57:00.000'").run();
    expect(await panel()).toContain('17/12/26, 17:57');
  });

  it('summary shows totals', async () => {
    const a = await add('Uno Uno', '+393330000001');
    await add('Due Due', '+393330000002');
    await add('Tre Tre', '+393330000003');
    if (a.status !== 'created') throw new Error();
    await adminPost(`/admin/bookings/${a.booking.id}/paid`, { paid: '1' });
    const html = await panel();
    expect(html).toMatch(/Prenotati<\/dt>\s*<dd>3</);
    expect(html).toMatch(/Pagati<\/dt>\s*<dd>1</);
    expect(html).toMatch(/Da pagare<\/dt>\s*<dd>2</);
    expect(html).toContain('20 € su 60 €');
  });

  it('sums each ticket at its own price and lists one-way people once', async () => {
    const a = await createBooking(env.DB, { name: 'Solo Andata', phone: '+393330000001', kind: 'out' });
    await createBooking(env.DB, { name: 'Solo Ritorno', phone: '+393330000002', kind: 'ret' });
    await add('Tutti Due', '+393330000003');
    if (a.status !== 'created') throw new Error();
    await adminPost(`/admin/bookings/${a.booking.id}/paid`, { paid: '1' });
    const html = await panel();
    expect(html).toContain('10 € su 45 €');
    expect(html.match(/<strong>Solo Andata</g)).toHaveLength(1);
    expect(html.match(/<strong>Solo Ritorno</g)).toHaveLength(1);
    expect(html.match(/<strong>Tutti Due</g)).toHaveLength(2);
    expect(html).toContain('solo andata, 10 €');
    expect(html).toContain('solo ritorno, 15 €');
    expect(html).not.toContain('giro null');
  });
});

describe('actions', () => {
  it('mark paid and back', async () => {
    const a = await add('Uno Uno', '+393330000001');
    if (a.status !== 'created') throw new Error();
    const r = await adminPost(`/admin/bookings/${a.booking.id}/paid`, { paid: '1' });
    expect(r.status).toBe(303);
    expect((await getBookingByToken(env.DB, a.booking.token))!.paid).toBe(true);
    await adminPost(`/admin/bookings/${a.booking.id}/paid`, { paid: '0' });
    expect((await getBookingByToken(env.DB, a.booking.token))!.paid).toBe(false);
  });

  it('comes back to the same person after paying or moving', async () => {
    const a = await add('Uno Uno', '+393330000001');
    if (a.status !== 'created') throw new Error();
    const id = a.booking.id;
    expect(await panel()).toContain(`id="ret-${id}"`);
    const paid = await adminPost(`/admin/bookings/${id}/paid`, { paid: '1', dir: 'ret' });
    expect(paid.headers.get('location')).toBe(`/admin?m=paid#ret-${id}`);
    const moved = await adminPost(`/admin/bookings/${id}/move`, { dir: 'out', trip: '2' });
    expect(moved.headers.get('location')).toBe(`/admin?m=moved#out-${id}`);
  });

  it('move to a free trip', async () => {
    const a = await add('Uno Uno', '+393330000001');
    if (a.status !== 'created') throw new Error();
    await adminPost(`/admin/bookings/${a.booking.id}/move`, { dir: 'ret', trip: '3' });
    expect((await getBookingByToken(env.DB, a.booking.token))!.retTrip).toBe(3);
  });

  it('move to full trip shows message', async () => {
    for (let i = 0; i < 7; i++) await add(`P ${i}x`, `+3933300000${i}0`);
    const last = (await listBookings(env.DB)).find((b) => b.outTrip === 2)!;
    const r = await adminPost(`/admin/bookings/${last.id}/move`, { dir: 'out', trip: '1' });
    expect(await follow(r)).toContain('Il giro 1 di andata è pieno.');
  });

  it('delete', async () => {
    const a = await add('Uno Uno', '+393330000001');
    if (a.status !== 'created') throw new Error();
    await adminPost(`/admin/bookings/${a.booking.id}/delete`, {});
    expect(await listBookings(env.DB)).toHaveLength(0);
  });

  it('add manual without phone, even when closed', async () => {
    await adminPost('/admin/settings', { outTrips: '4', retTrips: '4' }); // bookingsOpen unchecked → closed
    expect((await getSettings(env.DB)).bookingsOpen).toBe(false);
    const r = await adminPost('/admin/bookings', { name: 'Nonna Pina', phone: '', kind: 'both' });
    expect(await follow(r)).toContain('Prenotazione aggiunta.');
    expect((await listBookings(env.DB))[0]).toMatchObject({ name: 'Nonna Pina', phone: null, outTrip: 1 });
  });

  it('add manual one way, and refuse an unknown ticket', async () => {
    await adminPost('/admin/bookings', { name: 'Nonna Pina', phone: '', kind: 'ret' });
    expect((await listBookings(env.DB))[0]).toMatchObject({ outTrip: null, retTrip: 1 });
    const r = await adminPost('/admin/bookings', { name: 'Zio Ugo', phone: '', kind: 'boh' });
    expect(await follow(r)).toContain('Scegli andata, ritorno o entrambi.');
    expect(await listBookings(env.DB)).toHaveLength(1);
  });

  it('add manual rejects an invalid phone', async () => {
    const r = await adminPost('/admin/bookings', { name: 'Nonna Pina', phone: 'abc', kind: 'both' });
    expect(await follow(r)).toContain('Scrivi un numero di telefono valido');
    expect(await listBookings(env.DB)).toHaveLength(0);
  });

  it('settings saved', async () => {
    await adminPost('/admin/settings', { outTrips: '5', retTrips: '3', bookingsOpen: 'on' });
    expect(await getSettings(env.DB)).toEqual({ outTrips: 5, retTrips: 3, bookingsOpen: true });
  });

  it('settings out of range rejected', async () => {
    const r = await adminPost('/admin/settings', { outTrips: '0', retTrips: '99', bookingsOpen: 'on' });
    expect(await follow(r)).toContain('Il numero di giri va da 1 a 20.');
    expect((await getSettings(env.DB)).outTrips).toBe(4);
  });

  it('settings below occupied trip shows message', async () => {
    const a = await add('Uno Uno', '+393330000001');
    if (a.status !== 'created') throw new Error();
    await moveBooking(env.DB, a.booking.id, 'ret', 3);
    const r = await adminPost('/admin/settings', { outTrips: '4', retTrips: '2', bookingsOpen: 'on' });
    expect(await follow(r)).toContain('Ci sono persone nel giro 3 di ritorno: non puoi scendere sotto 3 giri.');
  });
});

describe('addresses', () => {
  const one = async () => {
    const a = await createBooking(env.DB, { name: 'Uno Uno', phone: '+393330000001', pickup: 'Via Vecchia 1' });
    if (a.status !== 'created') throw new Error();
    return a.booking;
  };

  it('edits an address and shows it as text', async () => {
    const { id } = await one();
    const r = await adminPost(`/admin/bookings/${id}/address`, { dir: 'out', address: '<b>Via "Uno"</b> 1' });
    expect(r.headers.get('location')).toBe(`/admin?m=address_saved#out-${id}`);
    const html = await follow(r);
    expect(html).toContain('Via salvata.');
    expect(html).toContain('&lt;b&gt;Via');
    expect(html).not.toContain('<b>Via');
  });

  it('an empty address clears it, a short one is refused', async () => {
    const { id } = await one();
    const r = await adminPost(`/admin/bookings/${id}/address`, { dir: 'out', address: 'Via' });
    expect(await follow(r)).toContain(MESSAGES.address);
    expect((await listBookings(env.DB))[0].pickup).toBe('Via Vecchia 1');
    await adminPost(`/admin/bookings/${id}/address`, { dir: 'out', address: ' ' });
    expect((await listBookings(env.DB))[0].pickup).toBeNull();
    expect(await panel()).toContain('Via mancante');
  });

  it('manual booking works with and without addresses', async () => {
    await adminPost('/admin/bookings', { name: 'Nonna Pina', phone: '', kind: 'both', pickup: 'Via Uno 1', dropoff: '' });
    expect((await listBookings(env.DB))[0]).toMatchObject({ pickup: 'Via Uno 1', dropoff: null });
    const r = await adminPost('/admin/bookings', { name: 'Zio Ugo', phone: '', kind: 'both', pickup: 'Via', dropoff: '' });
    expect(await follow(r)).toContain(MESSAGES.address);
    expect(await listBookings(env.DB)).toHaveLength(1);
  });

  it('settings save the party address and leave it alone when the field is absent', async () => {
    await adminPost('/admin/settings', { outTrips: '4', retTrips: '4', partyAddress: 'Via Festa 2' });
    await adminPost('/admin/settings', { outTrips: '5', retTrips: '4' });
    expect(await getPartyAddress(env.DB)).toBe('Via Festa 2');
    const r = await adminPost('/admin/settings', { outTrips: '6', retTrips: '4', partyAddress: 'Via' });
    expect(await follow(r)).toContain(MESSAGES.address);
    expect((await getSettings(env.DB)).outTrips).toBe(5);
    expect(await panel()).toContain('value="Via Festa 2"');
    expect(await panel()).not.toContain('startAddress');
  });

  it('people follow the stop order, whoever has none goes last', async () => {
    for (const [i, n] of ['Prima', 'Seconda', 'Terza'].entries()) await add(`${n} Persona`, `+39333000000${i}`);
    await env.DB.prepare(
      "UPDATE bookings SET out_stop = CASE name WHEN 'Seconda Persona' THEN 2 WHEN 'Terza Persona' THEN 1 END").run();
    const out = (await panel()).split('id="ret"')[0];
    const at = (n: string) => out.indexOf(`<strong>${n}`);
    expect(at('Terza')).toBeGreaterThan(0);
    expect(at('Terza')).toBeLessThan(at('Seconda'));
    expect(at('Seconda')).toBeLessThan(at('Prima'));
  });
});

describe('export', () => {
  const download = async () => SELF.fetch(`${ORIGIN}/admin/export`, { headers: { cookie: await cookie() }, redirect: 'manual' });

  it('needs a session', async () => {
    await add('Uno Uno', '+393330000001');
    const r = await SELF.fetch(`${ORIGIN}/admin/export`, { redirect: 'manual' });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/admin');
    expect(await r.text()).not.toContain('Uno Uno');
  });

  it('needs the party address', async () => {
    expect(await follow(await download())).toContain('Prima scrivi nelle impostazioni l&#39;indirizzo della festa.');
  });

  it('downloads the bookings as JSON', async () => {
    await setPartyAddress(env.DB, 'Via Festa 2');
    await add('Uno Uno', '+393330000001');
    const r = await download();
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="navetta-giri.json"');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect((await r.json<any>()).persone[0]).toMatchObject({ nome: 'Uno Uno', telefono: '+393330000001' });
  });

  it('panel tells who has no address and to close bookings first', async () => {
    await add('Uno Uno', '+393330000001');
    const html = await panel();
    expect(html).toContain('Mancano le vie di: Uno Uno (andata, ritorno)');
    expect(html).toContain('Chiudi le prenotazioni prima di scaricare');
  });
});

describe('import', () => {
  async function upload(content: string | null, headers: Record<string, string> = {}) {
    const body = new FormData();
    if (content !== null) body.set('file', new File([content], 'risposta.json', { type: 'application/json' }));
    return SELF.fetch(`${ORIGIN}/admin/import`, {
      method: 'POST', redirect: 'manual', headers: { origin: ORIGIN, cookie: await cookie(), ...headers }, body,
    });
  }
  /** Two people in trip 1; the answer inverts them and sends the first to trip 2 of the way back. */
  async function setup() {
    await add('Uno Uno', '+393330000001');
    await add('Due Due', '+393330000002');
    const [uno, due] = (await listBookings(env.DB)).sort((a, b) => a.id - b.id);
    const answer = JSON.stringify({
      andata: [{ giro: 1, fermate: [{ id: due.id }, { id: uno.id }] }],
      ritorno: [{ giro: 1, fermate: [{ id: due.id }] }, { giro: 2, fermate: [{ id: uno.id }] }],
      note: ['<b>12 km</b>'],
    });
    return { uno, due, answer };
  }

  it('preview shows the new trips and changes nothing', async () => {
    const { answer } = await setup();
    const before = await listBookings(env.DB);
    const r = await upload(answer);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('Era nel giro 1');
    expect(html).toContain('&lt;b&gt;12 km');
    expect(html).not.toContain('<b>12 km');
    expect(html).toContain('Applica i nuovi giri');
    expect(html.match(/Era nel giro/g)).toHaveLength(1);
    expect(await listBookings(env.DB)).toEqual(before);
  });

  it('apply reorders and comes back to the panel', async () => {
    const { answer, uno, due } = await setup();
    const r = await adminPost('/admin/import/apply', { plan: answer });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/admin?m=imported#out');
    const html = await follow(r);
    expect(html).toContain('Giri riorganizzati.');
    expect(html.indexOf(`id="out-${due.id}"`)).toBeLessThan(html.indexOf(`id="out-${uno.id}"`));
    expect((await getBookingByToken(env.DB, uno.token))).toMatchObject({ outTrip: 1, outStop: 2, retTrip: 2, retStop: 1 });
  });

  it('a bad file shows the reason and changes nothing', async () => {
    await setup();
    const before = await listBookings(env.DB);
    const r = await upload('ciao');
    expect(r.status).toBe(400);
    expect(await r.text()).toContain('Il file non è nel formato previsto.');
    expect(await listBookings(env.DB)).toEqual(before);
  });

  it('asks for a file of at most 200 KB', async () => {
    for (const content of [null, '', 'x'.repeat(200 * 1024 + 1)]) {
      const r = await upload(content);
      expect(r.status).toBe(400);
      expect(await r.text()).toContain('Scegli il file JSON con la risposta dell&#39;agente (massimo 200 KB).');
    }
  });

  it('a booking deleted after the preview stops the import', async () => {
    const { answer, uno, due } = await setup();
    await adminPost(`/admin/bookings/${uno.id}/delete`, {});
    const r = await adminPost('/admin/import/apply', { plan: answer });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain('scarica di nuovo il JSON');
    expect(await listBookings(env.DB)).toMatchObject([{ id: due.id, outStop: null }]);
  });

  it('needs a session and the same origin', async () => {
    const { answer } = await setup();
    expect((await upload(answer, { cookie: '' })).status).toBe(401);
    expect((await upload(answer, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await adminPost('/admin/import/apply', { plan: answer }, { cookie: '' })).status).toBe(401);
  });
});

describe('settings stay visible', () => {
  it('shows the saved address as text and in the field', async () => {
    expect(await panel()).toContain('Nessun indirizzo salvato');
    const r = await adminPost('/admin/settings', { outTrips: '4', retTrips: '4', partyAddress: 'Via Festa 2' });
    expect(r.headers.get('location')).toBe('/admin?m=saved#settings');
    const html = await follow(r);
    expect(html).toContain('Indirizzo salvato: <strong>Via Festa 2</strong>');
    expect(html).toContain('value="Via Festa 2"');
  });

  it('a refused save also comes back to the settings', async () => {
    const r = await adminPost('/admin/settings', { outTrips: '4', retTrips: '4', partyAddress: 'Via' });
    expect(r.headers.get('location')).toBe('/admin?m=address#settings');
  });

  it('the browser never keeps a copy of the admin pages', async () => {
    const r = await SELF.fetch(`${ORIGIN}/admin`, { headers: { cookie: await cookie() } });
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect((await SELF.fetch(`${ORIGIN}/admin`)).headers.get('cache-control')).toBe('no-store');
  });
});
