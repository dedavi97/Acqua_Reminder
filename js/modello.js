// Regole sull'acqua. Solo calcoli: niente schermo, niente archivio,
// così ogni regola si può provare con i test di Node.

export const TIPO_DATI = 'acqua_reminder';
export const VERSIONE_DATI = 1;

export const TIPI = [
  { id: 'sorso', nome: 'Sorso', misura: 'mlSorso' },
  { id: 'bicchiere', nome: 'Bicchiere', misura: 'mlBicchiere' },
  { id: 'bottiglia', nome: 'Bottiglia', misura: 'mlBottiglia' },
  { id: 'personalizzato', nome: 'Personalizzato', misura: null },
];
export const tipoDaId = (id) => TIPI.find((t) => t.id === id) ?? null;

export const PROFILO_PREDEFINITO = {
  pesoKg: null,
  sesso: null,
  inizioGiornata: '08:00',
  fineGiornata: '22:00',
  mlSorso: 50,
  mlBicchiere: 250,
  mlBottiglia: 500,
  pausaMassimaMin: 150,
  promemoriaAttivi: true,
};

const MINUTO = 60 * 1000;
const INTERVALLO_MINIMO = 30;
const MINUTI_RIMANDA = 30;

/* ---------- Date e testi ---------- */

const due = (n) => String(n).padStart(2, '0');

// Giorno del telefono, "2026-07-10". Mai toISOString(): è in ora di Greenwich
// e di notte sposterebbe la bevuta al giorno prima.
export const dataLocale = (d) => `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
export const oraLocale = (d) => `${due(d.getHours())}:${due(d.getMinutes())}`;

export const oraValida = (testo) => /^([01]\d|2[0-3]):[0-5]\d$/.test(testo ?? '');

// ("2026-07-10", "16:30") -> istante di quell'ora locale
export function istanteLocale(giorno, ora) {
  const [a, m, g] = giorno.split('-').map(Number);
  const [h, min] = ora.split(':').map(Number);
  return new Date(a, m - 1, g, h, min);
}

// Da mezzanotte (compresa) alla mezzanotte dopo (esclusa), come istanti UTC.
export function limitiGiorno(giorno) {
  const [a, m, g] = giorno.split('-').map(Number);
  return { da: new Date(a, m - 1, g).toISOString(), a: new Date(a, m - 1, g + 1).toISOString() };
}

// 1250 -> "1.250"
export const numero = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const testoMl = (n) => `${numero(n)} ml`;

/* ---------- Numeri scritti dall'utente ---------- */

// "250" -> 250, "1.500" -> 1500. Il resto non è valido: "1.5" non deve diventare 15.
export function leggiIntero(testo) {
  const pulito = String(testo ?? '').trim();
  if (/^\d\.\d{3}$/.test(pulito)) return Number(pulito.replace('.', ''));
  return /^\d{1,4}$/.test(pulito) ? Number(pulito) : NaN;
}

// "72,5" -> 72.5
export function leggiPeso(testo) {
  const pulito = String(testo ?? '').trim().replace(',', '.');
  return /^\d{1,3}(\.\d)?$/.test(pulito) ? Number(pulito) : NaN;
}

const tra = (n, minimo, massimo) => n >= minimo && n <= massimo; // con NaN è false

/* ---------- Obiettivo ---------- */

export const pesoValido = (n) => tra(n, 30, 250);

export function calcolaObiettivo({ pesoKg, sesso, sport = false, caldo = false }) {
  let ml = Math.max(Math.round(pesoKg * 30), sesso === 'M' ? 2000 : 1600);
  if (sport) ml += 500;
  if (caldo) ml = (ml * 115) / 100; // non "* 1.15": 2.500 darebbe 2874,99 e si arrotonderebbe male
  return Math.round(Math.min(ml, 4000) / 50) * 50;
}

export function creaGiornata(profilo, giorno, { sport = false, caldo = false } = {}, adesso = new Date()) {
  return {
    id: giorno,
    modificatoIl: adesso.toISOString(),
    obiettivoMl: calcolaObiettivo({ ...profilo, sport, caldo }),
    sport,
    caldo,
    pesoUsato: profilo.pesoKg,
    sessoUsato: profilo.sesso,
  };
}

/* ---------- Profilo e bevute: dai campi scritti ai dati da salvare ---------- */

// Restituisce { profilo, errori }: se c'è almeno un errore, profilo è null.
export function creaProfilo(bozza, adesso = new Date()) {
  const errori = [];
  const errore = (campo, messaggio) => errori.push({ campo, messaggio });

  const pesoKg = leggiPeso(bozza.pesoKg);
  if (!pesoValido(pesoKg)) errore('pesoKg', 'Scrivi il peso in kg, da 30 a 250.');
  if (!['M', 'F'].includes(bozza.sesso)) errore('sesso', 'Scegli: serve per il minimo giornaliero.');
  if (!oraValida(bozza.inizioGiornata) || !oraValida(bozza.fineGiornata)) errore('orari', 'Controlla gli orari.');
  else if (bozza.fineGiornata <= bozza.inizioGiornata) errore('orari', 'La fine deve essere dopo l’inizio, nello stesso giorno.');

  const misure = {};
  for (const { misura } of TIPI) {
    if (!misura) continue;
    misure[misura] = leggiIntero(bozza[misura]);
    if (!tra(misure[misura], 1, 2000)) errore(misura, 'Da 1 a 2.000 ml.');
  }
  const pausaMassimaMin = leggiIntero(bozza.pausaMassimaMin);
  if (!tra(pausaMassimaMin, 30, 360)) errore('pausaMassimaMin', 'Da 30 a 360 minuti.');

  if (errori.length) return { profilo: null, errori };
  return {
    errori,
    profilo: {
      modificatoIl: adesso.toISOString(),
      pesoKg,
      sesso: bozza.sesso,
      inizioGiornata: bozza.inizioGiornata,
      fineGiornata: bozza.fineGiornata,
      ...misure,
      pausaMassimaMin,
      promemoriaAttivi: bozza.promemoriaAttivi ?? true,
    },
  };
}

// Fino alla 0.1.2 c'era intervalloBaseMin e la pausa massima era il suo doppio.
// Un profilo già a posto torna identico. modificatoIl non cambia: non è una scelta di chi usa l'app.
export function convertiProfilo(profilo) {
  if (!profilo || !('intervalloBaseMin' in profilo)) return profilo;
  const { intervalloBaseMin, ...resto } = profilo;
  return { ...resto, pausaMassimaMin: resto.pausaMassimaMin ?? intervalloBaseMin * 2 };
}

export function nuovaBevuta({ ml, tipo, istante, origine = 'app' }, { id, adesso }) {
  const momento = adesso.toISOString();
  return { id, creatoIl: momento, modificatoIl: momento, istante: (istante ?? adesso).toISOString(), ml, tipo, origine };
}

// Dal modulo (ml e ora scritti) a una bevuta nuova, di oggi, o corretta, che resta nel suo giorno.
export function bevutaDaModulo(bozza, { id, adesso, originale = null }) {
  const errori = [];
  const ml = leggiIntero(bozza.ml);
  if (!tra(ml, 1, 2000)) errori.push({ campo: 'ml', messaggio: 'Scrivi quanti ml, da 1 a 2.000.' });

  let istante = null;
  if (!oraValida(bozza.ora)) errori.push({ campo: 'ora', messaggio: 'Controlla l’orario.' });
  else if (originale && bozza.ora === oraLocale(new Date(originale.istante))) istante = new Date(originale.istante); // secondi compresi
  else {
    istante = istanteLocale(dataLocale(originale ? new Date(originale.istante) : adesso), bozza.ora);
    if (istante > adesso) errori.push({ campo: 'ora', messaggio: 'L’orario è nel futuro.' });
  }
  if (errori.length) return { bevuta: null, errori };
  if (!originale) return { errori, bevuta: nuovaBevuta({ ml, tipo: 'personalizzato', istante }, { id, adesso }) };
  return { errori, bevuta: { ...originale, ml, istante: istante.toISOString(), modificatoIl: adesso.toISOString() } };
}

// Un'eliminazione è una modifica come le altre: resta il segno, che servirà alla sincronizzazione.
export function segnaEliminata(bevuta, adesso) {
  const momento = adesso.toISOString();
  return { ...bevuta, eliminatoIl: momento, modificatoIl: momento };
}
export function ripristinata({ eliminatoIl, ...bevuta }, adesso) {
  return { ...bevuta, modificatoIl: adesso.toISOString() };
}

export const totaleMl = (bevute) => bevute.reduce((somma, b) => somma + b.ml, 0);
export const ordinaRecenti = (bevute) => [...bevute].sort((a, b) => (
  a.istante !== b.istante ? (a.istante < b.istante ? 1 : -1) : (a.creatoIl < b.creatoIl ? 1 : -1)
));

// Quantità personalizzate già usate, dalla più recente, senza doppioni.
export function mlGiaUsati(bevute, quanti = 5) {
  return [...new Set(ordinaRecenti(bevute.filter((b) => b.tipo === 'personalizzato')).map((b) => b.ml))].slice(0, quanti);
}

/* ---------- Ritmo e promemoria ---------- */

function finestra(profilo, adesso) {
  const giorno = dataLocale(adesso);
  return { inizio: istanteLocale(giorno, profilo.inizioGiornata), fine: istanteLocale(giorno, profilo.fineGiornata) };
}

// fase: "prima", "durante" o "dopo" la finestra della giornata.
// Entro mezzo bicchiere di differenza si è "In pari".
export function calcolaRitmo({ profilo, obiettivoMl, bevutoMl, adesso }) {
  const { inizio, fine } = finestra(profilo, adesso);
  if (adesso < inizio) return { fase: 'prima', attesoMl: 0, scartoMl: bevutoMl, testo: `La giornata inizia alle ${profilo.inizioGiornata}` };
  if (adesso >= fine) {
    const percento = Math.round((bevutoMl / obiettivoMl) * 100);
    return {
      fase: 'dopo',
      attesoMl: obiettivoMl,
      scartoMl: bevutoMl - obiettivoMl,
      testo: `Giornata finita: hai bevuto ${testoMl(bevutoMl)}, il ${percento}% dell’obiettivo`,
    };
  }
  const attesoMl = Math.round((obiettivoMl * (adesso - inizio)) / (fine - inizio));
  const scartoMl = bevutoMl - attesoMl;
  const tondo = Math.round(Math.abs(scartoMl) / 10) * 10; // "Indietro di 370 ml", non 371
  const testo = Math.abs(scartoMl) <= profilo.mlBicchiere / 2 ? 'In pari'
    : `${scartoMl > 0 ? 'Avanti' : 'Indietro'} di ${testoMl(tondo)}`;
  return { fase: 'durante', attesoMl, scartoMl, testo };
}

// ultimaIl: istante dell'ultima bevuta di oggi, oppure null.
// L'orario dipende dall'ultima bevuta e non da "adesso": così resta fermo e può
// risultare passato ("Sarebbe ora di bere"). Senza bevute è l'inizio della giornata.
// Restituisce { stato, quando }: "raggiunto" | "nessuno" | "programmato" | "ora"
export function prossimoPromemoria({ profilo, obiettivoMl, bevutoMl, ultimaIl = null, adesso }) {
  const rimanente = obiettivoMl - bevutoMl;
  if (rimanente <= 0) return { stato: 'raggiunto', quando: null };
  const { inizio, fine } = finestra(profilo, adesso);
  if (adesso >= fine) return { stato: 'nessuno', quando: null };

  let quando = inizio;
  if (ultimaIl) {
    const ultima = new Date(ultimaIl);
    const tappe = Math.ceil(rimanente / profilo.mlBicchiere);
    const minuti = (fine - Math.max(ultima, inizio)) / MINUTO / tappe;
    const intervallo = Math.max(INTERVALLO_MINIMO, Math.min(minuti, profilo.pausaMassimaMin));
    quando = new Date(Math.max(inizio, ultima.getTime() + Math.round(intervallo) * MINUTO));
  }
  if (quando > fine) return { stato: 'nessuno', quando: null };
  return { stato: quando <= adesso ? 'ora' : 'programmato', quando };
}

// "Rimanda" della notifica (tappa 4): fra 30 minuti, senza registrare nulla.
export function rimanda(profilo, adesso) {
  const quando = new Date(adesso.getTime() + MINUTI_RIMANDA * MINUTO);
  return quando > finestra(profilo, adesso).fine ? { stato: 'nessuno', quando: null } : { stato: 'programmato', quando };
}
