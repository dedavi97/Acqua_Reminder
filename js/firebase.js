// UNICO modulo che parla con Firebase: login Google e copia online dei dati.
// Le librerie si caricano solo quando servono: senza account l'app non le usa.
//
// Online ogni dato è un documento in utenti/{uid}/dati/{chiave}:
// { v, tipo, modificatoIl, salvatoIl, dato }. salvatoIl è l'ora del server.

import { dimenticaGoogle, gettoneGoogle, nelTelefono } from './nativo.js';

// Non è un segreto: identifica il progetto. A proteggere i dati sono le regole
// di accesso (firestore.rules), pubblicate a mano nella console Firebase.
const CONFIGURAZIONE = {
  apiKey: 'AIzaSyCTKUo9sbaLa219ps14bsl8z-VNPVP3x7U',
  authDomain: 'acqua-reminder-4b47f.firebaseapp.com',
  projectId: 'acqua-reminder-4b47f',
  storageBucket: 'acqua-reminder-4b47f.firebasestorage.app',
  messagingSenderId: '434775278788',
  appId: '1:434775278788:web:111bd115aa5f48e4567591',
};
const PER_VOLTA = 400; // Firestore accetta al massimo 500 scritture insieme
const MARGINE = 10 * 60 * 1000; // si rilegge anche un po' di già visto, per non saltare nulla

let caricamento = null;

export function prepara() {
  caricamento ??= (async () => {
    const [app, auth, archivio] = await Promise.all([
      import('./vendor/firebase/firebase-app.js'),
      import('./vendor/firebase/firebase-auth.js'),
      import('./vendor/firebase/firebase-firestore.js'),
    ]);
    const progetto = app.initializeApp(CONFIGURAZIONE);
    // Nell'APK si evita la parte che serve solo per la finestra del browser.
    const accesso = nelTelefono ? auth.initializeAuth(progetto, { persistence: auth.indexedDBLocalPersistence }) : auth.getAuth(progetto);
    return { auth, archivio, accesso, db: archivio.getFirestore(progetto) };
  })().catch((e) => { caricamento = null; throw e; });
  return caricamento;
}

const essenziale = (utente) => (utente ? { uid: utente.uid, email: utente.email, nome: utente.displayName, foto: utente.photoURL } : null);

export async function utenteAttuale() {
  const { accesso } = await prepara();
  await accesso.authStateReady();
  return essenziale(accesso.currentUser);
}

// Finestra sopra la pagina e non cambio di pagina: più affidabile.
export async function accedi() {
  const { auth, accesso } = await prepara();
  if (nelTelefono) {
    const gettone = auth.GoogleAuthProvider.credential(await gettoneGoogle());
    return essenziale((await auth.signInWithCredential(accesso, gettone)).user);
  }
  const fornitore = new auth.GoogleAuthProvider();
  fornitore.setCustomParameters({ prompt: 'select_account' });
  return essenziale((await auth.signInWithPopup(accesso, fornitore)).user);
}

export async function esci() {
  const { auth, accesso } = await prepara();
  await auth.signOut(accesso);
  await dimenticaGoogle();
}

const aGruppi = async ({ archivio, db }, elenco, operazione) => {
  for (let i = 0; i < elenco.length; i += PER_VOLTA) {
    const gruppo = archivio.writeBatch(db);
    for (const e of elenco.slice(i, i + PER_VOLTA)) operazione(gruppo, e);
    await gruppo.commit();
  }
};

// Collegamento in tempo reale. finoA = null: tutto; altrimenti solo le novità da quell'ora
// del server. Rileggere tutto a ogni apertura supererebbe presto il limite gratuito.
// "cambia" arriva a ogni novità dopo il primo elenco; "errore" vuol dire che va rifatto.
export async function collegaArchivio(uid, { finoA, cambia, errore }) {
  const base = await prepara();
  const { archivio, db } = base;
  const raccolta = archivio.collection(db, 'utenti', uid, 'dati');
  const richiesta = finoA === null ? raccolta
    : archivio.query(raccolta, archivio.where('salvatoIl', '>', archivio.Timestamp.fromMillis(finoA - MARGINE)));
  let ultimi = null;
  let avvisa;
  const primo = new Promise((ok, no) => { avvisa = { ok, no }; });
  primo.catch(() => {}); // l'errore arriva comunque a chi chiama leggi()
  const chiudi = archivio.onSnapshot(richiesta, { includeMetadataChanges: true }, (foto) => {
    // Senza rete Firebase manda un elenco parziale o vuoto: preso per buono,
    // sembrerebbe che nell'account non ci sia nulla.
    if (foto.metadata.fromCache) return;
    const eraPrimo = ultimi === null;
    ultimi = foto.docs.filter((d) => !d.metadata.hasPendingWrites).map((d) => {
      const { salvatoIl, ...resto } = d.data();
      return { chiave: d.id, ...resto, salvatoIl: salvatoIl.toMillis() };
    });
    if (eraPrimo) avvisa.ok();
    else cambia();
  }, (e) => { avvisa.no(e); errore(e); });
  return {
    chiudi,
    async leggi() { await primo; return ultimi; },
    scrivi: (voci) => aGruppi(base, voci, (gruppo, { chiave, ...voce }) => {
      gruppo.set(archivio.doc(raccolta, chiave), { ...voce, salvatoIl: archivio.serverTimestamp() });
    }),
    // Dopo "Ricomincia da zero": toglie bevute e giornate modificate prima di quell'istante.
    async togliPrimaDi(istante) {
      const vecchi = await archivio.getDocsFromServer(archivio.query(raccolta, archivio.where('modificatoIl', '<', istante)));
      await aGruppi(base, vecchi.docs.filter((d) => ['bevute', 'giornate'].includes(d.data().tipo)), (gruppo, d) => gruppo.delete(d.ref));
    },
  };
}

// Resta solo un segno senza dati, che dice agli altri dispositivi di scollegarsi.
export async function cancellaTutto(uid, segno) {
  const base = await prepara();
  const { archivio, db } = base;
  const raccolta = archivio.collection(db, 'utenti', uid, 'dati');
  const { chiave, ...voce } = segno;
  await archivio.setDoc(archivio.doc(raccolta, chiave), { ...voce, salvatoIl: archivio.serverTimestamp() });
  const tutti = await archivio.getDocsFromServer(raccolta);
  await aGruppi(base, tutti.docs.filter((d) => d.id !== chiave), (gruppo, d) => gruppo.delete(d.ref));
}
