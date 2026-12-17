# Navetta per Capodanno: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sito per prenotare la navetta di Capodanno (giri di andata/ritorno da 6 posti, 20 € via PayPal), con pagina admin, su Cloudflare Workers + D1 gratuiti e deploy automatico da GitHub.

**Architecture:** un unico Worker Hono in TypeScript che rende l'HTML lato server e espone una piccola API JSON; D1 per prenotazioni e impostazioni, con assegnazione dei giri in un'unica istruzione SQL atomica. Due script client compilati con esbuild e serviti come Workers Static Assets: `booking` (modulo + biglietti personali in `localStorage`) e `scene` (intro Three.js guidata dallo scroll).

**Tech Stack:** Cloudflare Workers, Hono (JSX), D1, Wrangler, Vitest + `@cloudflare/vitest-pool-workers`, esbuild, Three.js, font Archivo self-hosted.

**Spec:** [`Claude-outputs/2026-12-17-navetta-capodanno-design.md`](2026-12-17-navetta-capodanno-design.md): leggerla prima di iniziare. Riferimento visivo approvato: `.superpowers/brainstorm/1384-1797524544/content/anteprima-3d.html` (spike da cui copiare stile e parametri, non codice da incollare).

## Global Constraints

- Costo zero: solo piano gratuito Cloudflare (Workers, D1, Workers Builds). Nessun servizio esterno a runtime: niente CDN, niente Google Fonts.
- Tutta l'interfaccia in italiano; frasi in minuscolo normale, niente etichette tutte maiuscole, verbi attivi, errori specifici e senza scuse.
- `CAPACITY = 6` posti per giro; `PRICE_EUR = 20`; giri predefiniti 4 di andata + 4 di ritorno; massimo configurabile `MAX_TRIPS = 20`.
- Una prenotazione = una persona = un giro di andata + un giro di ritorno.
- Mai più di 6 persone in un giro, anche con richieste simultanee.
- I nomi dei passeggeri non compaiono mai nella pagina pubblica né nell'API pubblica; il telefono non è mai restituito dall'API pubblica.
- Link PayPal: `https://paypal.me/<PAYPAL_ME_USER>/20EUR`, `PAYPAL_ME_USER` da variabile d'ambiente.
- Secret: `ADMIN_PASSWORD`, `SESSION_SECRET`. Variabile: `PAYPAL_ME_USER`. Binding D1: `DB`.
- Colori: notte `#161C2A`, asfalto `#383B40`, carta `#E3EAD2`, inchiostro `#23305A`, timbro `#C8323C`, gesso `#EEF1EA`, attenuato `#B9BFB3`.
- L'unico movimento non provocato dall'utente è la macchina che parte; `prefers-reduced-motion` rispettato.
- Testi fissati dalla spec (usarli identici):
  - Titolo: "Navetta per Capodanno"; sottotitolo: "Ti porto alla festa e ti riporto a casa. 20 € per andata e ritorno, 6 posti per giro."
  - Indicazione hero: "Scorri per prenotare il posto"
  - Sezione: "I giri"; "Ti prenoti e prendi il primo posto libero all'andata e al ritorno. Quando un giro è pieno si apre il successivo."
  - "Prendi il tuo posto", "Prenota un altro posto", "Prenota il posto", "Paga 20 € con PayPal", "Copia link", "Completo", "Pagato", "Da pagare", "N posti liberi", "Si apre quando il giro N è pieno", "Posti esauriti", "Prenotazioni chiuse", "Dopo la prenotazione paghi i 20 € con PayPal."

## Review Focus

1. **Numeri di telefono scritti in modi diversi** (`+39 338 123 4567`, `0039 338…`, `338-123-4567`, `(338) 1234567`, `+41 79…`): devono produrre lo stesso numero normalizzato quando sono lo stesso numero, e i numeri esteri restano validi. Test in Task 2.
2. **Doppio tocco sul pulsante "Prenota il posto"** (due richieste identiche quasi simultanee): una sola prenotazione, la seconda risposta mostra la stessa. Test in Task 3.
3. **Nomi con HTML o caratteri strani** (`<script>`, accenti, apostrofi come "D'Angelo"): salvati così come sono e mostrati come testo, mai interpretati, sia nella pagina admin sia nei biglietti renderizzati dal client. Test in Task 4 (API) e Task 7 (admin); il client usa solo `textContent`.
4. **Token salvato in `localStorage` di una prenotazione cancellata dall'admin**: l'API risponde 404 e il client lo toglie dall'elenco senza mostrare errori. Test in Task 4 (API) e Task 5 (helper `removeToken`).
5. **L'admin riduce il numero di giri sotto un giro occupato, o sposta qualcuno in un giro pieno/inesistente**: rifiutato con un messaggio chiaro, dati invariati. Test in Task 3.

---

## File Structure

```
navetta_capodanno/
├── package.json, tsconfig.json, wrangler.jsonc, vitest.config.ts
├── .gitignore                 node_modules, .wrangler, .dev.vars, .superpowers/, public/js/
├── .dev.vars.example          ADMIN_PASSWORD, SESSION_SECRET, PAYPAL_ME_USER per lo sviluppo locale
├── README.md                  passi di setup per l'admin (Task 8)
├── CREDITS.md                 licenze di font e modello 3D
├── migrations/0001_init.sql   schema bookings + settings
├── src/
│   ├── index.tsx              crea l'app Hono, monta le rotte, esporta default
│   ├── env.ts                 tipo Bindings
│   ├── config.ts              CAPACITY, PRICE_EUR, MAX_TRIPS, paypalUrl()
│   ├── lib/normalize.ts       cleanName, nameKey, normalizePhone
│   ├── lib/trips.ts           tripStates (puro)
│   ├── lib/token.ts           newToken
│   ├── lib/session.ts         cookie admin firmato HMAC
│   ├── db/bookings.ts         accesso a bookings (creazione atomica, move, ecc.)
│   ├── db/settings.ts         getSettings, updateSettings
│   ├── routes/public.tsx      GET /, GET /p/:token, /api/bookings*
│   ├── routes/admin.tsx       /admin*
│   └── views/                 Layout.tsx, PublicPage.tsx, TripTicket.tsx, AdminPage.tsx, LoginPage.tsx
├── client/
│   ├── tokens.ts              helper puri su Storage
│   ├── booking.ts             modulo + biglietti personali
│   ├── sceneState.ts          mappa progresso scroll → stato scena (puro)
│   └── scene.ts               scena Three.js
├── public/                    asset statici (Workers Static Assets)
│   ├── css/site.css, css/admin.css
│   ├── fonts/Archivo[wdth,wght].woff2
│   ├── models/car.glb
│   ├── img/hero-fallback.webp
│   └── js/                    output esbuild (generato, non versionato)
└── test/                      *.test.ts + apply-migrations.ts
```

## Interfacce condivise (riferimento per tutti i task)

```ts
// src/env.ts
export type Bindings = { DB: D1Database; ASSETS: Fetcher; ADMIN_PASSWORD: string; SESSION_SECRET: string; PAYPAL_ME_USER: string };

// src/config.ts
export const CAPACITY = 6, PRICE_EUR = 20, MAX_TRIPS = 20;
export function paypalUrl(user: string): string; // `https://paypal.me/${user}/20EUR`

// src/db/*
export type Direction = 'out' | 'ret';
export type Booking = { id: number; token: string; name: string; phone: string | null;
  outTrip: number; retTrip: number; paid: boolean; createdAt: string; paidAt: string | null };
export type Settings = { outTrips: number; retTrips: number; bookingsOpen: boolean };
export type Board = { settings: Settings; out: number[]; ret: number[] }; // out[i] = persone nel giro i+1

// API pubblica: mai name di altri, mai phone
export type BookingView = { token: string; name: string; outTrip: number; retTrip: number; paid: boolean };

// src/lib/trips.ts
export type TripView = { n: number; taken: number; free: number; state: 'full' | 'open' | 'partial' | 'locked' };
```

---

### Task 1: scheletro del progetto, schema D1, test che girano

**Files:**
- Create: `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `.gitignore`, `.dev.vars.example`, `migrations/0001_init.sql`, `src/index.tsx`, `src/env.ts`, `src/config.ts`, `test/apply-migrations.ts`, `test/smoke.test.ts`

**Interfaces:**
- Produces: `app` Hono esportato da `src/index.tsx` (`export default app`), `Bindings`, costanti di `config.ts`, tabelle `bookings` e `settings`.

- [ ] **Step 1: inizializza repository e progetto.** `git init` nella cartella `navetta_capodanno`; partire dal template ufficiale Hono per Workers (`npm create hono@latest` → `cloudflare-workers`) oppure equivalente a mano. Dipendenze dev: `wrangler`, `vitest`, `@cloudflare/vitest-pool-workers`, `esbuild`, `@cloudflare/workers-types`. Dipendenze: `hono`, `three`. Script npm:
  - `dev`: `npm run build:client && wrangler dev`
  - `build:client`: `esbuild client/booking.ts client/scene.ts --bundle --minify --format=esm --outdir=public/js`
  - `build`: `npm run build:client`
  - `test`: `vitest run`
  - `deploy`: `wrangler d1 migrations apply navetta-db --remote && wrangler deploy`
- [ ] **Step 2: `wrangler.jsonc`.** `name: "navetta-capodanno"`, `main: "src/index.tsx"`, `compatibility_date` di oggi, `assets: { directory: "./public", binding: "ASSETS" }`, `d1_databases: [{ binding: "DB", database_name: "navetta-db", database_id: "<da compilare>", migrations_dir: "migrations" }]`, `vars: { PAYPAL_ME_USER: "" }`.
- [ ] **Step 3: `migrations/0001_init.sql`.** Lo schema della spec §8.1 con `name_key TEXT NOT NULL`, `phone TEXT` (nullable), `UNIQUE (phone, name_key)`, indici su `out_trip` e `ret_trip`, e `INSERT INTO settings (id) VALUES (1);`.
- [ ] **Step 4: configura Vitest** seguendo la ricetta "D1 migrations" della documentazione Cloudflare per `@cloudflare/vitest-pool-workers` (in `vitest.config.ts` legge le migrazioni con `readD1Migrations` e le passa come binding `TEST_MIGRATIONS`; `test/apply-migrations.ts` chiama `applyD1Migrations(env.DB, env.TEST_MIGRATIONS)`). Binding di test: `ADMIN_PASSWORD: "test-pass"`, `SESSION_SECRET: "test-secret"`, `PAYPAL_ME_USER: "amico"`.
- [ ] **Step 5: scrivi il test di fumo** `test/smoke.test.ts`:

```ts
it('settings row exists with defaults', async () => {
  const s = await env.DB.prepare('SELECT out_trips, ret_trips, bookings_open FROM settings WHERE id = 1').first();
  expect(s).toEqual({ out_trips: 4, ret_trips: 4, bookings_open: 1 });
});
it('GET /health responds ok', async () => {
  const r = await SELF.fetch('https://x/health');
  expect(r.status).toBe(200);
});
```

- [ ] **Step 6: esegui** `npm test`: deve fallire perché manca `/health`.
- [ ] **Step 7: aggiungi `GET /health` → `"ok"`** in `src/index.tsx` (resta per i controlli post-deploy).
- [ ] **Step 8: esegui** `npm test`: deve passare.
- [ ] **Step 9: commit** `chore: scaffold Hono worker with D1 schema and test setup` (includere anche `Claude-outputs/`).

---

### Task 2: logica pura (normalizzazione, stati dei giri, token)

**Files:**
- Create: `src/lib/normalize.ts`, `src/lib/trips.ts`, `src/lib/token.ts`
- Test: `test/normalize.test.ts`, `test/trips.test.ts`

**Interfaces:**
- Produces:
  - `cleanName(raw: string): string | null`: trim, spazi multipli → uno; `null` se la lunghezza non è 2–60.
  - `nameKey(name: string): string`: `cleanName` in minuscolo, accenti preservati.
  - `normalizePhone(raw: string): string | null`: rimuove spazi, `-`, `.`, `(`, `)`; `00` iniziale → `+`; se non inizia con `+`, antepone `+39`; valido se dopo `+` ci sono 8–15 cifre, altrimenti `null`.
  - `tripStates(counts: number[]): TripView[]`
  - `newToken(): string`: 16 byte da `crypto.getRandomValues`, base64url senza padding.

- [ ] **Step 1: scrivi i test di normalizzazione**, con almeno:

```ts
expect(normalizePhone('338 123 4567')).toBe('+393381234567');
expect(normalizePhone('+39 338-123-4567')).toBe('+393381234567');
expect(normalizePhone('0039 (338) 123.4567')).toBe('+393381234567');
expect(normalizePhone('+41 79 123 45 67')).toBe('+41791234567');
expect(normalizePhone('12345')).toBeNull();
expect(normalizePhone('ciao')).toBeNull();
expect(cleanName('  Marco   Rossi ')).toBe('Marco Rossi');
expect(cleanName(' ')).toBeNull();
expect(cleanName('a'.repeat(61))).toBeNull();
expect(nameKey("Lucia D'Angelo")).toBe(nameKey("  lucia   d'angelo"));
```

- [ ] **Step 2: scrivi i test di `tripStates`**:

```ts
expect(tripStates([6, 2, 0, 0]).map(t => t.state)).toEqual(['full', 'open', 'locked', 'locked']);
expect(tripStates([0, 0]).map(t => t.state)).toEqual(['open', 'locked']);
expect(tripStates([5, 6, 3, 0]).map(t => t.state)).toEqual(['open', 'full', 'partial', 'locked']); // buchi dopo cancellazioni
expect(tripStates([6, 6]).map(t => t.state)).toEqual(['full', 'full']);
expect(tripStates([6, 2])[1]).toMatchObject({ n: 2, taken: 2, free: 4 });
```

  Regola: `full` se `taken === 6`; `open` per il giro di numero più basso con `taken < 6`; `partial` per gli altri giri non pieni con `taken > 0`; `locked` per i giri vuoti dopo il primo aperto.
- [ ] **Step 3: esegui** `npm test`: falliscono.
- [ ] **Step 4: implementa** i tre moduli.
- [ ] **Step 5: esegui** `npm test`: passano.
- [ ] **Step 6: commit** `feat: name/phone normalization, trip states, tokens`

---

### Task 3: accesso ai dati, con assegnazione atomica

**Files:**
- Create: `src/db/bookings.ts`, `src/db/settings.ts`
- Test: `test/db.test.ts`

**Interfaces:**
- Consumes: `newToken`, `cleanName`, `nameKey` (Task 2), `CAPACITY`, `MAX_TRIPS`.
- Produces:
  - `getSettings(db): Promise<Settings>`
  - `updateSettings(db, s: Settings): Promise<{ ok: true } | { ok: false; dir: Direction; minTrips: number }>`: rifiuta se `outTrips`/`retTrips` scende sotto il giro occupato più alto; clamp 1..`MAX_TRIPS` validato dal chiamante.
  - `getBoard(db): Promise<Board>`
  - `createBooking(db, input: { name: string; phone: string | null; ignoreClosed?: boolean }): Promise<{ status: 'created' | 'existing'; booking: Booking } | { status: 'sold_out' | 'closed' }>`: `name` già pulito, `phone` già normalizzato. `ignoreClosed` lo usa l'admin.
  - `getBookingByToken(db, token): Promise<Booking | null>`
  - `listBookings(db): Promise<Booking[]>`: ordinate per `out_trip`, poi `created_at`.
  - `setPaid(db, id: number, paid: boolean): Promise<boolean>`: imposta o azzera `paid_at`.
  - `moveBooking(db, id: number, dir: Direction, toTrip: number): Promise<'ok' | 'full' | 'invalid' | 'not_found'>`
  - `deleteBooking(db, id: number): Promise<boolean>`

- [ ] **Step 1: scrivi i test** in `test/db.test.ts`:
  - `assigns lowest free trip in each direction`: 7 prenotazioni → le prime 6 hanno `outTrip 1, retTrip 1`, la settima `2, 2`.
  - `never exceeds capacity under concurrency`: `Promise.all` di 30 `createBooking` con nomi diversi e settings 4+4 → esattamente 24 `created`, 6 `sold_out`; `getBoard` → `out` e `ret` tutti `[6,6,6,6]`.
  - `same phone different name is allowed, same name+phone returns existing`: (`Marco Rossi`, `+39338…`) e (`Giulia Bianchi`, stesso numero) → entrambi `created`; poi `marco  rossi` con lo stesso numero → `existing` con lo stesso token.
  - `double tap creates one booking`: `Promise.all` di 2 `createBooking` identici → un `created` e un `existing`, stesso token, `listBookings` di lunghezza 1.
  - `refuses when closed unless ignoreClosed`: `bookingsOpen false` → `closed`; con `ignoreClosed: true` → `created`.
  - `deleted seat is reused by next booking`: riempi il giro 1, prenota la persona 7 (giro 2), elimina una persona del giro 1, prenota → `outTrip 1`.
  - `moveBooking`: verso un giro con posto libero → `'ok'`; verso un giro pieno → `'full'`; verso giro 9 con 4 configurati → `'invalid'`; id inesistente → `'not_found'`; dopo i rifiuti i dati sono invariati.
  - `updateSettings refuses going below an occupied trip`: una persona spostata nel giro 3 di andata → `updateSettings({outTrips: 2, …})` restituisce `{ ok: false, dir: 'out', minTrips: 3 }`; `{outTrips: 3}` è ok.
  - `setPaid toggles paid and paid_at`.
- [ ] **Step 2: esegui** `npm test`: falliscono.
- [ ] **Step 3: implementa `createBooking`.** Prima cerca un doppione per `(phone, name_key)`: se esiste → `existing` (con `phone` null il doppione si cerca per `name_key` e `phone IS NULL`). Poi inserisci con **una sola istruzione** che calcola i giri liberi, così l'atomicità è garantita dalla serializzazione delle scritture in D1:

```sql
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 20),
s AS (SELECT out_trips, ret_trips, bookings_open FROM settings WHERE id = 1),
o AS (SELECT MIN(n) AS n FROM seq, s WHERE n <= s.out_trips
        AND (SELECT COUNT(*) FROM bookings WHERE out_trip = seq.n) < 6),
r AS (SELECT MIN(n) AS n FROM seq, s WHERE n <= s.ret_trips
        AND (SELECT COUNT(*) FROM bookings WHERE ret_trip = seq.n) < 6)
INSERT INTO bookings (token, name, name_key, phone, out_trip, ret_trip)
SELECT ?1, ?2, ?3, ?4, o.n, r.n FROM o, r, s
WHERE o.n IS NOT NULL AND r.n IS NOT NULL AND (s.bookings_open = 1 OR ?5 = 1)
```

  Se `meta.changes === 0`, rileggi le impostazioni per distinguere `closed` da `sold_out`. Se l'INSERT fallisce per il vincolo UNIQUE (doppio tocco in corsa), rileggi e restituisci `existing`. Nota: con `phone` NULL il vincolo UNIQUE non scatta, quindi solo l'admin può creare righe senza telefono.
- [ ] **Step 4: implementa `moveBooking`** con un `UPDATE … WHERE id = ? AND ?toTrip <= (trips configurati) AND (SELECT COUNT(*) … = ?toTrip) < 6`; se `changes === 0`, distingui `not_found` / `invalid` / `full` con una lettura. Implementa il resto in modo diretto.
- [ ] **Step 5: esegui** `npm test`: passano.
- [ ] **Step 6: commit** `feat: D1 data access with atomic trip assignment`

---

### Task 4: API pubblica

**Files:**
- Create: `src/routes/public.tsx` (solo la parte API in questo task)
- Modify: `src/index.tsx`
- Test: `test/api.test.ts`

**Interfaces:**
- Consumes: Task 2 e 3.
- Produces:
  - `POST /api/bookings`, body JSON `{ name: string; phone: string; website?: string }` (`website` è l'honeypot):
    - `201 { created: true, booking: BookingView }`
    - `200 { created: false, booking: BookingView }` per un doppione
    - `400 { errors: { name?: string; phone?: string } }`
    - `409 { error: 'sold_out' | 'closed', message: 'Posti esauriti.' | 'Prenotazioni chiuse.' }`
    - honeypot pieno → `400 { errors: {} }` senza scrivere nulla
  - `GET /api/bookings/:token` → `200 BookingView` oppure `404`.
  - Testi degli errori: nome → "Scrivi nome e cognome (da 2 a 60 caratteri)."; telefono → "Scrivi un numero di telefono valido, ad esempio 338 123 4567."

- [ ] **Step 1: scrivi i test:**
  - `creates booking and returns view without phone`: 201, `booking` con le chiavi esatte `['name','outTrip','paid','retTrip','token']` (ordinate).
  - `validation errors in Italian`: nome `" "` e telefono `"abc"` → 400 con entrambi i messaggi esatti.
  - `duplicate returns 200 with same token`.
  - `sold out and closed return 409 with message`.
  - `honeypot does not store`: `website: "x"` → 400 e `listBookings` vuoto.
  - `stores HTML-looking names verbatim`: nome `<b>Ugo</b>` → `GET /api/bookings/:token` restituisce `name === '<b>Ugo</b>'` (l'escape è compito di chi mostra il dato).
  - `unknown token is 404`.
- [ ] **Step 2: esegui** `npm test`: falliscono.
- [ ] **Step 3: implementa le rotte.**
- [ ] **Step 4: esegui** `npm test`: passano.
- [ ] **Step 5: commit** `feat: public booking API`

---

### Task 5: pagina pubblica (biglietti dei giri + modulo + biglietti personali)

**Files:**
- Create: `src/views/Layout.tsx`, `src/views/PublicPage.tsx`, `src/views/TripTicket.tsx`, `public/css/site.css`, `public/fonts/…`, `client/tokens.ts`, `client/booking.ts`
- Modify: `src/routes/public.tsx`
- Test: `test/page.test.ts`, `test/tokens.test.ts`

**Interfaces:**
- Consumes: `getBoard`, `tripStates`, `paypalUrl`, l'API del Task 4.
- Produces:
  - `GET /` e `GET /p/:token` (HTML). `/p/:token` rende la stessa pagina con `<main data-token="…">`.
  - Il markup dell'hero (`#intro > .stage` con `canvas#scene`, `.title`, `.hint`, `.fade`, più `<img class="hero-fallback">`) che il Task 6 anima.
  - `client/tokens.ts`: `readTokens(s: Storage): string[]`, `addToken(s: Storage, t: string): void` (senza duplicati, in coda), `removeToken(s: Storage, t: string): void`; chiave `navetta.tokens`, JSON array; un JSON corrotto viene letto come `[]`.
  - Attributi su `<main>`: `data-paypal` (URL PayPal completo) e `data-state` (`open` | `sold_out` | `closed`).

- [ ] **Step 1: scrivi i test della pagina:**
  - `renders trips with states`: con 6 prenotazioni + 2, `GET /` contiene "Completo", "4 posti liberi", "Si apre quando il giro 2 è pieno" e i titoli "Andata" e "Ritorno".
  - `never shows passenger names`: prenota `Zebedeo Unico`; la pagina non contiene `Zebedeo`.
  - `closed state`: con `bookingsOpen false` contiene "Prenotazioni chiuse" e non contiene il pulsante "Prendi il tuo posto".
  - `sold out state`: tutto pieno → "Posti esauriti".
  - `/p/:token sets data-token`.
- [ ] **Step 2: scrivi i test di `tokens.ts`** con uno Storage finto in memoria: aggiunta, niente duplicati, rimozione, JSON corrotto → `[]`.
- [ ] **Step 3: esegui** `npm test`: falliscono.
- [ ] **Step 4: implementa le view.** Il markup e il CSS dei biglietti vanno ripresi dall'anteprima approvata (sezione `main` di `anteprima-3d.html`). Ogni `TripTicket` ha un `aria-label`, ad esempio "Giro 2, 2 posti presi su 6". Testi esatti dalle Global Constraints. Archivo self-hosted (file variabile OFL da google/fonts su GitHub, annotato in `CREDITS.md`), `@font-face` con `font-stretch: 62% 125%`.
- [ ] **Step 5: implementa `client/booking.ts`:**
  - All'avvio legge i token, chiama `GET /api/bookings/:token` per ciascuno, toglie quelli in 404 (`removeToken`) e rende un biglietto personale per ognuno: nome, "Andata giro N", "Ritorno giro M", stato con timbro, pulsante "Paga 20 € con PayPal" (solo se non pagato, `target=_blank`, `rel=noopener`), link personale `/p/<token>` con "Copia link" (Clipboard API).
  - Se esistono biglietti, il pulsante principale diventa "Prenota un altro posto".
  - Invio del modulo → `POST /api/bookings`; con 200/201 aggiunge il token e rende il biglietto; con 400 mostra gli errori accanto ai campi; con 409 mostra il messaggio.
  - Con `data-token` presente, chiama `addToken` all'avvio.
  - Tutto il testo inserito con `textContent`, mai `innerHTML` con dati.
- [ ] **Step 6: esegui** `npm test`: passano.
- [ ] **Step 7: verifica manuale.** `npm run dev`; da 375×812 e da desktop: prenotazione, biglietto personale, ricarica pagina, "Prenota un altro posto", doppione, link PayPal corretto, nome `<b>x</b>` mostrato come testo.
- [ ] **Step 8: commit** `feat: public page with trip tickets and personal tickets`

---

### Task 6: intro 3D

**Files:**
- Create: `client/sceneState.ts`, `client/scene.ts`, `public/models/car.glb`, `public/img/hero-fallback.webp`, `CREDITS.md`
- Modify: `public/css/site.css`, `src/views/PublicPage.tsx` (caricamento script)
- Test: `test/sceneState.test.ts`

**Interfaces:**
- Consumes: il markup hero del Task 5.
- Produces: `sceneState(p: number): { carZ: number; titleOpacity: number; hintOpacity: number; fadeOpacity: number; brake: number }`, con `p` limitato a 0..1. Valori dell'anteprima approvata, dove `smooth(a,b,v)` è uno smoothstep:
  - `carZ = -(p ** 2.3) * 150`
  - `titleOpacity = 1 - smooth(.04, .3, p)`
  - `hintOpacity = 1 - smooth(0, .08, p)`
  - `fadeOpacity = smooth(.78, 1, p)`
  - `brake = 1 - .35 * smooth(0, .08, p)`

- [ ] **Step 1: scrivi i test:**

```ts
expect(sceneState(0)).toMatchObject({ carZ: -0, titleOpacity: 1, hintOpacity: 1, fadeOpacity: 0, brake: 1 });
expect(sceneState(1)).toMatchObject({ carZ: -150, titleOpacity: 0, hintOpacity: 0, fadeOpacity: 1 });
expect(sceneState(1).brake).toBeCloseTo(0.65);
expect(sceneState(-1)).toEqual(sceneState(0));
expect(sceneState(2)).toEqual(sceneState(1));
```

- [ ] **Step 2: esegui** `npm test`: fallisce.
- [ ] **Step 3: implementa `sceneState`.** Esegui `npm test`: passa.
- [ ] **Step 4: procurati il modello.** Un'auto low-poly con licenza CC0 (es. Kenney "Car Kit"). **Chiedi all'utente il permesso prima di scaricare**, indicando file, fonte e dimensione. Verifica la licenza e annotala in `CREDITS.md`. Se non è possibile, costruisci l'auto con primitive come nello spike. La carrozzeria si ricolora in `#E3EAD2`.
- [ ] **Step 5: implementa `client/scene.ts`.** Ricrea la scena dello spike: strada, mezzeria, lampioni con alone, stelle, nebbia `#161C2A`, luci posteriori con alone, fari, ruote che girano in base a `carZ`, vibrazione al minimo solo con `p ≈ 0`. Usa `sceneState` per tutto ciò che dipende dallo scroll. Altri requisiti:
  - `GLTFLoader` da `three/examples/jsm`.
  - Pixel ratio massimo 2; con un aspect stretto (< 0.8) FOV 58, altrimenti 40.
  - Il modulo si carica con `<script type="module" src="/js/scene.js" defer>`; un suo errore non deve toccare `booking.js`.
- [ ] **Step 6: implementa la riserva.** Se c'è `prefers-reduced-motion: reduce` o WebGL non è disponibile, nascondi il canvas e mostra `img.hero-fallback`. La sezione `#intro` torna alta uno schermo tramite una classe CSS `.no-3d` su `<html>`, impostata da un piccolo script inline nel `<head>` per evitare salti. Genera `hero-fallback.webp` con uno screenshot della scena a `p = 0` (1280×800, qualità ~80).
- [ ] **Step 7: verifica il peso.** Esegui `npm run build:client`. `public/js/scene.js` più `car.glb`, compressi (gzip), devono stare sotto circa 800 KB: controllalo con `gzip -c file | wc -c`.
- [ ] **Step 8: verifica manuale.** `npm run dev`, con viewport mobile e desktop: la macchina parte e torna indietro scrollando, il passaggio all'asfalto è senza stacco. Con "riduci animazioni" (emulato) appare l'immagine statica e la prenotazione funziona. Prova anche con `scene.js` bloccato: la prenotazione deve funzionare lo stesso.
- [ ] **Step 9: commit** `feat: scroll-driven 3D intro with static fallback`

---

### Task 7: pagina admin

**Files:**
- Create: `src/lib/session.ts`, `src/routes/admin.tsx`, `src/views/AdminPage.tsx`, `src/views/LoginPage.tsx`, `public/css/admin.css`
- Modify: `src/index.tsx`
- Test: `test/session.test.ts`, `test/admin.test.ts`

**Interfaces:**
- Consumes: Task 2 e 3.
- Produces:
  - `createSession(secret: string, now: number): Promise<string>` restituisce il valore del cookie `${exp}.${hmacBase64url(exp)}`, con `exp = now + 30 giorni`.
  - `verifySession(value: string | undefined, secret: string, now: number): Promise<boolean>`.
  - Cookie `admin_session`: `HttpOnly; Secure; SameSite=Strict; Path=/admin; Max-Age=2592000`.
  - Rotte, tutte con form HTML, POST e redirect 303 a `/admin` (con eventuale `?msg=`):
    - `GET /admin` mostra il login senza sessione valida, altrimenti il pannello.
    - `POST /admin/login` (`password`) e `POST /admin/logout`.
    - `POST /admin/bookings` (`name`, `phone` facoltativo) per l'aggiunta a mano con `ignoreClosed: true`.
    - `POST /admin/bookings/:id/paid` (`paid=1|0`).
    - `POST /admin/bookings/:id/move` (`dir=out|ret`, `trip`).
    - `POST /admin/bookings/:id/delete`.
    - `POST /admin/settings` (`outTrips`, `retTrips`, `bookingsOpen`).
  - Middleware su tutti i POST `/admin/*` tranne il login: sessione valida, altrimenti 401. Inoltre l'header `Origin`, se presente, deve coincidere con l'origine della richiesta, altrimenti 403.

- [ ] **Step 1: scrivi i test della sessione:** valida, scaduta, firma alterata, `undefined`.
- [ ] **Step 2: scrivi i test dell'admin:**
  - `wrong password shows "Password sbagliata."`, senza cookie impostato.
  - `actions require session`: POST senza cookie restituisce 401.
  - `cross-origin POST is rejected`: con cookie valido e `Origin: https://evil.example` restituisce 403.
  - `panel lists people by trip and escapes names`: nome `<script>x</script>` → l'HTML contiene `&lt;script&gt;` e non `<script>x`.
  - `mark paid, move, delete, add manual without phone`: ognuno con effetto verificato nel DB.
  - `move to full trip shows message`: redirect con `msg` e testo "Il giro N è pieno.".
  - `settings below occupied trip shows message`: "Ci sono persone nel giro N di andata: non puoi scendere sotto N giri." (o "di ritorno").
  - `summary shows totals`: "Prenotati", "Pagati", "Da pagare" e l'incasso ricevuto/atteso in euro (N × 20 €).
- [ ] **Step 3: esegui** `npm test`: falliscono.
- [ ] **Step 4: implementa.** La password va confrontata con `ADMIN_PASSWORD` confrontando gli HMAC dei due valori, non le stringhe in chiaro.
  - Pannello: carattere di sistema, sfondo chiaro, nessuna decorazione.
  - Ogni persona mostra il link `tel:` e `https://wa.me/<numero senza +>`.
  - Prima di eliminare, chiedi conferma con `onsubmit="return confirm('Eliminare la prenotazione di <nome>? Il posto torna libero.')"`; il nome va escapato per il contesto JS.
  - Lo spostamento usa un `<select>` con i giri che hanno posti liberi.
- [ ] **Step 5: esegui** `npm test`: passano.
- [ ] **Step 6: verifica manuale.** Con `npm run dev`, da telefono: login, segna pagato (il biglietto personale mostra "Pagato" dopo una ricarica), sposta, elimina (il biglietto sparisce dal browser del passeggero), impostazioni, logout.
- [ ] **Step 7: commit** `feat: minimal admin panel`

---

### Task 8: messa online e guida per l'admin

**Files:**
- Create: `README.md`
- Modify: `wrangler.jsonc` (`database_id`), `.dev.vars.example`

**Interfaces:**
- Consumes: tutto.
- Produces: sito online su `navetta-capodanno.<sottodominio>.workers.dev` con deploy automatico da `main`.

- [ ] **Step 1: scrivi `README.md`.** Sono passi da far eseguire all'utente, in italiano e numerati, perché richiedono i suoi account:
  1. Creare l'account Cloudflare (gratuito).
  2. Creare il repository GitHub (privato va bene) e fare il push del progetto.
  3. `npx wrangler login`, poi `npx wrangler d1 create navetta-db`, e copiare il `database_id` in `wrangler.jsonc`, con commit.
  4. Su Cloudflare, in Workers & Pages → Create → Import a repository: collegare GitHub e scegliere il repository.
     - Build command: `npm run build`.
     - Deploy command: `npm run deploy`.
     - Branch: `main`.
  5. Nelle impostazioni del Worker: secret `ADMIN_PASSWORD`, `SESSION_SECRET` (una stringa casuale lunga) e variabile `PAYPAL_ME_USER`. Per lo sviluppo locale, copiare `.dev.vars.example` in `.dev.vars`.
  6. Fare un push e attendere il deploy; aprire `/health`, poi il sito.
  7. Fare una prenotazione di prova, eliminarla dall'admin, impostare il numero di giri e condividere il link su WhatsApp.
- [ ] **Step 2: verifica il build localmente.** `npm test` deve risultare tutto verde; `npm run build && npx wrangler deploy --dry-run` deve terminare senza errori.
- [ ] **Step 3: commit** `docs: setup and deploy guide`
- [ ] **Step 4: con l'utente, dopo i suoi passi 1–5:** verifica che il primo deploy automatico sia andato a buon fine. Poi esegui la lista di controllo finale sul sito online, da telefono reale: intro 3D, prenotazione completa fino a PayPal, biglietto personale, admin.

---

## Self-review (fatta)

- **Copertura della spec:**
  - §5.1–5.3 → Task 2 e 3
  - §5.4 → Task 5 (PayPal) e Task 7 (pagato)
  - §5.5–5.6 → Task 2, 3, 4 e 5
  - §5.7 → Task 3, 5 e 7
  - §6.1 → Task 6
  - §6.2–6.3 → Task 5
  - §7 → Task 7
  - §8 → Task 1 e 8
  - §8.3 → Task 4 (honeypot ed escape) e Task 7
  - §9 → test in ogni task
  - §11 → Task 8
- **Coerenza dei tipi:** `Booking`, `BookingView`, `Board`, `Settings`, `TripView` e `Direction` sono definiti una sola volta (sezione "Interfacce condivise") e usati con gli stessi nomi in tutti i task.
- **Review Focus:** ognuna delle 5 voci ha il suo test nel task indicato.
