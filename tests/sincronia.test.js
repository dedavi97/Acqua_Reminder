// Chi vince quando la stessa cosa c'è sul dispositivo e nell'account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comeVoce, sostituisce, unisci } from '../js/sincronia.js';

const bevuta = (modificatoIl, altro = {}) => comeVoce('bevute', { id: 'a', ml: 250, modificatoIl, ...altro });
const giornata = (modificatoIl, obiettivoMl) => comeVoce('giornate', { id: '2026-07-10', modificatoIl, obiettivoMl });

test('vince la modifica più recente, eliminazioni comprese', () => {
  assert.equal(sostituisce(bevuta('2'), bevuta('1')), true);
  assert.equal(sostituisce(bevuta('1'), bevuta('2')), false);
  assert.equal(sostituisce(bevuta('1'), bevuta('1')), false);
  assert.equal(sostituisce(bevuta('2', { eliminatoIl: '2' }), bevuta('1')), true);
  assert.equal(sostituisce(bevuta('2', { eliminatoIl: '2' }), undefined), false); // mai vista: niente da eliminare
});

test('giornate create da sole: a parità di ora si concorda su quella online', () => {
  assert.equal(sostituisce(giornata('1', 2400), giornata('1', 2700)), true);
  assert.equal(sostituisce(giornata('1', 2400), giornata('1', 2400)), false);
});

test('primo incontro: profilo e giornate dell’account valgono anche se più vecchi, le bevute no', () => {
  const profilo = (m) => comeVoce('profilo', { modificatoIl: m });
  assert.equal(sostituisce(profilo('1'), profilo('2'), true), true);
  assert.equal(sostituisce(giornata('1', 1), giornata('2', 2), true), true);
  assert.equal(sostituisce(bevuta('1'), bevuta('2'), true), false);
});

test('dati online di una versione più nuova: non si tocca nulla', async () => {
  const mai = () => assert.fail('non doveva scrivere');
  await assert.rejects(unisci({
    locale: { accogli: mai, azzera: mai, leggiTutto: async () => [] },
    remoto: { leggi: async () => [{ v: 99, tipo: 'bevute', salvatoIl: 1 }], scrivi: mai },
    collegamento: { collegato: true, soloQui: [], finoA: null },
  }), { code: 'app-vecchia' });
});

test('la regola pubblicata lascia leggere e scrivere solo i propri dati', () => {
  const regole = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.deepEqual(regole.match(/allow [^;]+;/g), ['allow read, write: if request.auth != null && request.auth.uid == uid;']);
});
