# Navetta per Capodanno — Specifica di design

**Data:** 17 dicembre 2026
**Stato:** design approvato in conversazione; documento rivisto da un revisore "builder" e aggiornato
**Scadenza reale:** il sito deve essere online e condivisibile entro pochi giorni (Capodanno 2026/27).

---

## 1. Intento

Un gruppo di amici va a una festa di Capodanno. L'organizzatore (proprietario del sito, d'ora in poi "admin") fa da navetta con la macchina: più giri di andata e più giri di ritorno, **6 posti per giro**. Ogni passeggero contribuisce con **10 € per la sola andata, 15 € per il solo ritorno o 20 € per entrambi**, pagati via PayPal come favore tra amici (niente fatture, niente ricevute fiscali, nessun sistema di pagamento integrato).

Il sito sostituisce la lista a mano su WhatsApp: ognuno si prenota da solo, vede come si riempiono i giri, paga con il link PayPal dell'admin; l'admin vede tutto da una pagina riservata e segna chi ha pagato.

Il link verrà aperto quasi sempre da telefono, a partire da un messaggio WhatsApp.

## 2. Obiettivi, non-obiettivi, anti-obiettivi

**Obiettivi**
- Prenotazione in meno di un minuto, da telefono, senza registrazione.
- Pagina pubblica che mostra i giri di andata e di ritorno e quante persone ci sono in ciascuno.
- Assegnazione automatica dei giri secondo la regola "si riempie un giro alla volta".
- Pagina admin minimale per vedere le prenotazioni, segnare i pagamenti, spostare persone tra giri, cancellare prenotazioni e configurare il numero di giri.
- Costo zero: hosting e database sul piano gratuito di Cloudflare.
- Deploy automatico a ogni push su GitHub.
- Un'interfaccia curata e riconoscibile, non "da template".

**Non-obiettivi**
- Pagamenti integrati o verifica automatica del pagamento (il sito non può sapere se qualcuno ha pagato: lo segna l'admin a mano).
- Orari dei giri: conta solo l'ordine (Giro 1, Giro 2, …).
- Account utente, login per i passeggeri, email di conferma.
- Prenotazioni multiple in un colpo solo: **un posto per prenotazione**; chi prenota per un altro compila di nuovo il modulo con i dati dell'altra persona.
- Spostamento di giro fatto dal passeggero stesso.
- Multi-evento, multi-admin, internazionalizzazione (il sito è solo in italiano).

**Anti-obiettivi** (cose che renderebbero il progetto un fallimento anche se "funziona")
- Un giro con più di 6 persone a causa di due prenotazioni simultanee.
- I nomi dei passeggeri visibili pubblicamente.
- Una pagina pesante o che va a scatti sul telefono di qualcuno al punto da impedirgli di prenotarsi.
- Un aspetto generico da "sito generato" (gradienti, coriandoli, card tutte uguali).
- Qualunque costo ricorrente.

## 3. Vincoli

- **Hosting:** Cloudflare Workers, piano gratuito. Il sito è servito da `<nome>.<sottodominio>.workers.dev` (nessun dominio personalizzato previsto).
- **Deploy:** repository GitHub collegato a Cloudflare tramite **Workers Builds** (integrazione Git di Cloudflare). Ogni push su `main` esegue build e deploy. L'admin deve ancora creare l'account Cloudflare e collegare GitHub: il piano deve includere questi passi come istruzioni per lui.
- **Database:** Cloudflare **D1** (SQLite), piano gratuito. Nessun servizio esterno.
- **Pagamento:** link `paypal.me/<utente>/20EUR` dell'admin. Il nome utente PayPal è configurazione (variabile d'ambiente), non scritto nel codice.
- **Lingua:** tutta l'interfaccia in italiano.
- **Tempi:** pochi giorni. Preferire sempre la soluzione più semplice che funziona.

## 4. Approcci considerati

### 4.1 Framework

| Approccio | Pro | Contro |
|---|---|---|
| **A. Hono + HTML renderizzato lato server + poco JS** ✅ scelto | Nato per Workers, pochissimo codice, deploy semplice, pochi punti di rottura | Interattività da scrivere a mano (qui ne serve poca) |
| B. SvelteKit/Astro con adapter Cloudflare | UI più ricca e dinamica | Più configurazione, più modi in cui il build può fallire |
| C. Next.js su Workers (OpenNext) | Molto diffuso | Sovradimensionato, adapter extra, rischio limiti di dimensione del piano gratuito |

**Scelta: A (Hono).** L'aspetto curato si ottiene con il design (CSS, tipografia, scena 3D), non con il framework. Se un giorno servirà più dinamismo, database e logica restano uguali.

### 4.2 Database

| Approccio | Note |
|---|---|
| **Cloudflare D1** ✅ scelto | Integrato nell'account, nessuna chiave o servizio esterno, piano gratuito ampiamente sufficiente. Le scritture su un database D1 sono serializzate: con un'unica istruzione SQL atomica si garantisce che nessun giro superi i 6 posti. |
| Supabase (Postgres) | Mette in pausa i progetti gratuiti inattivi; account in più |
| Turso (libSQL) | Account e chiavi in più senza vantaggi reali qui |

### 4.3 Scena 3D dell'introduzione

| Approccio | Note |
|---|---|
| **1. Three.js, scena in tempo reale** ✅ scelto | 3D vero, guidato dallo scroll, reversibile. Serve un'immagine statica di riserva per telefoni deboli / "riduci animazioni". |
| 2. Video/sequenza di immagini pre-renderizzata | Più realistica, ma va prodotta e pesa molto sui dati mobili |
| 3. Finto 3D in CSS/SVG | Leggerissimo ma visibilmente piatto |

Un'anteprima throwaway dell'approccio 1 è stata mostrata e approvata: `.superpowers/brainstorm/1384-1797524544/content/anteprima-3d.html`. È un riferimento visivo, **non** codice da riusare così com'è.

## 5. Regole di dominio

### 5.1 Giri
- Due serie indipendenti: **andata** e **ritorno**. Ogni giro è identificato da `(direzione, numero)`, numeri a partire da 1.
- Ogni giro ha **capacità 6**.
- Il numero di giri per direzione è **configurato dall'admin** (es. 4 di andata e 4 di ritorno). *Mia proposta, accettata:* così non si accettano più persone di quante l'admin possa trasportare. Valore iniziale suggerito: 4 + 4, modificabile.
- L'admin non può ridurre il numero di giri sotto l'ultimo giro che contiene almeno una persona.

### 5.2 Assegnazione automatica
- Una prenotazione = **una persona** con uno di tre biglietti: **solo andata 10 €**, **solo ritorno 15 €**, **andata e ritorno 20 €**. Occupa un posto solo nelle direzioni che comprende. *(Aggiornato il 2026-12-19 su richiesta dell'admin: prima esisteva solo andata e ritorno.)*
- Al momento della prenotazione la persona viene messa nel **giro di numero più basso che ha almeno un posto libero**, separatamente per andata e per ritorno. Il passeggero non sceglie il giro.
- Se una direzione compresa nel biglietto è tutta piena, la prenotazione viene rifiutata con "Posti esauriti per questo biglietto." Gli altri biglietti restano prenotabili; nel modulo quelli esauriti sono disattivati.
- L'assegnazione deve essere **atomica**: due richieste simultanee non possono mai portare un giro a 7. (Es. un `INSERT … SELECT` che calcola il giro libero e inserisce nella stessa istruzione, oppure un `batch` D1 con verifica e annullamento in caso di conflitto. La tecnica precisa è lasciata al builder, il requisito no.)

### 5.3 Visualizzazione "sblocco"
Ogni giro, nella pagina pubblica, ha uno di questi stati:
- **Completo**: 6/6 → biglietto con timbro rosso "Completo".
- **Aperto**: è il giro di numero più basso con posti liberi → mostra i posti presi/liberi ("4 posti liberi").
- **Con posti liberi** (raro): un giro non pieno che non è il primo aperto ma contiene già persone (succede dopo una cancellazione o uno spostamento). Si mostra come aperto, con i suoi posti.
- **Bloccato**: vuoto e successivo al primo giro aperto → biglietto tratteggiato e sbiadito, testo "Si apre quando il giro N è pieno".

Nota: dopo una cancellazione in un giro già pieno, il posto liberato torna disponibile e la **prossima** prenotazione lo occupa (regola "numero più basso con posto libero").

### 5.4 Pagamento
- Ogni prenotazione nasce con stato **Da pagare**.
- Una prenotazione non pagata **occupa comunque il posto**. Se qualcuno non paga, l'admin la cancella e il posto si libera.
- Il pulsante "Paga N € con PayPal" apre `https://paypal.me/<PAYPAL_ME_USER>/<N>EUR` in una nuova scheda, con N pari al prezzo del biglietto.
- Solo l'admin può passare una prenotazione a **Pagato** (e tornare indietro, per correggere errori).

### 5.5 Identità e duplicati
- Dati richiesti: **nome e cognome** (un campo unico, obbligatorio, 2–60 caratteri) e **numero di telefono** (obbligatorio).
- Il telefono viene normalizzato (solo cifre, prefisso `+39` aggiunto se mancante). Anche il nome viene normalizzato per il confronto (minuscolo, spazi multipli ridotti, spazi iniziali/finali rimossi).
- **Doppione = stesso telefono + stesso nome** (normalizzati). Lo stesso numero può comparire in più prenotazioni con nomi diversi (es. una coppia che usa un solo telefono). *Deciso dall'admin.* Un doppione non crea una nuova prenotazione e apre quella esistente (vedi 5.6). Se il biglietto chiesto è di tipo diverso, il sito lo dice e rimanda all'organizzatore, che elimina la prenotazione e la reinserisce.
- Chi non ha telefono o non usa il sito viene aggiunto a mano dall'admin (vedi 7).
- Nessuna email, nessun account.

### 5.6 Ritrovare la propria prenotazione
*(Aggiornato il 2026-12-19 su richiesta dell'admin: prima i biglietti personali comparivano nella home ed erano ricordati dal browser.)*
- Ogni prenotazione ha un **token casuale** non indovinabile (128 bit, codificato url-safe).
- Dopo la prenotazione si apre il **link personale** `/p/<token>`: è la pagina del giro in cui si trova la persona, con il suo posto evidenziato. Per andata e ritorno si apre il giro di andata.
- Chi torna sul sito tocca il proprio giro nella home e ritrova il suo nome e il link per pagare. Il browser non ricorda nulla.
- Caso duplicato (5.5): se nome + telefono esistono già, il sito apre il giro di quella prenotazione. Il builder non deve aggiungere verifiche via SMS.

### 5.7 Apertura/chiusura prenotazioni
*Mia proposta:* l'admin ha un interruttore "Prenotazioni aperte / chiuse". Da chiuse, la pagina pubblica mostra i giri ma il pulsante è sostituito da "Prenotazioni chiuse". Utile a ridosso della serata.

## 6. Pagina pubblica

Un'unica pagina, mobile-first, in due parti.

### 6.1 Introduzione 3D (hero)
- A tutto schermo, sezione "appiccicata" (sticky) lunga circa 2,5–3 altezze schermo.
- **Scena:** notte d'inverno, strada dritta che va verso l'orizzonte con linea di mezzeria tratteggiata e bordi, lampioni con luce calda, qualche stella, nebbia che sfuma in lontananza. Una macchina vista da dietro, ferma, con le luci posteriori rosse accese e una leggera vibrazione "motore al minimo".
- **Scorrendo:** la macchina parte, accelera e si allontana fino a sparire in lontananza; le ruote girano; le luci dei freni si abbassano quando parte. Lo scroll è reversibile (tornando su la macchina torna indietro). Il titolo sale e sfuma; l'indicazione "Scorri per prenotare il posto" sparisce al primo scroll.
- **Alla fine:** la scena sfuma nel colore asfalto `#383B40`, che è lo sfondo della sezione successiva: le due parti sembrano un'unica scena.
- **Testi:** titolo "Navetta per Capodanno" (andando a capo dopo "per"), senza sottotitolo.
- **Listino prezzi:** in alto a destra un pulsante trasparente "Listino prezzi" apre un menù a tendina con i tre biglietti e i prezzi. Si chiude toccando fuori o con Esc.
- **Macchina:** un modello 3D low-poly **gratuito e con licenza CC0** (es. dal "Car Kit" di Kenney), formato glTF/GLB, colore carrozzeria salvia `#E3EAD2` (lo stesso dei biglietti). Il builder verifica la licenza e la annota in un file `CREDITS` / README. In mancanza di un modello adatto, una macchina costruita con primitive come nell'anteprima è un ripiego accettabile.
- **Prestazioni:** pixel ratio massimo 2; Three.js e modello serviti dal Worker come asset statici (niente CDN esterni); peso complessivo della scena (libreria + modello) indicativamente sotto ~800 KB.
- **Riserva:** se WebGL non è disponibile o l'utente ha attivato "riduci animazioni" (`prefers-reduced-motion`), al posto della scena si mostra un'immagine statica della stessa inquadratura, con titolo e testo, e la sezione non è più lunga di uno schermo. Lo screenshot della scena (`hero-fallback.webp` o simile) si genera una volta e va negli asset.
- La pagina deve restare usabile anche se la scena 3D fallisce: il caricamento di Three.js non deve mai bloccare la parte di prenotazione.

### 6.2 I giri e la prenotazione (stile "biglietto")
- Titolo "I giri"; testo: "Scegli andata, ritorno o entrambi e prendi il primo posto libero. Quando un giro è pieno si apre il successivo."
- Due colonne **Andata** e **Ritorno** affiancate da ~760px in su, una sotto l'altra sul telefono.
- **Ogni giro è un biglietto dell'autobus:** carta salvia `#E3EAD2`, inchiostro blu `#23305A`, matrice a sinistra con "Giro" e il numero grande in carattere largo, linea di perforazione tratteggiata con due mezzi cerchi intagliati, a destra **6 fori**: i posti presi sono fori "punzonati" (cerchi pieni del colore dell'asfalto), i liberi sono cerchi vuoti. Sotto: "N posti liberi". Giro pieno: timbro rosso ruotato **"Completo"** `#C8323C`. Giro bloccato: biglietto trasparente con bordo tratteggiato e testo "Si apre quando il giro N è pieno".
- **Pulsante** "Prendi il tuo posto", sopra i giri → apre (sulla stessa pagina, sotto o in un pannello) il modulo: scelta del biglietto (andata e ritorno preselezionato), "Nome e cognome", "Telefono", pulsante "Prenota il posto". Errori in italiano, chiari e specifici, accanto al campo.
- **Ogni giro aperto è un link** ("Vedi chi c'è") alla sua pagina `/giro/andata/N` o `/giro/ritorno/N`. I giri bloccati non si aprono.
- **Pagina del giro:** titolo "Andata, giro N", posti presi, elenco dei prenotati con nome e tipo di biglietto; accanto a chi non ha pagato il pulsante "Paga N €" (PayPal), accanto agli altri il timbro "Pagato".
- **Dopo la prenotazione** si va alla pagina del proprio giro (5.6).
- Per prenotare anche per un amico si torna alla home e si compila di nuovo il modulo.
- Quando una prenotazione è "Pagato", il suo pulsante PayPal sparisce e compare il timbro "Pagato".
- Se le prenotazioni sono chiuse o i posti esauriti, il pulsante è sostituito dal messaggio corrispondente ("Prenotazioni chiuse" / "Posti esauriti"), ma le pagine dei giri restano visibili.
- Nota sotto il pulsante: "Dopo la prenotazione paghi con PayPal."
- I nomi dei passeggeri **non** compaiono nella home, solo nella pagina del loro giro, aperta a chiunque abbia il link del sito (*deciso dall'admin il 2026-12-19*). I numeri di telefono si vedono solo in `/admin`.
- **Footer:** una targa italiana con scritto "RESCIO NAVETTA" su una striscia di strada tratteggiata, come la targa dell'auto nell'intro.
- I conteggi si aggiornano al caricamento della pagina; non serve aggiornamento in tempo reale.

### 6.3 Sistema visivo
- **Colori:** notte `#161C2A` (scena), asfalto `#383B40` (sfondo), carta biglietto `#E3EAD2`, inchiostro `#23305A`, timbro `#C8323C`, gesso `#EEF1EA` (testo chiaro), grigio attenuato `#B9BFB3`.
- **Carattere:** Archivo (variabile, assi peso e larghezza), **self-hosted** (licenza OFL), niente Google Fonts. Titoli e numeri dei giri in larghezza 125% e peso 850–900; testo corrente in larghezza normale.
- **Regole:** frasi in minuscolo normale (niente etichette tutte maiuscole), niente gradienti decorativi, niente animazioni d'ingresso a ogni sezione: l'unico momento animato è la macchina che parte.
- **Accessibilità:** focus da tastiera visibile, contrasti sufficienti, `prefers-reduced-motion` rispettato, testi alternativi per la scena e per i fori (es. "Giro 2, 2 posti presi su 6").

## 7. Pagina admin

**Molto minimale:** carattere di sistema, sfondo chiaro, nessuna decorazione, nessuna scena 3D. Si usa soprattutto da Safari su iPhone: bottoni alti almeno 44 px, colori di testo e sfondo sempre dichiarati, "Segna pagato" in evidenza e le azioni rare (sposta, elimina, segna da pagare) sotto "Altre azioni". Dopo un pagamento o uno spostamento la pagina torna sulla stessa persona. *(Aggiornato il 2026-12-28.)*

- **Accesso:** `/admin`, protetto da una **password unica** salvata come secret del Worker (`ADMIN_PASSWORD`). Dopo il login, un cookie di sessione firmato (HttpOnly, Secure, SameSite=Strict, durata ~30 giorni). Pulsante "Esci". Nessun account.
- **Riepilogo in alto:** prenotati totali, pagati, da pagare, incasso atteso/ricevuto (somma dei prezzi dei biglietti).
- **Elenco per giro:** sezioni Andata e Ritorno, ogni giro con le sue persone: nome, telefono (cliccabile `tel:` e link WhatsApp `https://wa.me/<numero>`), stato pagamento, data di prenotazione.
- **Azioni per prenotazione:**
  - **Segna pagato / Segna da pagare** (un clic).
  - **Sposta**: cambia il giro di andata o di ritorno della persona. Si può spostare solo verso un giro con posto libero (fra quelli configurati), indipendentemente dalla regola di sblocco. *Mia proposta:* niente scambi diretti tra due persone; per scambiare, prima si sposta una persona in un giro con posto libero.
  - **Elimina**, con conferma ("Eliminare la prenotazione di Marco Rossi? Il posto torna libero.").
- **Aggiungi prenotazione a mano:** tipo di biglietto, nome e telefono (telefono facoltativo solo qui, per chi non ce l'ha); stesse regole di assegnazione automatica dei giri e di doppione. Utile per chi non usa il sito.
- **Impostazioni:** numero di giri di andata, numero di giri di ritorno, interruttore prenotazioni aperte/chiuse.
- Tutte le azioni dell'admin richiedono la sessione valida e sono protette da CSRF (basta SameSite=Strict + verifica dell'header `Origin` sulle richieste che modificano dati).

## 8. Architettura (decisa)

- **Runtime:** un unico Cloudflare Worker con **Hono**, in **TypeScript**.
- **Rendering:** HTML generato lato server (Hono JSX o template), più piccoli script client: uno per la scena 3D (Three.js), uno per il modulo di prenotazione.
- **Asset statici** (Three.js bundle, modello GLB, font, immagine di riserva, CSS, JS): serviti tramite **Workers Static Assets**.
- **Database:** D1, binding `DB`. Migrazioni SQL versionate in `migrations/` (`wrangler d1 migrations`).
- **Configurazione:** `PAYPAL_ME_USER` (variabile), `ADMIN_PASSWORD` e un segreto per firmare la sessione (`SESSION_SECRET`) come secret del Worker.
- **Deploy:** Workers Builds collegato al repository GitHub; push su `main` → applica le migrazioni D1 remote → `wrangler deploy`.

### 8.1 Modello dati (indicativo)

```sql
-- prenotazioni: una riga = una persona
CREATE TABLE bookings (
  id          INTEGER PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  name_key    TEXT NOT NULL,                -- nome normalizzato per il confronto
  phone       TEXT,                         -- normalizzato, es. +393381234567; NULL solo se aggiunto dall'admin
  out_trip    INTEGER,                      -- numero giro di andata; NULL = solo ritorno
  ret_trip    INTEGER,                      -- numero giro di ritorno; NULL = solo andata
  paid        INTEGER NOT NULL DEFAULT 0,   -- 0/1
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at     TEXT,
  UNIQUE (phone, name_key)
);

-- impostazioni (riga unica)
CREATE TABLE settings (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  out_trips     INTEGER NOT NULL DEFAULT 4,
  ret_trips     INTEGER NOT NULL DEFAULT 4,
  bookings_open INTEGER NOT NULL DEFAULT 1
);
```

Il builder può rifinire lo schema (indici, nomi), purché resti la garanzia "massimo 6 per giro" sotto concorrenza.

### 8.2 Rotte (indicative)

| Metodo | Percorso | Cosa fa |
|---|---|---|
| GET | `/` | Pagina pubblica con i conteggi dei giri |
| POST | `/api/bookings` | Crea prenotazione (tipo di biglietto, nome, telefono) → token della prenotazione; se nome + telefono esistono già, restituisce quella esistente |
| GET | `/giro/andata/:n`, `/giro/ritorno/:n` | Pagina del giro: prenotati e link per pagare |
| GET | `/p/:token` | Pagina del giro di quella prenotazione, con il posto evidenziato |
| GET | `/admin` | Login o pannello |
| POST | `/admin/login`, `/admin/logout` | Sessione |
| POST | `/admin/bookings` | Aggiunge una prenotazione a mano |
| POST | `/admin/bookings/:id/paid` | Segna pagato / da pagare |
| POST | `/admin/bookings/:id/move` | Sposta andata o ritorno |
| POST | `/admin/bookings/:id/delete` | Elimina |
| POST | `/admin/settings` | Numero giri, apertura prenotazioni |

### 8.3 Protezioni minime
- Un campo nascosto anti-bot (honeypot) nel modulo di prenotazione.
- Validazione lato server di tutti i campi; escape di tutto l'output (nomi inseriti dagli utenti).
- Nessuna protezione più pesante (CAPTCHA, limiti di frequenza) è richiesta: il link circola solo tra amici.

## 9. Test

- Test automatici (Vitest con l'ambiente Workers di Cloudflare) per: assegnazione dei giri, rifiuto a giri esauriti, **concorrenza** (molte prenotazioni in parallelo non superano mai 6 per giro), doppioni per nome + telefono (stesso numero con nome diverso consentito), normalizzazione di telefono e nome, stati di visualizzazione dei giri (completo/aperto/bloccato), azioni admin (aggiunta manuale, pagato, sposta, elimina, impostazioni), autenticazione admin.
- Verifica manuale prima del lancio: pagina pubblica da telefono reale (scena 3D, riserva con "riduci animazioni"), prenotazione completa fino al link PayPal, pannello admin da telefono.

## 10. Lasciato al builder
- Struttura del progetto, strumenti di build (es. Vite o esbuild per gli script client), organizzazione dei file.
- Tecnica SQL esatta per l'assegnazione atomica (il requisito è fisso, il come no).
- Scelta precisa del modello 3D CC0 e regolazione fine di luci, camera e curva di accelerazione (partendo dall'anteprima approvata).
- Dettagli di microcopy non specificati qui, nel tono già definito: italiano semplice, frasi brevi, verbi attivi, nessuna scusa negli errori.
- Nome del Worker / sottodominio `workers.dev`.

## 11. Passi che spettano all'admin (da guidare nel piano)
1. Creare l'account Cloudflare.
2. Creare il repository GitHub e fare il primo push.
3. Creare il database D1 (o lasciarlo creare da `wrangler`) e inserire l'ID in `wrangler.jsonc`.
4. In Cloudflare: Workers & Pages → importare il repository GitHub (Workers Builds), impostare il comando di deploy.
5. Impostare `ADMIN_PASSWORD`, `SESSION_SECRET` (secret) e `PAYPAL_ME_USER` (variabile).
6. Aprire il sito, prenotarsi una volta di prova, eliminare la prova dall'admin, condividere il link su WhatsApp.
