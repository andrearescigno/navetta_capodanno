-- prenotazioni: una riga = una persona
CREATE TABLE bookings (
  id          INTEGER PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL,
  phone       TEXT,
  out_trip    INTEGER NOT NULL,
  ret_trip    INTEGER NOT NULL,
  paid        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
  paid_at     TEXT,
  UNIQUE (phone, name_key)
);
CREATE INDEX bookings_out_trip ON bookings (out_trip);
CREATE INDEX bookings_ret_trip ON bookings (ret_trip);

-- impostazioni (riga unica)
CREATE TABLE settings (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  out_trips     INTEGER NOT NULL DEFAULT 4,
  ret_trips     INTEGER NOT NULL DEFAULT 4,
  bookings_open INTEGER NOT NULL DEFAULT 1
);
INSERT INTO settings (id) VALUES (1);
