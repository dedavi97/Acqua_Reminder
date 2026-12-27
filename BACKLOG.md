# Backlog

## Tappe

1. ✓ Web solo locale (0.1.0, ritocchi fino alla 0.1.3)
2. ✓ Statistiche (0.2.0), con la barra in basso: Oggi, "+", Statistiche
3. ✓ Bevute configurabili e bevuta abituale (0.3.0), prima dell'APK
4. APK con Capacitor e notifiche (0.4.0), quando le modifiche alle schermate sono finite. Compreso un modo per portarci i dati del sito
5. Login Google, regole Firestore, sincronizzazione (0.5.0), anche nell'APK. L'Account si apre dal Profilo. Da valutare: leggere solo gli ultimi 400 giorni
6. Uso reale e correzioni, fino alla 1.0.0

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
- APK e notifiche prima del login: sono il motivo per cui esiste l'app

## Notifiche: decise il 27/12/2026, dopo il prototipo

- Pulsanti in silenzio, senza aprire l'app: serve codice Android nostro, perché il componente di Capacitor apre l'app a ogni pulsante. Le bevute segnate ad app chiusa si scrivono in un registro Android e l'app le porta in IndexedDB quando si apre
- Programmazione con `setAndAllowWhileIdle`, senza sveglie esatte. Misurato sul Pixel di Davide (Android 17): ritardo medio 4 minuti, massimo 7 e mezzo. Con `setWindow` 10, massimo 15
- 3 posti per i pulsanti: in ognuno una bevuta, un Rimanda o niente. Ogni Rimanda ha il suo tempo, 15 minuti all'inizio; se ne possono avere due
- Notifica scartata = Rimanda di 15 minuti, tempo modificabile o spento
- Notifica ignorata: il promemoria dopo la sostituisce e suona di nuovo
- Da verificare: il suono, con la suoneria accesa

## Scelte mie, da confermare con l'uso

- Statistiche: oggi si vede nel grafico ma non entra nelle medie. Un giorno senza aprire l'app interrompe la serie. Le abitudini usano tutti i giorni passati, non il periodo scelto
- Dal "+" si segnano solo bevute di oggi, mai nel futuro
- Correggendo i ml di un "Bicchiere", il tipo resta "Bicchiere"

## Fuori dalla v1

Caldo dal meteo, notifiche su iPhone, condivisione, widget, giornata che passa la mezzanotte
