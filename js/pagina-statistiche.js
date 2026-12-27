// Disegna la pagina Statistiche. I numeri arrivano da statistiche.js.
// Si toccano solo due cose: il periodo e i giorni della lista. I grafici si guardano e basta.
import { numero, testoMl } from './modello.js';
import { ORE_FASCIA, calcolaStatistiche, giornoSettimana } from './statistiche.js';
import { crea, creaSvg } from './elementi.js';

const GIORNI = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const quantiGiorni = (n) => `${n} ${n === 1 ? 'giorno' : 'giorni'}`;
const corto = (nome) => nome.slice(0, 3);
const maiuscola = (testo) => testo[0].toUpperCase() + testo.slice(1);

// "2026-07-09" -> "Giovedì 9 luglio"
export function nomeGiorno(giorno) {
  const [, m, g] = giorno.split('-').map(Number);
  return `${maiuscola(GIORNI[giornoSettimana(giorno)])} ${g} ${MESI[m - 1]}`;
}

let quanti = 7; // periodo scelto

export function disegnaStatistiche(contenitore, dati) {
  const s = calcolaStatistiche({ ...dati, quanti });
  const scegli = (n) => { quanti = n; disegnaStatistiche(contenitore, dati); };
  contenitore.replaceChildren(
    sceltaPeriodo(scegli),
    riquadri(
      [s.mediaMl === null ? '–' : testoMl(s.mediaMl), 'media al giorno'],
      [s.giorniContati ? `${s.riusciti} su ${s.giorniContati}` : '–', 'giorni a obiettivo'],
      [String(s.serie.attuale), 'di fila, adesso'],
      [String(s.serie.record), 'di fila, il record'],
    ),
    crea('p', 'nota sotto-riquadri', s.giorniContati ? 'Oggi conta da domani, quando sarà finito.' : 'Le medie partono da domani, con il primo giorno intero.'),
    sezione('Quanto hai bevuto', graficoPeriodo(s.periodo)),
    sezioneAbitudini(s),
    sezioneGiorni(s.periodo),
  );
}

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
  e.append(...voci.map(([valore, nome]) => {
    const r = crea('div', 'riquadro');
    r.append(crea('span', 'riquadro-valore', valore), crea('span', 'riquadro-nome', nome));
    return r;
  }));
  return e;
}

function sezione(titolo, ...contenuto) {
  const e = crea('section', 'scheda');
  e.append(crea('h2', '', titolo), ...contenuto);
  return e;
}

function graficoPeriodo(periodo) {
  const legenda = crea('p', 'legenda');
  legenda.append(crea('span', 'segno-bevuto', 'Bevuto'), crea('span', 'segno-obiettivo', 'Obiettivo'));
  const ultimo = periodo.length - 1;
  const settimana = periodo.length <= 7;
  const e = crea('div');
  e.append(grafico({
    nome: 'Millilitri bevuti ogni giorno',
    numeri: settimana, // su 30 giorni non ci stanno: si leggono nella lista
    colonne: periodo.map(({ giorno, bevutoMl, obiettivoMl, esclusa }, i) => {
      const [, m, g] = giorno.split('-').map(Number);
      const data = settimana ? corto(GIORNI[giornoSettimana(giorno)]) : (ultimo - i) % 7 === 0 ? `${g}/${m}` : '';
      return { valore: bevutoMl, linea: obiettivoMl, spenta: esclusa, etichetta: i === ultimo ? 'oggi' : data };
    }),
  }), legenda);
  return e;
}

function sezioneAbitudini(s) {
  const titolo = 'Le tue abitudini';
  if (!s.giorniAbitudini) return sezione(titolo, crea('p', 'nota', 'Compaiono da domani, con il primo giorno intero.'));
  const migliore = (valori) => valori.indexOf(Math.max(...valori.map((v) => v ?? -1)));
  const ora = migliore(s.fasce);
  const giorno = migliore(s.settimana);
  const frase = crea('p', 'frase');
  frase.append('Bevi di più ', crea('strong', '', `tra le ${ora * ORE_FASCIA} e le ${(ora + 1) * ORE_FASCIA}`));
  // Con meno di una settimana "il giorno migliore" non vuol dire nulla.
  if (s.giorniAbitudini >= 7) frase.append(' e ', crea('strong', '', `${giorno === 6 ? 'la' : 'il'} ${GIORNI[giorno]}`));
  frase.append('.');
  return sezione(titolo, frase,
    crea('h3', '', 'Media per ora del giorno'),
    grafico({ nome: 'Media per ora del giorno', numeri: true, evidenzia: ora, colonne: s.fasce.map((ml, i) => ({ valore: ml, etichetta: `${i * ORE_FASCIA}-${(i + 1) * ORE_FASCIA}` })) }),
    crea('h3', '', 'Media per giorno della settimana'),
    grafico({ nome: 'Media per giorno della settimana', numeri: true, evidenzia: giorno, colonne: s.settimana.map((ml, i) => ({ valore: ml, etichetta: corto(GIORNI[i]) })) }),
    crea('p', 'nota', `Da quando usi l’app: ${quantiGiorni(s.giorniAbitudini)}.`));
}

function sezioneGiorni(periodo) {
  const lista = crea('ul', 'lista');
  lista.append(...[...periodo].reverse().map((g, i) => {
    const voce = crea('li');
    const riga = crea('a', 'bevuta');
    riga.href = `#giorno-${g.giorno}`;
    const stato = g.obiettivoMl === null || (!g.bevutoMl && i > 0) ? 'nessuna bevuta' : g.esclusa ? 'non contato' : g.raggiunto ? 'obiettivo ✓' : '';
    const nome = crea('span', 'bevuta-tipo', i === 0 ? 'Oggi' : i === 1 ? 'Ieri' : nomeGiorno(g.giorno));
    if (stato) nome.append(crea('small', 'giorno-stato', stato));
    riga.append(nome, crea('span', 'bevuta-ml', g.bevutoMl ? testoMl(g.bevutoMl) : '–'), crea('span', 'freccia', '›'));
    voce.append(riga);
    return voce;
  }));
  const e = crea('section', 'giorni');
  e.append(crea('h2', '', 'I giorni'), crea('p', 'nota', 'Toccane uno per rivederlo o correggerlo.'), lista);
  return e;
}

// Grafico a colonne, solo da guardare.
// colonne: [{ valore, linea, spenta, etichetta }]
function grafico({ nome, colonne, numeri, evidenzia }) {
  const SOPRA = 18; // posto per i numeri
  const ALTEZZA = 118 + SOPRA;
  const LARGHEZZA = 336;
  const passo = LARGHEZZA / colonne.length;
  const larga = Math.min(26, passo - 3);
  const massimo = Math.max(1, ...colonne.map((c) => Math.max(c.valore ?? 0, c.linea ?? 0)));
  const y = (v) => ALTEZZA - (v / massimo) * (ALTEZZA - SOPRA);
  const svg = creaSvg('svg', { viewBox: `0 0 ${LARGHEZZA} ${ALTEZZA + 22}`, class: 'colonne', role: 'img' });
  svg.setAttribute('aria-label', `${nome}. ${colonne.filter((c) => c.etichetta).map((c) => `${c.etichetta}: ${c.valore ? testoMl(c.valore) : 'niente'}`).join(', ')}`);
  svg.append(creaSvg('line', { x1: 0, x2: LARGHEZZA, y1: ALTEZZA, y2: ALTEZZA, class: 'base' }));
  const sopra = []; // linee e numeri stanno davanti alle colonne
  colonne.forEach((c, i) => {
    const x = i * passo + (passo - larga) / 2;
    const centro = i * passo + passo / 2;
    const h = ALTEZZA - y(c.valore ?? 0);
    if (h > 0) {
      const r = Math.min(4, h, larga / 2);
      const classe = c.spenta ? 'colonna spenta' : evidenzia === undefined || evidenzia === i ? 'colonna' : 'colonna altra';
      svg.append(creaSvg('path', { class: classe, d: `M${x} ${ALTEZZA}v${-(h - r)}q0 ${-r} ${r} ${-r}h${larga - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` }));
    }
    const testo = (contenuto, posto, classe = '') => {
      const t = creaSvg('text', { x: Math.min(centro, LARGHEZZA - 12), y: posto, class: classe });
      t.textContent = contenuto;
      return t;
    };
    if (c.etichetta) svg.append(testo(c.etichetta, ALTEZZA + 16));
    if (c.linea != null) sopra.push(creaSvg('line', { x1: i * passo, x2: (i + 1) * passo, y1: y(c.linea), y2: y(c.linea), class: 'obiettivo' }));
    if (numeri && c.valore) {
      // Se il numero finirebbe sulla linea dell'obiettivo, va sopra la linea.
      let base = y(c.valore) - 5;
      if (c.linea != null && base > y(c.linea) - 3 && base - 11 < y(c.linea) + 3) base = y(c.linea) - 5;
      sopra.push(testo(numero(c.valore), base, 'valore'));
    }
  });
  svg.append(...sopra);
  return svg;
}
