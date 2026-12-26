# Backlog

## Tappe

1. ✓ Web solo locale (0.1.0, ritocchi fino alla 0.1.3)
2. ✓ Statistiche (0.2.0), con la barra in basso: Oggi, "+", Statistiche
3. APK con Capacitor e notifiche (0.3.0). Prima un prototipo da discutere con Davide
4. Login Google, regole Firestore, sincronizzazione (0.4.0), anche nell'APK. L'Account si apre dal Profilo. Da valutare: leggere solo gli ultimi 400 giorni
5. Uso reale e correzioni, fino alla 1.0.0

## Decisioni prese con Davide (26/12/2026)

- Il promemoria si conta dall'ultima bevuta, non da "adesso": altrimenti si sposterebbe sempre in avanti
- Senza bevute, il primo promemoria è all'inizio della giornata
- "In pari" entro mezzo bicchiere
- In alto Aiuto e Profilo; da lì, più avanti, l'Account

- Avvertenza "calcolo approssimativo, non medico": prima cosa dell'Aiuto, in grande, più primo avvio e Profilo. Non in Oggi: occupa troppo spazio
- Sport e Caldo sono secondari: tasti piccoli
- L'anello resta fermo, scorre la lista
- Nome mostrato "Acqua Reminder"; repo, cartella e prefissi dei dati non cambiano
- Tacca sull'anello nel punto in cui si dovrebbe essere adesso
- "Pausa massima tra i promemoria" (`pausaMassimaMin`, 30-360, iniziale 150) al posto di "intervallo base"; il minimo di 30 minuti resta fisso
- **Notifiche (tappa 3):** 3 posti per i pulsanti, ognuno configurabile da Davide. Sostituisce i pulsanti fissi Sorso, Bicchiere, Rimanda della specifica, che possono restare come valori iniziali. Da discutere: quali scelte offrire (anche Bottiglia e una quantità a piacere?) e se un posto può restare vuoto

- APK e notifiche prima del login: sono il motivo per cui esiste l'app

## Scelte mie, da confermare con l'uso

- Statistiche: oggi si vede nel grafico ma non entra nelle medie. Un giorno senza aprire l'app interrompe la serie. Le abitudini usano tutti i giorni passati, non il periodo scelto
- Dal "+" si segnano solo bevute di oggi, mai nel futuro
- Correggendo i ml di un "Bicchiere", il tipo resta "Bicchiere"

## Fuori dalla v1

Caldo dal meteo, notifiche su iPhone, condivisione, widget, giornata che passa la mezzanotte
