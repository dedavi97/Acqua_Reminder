// Regole sull'acqua. Solo calcoli: niente schermo, niente archivio,
// così ogni regola si può provare con i test di Node.

export const TIPO_DATI = 'acqua_reminder';
export const VERSIONE_DATI = 1;

// Bevute pronte tra cui scegliere. Nome e ml si possono cambiare, e se ne creano di nuove.
export const CATALOGO = [
  { id: 'sorso', nome: 'Sorso', ml: 50 },
  { id: 'sorso-doppio', nome: 'Sorso doppio', ml: 100 },
  { id: 'mezzo-bicchiere', nome: 'Mezzo bicchiere', ml: 125 },
  { id: 'bicchiere', nome: 'Bicchiere', ml: 250 },
  { id: 'pasto', nome: 'Pasto', ml: 400 },
  { id: 'bottiglia', nome: 'Bottiglia', ml: 500 },
  { id: 'borraccia', nome: 'Borraccia', ml: 750 },
  { id: 'bottiglia-grande', nome: 'Bottiglia grande', ml: 1000 },
];
export const MASSIMO_MISURE = 8;
const LUNGHEZZA_NOME = 24;
const daCatalogo = (id) => ({ ...CATALOGO.find((c) => c.id === id) });

// Le bevute portano con sé il nome che avevano. Quelle fino alla 0.2.0 no: si ricava dal tipo.
export const nomeBevuta = (b) => b.nome
  ?? (b.tipo === 'personalizzato' ? 'Personalizzato' : CATALOGO.find((c) => c.id === b.tipo)?.nome ?? 'Bevuta');

export const ordinaMisure = (misure) => [...misure].sort((a, b) => a.ml - b.ml);
export const misuraAbituale = (profilo) => profilo.misure.find((m) => m.id === profilo.abituale) ?? profilo.misure[0];

export const PROFILO_PREDEFINITO = {
  pesoKg: null,
  sesso: null,
  inizioGiornata: '08:00',
  fineGiornata: '22:00',
  misure: ['sorso', 'bicchiere', 'bottiglia'].map(daCatalogo),
  abituale: 'bicchiere', // quella con cui si contano le bevute che mancano
  pausaMassimaMin: 150,
  promemoriaAttivi: true,
};

const MINUTO = 60 * 1000;
const INTERVALLO_MINIMO = 30;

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

const pulisciNome = (testo) => String(testo ?? '').trim().replace(/\s+/g, ' ');
const tra = (n, minimo, massimo) => n >= minimo && n <= massimo; // con NaN è false

/* ---------- Obiettivo ---------- */

export const pesoValido = (n) => tra(n, 30, 250);

export function calcolaObiettivo({ pesoKg, sesso, sport = false, caldo = false }) {
  let ml = Math.max(Math.round(pesoKg * 30), sesso === 'M' ? 2000 : 1600);
  if (sport) ml += 500;
  if (caldo) ml = (ml * 115) / 100; // non "* 1.15": 2.500 darebbe 2874,99 e si arrotonderebbe male
  return Math.round(Math.min(ml, 4000) / 50) * 50;
}

// esclusa: "Non contare questo giorno" nelle statistiche.
export function creaGiornata(profilo, giorno, { sport = false, caldo = false, esclusa = false } = {}, adesso = new Date()) {
  return {
    id: giorno,
    modificatoIl: adesso.toISOString(),
    obiettivoMl: calcolaObiettivo({ ...profilo, sport, caldo }),
    sport,
    caldo,
    pesoUsato: profilo.pesoKg,
    sessoUsato: profilo.sesso,
    ...(esclusa && { esclusa }),
  };
}

// Corregge un giorno passato con i dati di allora: il peso di oggi non c'entra.
export function correggiGiornata(giornata, cambi, adesso) {
  return creaGiornata({ pesoKg: giornata.pesoUsato, sesso: giornata.sessoUsato }, giornata.id, { ...giornata, ...cambi }, adesso);
}

// Quella creata da sola all'apertura vale come fatta a mezzanotte: così non vince mai
// su una scelta (Sport, Caldo) fatta quel giorno su un altro dispositivo.
export const giornataAutomatica = (profilo, giorno) => creaGiornata(profilo, giorno, {}, istanteLocale(giorno, '00:00'));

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

  const misure = ordinaMisure((bozza.misure ?? []).map((m) => ({ id: m.id, nome: pulisciNome(m.nome), ml: leggiIntero(m.ml) })));
  const nomi = misure.map((m) => m.nome.toLowerCase());
  if (!misure.length || misure.length > MASSIMO_MISURE) errore('misure', `Scegli da 1 a ${MASSIMO_MISURE} bevute.`);
  else if (misure.some((m) => !m.nome)) errore('misure', 'C’è una bevuta senza nome.');
  else if (misure.some((m) => m.nome.length > LUNGHEZZA_NOME)) errore('misure', `I nomi possono avere al massimo ${LUNGHEZZA_NOME} lettere.`);
  else if (misure.some((m) => !tra(m.ml, 1, 2000))) errore('misure', `${misure.find((m) => !tra(m.ml, 1, 2000)).nome}: scrivi da 1 a 2.000 ml.`);
  else if (new Set(nomi).size !== nomi.length) errore('misure', 'Due bevute hanno lo stesso nome.');
  else if (!misure.some((m) => m.id === bozza.abituale)) errore('misure', 'Tocca la stella sulla tua bevuta abituale.');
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
      misure,
      abituale: bozza.abituale,
      pausaMassimaMin,
      promemoriaAttivi: bozza.promemoriaAttivi ?? true,
      ...(bozza.notifiche && { notifiche: bozza.notifiche }),
    },
  };
}

// Porta alla forma attuale i profili salvati dalle versioni prima.
// - Fino alla 0.1.2 c'era intervalloBaseMin e la pausa massima era il suo doppio.
// - Fino alla 0.2.0 le bevute erano tre, fisse, e i conti si facevano con il bicchiere.
// Un profilo già a posto torna identico. modificatoIl non cambia: non è una scelta di chi usa l'app.
export function convertiProfilo(profilo) {
  if (!profilo || !['intervalloBaseMin', 'mlBicchiere'].some((c) => c in profilo)) return profilo;
  const { intervalloBaseMin, mlSorso, mlBicchiere, mlBottiglia, ...resto } = profilo;
  resto.pausaMassimaMin ??= intervalloBaseMin * 2;
  if (!resto.misure) {
    resto.misure = ordinaMisure([['sorso', mlSorso], ['bicchiere', mlBicchiere], ['bottiglia', mlBottiglia]].map(([id, ml]) => ({ ...daCatalogo(id), ml })));
    resto.abituale = 'bicchiere';
  }
  return resto;
}

export function nuovaBevuta({ ml, tipo, nome, istante, origine = 'app' }, { id, adesso }) {
  const momento = adesso.toISOString();
  return { id, creatoIl: momento, modificatoIl: momento, istante: (istante ?? adesso).toISOString(), ml, tipo, ...(nome && { nome }), origine };
}

// Dal modulo (ml e ora scritti) a una bevuta nuova, di oggi o del giorno indicato, o corretta,
// che resta nel suo giorno. misura: quella toccata, altrimenti è una quantità personalizzata.
export function bevutaDaModulo(bozza, { id, adesso, originale = null, giorno = dataLocale(adesso), misura = null }) {
  const errori = [];
  const ml = leggiIntero(bozza.ml);
  if (!tra(ml, 1, 2000)) errori.push({ campo: 'ml', messaggio: 'Scrivi quanti ml, da 1 a 2.000.' });

  let istante = null;
  if (!oraValida(bozza.ora)) errori.push({ campo: 'ora', messaggio: 'Controlla l’orario.' });
  else if (originale && bozza.ora === oraLocale(new Date(originale.istante))) istante = new Date(originale.istante); // secondi compresi
  else {
    istante = istanteLocale(originale ? dataLocale(new Date(originale.istante)) : giorno, bozza.ora);
    if (istante > adesso) errori.push({ campo: 'ora', messaggio: 'L’orario è nel futuro.' });
  }
  if (errori.length) return { bevuta: null, errori };
  if (!originale) return { errori, bevuta: nuovaBevuta({ ml, tipo: misura?.id ?? 'personalizzato', nome: misura?.nome, istante }, { id, adesso }) };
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
// Entro mezza bevuta abituale di differenza si è "In pari", ma sempre tra 50 e 250 ml:
// con un sorso il margine sparirebbe, con una bottiglia grande sarebbe enorme.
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
  const testo = Math.abs(scartoMl) <= Math.min(250, Math.max(50, misuraAbituale(profilo).ml / 2)) ? 'In pari'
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
    const tappe = Math.ceil(rimanente / misuraAbituale(profilo).ml);
    const minuti = (fine - Math.max(ultima, inizio)) / MINUTO / tappe;
    const intervallo = Math.max(INTERVALLO_MINIMO, Math.min(minuti, profilo.pausaMassimaMin));
    quando = new Date(Math.max(inizio, ultima.getTime() + Math.round(intervallo) * MINUTO));
  }
  if (quando > fine) return { stato: 'nessuno', quando: null };
  return { stato: quando <= adesso ? 'ora' : 'programmato', quando };
}

/* ---------- Notifiche, solo nell'app Android ---------- */

export const MINUTI_RIMANDA = [5, 10, 15, 20, 30, 45, 60];
const RIMANDA_INIZIALE = 15;

// Tre posti: { misura: id }, { rimanda: minuti } o null. scartataMin: 0 = aspetta il promemoria dopo.
// Finché non si sceglie nulla: la bevuta più piccola, quella abituale (o la successiva) e Rimanda.
export function notificheDi(profilo) {
  if (profilo.notifiche) return profilo.notifiche;
  const [piccola, ...altre] = ordinaMisure(profilo.misure);
  const abituale = misuraAbituale(profilo);
  const seconda = abituale.id !== piccola.id ? abituale : altre[0];
  return { tasti: [{ misura: piccola.id }, seconda ? { misura: seconda.id } : null, { rimanda: RIMANDA_INIZIALE }], scartataMin: RIMANDA_INIZIALE };
}

// Tutto quello che serve ad Android per ricordare di bere ad app chiusa (Promemoria.java).
// bevute: di oggi, dalla più recente. Un tasto con una bevuta che non c'è più non si mostra.
export function statoPerNotifiche({ profilo, giornata, bevute }) {
  const { tasti, scartataMin } = notificheDi(profilo);
  const dueRimanda = tasti.filter((t) => t?.rimanda).length > 1;
  return {
    attivi: profilo.promemoriaAttivi !== false,
    giorno: giornata.id,
    inizio: profilo.inizioGiornata,
    fine: profilo.fineGiornata,
    pausaMassimaMin: profilo.pausaMassimaMin,
    mlAbituale: misuraAbituale(profilo).ml,
    obiettivoMl: giornata.obiettivoMl,
    obiettivoBaseMl: calcolaObiettivo(profilo),
    bevutoMl: totaleMl(bevute),
    ultimaIl: bevute.length ? Date.parse(bevute[0].istante) : 0,
    scartataMin,
    tasti: tasti.map((t) => {
      if (t?.rimanda) return { testo: dueRimanda ? `Rimanda ${t.rimanda} min` : 'Rimanda', rimanda: t.rimanda };
      const m = profilo.misure.find((x) => x.id === t?.misura);
      return m && { testo: m.nome, tipo: m.id, nome: m.nome, ml: m.ml };
    }).filter(Boolean),
  };
}
