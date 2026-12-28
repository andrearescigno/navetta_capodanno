import { SELF, env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listBookings } from '../src/db/bookings';
import { getNotify, setChat } from '../src/db/notify';
import { createSession } from '../src/lib/session';

const ORIGIN = 'https://x';
type Call = { method: string; body: any };
let calls: Call[]; let updates: any[]; let mode: 'ok' | 'refuse' | 'down';

beforeEach(() => {
  calls = []; updates = []; mode = 'ok';
  (env as any).TELEGRAM_BOT_TOKEN = '123:SEGRETO';
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any) => {
    const url = String(input);
    expect(url.startsWith('https://api.telegram.org/bot123:SEGRETO/')).toBe(true);
    const method = url.split('/').pop()!;
    calls.push({ method, body: JSON.parse(init.body) });
    if (mode === 'down') throw new Error('network');
    if (mode === 'refuse') return Response.json({ ok: false, description: 'Unauthorized' }, { status: 401 });
    return Response.json({ ok: true, result: method === 'getMe' ? { username: 'navetta_bot' } : method === 'getUpdates' ? updates : {} });
  });
});
afterEach(() => vi.restoreAllMocks());

const cookie = async () => `admin_session=${await createSession('test-secret', Date.now())}`;
const admin = async (path: string, body = '') => SELF.fetch(`${ORIGIN}/admin/${path}`, {
  method: 'POST', redirect: 'manual', body,
  headers: { origin: ORIGIN, cookie: await cookie(), 'content-type': 'application/x-www-form-urlencoded' },
});
const panel = async (query = '') => (await SELF.fetch(`${ORIGIN}/admin${query}`, { headers: { cookie: await cookie() } })).text();
const follow = async (r: Response) => panel(new URL(r.headers.get('location')!, ORIGIN).search);
const post = (body: Record<string, unknown> = {}) => SELF.fetch(`${ORIGIN}/api/bookings`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'Marco Rossi', phone: '3381234567', kind: 'both', pickup: 'Via Uno 1', dropoff: 'Via Due 2', ...body }),
});
const sent = () => calls.filter((c) => c.method === 'sendMessage').map((c) => c.body);
const start = (text: string, chat: object = { id: 77, type: 'private', first_name: 'Andrea' }) => ({ update_id: 1, message: { text, chat } });

describe('linking Telegram', () => {
  it('links only the private chat that sent the code, once', async () => {
    const r = await admin('telegram/start');
    expect(r.headers.get('location')).toBe('/admin#notify');
    const code = (await getNotify(env.DB)).code!;
    expect(code).toMatch(/^[\w-]{22}$/);
    expect(await panel()).toContain(`href="https://t.me/navetta_bot?start=${code}"`);

    updates = [start('/start'), start('/start altro'), start(`/start ${code}`, { id: -5, type: 'group', title: 'Gruppo' })];
    expect(await follow(await admin('telegram/check'))).toContain('Non ho ancora trovato il tuo messaggio.');
    expect((await getNotify(env.DB)).chat).toBeNull();

    updates.push(start(`/start ${code}`));
    expect(await follow(await admin('telegram/check'))).toContain('Telegram collegato.');
    expect(await getNotify(env.DB)).toMatchObject({ chat: '77', name: 'Andrea', code: null, on: true });
    expect(sent()).toMatchObject([{ chat_id: '77' }]);
    expect(await panel()).toContain('Gli avvisi arrivano a <strong>Andrea</strong>');
  });

  it('keeps the old recipient until the new one is confirmed', async () => {
    await setChat(env.DB, '11', 'Prima');
    await admin('telegram/start');
    expect((await getNotify(env.DB)).chat).toBe('11');
  });

  it('explains a missing or refused token, without showing it', async () => {
    mode = 'refuse';
    const html = await follow(await admin('telegram/start'));
    expect(html).toContain('Telegram non accetta il token del bot.');
    expect(html).not.toContain('SEGRETO');
    delete (env as any).TELEGRAM_BOT_TOKEN;
    expect(await panel()).toContain('TELEGRAM_BOT_TOKEN');
    expect(await follow(await admin('telegram/start'))).toContain('Telegram non accetta il token del bot.');
  });

  it('sends a test and says when it fails', async () => {
    await setChat(env.DB, '77', 'Andrea');
    expect(await follow(await admin('telegram/test'))).toContain('Prova inviata.');
    mode = 'refuse';
    expect(await follow(await admin('telegram/test'))).toContain('Telegram non ha consegnato la prova.');
  });

  it('needs a session', async () => {
    for (const p of ['start', 'check', 'test', 'toggle']) {
      expect((await SELF.fetch(`${ORIGIN}/admin/telegram/${p}`, { method: 'POST' })).status).toBe(401);
    }
  });
});

describe('notices', () => {
  beforeEach(() => setChat(env.DB, '77', 'Andrea'));

  it('tells who booked, without phone, addresses or personal link', async () => {
    const token = (await (await post()).json<any>()).booking.token;
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual({ chat_id: '77', text: 'Nuova prenotazione: Marco Rossi\nAndata e ritorno, 20 €\nAndata giro 1, ritorno giro 1' });
    expect(JSON.stringify(sent())).not.toMatch(new RegExp(`338|Via|${token}`));
  });

  it('is quiet for repeats, refused bookings and when switched off', async () => {
    await post();
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await post(); await post({ name: '' });
    expect(await follow(await admin('telegram/toggle', 'on=0'))).toContain('Notifiche spente.');
    await post({ name: 'Altra Persona' });
    await new Promise((r) => setTimeout(r, 50));
    expect(sent()).toHaveLength(1);
    await admin('telegram/toggle', 'on=1');
    await post({ name: 'Terza Persona', kind: 'ret' });
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].text).toBe('Nuova prenotazione: Terza Persona\nSolo ritorno, 15 €\nRitorno giro 1');
  });

  it('tells who cancelled, once', async () => {
    const token = (await (await post()).json<any>()).booking.token;
    const cancel = () => SELF.fetch(`${ORIGIN}/p/${token}/annulla`, { method: 'POST', redirect: 'manual' });
    await cancel(); await cancel();
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].text).toBe('Prenotazione annullata: Marco Rossi\nAndata e ritorno, 20 €\nAndata giro 1, ritorno giro 1');
  });

  it('a booking is saved even when Telegram is down', async () => {
    mode = 'down';
    expect((await post()).status).toBe(201);
    expect(await listBookings(env.DB)).toHaveLength(1);
  });

  it('without a linked chat nothing is sent', async () => {
    await env.DB.prepare('UPDATE settings SET telegram_chat = NULL').run();
    expect((await post()).status).toBe(201);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(0);
  });
});
