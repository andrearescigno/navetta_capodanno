import { KIND_LABEL, kindOf, PRICES } from '../config';
import type { Booking } from '../db/bookings';
import { getNotify } from '../db/notify';
import type { Bindings } from '../env';

/** Result of a Bot API call, or null on any failure. Never throws: the URL holds the token and must not reach a log. */
async function call<T>(token: string | undefined, method: string, params: object = {}): Promise<T | null> {
  if (!token) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token.trim()}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json<{ ok: boolean; result: T }>();
    return j.ok ? j.result : null;
  } catch {
    return null;
  }
}

export async function botUsername(token: string | undefined): Promise<string | null> {
  return (await call<{ username: string }>(token, 'getMe'))?.username ?? null;
}

/** No parse_mode: names are plain text, whatever they contain. */
export async function sendMessage(token: string | undefined, chat: string, text: string): Promise<boolean> {
  return (await call(token, 'sendMessage', { chat_id: chat, text })) !== null;
}

type Update = { message?: { text?: string; chat: { id: number; type: string; first_name?: string } } };

/** The private chat that pressed Start with this code, looking at the latest 100 messages. */
export async function findChat(token: string | undefined, code: string): Promise<{ chat: string; name: string } | null> {
  const updates = await call<Update[]>(token, 'getUpdates', { offset: -100, allowed_updates: ['message'] });
  const m = updates?.find((u) => u.message?.text === `/start ${code}` && u.message.chat.type === 'private')?.message;
  return m ? { chat: String(m.chat.id), name: m.chat.first_name ?? 'Telegram' } : null;
}

export function noticeText(title: string, b: Booking): string {
  const kind = kindOf(b);
  const trips = [b.outTrip !== null && `andata giro ${b.outTrip}`, b.retTrip !== null && `ritorno giro ${b.retTrip}`].filter(Boolean).join(', ');
  return `${title}: ${b.name}\n${KIND_LABEL[kind]}, ${PRICES[kind]} €\n${trips[0].toUpperCase()}${trips.slice(1)}`;
}

/** Tells the organiser. Meant for waitUntil: a failure here must never touch the booking. */
export async function notifyOrganiser(env: Bindings, title: string, b: Booking): Promise<void> {
  try {
    const n = await getNotify(env.DB);
    if (n.chat && n.on) await sendMessage(env.TELEGRAM_BOT_TOKEN, n.chat, noticeText(title, b));
  } catch {
    // the admin panel remains the list that counts
  }
}
