/** Where booking notices go. The bot token is not here: it is a Worker secret. */
export type Notify = {
  chat: string | null; name: string | null; on: boolean;
  /** one-time code that proves which chat is the organiser's, while linking */
  code: string | null; bot: string | null;
};

export async function getNotify(db: D1Database): Promise<Notify> {
  const r = await db
    .prepare('SELECT telegram_chat AS chat, telegram_name AS name, telegram_code AS code, telegram_bot AS bot, telegram_on AS on_ FROM settings WHERE id = 1')
    .first<{ chat: string | null; name: string | null; code: string | null; bot: string | null; on_: number }>();
  if (!r) throw new Error('settings row missing');
  return { chat: r.chat, name: r.name, code: r.code, bot: r.bot, on: r.on_ === 1 };
}

/** The current recipient stays until the new one is confirmed. */
export async function startLink(db: D1Database, code: string, bot: string): Promise<void> {
  await db.prepare('UPDATE settings SET telegram_code = ?1, telegram_bot = ?2 WHERE id = 1').bind(code, bot).run();
}

export async function setChat(db: D1Database, chat: string, name: string): Promise<void> {
  await db.prepare('UPDATE settings SET telegram_chat = ?1, telegram_name = ?2, telegram_code = NULL, telegram_on = 1 WHERE id = 1')
    .bind(chat, name).run();
}

export async function setNotifyOn(db: D1Database, on: boolean): Promise<void> {
  await db.prepare('UPDATE settings SET telegram_on = ?1 WHERE id = 1').bind(on ? 1 : 0).run();
}
