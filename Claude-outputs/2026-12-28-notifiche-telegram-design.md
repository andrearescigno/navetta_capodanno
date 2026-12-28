# Notifiche delle prenotazioni su Telegram: specifica breve

**Data:** 28 dicembre 2026
**Stato:** approvata in conversazione

## Perché
L'organizzatore vuole sapere subito chi si prenota, con nome e cognome, senza riaprire l'admin.

## Approcci
| Approccio | Pro e contro | Esito |
|---|---|---|
| **A. Bot Telegram** | Gratis e ufficiale; serve l'app | **Scelto dall'utente** |
| B. WhatsApp con CallMeBot | Arriva al numero; non ufficiale, attivazione incerta | Scartato |
| C. SMS | Arriva ovunque; a pagamento | Scartato |

## Come funziona
- Il token del bot è il secret `TELEGRAM_BOT_TOKEN` su Cloudflare: mai nel repository, nel database o nelle pagine.
- In admin, "Notifiche": "Collega Telegram" crea un codice monouso e il link al bot; "Ho premuto Avvia" cerca quel codice tra i messaggi del bot e salva la chat. Solo le chat private valgono.
- Ricollegare sostituisce il destinatario, e quello vecchio resta finché il nuovo non è confermato.
- "Invia una prova", "Spegni notifiche" e "Accendi notifiche".
- Avvisi per ogni nuova prenotazione dal sito e per ogni annullamento: nome, biglietto, prezzo e giri. Mai telefono, vie o link personale. Le prenotazioni aggiunte dall'admin non avvisano.
- L'invio parte dopo la risposta a chi prenota: se Telegram è lento o non risponde, la prenotazione è comunque salvata.

## Fuori
Avvisi di pagamento (il sito non li conosce), più destinatari, ripetizione degli avvisi falliti.
