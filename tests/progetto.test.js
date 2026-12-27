// Controlla le cose facili da dimenticare quando esce una versione.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import '../js/version.js';
import { NOVITA } from '../js/changelog.js';

const RADICE = new URL('../', import.meta.url);
const leggi = (nome) => readFileSync(new URL(nome, RADICE), 'utf8');

test('la versione è la stessa ovunque', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(NOVITA[0].versione, APP_VERSION);
  assert.equal(/^## (\S+)/m.exec(leggi('CHANGELOG.md'))[1], APP_VERSION);
  for (const f of ['README.md', 'STATUS_REPORT.md']) assert.ok(leggi(f).includes(APP_VERSION), f);
});

test('la copia offline contiene tutti i file dell’app, e solo file esistenti', () => {
  const elenco = /const FILE = \[([^\]]*)\]/.exec(leggi('service-worker.js'))[1];
  const file = [...elenco.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of file) assert.ok(existsSync(new URL(f, RADICE)), `${f} non esiste`);
  for (const [cartella, estensione] of [['js', '.js'], ['css', '.css'], ['fonts', '.woff2'], ['icons', '.png']]) {
    for (const f of readdirSync(new URL(`${cartella}/`, RADICE)).filter((n) => n.endsWith(estensione))) {
      assert.ok(file.includes(`${cartella}/${f}`), `${cartella}/${f} manca nella copia offline`);
    }
  }
});

test('i nomi nello spazio condiviso hanno il prefisso dell’app', () => {
  assert.match(leggi('service-worker.js'), /const PREFISSO = 'acqua-reminder-'/);
  assert.match(leggi('js/archivio.js'), /const NOME_DB = 'acqua_reminder_/);
});

test('solo archivio.js tocca i dati', () => {
  for (const f of readdirSync(new URL('js/', RADICE)).filter((n) => n.endsWith('.js') && n !== 'archivio.js')) {
    assert.doesNotMatch(leggi(`js/${f}`), /\bindexedDB\b|localStorage/, f);
  }
});
