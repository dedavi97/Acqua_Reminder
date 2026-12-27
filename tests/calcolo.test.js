// I promemoria ad app chiusa li calcola Android (Calcolo.java), quelli nell'app modello.js:
// qui si controlla che dicano la stessa cosa, su molti casi a caso. Serve il JDK, altrimenti si salta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataLocale, istanteLocale, prossimoPromemoria } from '../js/modello.js';

process.env.TZ = 'Europe/Rome';

const JDK = [process.env.JAVA_HOME, join(process.env.LOCALAPPDATA ?? '', 'Android', 'jdk-21')].filter(Boolean).map((d) => join(d, 'bin')).find((d) => existsSync(join(d, 'javac.exe')) || existsSync(join(d, 'javac')));
const CALCOLO = fileURLToPath(new URL('../app-android/android/app/src/main/java/com/dedavi97/acquareminder/Calcolo.java', import.meta.url));
const PROVA = `package com.dedavi97.acquareminder;
public class Prova {
    public static void main(String[] a) {
        java.util.Scanner s = new java.util.Scanner(System.in);
        while (s.hasNext()) {
            Calcolo k = new Calcolo();
            k.inizio = java.time.LocalTime.parse(s.next()); k.fine = java.time.LocalTime.parse(s.next());
            k.pausaMassimaMin = s.nextInt(); k.mlAbituale = s.nextInt(); k.obiettivoMl = s.nextInt(); k.bevutoMl = s.nextInt();
            k.ultimaIl = s.nextLong();
            System.out.println(k.prossimo(s.nextLong()));
        }
    }
}`;

test('Android e l’app calcolano lo stesso promemoria', { skip: !JDK && 'manca il JDK' }, () => {
  let seme = 7; // sempre gli stessi casi
  const caso = (da, a) => { seme = (seme * 48271) % 2147483647; return da + (seme % (a - da + 1)); };
  const ora = (h) => `${String(h).padStart(2, '0')}:${['00', '15', '30'][caso(0, 2)]}`;
  const casi = Array.from({ length: 5000 }, (_, i) => {
    // Anche i giorni del cambio dell'ora: uno dura 23 ore
    const mezzanotte = istanteLocale(['2026-07-10', '2026-03-29', '2026-10-25', '2026-12-31'][i % 4], '00:00').getTime();
    const adesso = mezzanotte + caso(0, 23 * 3600 - 1) * 1000 + caso(0, 999);
    const ml = caso(20, 1000);
    return {
      profilo: { inizioGiornata: ora(caso(0, 11)), fineGiornata: ora(caso(13, 23)), pausaMassimaMin: caso(30, 360), misure: [{ id: 'x', ml }], abituale: 'x' },
      obiettivoMl: caso(32, 80) * 50,
      bevutoMl: caso(0, 3000),
      ultimaIl: caso(0, 4) ? mezzanotte + caso(0, adesso - mezzanotte) : null,
      adesso: new Date(adesso),
    };
  });

  const attesi = casi.map((c) => {
    let esito = prossimoPromemoria(c);
    if (esito.stato === 'ora') esito = prossimoPromemoria({ ...c, ultimaIl: c.adesso }); // già passato: si conta da adesso
    if (esito.stato === 'programmato') return esito.quando.getTime();
    const d = c.adesso;
    return istanteLocale(dataLocale(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)), c.profilo.inizioGiornata).getTime();
  });

  const cartella = mkdtempSync(join(tmpdir(), 'acqua-java-'));
  try {
    writeFileSync(join(cartella, 'Prova.java'), PROVA);
    const compila = spawnSync(join(JDK, 'javac'), ['-encoding', 'UTF-8', '-d', cartella, CALCOLO, join(cartella, 'Prova.java')], { encoding: 'utf8' });
    assert.equal(compila.status, 0, compila.stderr);
    const righe = casi.map((c) => [c.profilo.inizioGiornata, c.profilo.fineGiornata, c.profilo.pausaMassimaMin, c.profilo.misure[0].ml, c.obiettivoMl, c.bevutoMl, c.ultimaIl ?? 0, c.adesso.getTime()].join(' '));
    const r = spawnSync(join(JDK, 'java'), ['-Duser.timezone=Europe/Rome', '-cp', cartella, 'com.dedavi97.acquareminder.Prova'], { input: righe.join('\n'), encoding: 'utf8', maxBuffer: 1e7 });
    assert.equal(r.status, 0, r.stderr);
    const avuti = r.stdout.trim().split(/\s+/).map(Number);
    assert.equal(avuti.length, casi.length);
    avuti.forEach((n, i) => assert.equal(n, attesi[i], `${righe[i]}: Android ${new Date(n)}, app ${new Date(attesi[i])}`));
  } finally {
    rmSync(cartella, { recursive: true, force: true });
  }
});
