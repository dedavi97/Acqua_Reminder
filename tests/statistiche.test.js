// Statistiche su dati inventati, con i risultati calcolati a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaStatistiche, spostaGiorno } from '../js/statistiche.js';

process.env.TZ = 'Europe/Rome';
const adesso = new Date(2026, 6, 10, 16, 0); // venerdì 10 luglio 2026

// { "2026-07-09": [2000, [ora, ml], ...] } -> giornate e bevute
function dati(mappa) {
  const giornate = [];
  const bevute = [];
  for (const [giorno, [obiettivoMl, ...sorsi]] of Object.entries(mappa)) {
    giornate.push({ id: giorno, obiettivoMl });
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
  }), quanti: 7 });
  assert.deepEqual(s.periodo.map((g) => [g.giorno.slice(8), g.bevutoMl, g.obiettivoMl]), [
    ['04', 1000, 2000], ['05', null, null], ['06', null, null], ['07', null, null], ['08', 2000, 2000], ['09', 2400, 2500], ['10', 100, 2000],
  ]);
  assert.equal(s.giorniContati, 3);
  assert.equal(s.mediaMl, 1800);
  assert.deepEqual([s.riusciti, s.percento], [1, 33]);
});

test('serie: oggi a metà non la interrompe, un giorno senza dati sì', () => {
  const si = [1000, [9, 1000]];
  const no = [1000, [9, 10]];
  const serie = (mappa) => { const { attuale, record } = calcolaStatistiche({ ...dati(mappa), quanti: 7 }).serie; return [attuale, record]; };
  assert.deepEqual(serie({ '2026-07-08': si, '2026-07-09': si, '2026-07-10': no }), [2, 2]);
  assert.deepEqual(serie({ '2026-07-08': si, '2026-07-09': si, '2026-07-10': si }), [3, 3]);
  assert.deepEqual(serie({ '2026-07-07': si, '2026-07-09': si, '2026-07-10': no }), [1, 1]);
  assert.deepEqual(serie({ '2026-06-29': si, '2026-06-30': si, '2026-07-01': si, '2026-07-02': no, '2026-07-09': no, '2026-07-10': no }), [0, 3]);
});

test('abitudini: tutti i giorni passati, da lunedì a domenica e per fascia', () => {
  const s = calcolaStatistiche({ ...dati({
    '2026-06-01': [2000, [9, 1000]], // lunedì, fuori dal periodo ma conta
    '2026-07-05': [2000, [0, 300], [23, 300]], // domenica
    '2026-07-06': [2000, [11, 2000]], // lunedì
    '2026-07-10': [2000, [9, 5000]], // oggi: escluso
  }), quanti: 7 });
  assert.deepEqual(s.settimana.map((g) => g.mediaMl), [1500, null, null, null, null, null, 600]);
  assert.deepEqual(s.fasce, [100, 0, 0, 1000, 0, 0, 0, 100]);
  assert.equal(s.giorniPassati, 3);
});

test('primo giorno: niente medie, nessun errore', () => {
  const s = calcolaStatistiche({ ...dati({ '2026-07-10': [2000, [9, 250]] }), quanti: 30 });
  assert.equal(s.periodo.length, 30);
  assert.deepEqual([s.mediaMl, s.percento, s.giorniPassati], [null, null, 0]);
  assert.deepEqual(s.serie, { attuale: 0, record: 0 });
});

test('i giorni si spostano bene attorno al cambio dell’ora e di mese', () => {
  assert.equal(spostaGiorno('2026-03-30', -1), '2026-03-29');
  assert.equal(spostaGiorno('2026-03-29', -1), '2026-03-28');
  assert.equal(spostaGiorno('2026-10-25', 1), '2026-10-26');
  assert.equal(spostaGiorno('2026-01-01', -1), '2025-12-31');
});
