# Test

Dalla cartella del progetto: `npm test`. Nessuna libreria da installare.

- `modello.test.js`: obiettivo, ritmo, promemoria, date, campi scritti
- `statistiche.test.js`: ogni statistica su dati inventati, con risultati calcolati a mano
- `progetto.test.js`: versione uguale ovunque, copia offline completa, dati toccati solo da `archivio.js`
- `sincronia.test.js`: chi vince tra dispositivo e account
- `browser.test.js`: l'app vera in un Chrome invisibile con profilo temporaneo e orologio finto

Servono Node 22 o successivo, Python e Chrome o Edge. Se il browser è altrove,
indicarne il percorso nella variabile `BROWSER_TEST`.

L'account si prova con `firebase_finto.js` al posto di quello vero.

Non coperti: login Google vero, due dispositivi veri, installazione, tastiera e tasto indietro su un Android vero.
