# Annullare la propria prenotazione: specifica breve

**Data:** 28 dicembre 2026
**Stato:** abbandonata il 28 dicembre 2026. Sul sito c'è solo il numero dell'organizzatore, modificabile dalle impostazioni: chi annulla scrive, l'organizzatore elimina dall'admin. Il cookie valeva per un solo browser e un login era troppo per una sola serata

## Perché
Chi cambia idea oggi deve scrivere all'organizzatore. L'utente vuole che possa annullare da solo, ma il sito non ha account e non deve averli.

## Obiettivi
- Annullare la propria prenotazione anche giorni dopo, senza account né codici.
- Liberare subito il posto.

## Non-obiettivi
- Account, SMS o email. Rimborsi. Avvisi automatici all'organizzatore.
- Annullare solo l'andata o solo il ritorno, o cambiare biglietto: lo fa l'organizzatore.

## Da evitare a ogni costo
- Che chi guarda la pagina pubblica di un giro possa annullare i posti degli altri.
- Che si perda traccia di un pagamento.
- Che qualcuno sparisca dopo che i giri sono stati organizzati.

## Approcci
| Approccio | Pro e contro | Esito |
|---|---|---|
| **A. Link personale, ricordato dal telefono** | Usa il codice segreto che ogni prenotazione ha già; chi conosce nome e numero di un amico potrebbe aprirne la prenotazione | **Proposto da Claude** |
| B. Solo nella stessa sessione | Più semplice; dal giorno dopo non si può più annullare | Alternativa |
| C. Codice via SMS | Più sicuro; costa e richiede un servizio esterno | Alternativa |

## Chi può annullare
| Situazione | Cosa vede nella sua pagina |
|---|---|
| Non ha pagato, prenotazioni aperte | "Annulla prenotazione" |
| Ha pagato | "Hai già pagato: per annullare scrivi all'organizzatore." |
| Prenotazioni chiuse | "Le prenotazioni sono chiuse: per annullare scrivi all'organizzatore." |

Il divieto per chi ha pagato viene dalla risposta "No" dell'utente. Il blocco a prenotazioni chiuse è una proposta di Claude.

## Come funziona

### Pagina personale (`/p/<codice>`)
```
Il tuo posto è in questo giro.
[ Copia il tuo link ]   [ Annulla prenotazione ]
Salva il link: ti serve per ritrovare la prenotazione.
```
- L'annullamento chiede conferma: "Annullare la prenotazione di Nome? Il posto torna libero." Con un biglietto di andata e ritorno si liberano entrambi i posti, e il messaggio lo dice.
- Dopo si torna in home con "Prenotazione annullata."
- Le pagine pubbliche dei giri non mostrano mai questi bottoni.

### Home
- Il telefono ricorda le prenotazioni fatte da lì e quelle aperte dal link personale.
- Sopra "Prendi il tuo posto" compare "Le tue prenotazioni", con un link per ogni nome. Compare anche a prenotazioni chiuse.
- Le prenotazioni che non esistono più spariscono dall'elenco.
- Se il browser blocca la memoria, l'elenco non compare e tutto il resto funziona.

### Chi perde il link
Rimette nel modulo stesso nome, numero e biglietto e il sito riapre la sua prenotazione. Funziona già oggi, a prenotazioni aperte.

## Regole tecniche
- L'annullamento è un'unica istruzione che cancella solo se il codice è giusto, non è pagato e le prenotazioni sono aperte: un pagamento segnato nello stesso momento non si perde.
- Si annulla solo con un invio esplicito, mai aprendo un link: l'anteprima di WhatsApp non deve annullare nulla.
- Nessuna modifica al database.

## Lasciato a chi costruisce
Aspetto dei bottoni, coerente con il sito, e test per ogni riga della tabella, il doppio tocco e la memoria bloccata.
