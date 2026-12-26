// Calcoli delle statistiche. Solo funzioni pure, come modello.js.
// Contano solo i giorni con una Giornata salvata. Oggi non entra nelle medie,
// perché non è ancora finito: a metà mattina le abbasserebbe sempre.
import { dataLocale } from './modello.js';

export const ORE_FASCIA = 3;

export function spostaGiorno(giorno, quanti) {
  const [a, m, g] = giorno.split('-').map(Number);
  return dataLocale(new Date(a, m - 1, g + quanti));
}

const somma = (numeri) => numeri.reduce((s, n) => s + n, 0);
const media = (numeri) => (numeri.length ? Math.round(somma(numeri) / numeri.length) : null);

// quanti: lunghezza del periodo (7 o 30 giorni, oggi compreso).
export function calcolaStatistiche({ giornate, bevute, adesso, quanti }) {
  const oggi = dataLocale(adesso);
  const giorni = new Map(giornate.map((g) => [g.id, { giorno: g.id, obiettivoMl: g.obiettivoMl, bevutoMl: 0 }]));
  const fasce = Array.from({ length: 24 / ORE_FASCIA }, () => 0);
  for (const b of bevute) {
    const quando = new Date(b.istante);
    const giorno = giorni.get(dataLocale(quando));
    if (!giorno) continue;
    giorno.bevutoMl += b.ml;
    if (giorno.giorno !== oggi) fasce[Math.floor(quando.getHours() / ORE_FASCIA)] += b.ml;
  }
  const raggiunto = (giorno) => {
    const g = giorni.get(giorno);
    return !!g && g.bevutoMl >= g.obiettivoMl;
  };

  const periodo = Array.from({ length: quanti }, (_, i) => {
    const giorno = spostaGiorno(oggi, i - quanti + 1);
    return giorni.get(giorno) ?? { giorno, obiettivoMl: null, bevutoMl: null }; // null = nessun dato
  });
  const finiti = periodo.filter((g) => g.giorno !== oggi && g.obiettivoMl !== null);
  const riusciti = finiti.filter((g) => raggiunto(g.giorno)).length;

  // Se oggi non è ancora a obiettivo la serie non è persa: si conta fino a ieri.
  let attuale = 0;
  for (let g = raggiunto(oggi) ? oggi : spostaGiorno(oggi, -1); raggiunto(g); g = spostaGiorno(g, -1)) attuale++;
  let record = 0;
  let fila = 0;
  let prima = null;
  for (const giorno of [...giorni.keys()].sort()) {
    fila = raggiunto(giorno) ? (prima === spostaGiorno(giorno, -1) ? fila + 1 : 1) : 0;
    prima = giorno;
    record = Math.max(record, fila);
  }

  const passati = [...giorni.values()].filter((g) => g.giorno < oggi);
  const settimana = Array.from({ length: 7 }, (_, i) => { // da lunedì
    const suoi = passati.filter((g) => (new Date(`${g.giorno}T12:00`).getDay() + 6) % 7 === i);
    return { mediaMl: media(suoi.map((g) => g.bevutoMl)), giorni: suoi.length };
  });
  return {
    periodo,
    giorniContati: finiti.length,
    mediaMl: media(finiti.map((g) => g.bevutoMl)),
    riusciti,
    percento: finiti.length ? Math.round((riusciti / finiti.length) * 100) : null,
    serie: { attuale, record },
    giorniPassati: passati.length,
    settimana,
    fasce: fasce.map((ml) => (passati.length ? Math.round(ml / passati.length) : null)),
  };
}
