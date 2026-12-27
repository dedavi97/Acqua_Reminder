# Acqua_Reminder

Ti ricorda di bere durante la giornata: calcola quanta acqua ti serve, tiene il conto e dice se sei avanti o indietro.
Web app per il telefono (PWA), funziona anche offline.

Versione attuale: **0.8.0**. Cosa c'è e cosa manca: [STATUS_REPORT.md](STATUS_REPORT.md).

L'obiettivo è un calcolo approssimativo per persone in salute, non un consiglio medico. Chi ha problemi di cuore o di reni, o deve limitare i liquidi, segua il proprio medico.

## Uso

- **Sul PC:** doppio clic su `run.bat` (serve Python).
- **Sul telefono:** https://dedavi97.github.io/Acqua_Reminder/ con Chrome, poi menu → "Aggiungi a schermata Home" o "Installa app".
- **App Android, con le notifiche (in prova):** il file APK nelle [Release](https://github.com/dedavi97/Acqua_Reminder/releases).

Senza account, l'anteprima sul PC e il telefono hanno archivi separati.

## Dati

Restano nel browser del dispositivo. Con l'account Google, facoltativo, se ne tiene una copia su Firebase. In questo repository c'è solo il codice, nessun dato personale.

## Test

`npm test`: vedi [tests/README.md](tests/README.md).

## Licenze

Librerie Firebase: Apache License 2.0, testo in `js/vendor/firebase/`.

Caratteri Baloo 2 e Nunito: SIL Open Font License 1.1, testi in `fonts/`.
