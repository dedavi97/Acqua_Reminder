# Changelog

## 0.8.0 "Te lo ricordo io" (2026-12-27)

- App Android: notifiche ad app chiusa, con tre pulsanti a scelta che segnano la bevuta o rimandano in silenzio
- Pagina Promemoria nel Profilo: acceso o spento, pulsanti, notifica scartata, prova, impostazioni di Android
- Le bevute segnate dalla notifica entrano nell'app alla prima apertura, senza doppioni
- Nel sito non cambia nulla

## 0.7.1 "Più ferma" (2026-12-27)

- Tolto lo stiramento a fine scorrimento, nell'app e nel sito. Nel sito non c'è più nemmeno "tira per ricaricare"

## 0.7.0 "Sul telefono" (2026-12-27)

- App Android con Capacitor in `app-android/`: stessi file del sito, login Google nativo, tasto indietro
- Costruzione con `app-android/crea-apk.bat`, chiave di firma fuori dal progetto

## 0.6.1 "Ci sei tu" (2026-12-27)

- Foto dell'account nell'intestazione, con l'iniziale se non si carica

## 0.6.0 "Ovunque" (2026-12-27)

- Account Google facoltativo e copia online su Firebase, con aggiornamento in tempo reale tra dispositivi
- Primo accesso: per le bevute che l'account non ha si sceglie tra Carica, Lascia solo qui ed Elimina
- "Ricomincia da zero" vale anche online e sugli altri dispositivi
- "Cancella i dati online" e pagina Privacy
- Le regole di accesso sono in `firestore.rules`

## 0.5.1 "Anche ieri" (2026-12-27)

- Il calendario torna indietro anche nei mesi senza dati
- Barra in basso: la pagina scelta si riconosce dal colore, senza sottolineatura

## 0.5.0 "Il calendario" (2026-12-27)

- Calendario mensile al posto della lista dei giorni, con frecce e scorrimento col dito
- Periodi: 1 anno (dodici mesi) e date a scelta, oltre a 7 e 30 giorni
- Oltre 62 giorni il grafico mostra la media di ogni mese

## 0.4.0 "Mettere ordine" (2026-12-27)

- Statistiche: grafici non interattivi con i valori scritti, lista dei giorni, frase che riassume le abitudini
- Pagina del giorno: bevute da correggere, eliminare o aggiungere, Sport e Caldo, "Non contare questo giorno", frecce
- I giorni senza bevute non entrano più nelle medie
- Profilo: "Ricomincia da zero"

## 0.3.0 "A modo tuo" (2026-12-27)

- Bevute configurabili al primo avvio e nel Profilo: catalogo di 8, nome e ml modificabili, "Crea la tua", massimo 8
- Bevuta abituale, usata per promemoria e "In pari" al posto del bicchiere
- Ogni bevuta segnata conserva il nome che aveva; i profili salvati si convertono alla lettura, senza cambiare gli orari

## 0.2.0 "Tirare le somme" (2026-12-26)

- Statistiche: ultimi 7 e 30 giorni con l'obiettivo di ogni giorno, media, giorni a obiettivo, serie attuale e record, medie per giorno della settimana e per fascia di 3 ore
- Ogni grafico ha la lettura al tocco e l'elenco dei numeri
- Barra in basso: Oggi, "+", Statistiche

## 0.1.3 "La tacca" (2026-12-26)

- Anello: tacca su dove si dovrebbe essere adesso, detta anche ai lettori di schermo
- Profilo: `pausaMassimaMin` (30-360, iniziale 150) al posto di `intervalloBaseMin`; i profili già salvati si convertono alla lettura (valore × 2), gli orari non cambiano
- Aiuto: "Come si calcola il prossimo promemoria"

## 0.1.2 "Più spazio" (2026-12-26)

- Avvertenza non medica in cima all'Aiuto, in grande; tolta da Oggi. Resta al primo avvio e nel Profilo

## 0.1.1 "Anello fermo" (2026-12-26)

- Oggi: anello, stato e titolo restano fermi, scorre solo la lista
- Sport e Caldo ridotti a tasti piccoli
- Avvertenza "stima approssimativa, non è un consiglio medico" in Oggi, primo avvio, Profilo e Aiuto
- Nome mostrato nell'app: "Acqua Reminder", senza underscore

## 0.1.0 "Primo sorso" (2026-12-26)

- Primo avvio e profilo: peso, sesso, orari della giornata, misure, intervallo base
- Obiettivo giornaliero con interruttori Sport e Caldo, salvato giorno per giorno
- Pagina Oggi: anello di avanzamento, ritmo, prossimo promemoria, lista delle bevute
- Pannello "+": Sorso, Bicchiere, Bottiglia, Personalizzato (ml e orario)
- Modifica ed eliminazione di una bevuta, con "Annulla"
- Uso offline e avviso di aggiornamento
