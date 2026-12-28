-- numero dell'organizzatore, mostrato sul sito a chi deve annullare
ALTER TABLE settings ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';
