# Acqua_Reminder: contesto per Claude Code

Nome mostrato nell'app: "Acqua Reminder", senza underscore.

App di Davide che ricorda di bere. PWA in HTML/CSS/JS puri, nessun framework, nessun build, nessuna dipendenza. GitHub Pages, account dedavi97. Struttura presa da Cono_Diario.

Specifica e handover sono in `documenti/`, solo sul PC (il repo è pubblico). Dove `BACKLOG.md` ("Decisioni prese") e specifica non coincidono, vale il backlog.

## Struttura

- `js/version.js`: `APP_VERSION`, unico posto. Variabile globale perché la legge anche il service worker
- `js/modello.js`: obiettivo, ritmo, promemoria, controlli sui campi. Solo funzioni pure
- `js/archivio.js`: UNICO modulo che legge e scrive i dati (IndexedDB `acqua_reminder_dati`)
- `js/app.js`: schermate. Pagine scelte dall'hash; `#aggiungi` è un pannello (`<dialog>`) sopra Oggi o Statistiche; `#giorno-AAAA-MM-GG` è un giorno aperto dalle Statistiche
- `js/statistiche.js`: calcoli delle statistiche, solo funzioni pure. `js/pagina-statistiche.js` li disegna (SVG a mano)
- `js/account.js` decide quando sincronizzare, `js/sincronia.js` confronta i dati (non sa di Firebase), `js/firebase.js` è l'UNICO che parla con Firebase. Librerie in `js/vendor/firebase/`
- `firestore.rules`: si incolla a mano nella console, non si applica da solo
- `js/elementi.js`: `crea()` e `creaSvg()`
- `js/changelog.js`: novità mostrate nell'Aiuto
- `service-worker.js`: copia offline, elenco `FILE` da aggiornare per ogni file nuovo
- `js/nativo.js`: UNICO modulo che sa se si è nell'APK e parla con Capacitor (tasto indietro, login, notifiche)
- `js/promemoria.js`: pagina Promemoria e scambio con le notifiche Android. `rileggi()` chiama `allinea()`, che prende le bevute dei pulsanti e manda i conti ad Android
- Parte Android delle notifiche, in `app-android/android/app/src/main/java/`: `Calcolo.java` (stesse regole di `prossimoPromemoria()`: cambiandone una si cambiano entrambe, un test le confronta), `Promemoria.java` (stato, sveglia, notifica), `Ricevitore.java`, `PromemoriaPlugin.java`
- `app-android/`: involucro Android. `crea-apk.mjs` copia in `www/` i file dell'elenco `FILE` del service worker, costruisce e firma. `www/` e `node_modules/` non vanno su git
- `prototipo/`: prova delle notifiche Android, solo sul PC (escluso in `.git/info/exclude`)
- `strumenti/`: anteprima, guida del browser per i test, icone. Non fa parte dell'app

## Dati (formato 1)

- Bevuta `{ id, creatoIl, modificatoIl, eliminatoIl?, istante, ml, tipo, nome?, origine }`. `tipo` è l'id della misura scelta o `personalizzato`; `nome` è una copia, così cambiare le bevute nel Profilo non tocca il passato. Per mostrarlo: `nomeBevuta()`. Un'eliminata resta come segno, per la futura sincronizzazione; `leggiTutteLeBevute()` la restituisce, le altre letture no
- Giornata `{ id: "AAAA-MM-GG", modificatoIl, obiettivoMl, sport, caldo, pesoUsato, sessoUsato, esclusa? }`: si crea alla prima apertura del giorno. Il profilo ricalcola solo oggi; un giorno passato cambia solo se lo si corregge a mano, con il peso di allora (`correggiGiornata()`). `esclusa` = "Non contare questo giorno"
- Online: `utenti/{uid}/dati/{chiave}` = `{ v, tipo, modificatoIl, salvatoIl, dato }`, tipi `bevute`, `giornate`, `profilo`, `azzeramento`, `cancellazione`. In `info` ci sono `account`, `ultimo-account`, `azzeramento` e un segno `invia-<chiave>` per ogni dato da copiare: ogni scrittura nuova passa da `salva()`, che lo mette
- Profilo: un solo oggetto, tabella `info`, chiave `profilo`. `misure: [{ id, nome, ml }]` sono i tasti del +, `abituale` l'id di quella usata per promemoria e "In pari". `convertiProfilo()` porta alla forma attuale, alla lettura, i profili vecchi (`intervalloBaseMin` fino alla 0.1.2, `mlSorso`/`mlBicchiere`/`mlBottiglia` fino alla 0.2.0), senza alzare il formato. Vale anche per i profili che arrivano dall'account, perché si leggono sempre con `leggiProfilo()`. `notifiche: { tasti, scartataMin }` manca finché non si cambia qualcosa: si legge con `notificheDi()`

## Regole di lavoro

- Tappe piccole: versione, test verdi, commit locale. Prima di ogni tappa si discutono i punti aperti
- PATCH fix, MINOR funzione nuova. Si alza solo se cambia codice eseguito
- A ogni versione si aggiornano insieme: `version.js`, `changelog.js`, `CHANGELOG.md`, `README.md`, `STATUS_REPORT.md`, `BACKLOG.md`, l'Aiuto in `index.html`
- **Push solo dopo conferma esplicita di Davide**, che prima prova con `run.bat`. Mai `git add -A`
- Repo pubblico: dati di prova inventati, email noreply di GitHub (già impostata; dopo un nuovo clone va reimpostata)
- Davide non è uno sviluppatore: parole semplici ed esempi
- Colori solo come variabili CSS, mai lo stato affidato al solo colore (tranne la pagina scelta nella barra in basso, voluto da Davide), pulsanti di almeno 44 px, campi a 16 px
- Testi dell'utente con `textContent`, mai `innerHTML`

## Ambiente

Windows 11, Node 24, Python 3.12. Anteprima: `run.bat`, porta 8440. Test: `npm test`, porta 8441.

APK: `app-android/crea-apk.bat`. Servono JDK 21 e SDK in `%LOCALAPPDATA%\Android`, la chiave in `Documenti\Chiavi_Acqua_Reminder` (mai su git, mai mostrarne la password) e `google-services.json` in `app-android/android/app/` (dalla console Firebase, ignorato da git). Si pubblica nelle Release di GitHub, non tra i file.

## Trappole

- **Versione dell'APK:** viene da `version.js` e deve crescere, o Android rifiuta l'aggiornamento
- **npm in `app-android/`:** sempre `--legacy-peer-deps`, o scarica anche le librerie Firebase per il web, che qui sono già in `js/vendor/`
- **Indirizzo condiviso** con le altre app su dedavi97.github.io: cache `acqua-reminder-`, dati `acqua_reminder_`
- **Copia offline:** senza alzare `APP_VERSION` i telefoni non vedono le modifiche. In localhost è spenta; si accende con `/?offline=1`
- **Mai `toISOString()`** per il giorno: usare `dataLocale()`
- **Caldo si calcola `* 115 / 100`**, non `* 1.15`, che sbaglia l'arrotondamento
- All'avvio sotto ogni pagina si mette `#oggi`: per questo chiudere è sempre `history.back()`. Chrome tiene 50 voci di cronologia: in una scheda già piena può scartare `#oggi`, e allora "indietro" esce dall'app. Nell'app installata non succede; i test la svuotano ogni volta
