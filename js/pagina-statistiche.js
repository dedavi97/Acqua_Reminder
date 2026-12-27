// Disegna la pagina Statistiche. I numeri arrivano da statistiche.js.
// Si toccano solo due cose: il periodo e i giorni del calendario. I grafici si guardano e basta.
import { dataLocale, numero, testoMl } from './modello.js';
import { ORE_FASCIA, calcolaStatistiche, giornoSettimana, medieMensili, periodoPronto } from './statistiche.js';
import { crea, creaSvg } from './elementi.js';

const GIORNI = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const quantiGiorni = (n) => `${n} ${n === 1 ? 'giorno' : 'giorni'}`;
const corto = (nome) => nome.slice(0, 3);
const maiuscola = (testo) => testo[0].toUpperCase() + testo.slice(1);

// "2026-07-09" -> "Giovedì 9 luglio", con l'anno se non è quello in corso
export function nomeGiorno(giorno) {
  const [a, m, g] = giorno.split('-').map(Number);
  return `${maiuscola(GIORNI[giornoSettimana(giorno)])} ${g} ${MESI[m - 1]}${a === new Date().getFullYear() ? '' : ` ${a}`}`;
}

const GIORNI_NEL_GRAFICO = 62; // oltre, una colonna al giorno è troppo sottile: si passa ai mesi
let tipo = 7; // 7, 30, "anno" o "scelto"
let scelto = null; // { dal, al }, le date scritte a mano
let meseAperto = null; // "2026-07", quello del calendario
let dati = null;

// La scelta del periodo resta al suo posto e si ridisegna solo il resto:
// così una data non sparisce mentre la si scrive.
export function disegnaStatistiche(contenitore, nuovi) {
  dati = nuovi;
  if (!contenitore.firstChild) contenitore.append(sceltaPeriodo(), crea('div', 'risultati'));
  aggiorna(contenitore);
}

function aggiorna(contenitore) {
  const oggi = dataLocale(dati.adesso);
  scelto ??= { dal: `${oggi.slice(0, 8)}01`, al: oggi };
  for (const b of contenitore.querySelectorAll('.periodo button')) b.setAttribute('aria-pressed', b.dataset.tipo === String(tipo));
  const date = contenitore.querySelector('.date');
  date.hidden = tipo !== 'scelto';
  for (const campo of date.querySelectorAll('input')) {
    campo.max = oggi;
    if (campo !== document.activeElement) campo.value = scelto[campo.name];
  }
  let { dal, al } = tipo === 'scelto' ? scelto : periodoPronto(tipo, oggi);
  const errore = !dal || !al ? 'Scrivi tutte e due le date.' : dal > al ? 'La prima data viene dopo la seconda.' : al > oggi ? 'Il periodo non può finire nel futuro.' : '';
  contenitore.querySelector('.date .errore').textContent = errore;
  if (errore) return; // restano i numeri di prima

  // Un periodo scelto non parte da prima dei dati: sarebbero solo colonne vuote.
  const primo = dati.giornate.reduce((p, g) => (g.id < p ? g.id : p), oggi);
  if (tipo === 'scelto' && dal < primo) dal = primo;
  const s = calcolaStatistiche({ ...dati, dal, al });
  contenitore.querySelector('.risultati').replaceChildren(
    riquadri(
      [s.mediaMl === null ? '–' : testoMl(s.mediaMl), 'media al giorno'],
      [s.giorniContati ? `${numero(s.riusciti)} su ${numero(s.giorniContati)}` : '–', 'giorni a obiettivo'],
      [String(s.serie.attuale), 'di fila, adesso'],
      [String(s.serie.record), 'di fila, il record'],
    ),
    crea('p', 'nota sotto-riquadri', !s.giorniAbitudini ? 'Le medie partono da domani, con il primo giorno intero.' : !s.giorniContati ? 'In questo periodo non ci sono giorni da contare.' : al === oggi ? 'Oggi conta da domani, quando sarà finito.' : ''),
    ...(s.periodo.length ? [s.periodo.length > GIORNI_NEL_GRAFICO
      ? sezione('Media al giorno in ogni mese, in litri', graficoMesi(s.periodo))
      : sezione('Quanto hai bevuto', graficoGiorni(s.periodo, oggi))] : []),
    calendario(s.giorni, primo.slice(0, 7), oggi),
    sezioneAbitudini(s),
  );
}

function sceltaPeriodo() {
  const e = crea('div', 'periodo');
  const tasti = crea('div', 'scelte');
  tasti.setAttribute('role', 'group');
  tasti.setAttribute('aria-label', 'Periodo');
  tasti.append(...[[7, '7 giorni'], [30, '30 giorni'], ['anno', '1 anno'], ['scelto', 'Scegli']].map(([valore, nome]) => {
    const b = crea('button', 'scelta', nome);
    b.dataset.tipo = valore;
    b.onclick = () => { tipo = valore; aggiorna(e.parentElement); };
    return b;
  }));
  const date = crea('div', 'date');
  date.append(...[['dal', 'Dal'], ['al', 'Al']].map(([nome, testo]) => {
    const etichetta = crea('label', 'etichetta', testo);
    const campo = crea('input');
    campo.type = 'date';
    campo.name = nome;
    campo.onchange = () => { scelto = { ...scelto, [nome]: campo.value }; aggiorna(e.parentElement); };
    etichetta.append(campo);
    return etichetta;
  }));
  const errore = crea('p', 'errore');
  errore.setAttribute('role', 'alert');
  date.append(errore);
  e.append(tasti, date);
  return e;
}

function riquadri(...voci) {
  const e = crea('div', 'riquadri');
  e.append(...voci.map(([valore, nome]) => {
    const r = crea('div', 'riquadro');
    r.append(crea('span', valore.length > 9 ? 'riquadro-valore lungo' : 'riquadro-valore', valore), crea('span', 'riquadro-nome', nome));
    return r;
  }));
  return e;
}

function sezione(titolo, ...contenuto) {
  const e = crea('section', 'scheda');
  e.append(crea('h2', '', titolo), ...contenuto);
  return e;
}

function conLegenda(disegno) {
  const legenda = crea('p', 'legenda');
  legenda.append(crea('span', 'segno-bevuto', 'Bevuto'), crea('span', 'segno-obiettivo', 'Obiettivo'));
  const e = crea('div');
  e.append(disegno, legenda);
  return e;
}

function graficoGiorni(periodo, oggi) {
  const ultimo = periodo.length - 1;
  const pochi = periodo.length <= 7;
  const ogni = Math.ceil(periodo.length / 6);
  return conLegenda(grafico({
    nome: 'Millilitri bevuti ogni giorno',
    scrivi: pochi && numero, // se sono tanti non ci stanno: si leggono nel calendario
    colonne: periodo.map(({ giorno, bevutoMl, obiettivoMl, esclusa }, i) => {
      const [, m, g] = giorno.split('-').map(Number);
      const data = pochi ? corto(GIORNI[giornoSettimana(giorno)]) : (ultimo - i) % ogni === 0 ? `${g}/${m}` : '';
      return { valore: bevutoMl, linea: obiettivoMl, spenta: esclusa, etichetta: giorno === oggi ? 'oggi' : data };
    }),
  }));
}

function graficoMesi(periodo) {
  const mesi = medieMensili(periodo);
  const pochi = mesi.length <= 12;
  const ogni = Math.ceil(mesi.length / 8);
  return conLegenda(grafico({
    nome: 'Media al giorno, mese per mese',
    scrivi: pochi && ((ml) => (ml / 1000).toFixed(1).replace('.', ',')),
    colonne: mesi.map(({ mese, mediaMl, obiettivoMl }, i) => {
      const [a, m] = mese.split('-').map(Number);
      return { valore: mediaMl, linea: obiettivoMl, etichetta: pochi ? corto(MESI[m - 1]) : (mesi.length - 1 - i) % ogni === 0 ? `${m}/${a % 100}` : '' };
    }),
  }));
}

// Un mese alla volta, con le frecce o scorrendo col dito. Ogni giorno si riempie come un bicchiere.
function calendario(giorni, primoMese, oggi) {
  const questoMese = oggi.slice(0, 7);
  if (!meseAperto || meseAperto > questoMese) meseAperto = questoMese;
  if (meseAperto < primoMese) meseAperto = primoMese;
  const titolo = crea('h2');
  titolo.setAttribute('aria-live', 'polite');
  const griglia = crea('div', 'mese');
  const freccia = (segno, nome, quanti) => {
    const b = crea('button', 'tondo', segno);
    b.setAttribute('aria-label', nome);
    b.onclick = () => cambia(quanti);
    return b;
  };
  const prima = freccia('‹', 'Mese prima', -1);
  const dopo = freccia('›', 'Mese dopo', 1);

  const disegna = () => {
    const [a, m] = meseAperto.split('-').map(Number);
    titolo.textContent = `${maiuscola(MESI[m - 1])} ${a}`;
    prima.disabled = meseAperto <= primoMese;
    dopo.disabled = meseAperto >= questoMese;
    const quantiGiorni = new Date(a, m, 0).getDate();
    const vuoti = giornoSettimana(`${meseAperto}-01`);
    griglia.replaceChildren(
      ...GIORNI.map((g) => { const e = crea('span', 'mese-nome', corto(g)); e.setAttribute('aria-hidden', 'true'); return e; }),
      ...Array.from({ length: vuoti }, () => crea('span')),
      ...Array.from({ length: quantiGiorni }, (_, i) => casella(`${meseAperto}-${String(i + 1).padStart(2, '0')}`, giorni, oggi)),
    );
  };
  const cambia = (quanti) => {
    const [a, m] = meseAperto.split('-').map(Number);
    const nuovo = dataLocale(new Date(a, m - 1 + quanti, 1)).slice(0, 7);
    if (nuovo < primoMese || nuovo > questoMese) return;
    meseAperto = nuovo;
    disegna();
  };
  let inizio = null;
  griglia.onpointerdown = (e) => { inizio = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; };
  griglia.onpointerup = (e) => {
    if (!inizio) return;
    const x = e.clientX - inizio.x;
    if (Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(e.clientY - inizio.y)) cambia(x < 0 ? 1 : -1);
    inizio = null;
  };
  griglia.onpointercancel = () => { inizio = null; };

  const testa = crea('div', 'mese-testa');
  testa.append(prima, titolo, dopo);
  const legenda = crea('p', 'legenda');
  legenda.append(crea('span', 'segno-raggiunto', 'Obiettivo'), crea('span', 'segno-parte', 'In parte'), crea('span', 'segno-escluso', 'Non contato'));
  const e = crea('section', 'calendario');
  e.append(testa, crea('p', 'nota', 'Tocca un giorno per rivederlo o correggerlo.'), griglia, legenda);
  disegna();
  return e;
}

function casella(giorno, giorni, oggi) {
  const n = String(Number(giorno.slice(8)));
  if (giorno > oggi) return crea('span', 'casella futura', n);
  const g = giorni.get(giorno);
  const e = crea('a', 'casella', n);
  e.href = `#giorno-${giorno}`;
  if (giorno === oggi) e.setAttribute('aria-current', 'date');
  let stato = 'nessuna bevuta';
  if (g?.bevutoMl) {
    stato = `${testoMl(g.bevutoMl)} su ${testoMl(g.obiettivoMl)}${g.raggiunto ? ', obiettivo raggiunto' : ''}`;
    e.style.setProperty('--pieno', `${Math.min(100, Math.round((g.bevutoMl / g.obiettivoMl) * 100))}%`);
    if (g.raggiunto) { e.classList.add('raggiunta'); e.append(crea('small', '', '✓')); }
  }
  if (g?.esclusa) { e.classList.add('esclusa'); stato += ', non contato'; }
  e.setAttribute('aria-label', `${nomeGiorno(giorno)}: ${stato}`);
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
    grafico({ nome: 'Media per ora del giorno', scrivi: numero, evidenzia: ora, colonne: s.fasce.map((ml, i) => ({ valore: ml, etichetta: `${i * ORE_FASCIA}-${(i + 1) * ORE_FASCIA}` })) }),
    crea('h3', '', 'Media per giorno della settimana'),
    grafico({ nome: 'Media per giorno della settimana', scrivi: numero, evidenzia: giorno, colonne: s.settimana.map((ml, i) => ({ valore: ml, etichetta: corto(GIORNI[i]) })) }),
    crea('p', 'nota', `Da quando usi l’app: ${quantiGiorni(s.giorniAbitudini)}.`));
}

// Grafico a colonne, solo da guardare.
// colonne: [{ valore, linea, spenta, etichetta }]; scrivi: come mostrare i numeri, se ci stanno
function grafico({ nome, colonne, scrivi, evidenzia }) {
  const SOPRA = 18; // posto per i numeri
  const ALTEZZA = 118 + SOPRA;
  const LARGHEZZA = 336;
  const passo = LARGHEZZA / colonne.length;
  const larga = Math.min(26, passo - Math.min(3, passo * 0.35));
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
      const t = creaSvg('text', { x: Math.max(13, Math.min(centro, LARGHEZZA - 13)), y: posto, class: classe });
      t.textContent = contenuto;
      return t;
    };
    if (c.etichetta) svg.append(testo(c.etichetta, ALTEZZA + 16));
    if (c.linea != null) sopra.push(creaSvg('line', { x1: i * passo, x2: (i + 1) * passo, y1: y(c.linea), y2: y(c.linea), class: 'obiettivo' }));
    if (scrivi && c.valore) {
      // Se il numero finirebbe sulla linea dell'obiettivo, va sopra la linea.
      let base = y(c.valore) - 5;
      if (c.linea != null && base > y(c.linea) - 3 && base - 11 < y(c.linea) + 3) base = y(c.linea) - 5;
      sopra.push(testo(scrivi(c.valore), base, 'valore'));
    }
  });
  svg.append(...sopra);
  return svg;
}
