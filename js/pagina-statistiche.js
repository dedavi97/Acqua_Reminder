// Disegna la pagina Statistiche. I numeri arrivano da statistiche.js.
import { testoMl } from './modello.js';
import { ORE_FASCIA, calcolaStatistiche } from './statistiche.js';
import { crea, creaSvg } from './elementi.js';

const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const NESSUN_DATO = 'nessun dato';
const quantiGiorni = (n) => `${n} ${n === 1 ? 'giorno' : 'giorni'}`;

let quanti = 7; // periodo scelto

export function disegnaStatistiche(contenitore, dati) {
  const s = calcolaStatistiche({ ...dati, quanti });
  const scegli = (n) => { quanti = n; disegnaStatistiche(contenitore, dati); };
  contenitore.replaceChildren(
    sceltaPeriodo(scegli),
    riquadri(
      [s.mediaMl === null ? '–' : testoMl(s.mediaMl), 'media al giorno', nota(s)],
      [s.percento === null ? '–' : `${s.percento}%`, 'giorni a obiettivo', s.giorniContati ? `${s.riusciti} su ${s.giorniContati}, oggi escluso` : nota(s)],
    ),
    sezione('Giorno per giorno', graficoPeriodo(s.periodo)),
    sezione('Giorni di fila a obiettivo', riquadri(
      [String(s.serie.attuale), s.serie.attuale === 1 ? 'giorno, adesso' : 'giorni, adesso'],
      [String(s.serie.record), s.serie.record === 1 ? 'giorno, il record' : 'giorni, il record'],
    )),
    sezioneAbitudini(s),
  );
}

const nota = (s) => (s.giorniContati ? `${quantiGiorni(s.giorniContati)}, oggi escluso` : 'si parte da domani');

function sceltaPeriodo(scegli) {
  const e = crea('div', 'scelte periodo');
  e.setAttribute('role', 'group');
  e.setAttribute('aria-label', 'Periodo');
  e.append(...[7, 30].map((n) => {
    const b = crea('button', 'scelta', `${n} giorni`);
    b.setAttribute('aria-pressed', quanti === n);
    b.onclick = () => scegli(n);
    return b;
  }));
  return e;
}

function riquadri(...voci) {
  const e = crea('div', 'riquadri');
  e.append(...voci.map(([valore, nome, spiegazione]) => {
    const r = crea('div', 'riquadro');
    r.append(crea('span', 'riquadro-valore', valore), crea('span', 'riquadro-nome', nome));
    if (spiegazione) r.append(crea('span', 'riquadro-nota', spiegazione));
    return r;
  }));
  return e;
}

function sezione(titolo, ...contenuto) {
  const e = crea('section', 'scheda');
  e.append(crea('h2', '', titolo), ...contenuto);
  return e;
}

function parte(titolo, ...contenuto) {
  const e = crea('div', 'parte');
  e.append(crea('h3', '', titolo), ...contenuto);
  return e;
}

function graficoPeriodo(periodo) {
  const legenda = crea('p', 'legenda');
  legenda.append(crea('span', 'segno-bevuto', 'Bevuto'), crea('span', 'segno-obiettivo', 'Obiettivo'));
  const ultimo = periodo.length - 1;
  const data = (g) => { const [, m, n] = g.split('-').map(Number); return { m, n, settimana: GIORNI[(new Date(`${g}T12:00`).getDay() + 6) % 7] }; };
  return grafico({
    nome: 'Bevuto e obiettivo di ogni giorno',
    scelta: ultimo,
    sotto: legenda,
    colonne: periodo.map(({ giorno, bevutoMl, obiettivoMl }, i) => {
      const { m, n, settimana } = data(giorno);
      const corta = periodo.length <= 7 ? settimana.slice(0, 3).toLowerCase() : `${n}/${m}`;
      return {
        valore: bevutoMl,
        linea: obiettivoMl,
        // Su 30 giorni una data ogni 7, contando da oggi: tutte non ci stanno.
        etichetta: i === ultimo ? 'oggi' : periodo.length <= 7 || (ultimo - i) % 7 === 0 ? corta : '',
        nome: i === ultimo ? 'Oggi' : `${settimana} ${n} ${MESI[m - 1]}`,
        testo: bevutoMl === null ? NESSUN_DATO : `${testoMl(bevutoMl)} su ${testoMl(obiettivoMl)}${bevutoMl >= obiettivoMl ? ' ✓' : ''}`,
      };
    }),
  });
}

function sezioneAbitudini(s) {
  if (!s.giorniPassati) return sezione('Le tue abitudini', crea('p', 'nota', 'Compaiono da domani, quando ci sarà almeno un giorno intero.'));
  const piuAlta = (valori) => valori.indexOf(Math.max(...valori));
  const orario = (n) => `${String(n).padStart(2, '0')}:00`;
  return sezione('Le tue abitudini',
    crea('p', 'nota', `Media su ${quantiGiorni(s.giorniPassati)}, da quando usi l’app. Oggi è escluso.`),
    parte('Giorno della settimana', grafico({
      nome: 'Media per giorno della settimana',
      scelta: piuAlta(s.settimana.map((g) => g.mediaMl ?? -1)),
      colonne: s.settimana.map((g, i) => ({
        valore: g.mediaMl,
        etichetta: GIORNI[i].slice(0, 3).toLowerCase(),
        nome: GIORNI[i],
        testo: g.mediaMl === null ? NESSUN_DATO : `${testoMl(g.mediaMl)} in media`,
      })),
    })),
    parte('Ora del giorno', grafico({
      nome: 'Media per ora del giorno',
      scelta: piuAlta(s.fasce),
      colonne: s.fasce.map((ml, i) => ({
        valore: ml,
        etichetta: `${i * ORE_FASCIA}-${(i + 1) * ORE_FASCIA}`,
        nome: `Dalle ${orario(i * ORE_FASCIA)} alle ${orario((i + 1) * ORE_FASCIA)}`,
        testo: ml === 0 ? 'mai' : `${testoMl(ml)} in media`,
      })),
    })));
}

// Grafico a colonne. Toccando, o scorrendo con il dito, si legge il valore sopra
// il grafico. Da tastiera: frecce. "Vedi i numeri" li elenca tutti.
// colonne: [{ valore, linea, etichetta, nome, testo }], valore null = nessun dato
function grafico({ nome, colonne, scelta, sotto }) {
  const ALTEZZA = 120;
  const LARGHEZZA = 336;
  const passo = LARGHEZZA / colonne.length;
  const larga = Math.min(24, passo - 3);
  const massimo = Math.max(1, ...colonne.map((c) => Math.max(c.valore ?? 0, c.linea ?? 0)));
  const y = (v) => ALTEZZA - (v / massimo) * (ALTEZZA - 6);

  const lettura = crea('p', 'lettura');
  lettura.setAttribute('aria-live', 'polite');
  const svg = creaSvg('svg', { viewBox: `0 0 ${LARGHEZZA} ${ALTEZZA + 24}`, class: 'colonne', role: 'group', tabindex: 0, 'aria-label': `${nome}. Frecce per scorrere.` });
  svg.append(creaSvg('line', { x1: 0, x2: LARGHEZZA, y1: ALTEZZA, y2: ALTEZZA, class: 'base' }));
  const linee = [];
  const gruppi = colonne.map((c, i) => {
    const g = creaSvg('g', { class: 'colonna' });
    const x = i * passo + (passo - larga) / 2;
    const h = ALTEZZA - y(c.valore ?? 0);
    if (h > 0) {
      const r = Math.min(4, h, larga / 2);
      g.append(creaSvg('path', { d: `M${x} ${ALTEZZA}v${-(h - r)}q0 ${-r} ${r} ${-r}h${larga - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` }));
    }
    const testo = creaSvg('text', { x: Math.min(i * passo + passo / 2, LARGHEZZA - 12), y: ALTEZZA + 17 });
    testo.textContent = c.etichetta;
    g.append(testo);
    if (c.linea != null) linee.push(creaSvg('line', { x1: i * passo, x2: (i + 1) * passo, y1: y(c.linea), y2: y(c.linea), class: 'obiettivo' }));
    return g;
  });
  svg.append(...gruppi, ...linee); // l'obiettivo sta sopra le colonne

  let attuale = -1;
  const scegli = (i) => {
    if (i === attuale || i < 0 || i >= colonne.length) return;
    gruppi[attuale]?.classList.remove('scelta-ora');
    attuale = i;
    gruppi[i].classList.add('scelta-ora');
    lettura.replaceChildren(`${colonne[i].nome}: `, crea('strong', '', colonne[i].testo));
  };
  const daPunto = (e) => {
    const r = svg.getBoundingClientRect();
    scegli(Math.min(colonne.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * colonne.length))));
  };
  svg.onpointerdown = daPunto;
  svg.onpointermove = daPunto;
  svg.onkeydown = (e) => {
    const verso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (verso) { e.preventDefault(); scegli(attuale + verso); }
  };
  scegli(scelta);

  const numeri = crea('details', 'numeri');
  const elenco = crea('ul');
  elenco.append(...colonne.map((c) => {
    const riga = crea('li');
    riga.append(crea('span', '', c.nome), crea('strong', '', c.testo));
    return riga;
  }));
  numeri.append(crea('summary', '', 'Vedi i numeri'), elenco);
  const e = crea('div');
  e.append(lettura, svg, ...(sotto ? [sotto] : []), numeri);
  return e;
}
