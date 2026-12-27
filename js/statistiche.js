// Calcoli delle statistiche. Solo funzioni pure, come modello.js.
// Nelle medie contano solo i giorni finiti (oggi no), con almeno una bevuta e
// non segnati come "Non contare questo giorno".
import { dataLocale } from './modello.js';

export const ORE_FASCIA = 3;

export function spostaGiorno(giorno, quanti) {
  const [a, m, g] = giorno.split('-').map(Number);
  return dataLocale(new Date(a, m - 1, g + quanti));
}
export const giornoSettimana = (giorno) => (new Date(`${giorno}T12:00`).getDay() + 6) % 7; // 0 = lunedì

// Un periodo pronto: 7 o 30 giorni con oggi, oppure "anno", dodici mesi interi con questo.
export function periodoPronto(tipo, oggi) {
  if (tipo !== 'anno') return { dal: spostaGiorno(oggi, 1 - tipo), al: oggi };
  const [a, m] = oggi.split('-').map(Number);
  return { dal: dataLocale(new Date(a, m - 12, 1)), al: oggi };
}

// Medie mese per mese, con le stesse regole: solo i giorni che contano.
export function medieMensili(periodo) {
  const mesi = new Map();
  for (const g of periodo) {
    const mese = g.giorno.slice(0, 7);
    if (!mesi.has(mese)) mesi.set(mese, []);
    if (g.conta) mesi.get(mese).push(g);
  }
  return [...mesi].map(([mese, giorni]) => ({ mese, mediaMl: media(giorni.map((g) => g.bevutoMl)), obiettivoMl: media(giorni.map((g) => g.obiettivoMl)) }));
}

const somma = (numeri) => numeri.reduce((s, n) => s + n, 0);
const media = (numeri) => (numeri.length ? Math.round(somma(numeri) / numeri.length) : null);

// dal, al: primo e ultimo giorno del periodo, compresi.
export function calcolaStatistiche({ giornate, bevute, adesso, dal, al }) {
  const oggi = dataLocale(adesso);
  const giorni = new Map(giornate.map((g) => [g.id, {
    giorno: g.id, obiettivoMl: g.obiettivoMl, bevutoMl: 0, esclusa: !!g.esclusa, fasce: Array(24 / ORE_FASCIA).fill(0),
  }]));
  for (const b of bevute) {
    const quando = new Date(b.istante);
    const g = giorni.get(dataLocale(quando));
    if (!g) continue;
    g.bevutoMl += b.ml;
    g.fasce[Math.floor(quando.getHours() / ORE_FASCIA)] += b.ml;
  }
  for (const g of giorni.values()) {
    g.raggiunto = g.bevutoMl >= g.obiettivoMl;
    g.conta = g.giorno < oggi && g.bevutoMl > 0 && !g.esclusa;
  }

  // Un giorno senza giornata ha obiettivoMl null: nessun dato.
  const periodo = [];
  for (let giorno = dal; giorno <= al; giorno = spostaGiorno(giorno, 1)) {
    periodo.push(giorni.get(giorno) ?? { giorno, obiettivoMl: null, bevutoMl: 0, esclusa: false, raggiunto: false, conta: false });
  }
  const contati = periodo.filter((g) => g.conta);
  const riusciti = contati.filter((g) => g.raggiunto).length;

  // Giorni di fila: un giorno escluso si salta, uno mancato o senza dati interrompe.
  // Se oggi non è ancora a obiettivo la serie non è persa: si conta fino a ieri.
  let attuale = 0;
  for (let id = oggi; ; id = spostaGiorno(id, -1)) {
    const g = giorni.get(id);
    if (g?.raggiunto && !g.esclusa) attuale++;
    else if (id !== oggi && !g?.esclusa) break;
  }
  let record = 0;
  let fila = 0;
  let prima = null;
  for (const id of [...giorni.keys()].sort()) {
    const g = giorni.get(id);
    if (prima !== spostaGiorno(id, -1)) fila = 0;
    if (!g.esclusa) fila = g.raggiunto ? fila + 1 : 0;
    prima = id;
    record = Math.max(record, fila);
  }

  const tutti = [...giorni.values()].filter((g) => g.conta);
  return {
    giorni, // tutti, per data: servono al calendario
    periodo,
    giorniContati: contati.length,
    mediaMl: media(contati.map((g) => g.bevutoMl)),
    riusciti,
    serie: { attuale, record },
    giorniAbitudini: tutti.length,
    settimana: Array.from({ length: 7 }, (_, i) => media(tutti.filter((g) => giornoSettimana(g.giorno) === i).map((g) => g.bevutoMl))),
    fasce: Array.from({ length: 24 / ORE_FASCIA }, (_, i) => media(tutti.map((g) => g.fasce[i]))),
  };
}
