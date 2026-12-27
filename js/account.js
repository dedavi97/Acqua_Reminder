// Account facoltativo e copia online: decide quando sincronizzare e ne tiene lo stato.
// L'archivio del dispositivo resta quello principale: se la rete manca, l'app funziona uguale.
import {
  accogli, azzera, leggiAccount, leggiDaInviare, leggiTutto, leggiUltimoAccount, rimuovi, rinnova, scriviAccount, segnaInviate, togliAccount,
} from './archivio.js';
import { VERSIONE_DATI, dataLocale } from './modello.js';
import { CANCELLAZIONE, unisci } from './sincronia.js';
import * as firebase from './firebase.js';

const ATTESA_MASSIMA = 30000;
const RICOLLEGA_DOPO = 60000; // Android addormenta i collegamenti delle app in secondo piano

let account = null; // { uid, email, nome, foto, collegato, prevale, soloQui: [chiavi], finoA, ultimaIl }
let fase = 'fermo'; // fermo | in-corso | da-confermare | offline | errore
let daConfermare = []; // voci che l'account non ha, al primo collegamento
let messaggio = '';
let archivio = null; // collegamento aperto con l'archivio online
let occupato = false;
let ancora = false; // qualcosa è cambiato mentre si sincronizzava
let quandoCambia = () => {};
let quandoArrivano = async () => {};

export const statoAccount = () => ({ account, fase, daConfermare: daConfermare.filter((v) => v.tipo === 'bevute').map((v) => v.dato), messaggio });

function passaA(nuova, testo = '') {
  fase = nuova;
  messaggio = testo;
  quandoCambia();
}

const SPIEGAZIONI = {
  'app-vecchia': 'Nell’account ci sono dati di una versione più nuova dell’app. Aggiorna l’app su questo dispositivo.',
  'accesso-scaduto': 'L’accesso è scaduto. Esci e accedi di nuovo: i dati restano sul dispositivo.',
  'permission-denied': 'L’archivio online ha rifiutato l’accesso. Vanno controllate le regole di Firestore.',
  'not-found': 'L’archivio online non esiste ancora: va creato in Firestore.',
  'resource-exhausted': 'Superato il limite gratuito di oggi. Riprova domani.',
  'auth/unauthorized-domain': 'Questo indirizzo non è tra i domini autorizzati di Firebase.',
  'auth/operation-not-allowed': 'Il login Google non è ancora attivato in Firebase.',
  'auth/configuration-not-found': 'Il login Google non è ancora attivato in Firebase.',
  'nessun-account': 'Android non ha trovato un account Google da usare. Controlla di averne uno nelle impostazioni del telefono.',
  'auth/popup-blocked': 'Il browser ha bloccato la finestra di accesso. Riprova.',
  'auth/network-request-failed': 'Manca la connessione. Riprova più tardi.',
};
const spiega = (e) => SPIEGAZIONI[e.code] ?? `Qualcosa non ha funzionato (${e.code ?? e.message}). Riprova.`;

export async function avviaAccount({ cambia, arrivano }) {
  quandoCambia = cambia;
  quandoArrivano = arrivano;
  account = await leggiAccount();
  quandoCambia();
  addEventListener('online', () => sincronizza());
  addEventListener('offline', () => sincronizza());
  let nascostaIl = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { nascostaIl = Date.now(); return; }
    if (Date.now() - nascostaIl > RICOLLEGA_DOPO) scollega();
    sincronizza();
  });
  await sincronizza();
}

// Le librerie vanno caricate prima del tocco su "Accedi": se il caricamento
// avviene dopo, il browser può bloccare la finestra di Google.
export const preparaAccesso = () => firebase.prepara().catch(console.error);

export async function accedi() {
  try {
    const utente = await firebase.accedi();
    account = { ...utente, collegato: false, prevale: await leggiUltimoAccount() !== utente.uid, soloQui: [], finoA: null, ultimaIl: null };
    await scriviAccount(account);
  } catch (e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
    console.error(e);
    passaA('errore', spiega(e));
    return;
  }
  await sincronizza();
}

export async function esci(testo) {
  try {
    await firebase.esci();
  } catch (e) {
    console.error(e);
    passaA('errore', spiega(e));
    return;
  }
  scollega();
  account = null;
  daConfermare = [];
  await togliAccount();
  passaA(testo ? 'errore' : 'fermo', testo);
}

// Restituisce false se non è riuscito: in quel caso si resta collegati e si può riprovare.
export async function cancellaOnline() {
  const { uid } = account;
  while (occupato) await new Promise((ok) => { setTimeout(ok, 50); }); // una copia in corso rimetterebbe online dei dati
  if (!account) return true;
  occupato = true;
  scollega();
  passaA('in-corso');
  try {
    const modificatoIl = new Date().toISOString();
    await entro(ATTESA_MASSIMA, () => firebase.cancellaTutto(uid, {
      chiave: CANCELLAZIONE, tipo: CANCELLAZIONE, v: VERSIONE_DATI, modificatoIl, dato: { modificatoIl },
    }));
  } catch (e) {
    fallito(e);
    return false;
  } finally {
    occupato = false;
  }
  await esci();
  return true;
}

/* Le tre scelte per le bevute che stanno solo su questo dispositivo */

// La giornata di oggi non segue la scelta: serve comunque, e si sincronizza sempre.
const sceglibili = () => daConfermare.filter((v) => ['bevute', 'giornate'].includes(v.tipo) && v.chiave !== `giornate-${dataLocale(new Date())}`);

export async function caricaTutti() {
  await rinnova(sceglibili(), new Date()); // valgono come nuove anche se l'account è ripartito da zero dopo di loro
  await collega([]);
}
export const lasciaSoloQui = () => collega(sceglibili().map((v) => v.chiave));
export async function eliminaDaQui() {
  await rimuovi(sceglibili());
  await quandoArrivano();
  await collega([]);
}

async function collega(soloQui) {
  account = { ...account, collegato: true, soloQui };
  daConfermare = [];
  await scriviAccount(account);
  await sincronizza();
}

/* Sincronizzazione */

function scollega() {
  archivio?.chiudi();
  archivio = null;
}

async function apriArchivio({ uid, finoA }) {
  const utente = await firebase.utenteAttuale();
  if (utente?.uid !== uid) throw Object.assign(new Error('Accesso scaduto'), { code: 'accesso-scaduto' });
  account = { ...account, ...utente }; // nome e foto possono essere cambiati
  return firebase.collegaArchivio(uid, {
    finoA,
    cambia: () => sincronizza({ inSilenzio: true }),
    errore: (e) => { scollega(); fallito(e); },
  });
}

function fallito(e) {
  console.error(e);
  if (['unavailable', 'scaduto'].includes(e.code) || !navigator.onLine) passaA('offline');
  else passaA('errore', spiega(e));
}

// Senza account non fa nulla, quindi si può chiamare dopo ogni modifica.
// inSilenzio: controllo dovuto a una novità online, lo stato cambia solo se serve.
export async function sincronizza({ inSilenzio = false } = {}) {
  if (!account) return;
  if (occupato) { ancora = true; return; }
  if (!navigator.onLine) { scollega(); passaA('offline'); return; }

  const { uid } = account;
  const uscito = () => account?.uid !== uid;
  occupato = true;
  ancora = false;
  if (!inSilenzio) passaA('in-corso');
  try {
    const esito = await entro(ATTESA_MASSIMA, async () => {
      archivio ??= await apriArchivio(account);
      return unisci({ locale: { leggiTutto, leggiDaInviare, accogli, azzera, segnaInviate }, remoto: archivio, collegamento: account });
    });
    if (uscito()) return;
    if (esito.scaricate) await quandoArrivano();
    daConfermare = esito.daConfermare ?? [];
    if (!esito.daConfermare) {
      const avanti = esito.finoA > (account.finoA ?? -1);
      if (avanti || !inSilenzio || esito.scaricate || esito.caricate) {
        account = { ...account, collegato: true, prevale: false, finoA: esito.finoA, ultimaIl: new Date().toISOString() };
        await scriviAccount(account);
      }
      if (esito.completo) { scollega(); ancora = true; } // da qui in poi si ascoltano solo le novità
    }
    passaA(daConfermare.length ? 'da-confermare' : 'fermo');
  } catch (e) {
    scollega();
    if (uscito()) return;
    if (e.code === 'cancellati') await esci('I dati online sono stati cancellati da un altro dispositivo. Qui ci sono ancora. Se vuoi una copia online, accedi di nuovo.');
    else fallito(e);
    return;
  } finally {
    occupato = false;
  }
  if (ancora) await sincronizza({ inSilenzio: true });
}

function entro(ms, lavoro) {
  let timer;
  const scadenza = new Promise((_, no) => {
    timer = setTimeout(() => no(Object.assign(new Error('Nessuna risposta'), { code: 'scaduto' })), ms);
  });
  return Promise.race([lavoro(), scadenza]).finally(() => clearTimeout(timer));
}
