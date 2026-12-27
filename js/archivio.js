// UNICO modulo che legge e scrive i dati (IndexedDB).
// Il resto dell'app usa solo le funzioni esportate qui.
import { TIPO_DATI, VERSIONE_DATI, convertiProfilo, limitiGiorno } from './modello.js';
import { chiaveDi, comeVoce, sostituisce } from './sincronia.js';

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

/* ---------- Scritture ---------- */

const TABELLE = ['bevute', 'giornate', 'info'];
const DA_INVIARE = 'invia-'; // in "info", una chiave per ogni dato non ancora copiato online
const segniDi = (inizio) => IDBKeyRange.bound(inizio, `${inizio}\uffff`);

const metti = (t, tipo, dato) => (['bevute', 'giornate'].includes(tipo) ? t(tipo).put(dato) : t('info').put(dato, tipo));
const prendi = (t, { tipo, dato }) => (['bevute', 'giornate'].includes(tipo) ? t(tipo).get(dato.id) : t('info').get(tipo));

// Senza account non c'è nulla da inviare: al primo accesso si confronta tutto.
function seConAccount(t, fai) {
  t('info').get('account').onsuccess = (e) => { if (e.target.result) fai(); };
}

// coppie: [tipo, dato]. Nuovo o modificato: a parità di id sostituisce quello esistente.
const salva = (...coppie) => scrivi(TABELLE, (t) => {
  for (const [tipo, dato] of coppie) metti(t, tipo, dato);
  seConAccount(t, () => { for (const [tipo, dato] of coppie) t('info').put(true, DA_INVIARE + chiaveDi(tipo, dato)); });
});

export const salvaBevuta = (bevuta) => salva(['bevute', bevuta]);

// Una bevuta aggiunta a un giorno passato, con la giornata se quel giorno non ce l'aveva.
export const salvaBevutaEGiornata = (bevuta, giornata) => salva(['bevute', bevuta], ...(giornata ? [['giornate', giornata]] : []));

// Le bevute segnate dai pulsanti delle notifiche. Se una c'è già non si tocca: può essere stata
// corretta dopo. Le giornate si aggiungono solo se mancano.
export const importaBevute = (bevute, giornate) => scrivi(TABELLE, (t) => {
  for (const [tipo, dato] of [...bevute.map((b) => ['bevute', b]), ...giornate.map((g) => ['giornate', g])]) {
    t(tipo).get(dato.id).onsuccess = (e) => {
      if (e.target.result) return;
      metti(t, tipo, dato);
      seConAccount(t, () => t('info').put(true, DA_INVIARE + chiaveDi(tipo, dato)));
    };
  }
});

// "Ricomincia da zero": via tutte le bevute e le giornate, resta il profilo.
// Con un account resta anche il segno che fa sparire tutto online e sugli altri dispositivi.
export const cancellaBevute = (giornataDiOggi) => scrivi(TABELLE, (t) => {
  t('bevute').clear();
  t('giornate').clear();
  t('info').delete(segniDi(`${DA_INVIARE}bevute-`));
  t('info').delete(segniDi(`${DA_INVIARE}giornate-`));
  t('giornate').put(giornataDiOggi);
  seConAccount(t, () => {
    t('info').put({ modificatoIl: giornataDiOggi.modificatoIl }, 'azzeramento');
    t('info').put(true, `${DA_INVIARE}azzeramento`);
    t('info').put(true, `${DA_INVIARE}giornate-${giornataDiOggi.id}`);
  });
});

/* ---------- Giornate e profilo ---------- */

export const leggiGiornata = async (giorno) => (await leggi('giornate', (t) => t.get(giorno))) ?? null;
export const leggiGiornate = () => leggi('giornate', (t) => t.getAll());
export const salvaGiornata = (giornata) => salva(['giornate', giornata]);

export async function leggiProfilo() {
  const salvato = (await leggi('info', (t) => t.get('profilo'))) ?? null;
  const profilo = convertiProfilo(salvato);
  if (profilo !== salvato) await scrivi(['info'], (t) => t('info').put(profilo, 'profilo'));
  return profilo;
}

// Il profilo e l'obiettivo di oggi cambiano insieme. I giorni passati non si toccano.
export const salvaProfilo = (profilo, giornata) => salva(['profilo', profilo], ['giornate', giornata]);

/* ---------- Per la copia online: vedi sincronia.js ---------- */

export async function leggiTutto() {
  const [bevute, giornate, profilo] = await Promise.all([leggiTutteLeBevute(), leggiGiornate(), leggiProfilo()]);
  return [...bevute.map((d) => comeVoce('bevute', d)), ...giornate.map((d) => comeVoce('giornate', d)), ...(profilo ? [comeVoce('profilo', profilo)] : [])];
}

export async function leggiDaInviare() {
  const db = await database();
  const t = db.transaction(TABELLE);
  const chiavi = (await attendi(t.objectStore('info').getAllKeys(segniDi(DA_INVIARE)))).map((c) => c.slice(DA_INVIARE.length));
  const voci = await Promise.all(chiavi.map(async (chiave) => {
    const [, tipo, id] = /^(bevute|giornate)-(.+)$/.exec(chiave) ?? [null, chiave];
    const dato = await attendi(id ? t.objectStore(tipo).get(id) : t.objectStore('info').get(tipo));
    return dato && comeVoce(tipo, dato);
  }));
  return voci.filter(Boolean);
}

// Se intanto il dato è cambiato ancora, resta da inviare.
export const segnaInviate = (voci) => scrivi(TABELLE, (t) => {
  for (const v of voci) {
    prendi(t, v).onsuccess = (e) => { if (e.target.result?.modificatoIl === v.modificatoIl) t('info').delete(DA_INVIARE + v.chiave); };
  }
});

// Dati arrivati dall'account. Il confronto si fa qui, al momento di scrivere: una modifica
// fatta durante la sincronizzazione non va persa. Restituisce quanti ne ha presi.
export async function accogli(voci, prevale = false) {
  let prese = 0;
  await scrivi(TABELLE, (t) => {
    for (const v of voci) {
      prendi(t, v).onsuccess = (e) => {
        const qui = e.target.result;
        if (!sostituisce(v, qui && comeVoce(v.tipo, qui), prevale)) return;
        metti(t, v.tipo, v.dato);
        t('info').delete(DA_INVIARE + v.chiave);
        prese++;
      };
    }
  });
  return prese;
}

// Un altro dispositivo è ripartito da zero: spariscono anche qui le cose di prima.
// Restituisce false se lo si sapeva già.
export async function azzera(azzeramento, soloQui) {
  let nuovo = false;
  await scrivi(TABELLE, (t) => {
    t('info').get('azzeramento').onsuccess = (e) => {
      if (e.target.result?.modificatoIl >= azzeramento.modificatoIl) return;
      nuovo = true;
      t('info').put(azzeramento, 'azzeramento');
      t('info').delete(`${DA_INVIARE}azzeramento`);
      for (const tipo of ['bevute', 'giornate']) {
        t(tipo).getAll().onsuccess = ({ target }) => {
          for (const d of target.result) {
            const chiave = chiaveDi(tipo, d);
            if (d.modificatoIl >= azzeramento.modificatoIl || soloQui.has(chiave)) continue;
            t(tipo).delete(d.id);
            t('info').delete(DA_INVIARE + chiave);
          }
        };
      }
    };
  });
  return nuovo;
}

export const rinnova = (voci, adesso) => scrivi(TABELLE, (t) => {
  for (const { tipo, dato } of voci) metti(t, tipo, { ...dato, modificatoIl: adesso.toISOString() });
});
export const rimuovi = (voci) => scrivi(TABELLE, (t) => { for (const { tipo, dato } of voci) t(tipo).delete(dato.id); });

/* ---------- Account ---------- */

export const leggiAccount = async () => (await leggi('info', (t) => t.get('account'))) ?? null;
export const leggiUltimoAccount = () => leggi('info', (t) => t.get('ultimo-account'));
export const scriviAccount = (account) => scrivi(['info'], (t) => {
  t('info').put(account, 'account');
  t('info').put(account.uid, 'ultimo-account');
});
// I dati restano. Al prossimo accesso si confronta di nuovo tutto.
export const togliAccount = () => scrivi(['info'], (t) => {
  t('info').delete('account');
  t('info').delete('azzeramento');
  t('info').delete(segniDi(DA_INVIARE));
});

// Chiede al browser di non cancellare da solo i dati quando manca spazio.
export async function chiediPersistenza() {
  return navigator.storage?.persist ? navigator.storage.persist() : null;
}
