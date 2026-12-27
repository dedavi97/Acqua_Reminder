# Backlog

## Tappe

1. ✓ Web solo locale (0.1.0, ritocchi fino alla 0.1.3)
2. ✓ Statistiche (0.2.0), con la barra in basso: Oggi, "+", Statistiche
3. ✓ Bevute configurabili e bevuta abituale (0.3.0), prima dell'APK
4. ✓ Statistiche più semplici, giorni passati, Ricomincia da zero (0.4.0), calendario e periodi (0.5.0, 0.5.1)
5. Login Google, regole Firestore, sincronizzazione (0.6.0), prima sul sito. L'Account si apre dal Profilo. Da valutare: scaricare tutto una volta e poi solo le novità, perché calendario e periodi a scelta usano tutto lo storico. Compresi:
   - pagina sulla privacy e "Cancella i miei dati online": la useranno anche amici di Davide, che dalla console può vedere i dati
   - accesso chiuso: solo le email scelte da Davide, controllate dalle regole Firestore e mai scritte nel repo
   - "Ricomincia da zero" deve cancellare anche dall'account e dagli altri dispositivi: oggi svuota l'archivio senza lasciare segni
6. APK con Capacitor e notifiche (0.7.0), con lo stesso login: i dati del sito passano così
7. Uso reale e correzioni, fino alla 1.0.0

## Decisioni prese con Davide (26/12/2026)

- Il promemoria si conta dall'ultima bevuta, non da "adesso": altrimenti si sposterebbe sempre in avanti
- Senza bevute, il primo promemoria è all'inizio della giornata
- "In pari" entro mezza bevuta abituale (il limite 50-250 ml è una scelta mia)
- In alto Aiuto e Profilo; da lì, più avanti, l'Account
- Avvertenza "calcolo approssimativo, non medico": prima cosa dell'Aiuto, in grande, più primo avvio e Profilo. Non in Oggi: occupa troppo spazio
- Sport e Caldo sono secondari: tasti piccoli
- L'anello resta fermo, scorre la lista
- Nome mostrato "Acqua Reminder"; repo, cartella e prefissi dei dati non cambiano
- Tacca sull'anello nel punto in cui si dovrebbe essere adesso
- "Pausa massima tra i promemoria" (`pausaMassimaMin`, 30-360, iniziale 150) al posto di "intervallo base"; il minimo di 30 minuti resta fisso
- Tutto configurabile, ma con valori iniziali sensati: chi vuole solo iniziare non compila venti campi
- Le bevute si scelgono da un catalogo o si creano (27/12/2026)
- Statistiche: pochi elementi da toccare. Solo il periodo e i giorni; i grafici si guardano (27/12/2026)
- I giorni passati stanno in un calendario mensile, non in una lista. Periodi: 7, 30, 1 anno, date a scelta (27/12/2026)
- Il calendario torna indietro senza limiti, anche nei mesi vuoti. Nella barra in basso la pagina scelta ha solo il colore, niente lineetta (27/12/2026)
- Niente orari diversi nel weekend
- L'app la usano Davide e gli amici a cui la offre, non è aperta a tutti

## Notifiche: decise il 27/12/2026, dopo il prototipo

- Pulsanti in silenzio, senza aprire l'app: serve codice Android nostro, perché il componente di Capacitor apre l'app a ogni pulsante. Le bevute segnate ad app chiusa si scrivono in un registro Android e l'app le porta in IndexedDB quando si apre
- Programmazione con `setAndAllowWhileIdle`, senza sveglie esatte. Misurato sul Pixel di Davide (Android 17): ritardo medio 4 minuti, massimo 7 e mezzo. Con `setWindow` 10, massimo 15
- 3 posti per i pulsanti: in ognuno una bevuta, un Rimanda o niente. Ogni Rimanda ha il suo tempo, 15 minuti all'inizio; se ne possono avere due
- Notifica scartata = Rimanda di 15 minuti, tempo modificabile o spento
- Notifica ignorata: il promemoria dopo la sostituisce e suona di nuovo

## Scelte mie, da confermare con l'uso

- "1 anno" sono dodici mesi di calendario con quello in corso. Il periodo scelto non parte da prima dei dati. Oltre 62 giorni il grafico va per mesi
- Statistiche: oggi si vede ma non entra nelle medie. I giorni senza bevute non entrano nemmeno nei giorni a obiettivo, ma interrompono la serie. Un giorno escluso si salta. Le abitudini usano tutti i giorni, non il periodo scelto
- Correggendo un giorno passato, l'obiettivo si ricalcola con il peso di allora
- Dal "+" si segnano solo bevute di oggi, mai nel futuro. Per i giorni passati c'è la pagina del giorno
- Correggendo i ml di un "Bicchiere", il tipo resta "Bicchiere"

## Fuori dalla v1

Caldo dal meteo, notifiche su iPhone, condivisione, widget, giornata che passa la mezzanotte
