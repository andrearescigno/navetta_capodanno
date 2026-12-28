# Riorganizzare i giri con un agente: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** raccogliere le vie di carico e scarico, scaricare un JSON con prompt per un agente e importare la sua risposta per riorganizzare i giri.

**Architecture:** colonne facoltative in D1 per vie e ordine delle fermate. La logica di export e validazione è pura e sta in `src/lib/plan.ts`; le rotte admin la usano per scaricare, mostrare l'anteprima e applicare. L'applicazione è un'unica istruzione SQL, quindi avviene tutta o per niente.

**Tech Stack:** quello esistente (Hono JSX, D1, Vitest). Nessuna dipendenza nuova.

**Spec:** [`2026-12-28-ottimizza-giri-design.md`](2026-12-28-ottimizza-giri-design.md)

## Global Constraints

- Interfaccia in italiano, frasi in minuscolo normale. Admin usabile da Safari su iPhone: controlli alti almeno 44 px, testo e sfondo sempre dichiarati.
- `CAPACITY = 6` per giro; numero massimo di giri preso dalle impostazioni.
- Vie da 5 a 120 caratteri. Obbligatorie nel modulo pubblico, facoltative in admin.
- Vie e telefoni mai nelle pagine o nell'API pubbliche. Nessun indirizzo reale nel repository: nei test solo indirizzi inventati.
- Ogni rotta nuova richiede la sessione admin; i POST anche la stessa origine (middleware esistente).
- Nessun push su `main` senza il sì dell'utente.

## Review Focus

1. **Risposta dell'agente dentro un blocco di codice o con testo intorno:** viene letta lo stesso. Task 5.
2. **Caricato per sbaglio il file scaricato invece della risposta:** messaggio che lo dice, nulla cambia. Task 5.
3. **Prenotazione aggiunta o eliminata tra anteprima e conferma:** l'import si ferma, nulla cambia. Task 5 e 6.
4. **Stesso `id` scritto come numero e come testo (`12` e `"12"`):** riconosciuto come doppione. Task 5.
5. **Via con HTML o virgolette:** mostrata come testo in admin e nell'anteprima. Task 3 e 6.

## File

| File | Compito |
|---|---|
| `migrations/0003_addresses.sql` | colonne nuove |
| `src/lib/normalize.ts` | `cleanAddress` |
| `src/db/bookings.ts` | vie, fermate, `setAddress`, `applyPlan` |
| `src/db/settings.ts` | `getRoute`, `setRoute` |
| `src/lib/plan.ts` (nuovo) | vie mancanti, export, validazione della risposta |
| `src/lib/prompt.ts` (nuovo) | testo del prompt |
| `src/views/PlanSection.tsx` (nuovo) | sezione "Organizza i giri" |
| `src/views/PlanPreview.tsx` (nuovo) | anteprima dell'import |
| `src/routes/*.tsx`, `src/views/AdminPage.tsx`, `src/views/PublicPage.tsx`, CSS | collegamenti e campi |

---

### Task 1: Dati

**Files:** Create `migrations/0003_addresses.sql`; Modify `src/lib/normalize.ts`, `src/db/bookings.ts`, `src/db/settings.ts`, `test/apply-migrations.ts`; Test `test/normalize.test.ts`, `test/db.test.ts`, `test/migrations.test.ts`

**Interfaces, produce:**
- `cleanAddress(raw: string): string | null`
- `Booking` con in più `pickup: string | null; dropoff: string | null; outStop: number | null; retStop: number | null`
- `createBooking(db, { ..., pickup?: string | null, dropoff?: string | null })`: salva solo le vie dei tratti del biglietto
- `setAddress(db, id: number, dir: Direction, address: string | null): Promise<boolean>`: `false` se la persona non esiste o non ha quel tratto
- `type Route = { start: string; party: string }`, `getRoute(db): Promise<Route>`, `setRoute(db, r: Route): Promise<void>`. `Settings` non cambia.

- [ ] **Step 1: test che falliscono**

```ts
// normalize
expect(cleanAddress('  Via  Roma 12,  Prova ')).toBe('Via Roma 12, Prova');
expect(cleanAddress('Via')).toBeNull();
expect(cleanAddress('x'.repeat(120))).toHaveLength(120);
expect(cleanAddress('x'.repeat(121))).toBeNull();
// db: 'stores only the addresses the ticket covers'
const b = created(await createBooking(db(), { ...person(), kind: 'out', pickup: 'Via Uno 1', dropoff: 'Via Due 2' }));
expect(b).toMatchObject({ pickup: 'Via Uno 1', dropoff: null, outStop: null, retStop: null });
// db: 'setAddress edits one direction and refuses the one not booked'
expect(await setAddress(db(), b.id, 'out', 'Via Tre 3')).toBe(true);
expect(await setAddress(db(), b.id, 'ret', 'Via Tre 3')).toBe(false);
expect(await setAddress(db(), b.id, 'out', null)).toBe(true);
// db: 'route addresses'
expect(await getRoute(db())).toEqual({ start: '', party: '' });
await setRoute(db(), { start: 'Via Casa 1', party: 'Via Festa 2' });
expect(await getRoute(db())).toEqual({ start: 'Via Casa 1', party: 'Via Festa 2' });
// db: 'moving someone by hand clears the stop'
// imposta out_stop = 1 via SQL, moveBooking(..., 'out', 2) → outStop null, retStop invariato
// migrations: '0003 keeps existing bookings': riga inserita dopo 0002, dopo 0003 è uguale, con le 4 colonne nuove null
```

- [ ] **Step 2:** `npx vitest run test/normalize.test.ts test/db.test.ts test/migrations.test.ts` → FAIL.
- [ ] **Step 3: migrazione**

```sql
ALTER TABLE bookings ADD COLUMN pickup TEXT;
ALTER TABLE bookings ADD COLUMN dropoff TEXT;
ALTER TABLE bookings ADD COLUMN out_stop INTEGER;
ALTER TABLE bookings ADD COLUMN ret_stop INTEGER;
ALTER TABLE settings ADD COLUMN start_address TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN party_address TEXT NOT NULL DEFAULT '';
```

- [ ] **Step 4:** implementare le funzioni sopra. `moveBooking` azzera anche `out_stop` o `ret_stop` del tratto spostato. In `apply-migrations.ts` il reset riporta i due indirizzi a `''`.
- [ ] **Step 5:** stesso comando → PASS. Commit `feat: store addresses and stop order`.

### Task 2: Modulo pubblico

**Files:** Modify `src/routes/public.tsx`, `src/views/PublicPage.tsx`, `public/css/site.css`; Test `test/api.test.ts`, `test/page.test.ts`, `test/trip.test.ts`

**Interfaces:** consuma `cleanAddress`, `createBooking`. Produce `MESSAGES.address = 'Scrivi via, numero civico e comune (da 5 a 120 caratteri).'`; campi JSON `pickup` e `dropoff`, chiavi di errore uguali.

- [ ] **Step 1: test che falliscono.** L'helper `post` di `api.test.ts` aggiunge `pickup: 'Via Uno 1', dropoff: 'Via Due 2'` come predefiniti.

```ts
// 'requires only the addresses the ticket covers'
expect((await post({ name: 'A Uno', phone: '3381234567', kind: 'out', dropoff: '' })).status).toBe(201);
expect((await post({ name: 'B Due', phone: '3381234567', kind: 'ret', pickup: '' })).status).toBe(201);
const r = await post({ name: 'C Tre', phone: '3381234567', kind: 'both', pickup: '', dropoff: 'Via' });
expect(r.status).toBe(400);
expect(await r.json()).toEqual({ errors: { pickup: MESSAGES.address, dropoff: MESSAGES.address } });
// page: la home contiene 'name="pickup"', 'name="dropoff"' e 'Serve per organizzare i giri. Non compare sul sito.'
// trip: con pickup 'Via Segreta 9' e dropoff 'Via Nascosta 8', né /, né /giro/andata/1, né /giro/ritorno/1, né /p/<token> li contengono
```

- [ ] **Step 2:** `npx vitest run test/api.test.ts test/page.test.ts test/trip.test.ts` → FAIL.
- [ ] **Step 3:** validare le vie solo per i tratti del biglietto. Nel modulo, dopo il telefono, due blocchi `<div data-dir="out">` e `<div data-dir="ret">` con etichetta, input (`maxlength=120`, `placeholder="Via Roma 12, Comune"`, `autocomplete="off"`) e `<p class="err" data-for="…">`; sotto, la nota della spec. Per nascondere il campo inutile basta il CSS, che copre anche il reset del modulo:

```css
.form:has(input[value=ret]:checked) [data-dir=out],
.form:has(input[value=out]:checked) [data-dir=ret] { display: none; }
```

- [ ] **Step 4:** stesso comando → PASS. Commit `feat: ask for pick-up and drop-off addresses`.

### Task 3: Vie in admin

**Files:** Modify `src/routes/admin.tsx`, `src/views/AdminPage.tsx`, `public/css/admin.css`; Test `test/admin.test.ts`

**Interfaces:** consuma `setAddress`, `getRoute`, `setRoute`, `cleanAddress`. Produce `POST /admin/bookings/:id/address` (`dir`, `address`); campi `startAddress` e `partyAddress` in `POST /admin/settings`; `AdminPage` riceve anche `route: Route`.

- [ ] **Step 1: test che falliscono**

```ts
// 'edits an address and shows it as text'
const r = await adminPost(`/admin/bookings/${id}/address`, { dir: 'out', address: '<b>Via "Uno"</b> 1' });
expect(r.headers.get('location')).toBe(`/admin?m=address_saved#out-${id}`);
const html = await panel();
expect(html).toContain('&lt;b&gt;Via');
expect(html).not.toContain('<b>Via');
// 'an empty address clears it, a short one is refused': '' → pickup null; 'Via' → pagina con MESSAGES.address, via invariata
// 'manual booking works with and without addresses': campi pickup/dropoff salvati; vuoti → null e la prenotazione si crea
// 'settings save the route and leave it alone when the fields are absent'
await adminPost('/admin/settings', { outTrips: '4', retTrips: '4', startAddress: 'Via Casa 1', partyAddress: 'Via Festa 2' });
await adminPost('/admin/settings', { outTrips: '5', retTrips: '4' });
expect(await getRoute(env.DB)).toEqual({ start: 'Via Casa 1', party: 'Via Festa 2' });
// 'people follow the stop order': due persone nel giro 1, out_stop 2 e 1 via SQL → il secondo compare prima; una terza senza fermata è ultima
```

- [ ] **Step 2:** `npx vitest run test/admin.test.ts` → FAIL.
- [ ] **Step 3:** sotto il nome mostrare "Carico: …" o "Scarico: …", oppure "Via mancante". In "Altre azioni" un modulo con campo e "Salva via". Nelle impostazioni "Indirizzo di partenza dell'auto" e "Indirizzo della festa"; una via non valida non salva nulla. Ordine: fermata, poi senza fermata, poi data di prenotazione.
- [ ] **Step 4:** stesso comando → PASS. Commit `feat: manage addresses in the admin panel`.

### Task 4: Scarica JSON

**Files:** Create `src/lib/prompt.ts`, `src/lib/plan.ts`, `src/views/PlanSection.tsx`, `test/plan.test.ts`; Modify `src/routes/admin.tsx`, `src/views/AdminPage.tsx`; Test `test/admin.test.ts`

**Interfaces, produce:**
- `PROMPT: string`: testo della spec alla lettera, senza `>` e grassetti, seguito dall'esempio di risposta della spec
- `missingAddresses(bookings: Booking[]): { name: string; dirs: Direction[] }[]`
- `buildExport(bookings: Booking[], settings: Settings, route: Route)`: oggetto con le chiavi della spec, `prompt` per prima
- `GET /admin/export`

- [ ] **Step 1: test che falliscono**

```ts
// plan: 'export has the prompt first and everyone's data'
const file = buildExport([booking({ id: 12, outTrip: 1, retTrip: null, pickup: 'Via Uno 1' })], settings, route);
expect(Object.keys(file)).toEqual(['prompt', 'partenza', 'festa', 'posti_per_giro', 'max_giri_andata', 'max_giri_ritorno', 'persone']);
expect(file.persone[0]).toEqual({ id: 12, nome: 'Marco Rossi', telefono: '+393381234567', biglietto: 'solo andata',
  via_carico: 'Via Uno 1', via_scarico: null, giro_andata: 1, giro_ritorno: null });
// plan: missingAddresses segnala solo i tratti prenotati
// admin: 'export needs a session': GET senza cookie, redirect manual → 303 verso /admin, corpo senza nomi
// admin: 'export needs both route addresses' → pagina con 'Prima scrivi nelle impostazioni gli indirizzi di partenza e della festa.'
// admin: 'export downloads': content-disposition 'attachment; filename="navetta-giri.json"', cache-control 'no-store', JSON valido
// admin: il pannello mostra 'Mancano le vie di: Uno Uno (andata, ritorno)' e, a prenotazioni aperte, 'Chiudi le prenotazioni prima di scaricare'
```

- [ ] **Step 2:** `npx vitest run test/plan.test.ts test/admin.test.ts` → FAIL.
- [ ] **Step 3:** implementare. Il JSON è indentato di 2 spazi. La sezione `#organize` "Organizza i giri" sta prima di "Aggiungi prenotazione" e ha una voce "Organizza" nel menu.
- [ ] **Step 4:** stesso comando → PASS. Commit `feat: export bookings with a prompt for the agent`.

### Task 5: Leggere e applicare la risposta

**Files:** Modify `src/lib/plan.ts`, `src/db/bookings.ts`; Test `test/plan.test.ts`, `test/db.test.ts`

**Interfaces, produce:**
- `type Stop = { id: number; trip: number; stop: number }`, `type Plan = { out: Stop[]; ret: Stop[]; notes: string[] }`
- `parsePlan(text: string, bookings: Booking[], settings: Settings): { ok: true; plan: Plan } | { ok: false; error: string }`
- `applyPlan(db, plan: Plan, seen: Booking[]): Promise<boolean>`: `false`, senza modifiche, se le prenotazioni non sono più quelle di `seen`

- [ ] **Step 1: test di `parsePlan`.** Base: persone 1 e 2 con andata e ritorno, 3 solo andata.

| Risposta | Esito |
|---|---|
| valida, con fermate `[2,1]` nel giro 1 | `out` contiene `{id:2,trip:1,stop:1}`, `{id:1,trip:1,stop:2}` |
| valida dentro ` ```json ` con testo prima e dopo | ok |
| `id` e `giro` come testo numerico | ok |
| `note` assente o con elementi non testuali | ok, solo i testi |
| non JSON, oppure senza `andata` o `ritorno` | "Il file non è nel formato previsto. Chiedi all'agente di restituire solo il JSON richiesto." |
| il file scaricato (ha `persone`) | "Questo è il file scaricato dal sito, non la risposta dell'agente." |
| manca la 2 al ritorno | "Manca Nome (ritorno). Se hai cambiato le prenotazioni, scarica di nuovo il JSON." |
| `id` 99 | "La persona con id 99 non è tra i prenotati. Se hai cambiato le prenotazioni, scarica di nuovo il JSON." |
| 1 ripetuta, anche come `"1"` | "Nome compare più volte all'andata." |
| 3 al ritorno | "Nome non ha prenotato il ritorno." |
| 7 persone in un giro | "Il giro 1 di andata ha 7 persone: il massimo è 6." |
| giro 0, 5 su 4 o 1.5 | "Il giro 5 di andata non esiste: puoi usare i giri da 1 a 4." |
| due voci con lo stesso giro | "Il giro 1 di andata compare più volte." |

- [ ] **Step 2: test di `applyPlan`**

```ts
// 'swaps two full trips': 12 persone, giri 1 e 2 di andata scambiati → true; nessuno perso, outTrip e outStop come nel piano, paid e token invariati
// 'changes nothing if a booking was added or deleted meanwhile' → false e listBookings identico a prima, nei due casi
// 'keeps one-way tickets one-way': solo andata → retTrip e retStop restano null
```

- [ ] **Step 3:** `npx vitest run test/plan.test.ts test/db.test.ts` → FAIL.
- [ ] **Step 4:** implementare. `parsePlan` legge dal primo `{` all'ultimo `}`. `applyPlan` usa una sola istruzione: `?1` è un JSON di righe `{id,out,outStop,ret,retStop}`, `?2` è la firma delle prenotazioni viste.

```sql
UPDATE bookings SET (out_trip, out_stop, ret_trip, ret_stop) = (
  SELECT value ->> 'out', value ->> 'outStop', value ->> 'ret', value ->> 'retStop'
  FROM json_each(?1) WHERE value ->> 'id' = bookings.id)
WHERE (SELECT group_concat(k) FROM (
  SELECT id || ':' || (out_trip IS NOT NULL) || ':' || (ret_trip IS NOT NULL) AS k FROM bookings ORDER BY id)) = ?2
```

- [ ] **Step 5:** stesso comando → PASS. Commit `feat: validate and apply the agent's answer`.

### Task 6: Importa JSON

**Files:** Create `src/views/PlanPreview.tsx`; Modify `src/routes/admin.tsx`, `src/views/PlanSection.tsx`, `public/css/admin.css`; Test `test/admin.test.ts`

**Interfaces:** consuma `parsePlan`, `applyPlan`. Produce `POST /admin/import` (multipart, campo `file`) e `POST /admin/import/apply` (campo `plan`, testo JSON).

- [ ] **Step 1: test che falliscono**

```ts
// 'preview shows the new trips and changes nothing': 200, contiene 'Era nel giro 1', le note con HTML come testo, 'Applica i nuovi giri'; listBookings invariato
// 'apply reorders and comes back to the panel': 303 verso /admin?m=imported#out, messaggio 'Giri riorganizzati.', ordine delle fermate nel pannello
// 'a bad file shows the reason and changes nothing': status 400, testo di parsePlan
// 'no file or one over 200 KB' → 400 'Scegli il file JSON con la risposta dell\'agente (massimo 200 KB).'
// 'booking deleted after the preview' → apply 400, giri invariati
// 'both routes need a session' → 401; origine diversa → 403
```

- [ ] **Step 2:** `npx vitest run test/admin.test.ts` → FAIL.
- [ ] **Step 3:** implementare. L'anteprima mostra per ogni tratto i giri con le fermate numerate, chi cambia giro, il totale di chi cambia, le note, "Applica i nuovi giri" e "Annulla" (link a `/admin`). `apply` ripete `parsePlan` sui dati attuali. Gli errori ridisegnano il pannello con il messaggio, senza passare testo nell'indirizzo. Se `applyPlan` è `false`: "Le prenotazioni sono cambiate. Scarica di nuovo il JSON."
- [ ] **Step 4:** stesso comando → PASS. Commit `feat: import reorganised rides from the admin panel`.

### Task 7: Verifica e pubblicazione

- [ ] **Step 1:** `npm test`, `npm run typecheck`, `npm run build` → tutto pulito.
- [ ] **Step 2:** con `wrangler dev` e database locale, in Chromium con schermo da iPhone: prenotare con ognuno dei tre biglietti, scaricare, importare una risposta valida e una sbagliata, controllare l'ordine e che le vie non siano nelle pagine pubbliche. Guardare gli screenshot di modulo, sezione admin e anteprima.
- [ ] **Step 3:** aggiungere al README l'uso di "Organizza i giri". Commit e push sul branch di sessione.
- [ ] **Step 4:** chiedere all'utente il sì per `main`. **Prima del push la migrazione 0003 deve arrivare al database online**, altrimenti il sito dà errore: il comando di deploy su Cloudflare deve essere `npm run deploy`, oppure l'utente lancia prima dal PC `npx wrangler d1 migrations apply navetta-db --remote`. La migrazione aggiunge solo colonne, quindi la versione attuale continua a funzionare anche dopo.
- [ ] **Step 5:** dopo il deploy, controllare la home online e la presenza dei campi nuovi, senza creare prenotazioni.
