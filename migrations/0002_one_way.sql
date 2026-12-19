-- biglietti di sola andata o solo ritorno: il giro mancante è NULL.
-- SQLite non può togliere un NOT NULL, quindi la tabella si ricrea copiando le prenotazioni.
CREATE TABLE bookings_new (
  id          INTEGER PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL,
  phone       TEXT,
  out_trip    INTEGER,
  ret_trip    INTEGER,
  paid        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  paid_at     TEXT,
  UNIQUE (phone, name_key),
  CHECK (out_trip IS NOT NULL OR ret_trip IS NOT NULL)
);
INSERT INTO bookings_new (id, token, name, name_key, phone, out_trip, ret_trip, paid, created_at, paid_at)
  SELECT id, token, name, name_key, phone, out_trip, ret_trip, paid, created_at, paid_at FROM bookings;
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
CREATE INDEX bookings_out_trip ON bookings (out_trip);
CREATE INDEX bookings_ret_trip ON bookings (ret_trip);
