-- avvisi su Telegram: chat collegata, codice monouso per collegarla, nome del bot
ALTER TABLE settings ADD COLUMN telegram_chat TEXT;
ALTER TABLE settings ADD COLUMN telegram_name TEXT;
ALTER TABLE settings ADD COLUMN telegram_code TEXT;
ALTER TABLE settings ADD COLUMN telegram_bot TEXT;
ALTER TABLE settings ADD COLUMN telegram_on INTEGER NOT NULL DEFAULT 1;
