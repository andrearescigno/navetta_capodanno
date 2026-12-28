# Navetta per Capodanno

Sito per prenotare la navetta di Capodanno: giri di andata e di ritorno da 6 posti, biglietto di solo andata (10 €), solo ritorno (15 €) o andata e ritorno (20 €) pagato con PayPal, pagina admin per segnare i pagamenti. Gira gratis su Cloudflare Workers con database D1 e si aggiorna da solo a ogni push su GitHub.

- Pagina pubblica: `/`
- Pagina di un giro, con i prenotati e il link per pagare: `/giro/andata/1`, `/giro/ritorno/1`
- Link personale di una prenotazione: `/p/<codice>` (apre il suo giro, con il posto evidenziato)
- Pagina admin: `/admin`

Specifica e piano: cartella [`Claude-outputs/`](Claude-outputs/).

## Mettere il sito online (una volta sola)

Servono Node.js 20 o più recente e un account GitHub.

1. **Crea l'account Cloudflare** (gratuito) su <https://dash.cloudflare.com/sign-up>.
2. **Crea il repository su GitHub** (anche privato) e carica il progetto:
   ```powershell
   git remote add origin https://github.com/<tuo-utente>/navetta-capodanno.git
   git push -u origin main
   ```
3. **Crea il database D1** dal computer:
   ```powershell
   npx wrangler login
   npx wrangler d1 create navetta-db
   ```
   Il comando stampa un `database_id`: copialo in `wrangler.jsonc`, nel blocco `DB`, poi fai commit e push.
4. **Collega GitHub a Cloudflare.** Nel pannello Cloudflare vai su *Workers & Pages* → *Create* → *Import a repository*, collega il tuo account GitHub e scegli il repository. Imposta:
   - **Build command:** `npm run build`
   - **Deploy command:** `npm run deploy` (applica le migrazioni del database e pubblica)
   - **Branch di produzione:** `main`
5. **Imposta password e PayPal.** Nel Worker appena creato vai su *Settings* → *Variables and Secrets* e aggiungi:
   - `ADMIN_PASSWORD` (tipo *Secret*): la password della pagina admin.
   - `SESSION_SECRET` (tipo *Secret*): una stringa casuale lunga, per esempio generata con `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`.
   - `PAYPAL_ME_USER` (tipo *Text*): il tuo nome utente PayPal.me (la parte dopo `paypal.me/`).
6. **Fai un push** (anche vuoto: `git commit --allow-empty -m "deploy" && git push`) e aspetta che la build finisca nella scheda *Deployments*. Poi apri `https://navetta-capodanno.<tuo-sottodominio>.workers.dev/health`: deve rispondere `ok`.
7. **Prova tutto prima di condividere:** prenotati una volta dal telefono, verifica che il pulsante PayPal apra il tuo link con l'importo giusto, entra in `/admin`, segna la prova come pagata e poi eliminala. Imposta il numero di giri e condividi il link su WhatsApp.

Da quel momento ogni push su `main` aggiorna il sito da solo.

**Se la build fallisce sul passo delle migrazioni** (errore di permessi su D1): esegui una volta dal computer `npx wrangler d1 migrations apply navetta-db --remote`, poi nel pannello cambia il *Deploy command* in `npx wrangler deploy`. Ricordati di rilanciare quel comando a mano se in futuro aggiungi nuove migrazioni.

## Riorganizzare i giri con un agente

1. In `/admin`, *Impostazioni*, scrivi l'indirizzo della festa e chiudi le prenotazioni.
2. Completa le vie mancanti: ogni persona ha il campo in *Altre azioni*.
3. In *Organizza i giri* premi **Scarica JSON** e dai il file a un agente che può usare Google Maps. Le istruzioni sono già nel file, che contiene nomi, telefoni e vie: dallo solo a un servizio di cui ti fidi.
4. Salva la risposta come file `.json` e caricala nella stessa sezione. Controlla l'anteprima e premi **Applica i nuovi giri**.

## Ricevere un avviso su Telegram

1. Crea un bot con [@BotFather](https://t.me/BotFather) (`/newbot`) e salva il token su Cloudflare come secret `TELEGRAM_BOT_TOKEN`.
2. In `/admin`, *Notifiche*, premi **Collega Telegram**, apri il bot, premi **Avvia**, poi torna e premi **Ho premuto Avvia**.

## Sviluppo in locale

```powershell
npm install
copy .dev.vars.example .dev.vars   # poi modifica i valori
npx wrangler d1 migrations apply navetta-db --local
npm run dev                         # http://localhost:8787
```

- `npm test`: test automatici (Vitest nell'ambiente Workers).
- `npm run typecheck`: controllo dei tipi TypeScript.

## Come funziona, in breve

- **Hono** su Cloudflare Workers rende le pagine lato server; **D1** salva prenotazioni e impostazioni.
- L'assegnazione del giro avviene in un'unica istruzione SQL: due prenotazioni simultanee non possono mai portare un giro oltre i 6 posti.
- `client/booking.ts` gestisce il modulo di prenotazione e il listino; `client/scene.ts` disegna l'intro 3D con Three.js. Chi ha "riduci animazioni" attivo o un telefono senza WebGL vede un'immagine statica.
- I prezzi sono in `src/config.ts` (`PRICES`): da lì arrivano a listino, modulo, link PayPal e pagina admin.
- Crediti e licenze: [`CREDITS.md`](CREDITS.md).
