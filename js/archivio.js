// UNICO modulo che legge e scrive i dati (IndexedDB).
// Il resto dell'app usa solo le funzioni esportate qui.
import { TIPO_DATI, VERSIONE_DATI, convertiProfilo, limitiGiorno } from './modello.js';

// Nome proprio dell'app: le altre app su dedavi97.github.io condividono
// lo stesso spazio del browser.
const NOME_DB = 'acqua_reminder_dati';
const NOME_DB_VERSIONE = 1; // struttura delle tabelle, da non confondere con VERSIONE_DATI

let apertura = null;

const attendi = (richiesta) => new Promise((ok, no) => {
  richiesta.onsuccess = () => ok(richiesta.result);
  richiesta.onerror = () => no(richiesta.error);
});

async function apri() {
  const richiesta = indexedDB.open(NOME_DB, NOME_DB_VERSIONE);
  richiesta.onupgradeneeded = () => {
    const db = richiesta.result;
    db.createObjectStore('bevute', { keyPath: 'id' }).createIndex('istante', 'istante');
    db.createObjectStore('giornate', { keyPath: 'id' });
    db.createObjectStore('info').put({ tipo: TIPO_DATI, versione: VERSIONE_DATI }, 'formato');
  };
  const db = await attendi(richiesta);
  // Se un'altra scheda deve aggiornare o cancellare l'archivio, non la blocchiamo.
  db.onversionchange = () => { db.close(); apertura = null; };
  db.onclose = () => { apertura = null; };

  const formato = await attendi(db.transaction('info').objectStore('info').get('formato'));
  if (formato?.tipo !== TIPO_DATI || formato?.versione !== VERSIONE_DATI) {
    db.close();
    throw new Error(
      `I dati su questo dispositivo hanno un formato che questa versione dell’app non sa leggere `
      + `(trovato: ${formato?.versione ?? 'sconosciuto'}, atteso: ${VERSIONE_DATI}). Non ho modificato nulla.`,
    );
  }
  return db;
}

function database() {
  // Se l'apertura fallisce, al tentativo dopo si riprova da capo.
  apertura ??= apri().catch((e) => { apertura = null; throw e; });
  return apertura;
}

// Termina solo quando la modifica è davvero scritta. O tutto, o niente.
async function scrivi(tabelle, operazione) {
  const db = await database();
  await new Promise((ok, no) => {
    const t = db.transaction(tabelle, 'readwrite', { durability: 'strict' });
    t.oncomplete = ok;
    t.onabort = () => no(t.error ?? new Error('Scrittura annullata dal browser.'));
    operazione((nome) => t.objectStore(nome));
  });
}

const leggi = async (tabella, operazione) => {
  const db = await database();
  return attendi(operazione(db.transaction(tabella).objectStore(tabella)));
};

/* ---------- Bevute ---------- */

// Compresi i segni delle eliminate.
export const leggiTutteLeBevute = () => leggi('bevute', (t) => t.getAll());
export const leggiBevute = async () => (await leggiTutteLeBevute()).filter((b) => !b.eliminatoIl);

export async function leggiBevuteDel(giorno) {
  const { da, a } = limitiGiorno(giorno);
  const trovate = await leggi('bevute', (t) => t.index('istante').getAll(IDBKeyRange.bound(da, a, false, true)));
  return trovate.filter((b) => !b.eliminatoIl);
}

// Nuova o modificata: a parità di id sostituisce quella esistente.
export const salvaBevuta = (bevuta) => scrivi(['bevute'], (t) => t('bevute').put(bevuta));

// Una bevuta aggiunta a un giorno passato, con la giornata se quel giorno non ce l'aveva.
export const salvaBevutaEGiornata = (bevuta, giornata) => scrivi(['bevute', 'giornate'], (t) => {
  t('bevute').put(bevuta);
  if (giornata) t('giornate').put(giornata);
});

// "Ricomincia da zero": via tutte le bevute e le giornate, resta il profilo.
// Con il login non basterà: andranno cancellate anche dall'account.
export const cancellaBevute = (giornataDiOggi) => scrivi(['bevute', 'giornate'], (t) => {
  t('bevute').clear();
  t('giornate').clear();
  t('giornate').put(giornataDiOggi);
});

/* ---------- Giornate e profilo ---------- */

export const leggiGiornata = async (giorno) => (await leggi('giornate', (t) => t.get(giorno))) ?? null;
export const leggiGiornate = () => leggi('giornate', (t) => t.getAll());
export const salvaGiornata = (giornata) => scrivi(['giornate'], (t) => t('giornate').put(giornata));

export async function leggiProfilo() {
  const salvato = (await leggi('info', (t) => t.get('profilo'))) ?? null;
  const profilo = convertiProfilo(salvato);
  if (profilo !== salvato) await scrivi(['info'], (t) => t('info').put(profilo, 'profilo'));
  return profilo;
}

// Il profilo e l'obiettivo di oggi cambiano insieme. I giorni passati non si toccano.
export const salvaProfilo = (profilo, giornata) => scrivi(['info', 'giornate'], (t) => {
  t('info').put(profilo, 'profilo');
  t('giornate').put(giornata);
});

// Chiede al browser di non cancellare da solo i dati quando manca spazio.
export async function chiediPersistenza() {
  return navigator.storage?.persist ? navigator.storage.persist() : null;
}
