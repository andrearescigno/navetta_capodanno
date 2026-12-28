export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  PAYPAL_ME_USER: string;
  /** secret; without it there are no notices */
  TELEGRAM_BOT_TOKEN?: string;
};
