// Statistiche su dati inventati, con i risultati calcolati a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaStatistiche, medieMensili, periodoPronto, spostaGiorno } from '../js/statistiche.js';

process.env.TZ = 'Europe/Rome';
const adesso = new Date(2026, 6, 10, 16, 0); // venerdì 10 luglio 2026

// { "2026-07-09": [2000, [ora, ml], ...] } -> giornate e bevute
function dati(mappa) {
  const giornate = [];
  const bevute = [];
  for (const [giorno, [obiettivo, ...sorsi]] of Object.entries(mappa)) {
    // Un obiettivo negativo vuol dire: giorno da non contare.
    giornate.push({ id: giorno, obiettivoMl: Math.abs(obiettivo), ...(obiettivo < 0 && { esclusa: true }) });
    const [a, m, g] = giorno.split('-').map(Number);
    for (const [ora, ml] of sorsi) bevute.push({ istante: new Date(a, m - 1, g, ora).toISOString(), ml });
  }
  return { giornate, bevute, adesso };
}

test('periodo, media e giorni a obiettivo: oggi escluso, giorni senza dati saltati', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-07-02': [2000, [9, 9000]], // fuori dai 7 giorni
    '2026-07-04': [2000, [9, 1000]],
    '2026-07-08': [2000, [9, 1500], [20, 500]], // 2.000: raggiunto preciso
    '2026-07-09': [2500, [10, 2400]], // l'obiettivo è quello di quel giorno
    '2026-07-10': [2000, [8, 100]],
  }), ...periodoPronto(7, '2026-07-10') });
  assert.deepEqual(s.periodo.map((g) => [g.giorno.slice(8), g.bevutoMl, g.obiettivoMl]), [
    ['04', 1000, 2000], ['05', 0, null], ['06', 0, null], ['07', 0, null], ['08', 2000, 2000], ['09', 2400, 2500], ['10', 100, 2000],
  ]);
  assert.equal(s.giorniContati, 3);
  assert.equal(s.mediaMl, 1800);
  assert.equal(s.riusciti, 1);
});

test('serie: oggi a metà non la interrompe, un giorno senza dati sì', () => {
  const si = [1000, [9, 1000]];
  const no = [1000, [9, 10]];
  const serie = (mappa) => { const { attuale, record } = calcolaStatistiche({ ...dati(mappa), ...periodoPronto(7, '2026-07-10') }).serie; return [attuale, record]; };
  assert.deepEqual(serie({ '2026-07-08': si, '2026-07-09': si, '2026-07-10': no }), [2, 2]);
  assert.deepEqual(serie({ '2026-07-08': si, '2026-07-09': si, '2026-07-10': si }), [3, 3]);
  assert.deepEqual(serie({ '2026-07-07': si, '2026-07-09': si, '2026-07-10': no }), [1, 1]);
  assert.deepEqual(serie({ '2026-06-29': si, '2026-06-30': si, '2026-07-01': si, '2026-07-02': no, '2026-07-09': no, '2026-07-10': no }), [0, 3]);
});

test('un giorno escluso si salta: fuori dalle medie, e la serie continua', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-07-06': [1000, [9, 1000]],
    '2026-07-07': [1000, [9, 1000]],
    '2026-07-08': [-1000, [9, 9000]],
    '2026-07-09': [1000, [9, 1000]],
    '2026-07-10': [-1000, [9, 9000]], // anche oggi si può escludere
  }), ...periodoPronto(7, '2026-07-10') });
  assert.deepEqual([s.giorniContati, s.mediaMl, s.riusciti], [3, 1000, 3]);
  assert.deepEqual(s.serie, { attuale: 3, record: 3 });
  assert.equal(s.giorniAbitudini, 3);
  assert.equal(s.periodo[4].bevutoMl, 9000); // nella lista i ml restano
});

test('un giorno senza bevute non entra nelle medie, ma interrompe la serie', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-07-07': [1000, [9, 1000]],
    '2026-07-08': [1000],
    '2026-07-09': [1000, [9, 1000]],
  }), ...periodoPronto(7, '2026-07-10') });
  assert.deepEqual([s.giorniContati, s.mediaMl], [2, 1000]);
  assert.deepEqual(s.serie, { attuale: 1, record: 1 });
});

test('abitudini: tutti i giorni passati, da lunedì a domenica e per fascia', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-06-01': [2000, [9, 1000]], // lunedì, fuori dal periodo ma conta
    '2026-07-05': [2000, [0, 300], [23, 300]], // domenica
    '2026-07-06': [2000, [11, 2000]], // lunedì
    '2026-07-10': [2000, [9, 5000]], // oggi: escluso
  }), ...periodoPronto(7, '2026-07-10') });
  assert.deepEqual(s.settimana, [1500, null, null, null, null, null, 600]);
  assert.deepEqual(s.fasce, [100, 0, 0, 1000, 0, 0, 0, 100]);
  assert.equal(s.giorniAbitudini, 3);
});

test('primo giorno: niente medie, nessun errore', () => {
  const s = calcolaStatistiche({ ...dati({ '2026-07-10': [2000, [9, 250]] }), ...periodoPronto(30, '2026-07-10') });
  assert.equal(s.periodo.length, 30);
  assert.deepEqual([s.mediaMl, s.giorniContati, s.giorniAbitudini], [null, 0, 0]);
  assert.deepEqual(s.serie, { attuale: 0, record: 0 });
});

test('i giorni si spostano bene attorno al cambio dell’ora e di mese', () => {
  assert.equal(spostaGiorno('2026-03-30', -1), '2026-03-29');
  assert.equal(spostaGiorno('2026-03-29', -1), '2026-03-28');
  assert.equal(spostaGiorno('2026-10-25', 1), '2026-10-26');
  assert.equal(spostaGiorno('2026-01-01', -1), '2025-12-31');
});

test('un anno sono dodici mesi interi, anche a gennaio e a fine mese', () => {
  assert.deepEqual(periodoPronto('anno', '2026-07-10'), { dal: '2025-08-01', al: '2026-07-10' });
  assert.deepEqual(periodoPronto('anno', '2026-01-31'), { dal: '2025-02-01', al: '2026-01-31' });
  assert.deepEqual(periodoPronto('anno', '2026-12-31'), { dal: '2026-01-01', al: '2026-12-31' });
});

test('date a scelta e medie mensili: solo i giorni che contano, mesi vuoti compresi', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-04-30': [2000, [9, 9000]], // il giorno prima dell'inizio
    '2026-05-01': [2000, [9, 1000]],
    '2026-05-02': [3000, [9, 2000]],
    '2026-05-03': [-2000, [9, 9000]],
    '2026-07-08': [2000, [9, 2000]],
    '2026-07-09': [2000, [9, 9000]], // il giorno dopo la fine
  }), dal: '2026-05-01', al: '2026-07-08' });
  assert.equal(s.periodo.length, 69);
  assert.deepEqual([s.giorniContati, s.mediaMl, s.riusciti], [3, 1667, 1]);
  assert.deepEqual(medieMensili(s.periodo), [
    { mese: '2026-05', mediaMl: 1500, obiettivoMl: 2500 }, { mese: '2026-06', mediaMl: null, obiettivoMl: null }, { mese: '2026-07', mediaMl: 2000, obiettivoMl: 2000 },
  ]);
});
