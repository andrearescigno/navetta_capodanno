-- vie di carico e scarico, ordine delle fermate, indirizzi del percorso
ALTER TABLE bookings ADD COLUMN pickup TEXT;
ALTER TABLE bookings ADD COLUMN dropoff TEXT;
ALTER TABLE bookings ADD COLUMN out_stop INTEGER;
ALTER TABLE bookings ADD COLUMN ret_stop INTEGER;
ALTER TABLE settings ADD COLUMN start_address TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN party_address TEXT NOT NULL DEFAULT '';
