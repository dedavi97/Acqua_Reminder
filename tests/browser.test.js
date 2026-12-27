// Prova l'app vera in un browser invisibile: archivio, schermate, uso offline.
// L'orologio della pagina è finto: parte sempre dalle 16:00 del 10 luglio 2026.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apriBrowser, avviaServer, pausa } from '../strumenti/browser.js';

const PORTA = Number(process.env.PORTA_TEST ?? 8441); // un'altra porta per più prove insieme
const URL_APP = `http://localhost:${PORTA}/`;
let server;
let b;
let orologio;

before(async () => {
  server = await avviaServer(PORTA);
  b = await apriBrowser();
  await b.schermo(390, 844);
  await b.invia('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Rome' });
});
after(async () => {
  await b?.chiudi();
  server?.kill();
});
beforeEach(async () => {
  await b.sostituisci('js/firebase.js', null);
  await rete(true);
  await b.vai('about:blank');
  await b.invia('Storage.clearDataForOrigin', { origin: URL_APP.slice(0, -1), storageTypes: 'all' });
  await sonoLe('2026-07-10T16:00:00+02:00');
  b.errori.length = 0;
  await b.invia('Page.resetNavigationHistory'); // Chrome ne tiene 50: piena, scarta #oggi e "indietro" esce dall'app
});

const rete = (accesa) => b.invia('Network.emulateNetworkConditions', {
  offline: !accesa, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
});
// Vale dalla prossima apertura della pagina.
async function sonoLe(istante) {
  if (orologio) await b.invia('Page.removeScriptToEvaluateOnNewDocument', { identifier: orologio });
  const r = await b.invia('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const Vera = Date;
    globalThis.spostamento = ${Date.parse(istante) - Date.now()};
    globalThis.Date = class extends Vera {
      constructor(...a) { if (a.length) super(...a); else super(Vera.now() + spostamento); }
      static now() { return Vera.now() + spostamento; }
    };
  }` });
  orologio = r.identifier;
}
const apri = async (coda = '') => {
  await b.vai(URL_APP + coda);
  await b.aspetta(`!!document.querySelector('.pagina[id]:not([hidden])')`);
};
const clicca = (selettore, testo = '') => b.esegui(`(() => {
  const e = [...document.querySelectorAll(${JSON.stringify(selettore)})].find((x) => x.textContent.includes(${JSON.stringify(testo)}));
  if (!e) throw new Error('Manca ' + ${JSON.stringify(`${selettore} ${testo}`)});
  e.click();
})()`);
const scrivi = (id, testo) => b.esegui(`{ const c = document.getElementById('${id}'); c.value = ${JSON.stringify(testo)}; c.dispatchEvent(new Event('input')); }`);
const scriviMisura = (id, campo, valore) => b.esegui(`{ const c = document.querySelector('#mie-misure [data-id="${id}"] .mia-${campo}'); c.value = ${JSON.stringify(valore)}; c.dispatchEvent(new Event('input')); }`);
const testo = (id) => b.esegui(`document.getElementById('${id}').textContent`);
const visibile = (id) => b.aspetta(`!document.getElementById('${id}').hidden`);
const quante = (n) => b.aspetta(`document.querySelectorAll('.bevuta').length === ${n}`);
const suOggi = () => b.aspetta(`location.hash === '#oggi' && !document.getElementById('oggi').hidden && !document.getElementById('aggiungi').open`);
const inArchivio = (cosa) => b.esegui(`import('/js/archivio.js').then((a) => a.${cosa})`);

async function iniziaCon({ peso = '80', sesso = 'Maschio' } = {}) {
  await apri();
  await visibile('profilo');
  await scrivi('pesoKg', peso);
  await clicca('[data-sesso]', sesso);
  await clicca('#profilo-salva');
  await suOggi();
}
async function segna(nome) {
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  await clicca('.misura', nome);
}

test('primo avvio: errori, anteprima e obiettivo', async () => {
  await apri('#nuova'); // qualunque indirizzo porta al benvenuto
  await visibile('profilo');
  assert.equal(await testo('profilo-titolo'), 'Benvenuto in Acqua Reminder');
  await clicca('#profilo-salva');
  assert.equal(await b.esegui(`[...document.querySelectorAll('#profilo .errore')].filter((e) => e.textContent).length`), 2);
  await scrivi('pesoKg', '80');
  await clicca('[data-sesso]', 'Maschio');
  assert.equal(await testo('anteprima'), 'Il tuo obiettivo base è 2.400 ml');
  await clicca('#profilo-salva');
  await suOggi();
  assert.equal(await testo('obiettivo'), '/ 2.400 ml');
  assert.equal(await testo('ritmo'), 'Indietro di 1.370 ml');
  assert.equal(await testo('promemoria'), 'Sarebbe ora di bere');
  assert.deepEqual(b.errori, []);
});

test('un tocco segna la bevuta, un doppio tocco non ne segna due, Annulla la toglie', async () => {
  await iniziaCon();
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  await b.esegui(`{ const m = [...document.querySelectorAll('.misura')].find((x) => x.textContent.includes('Bicchiere')); m.click(); m.click(); }`);
  await suOggi();
  await quante(1);
  assert.equal(await testo('avviso-testo'), 'Segnati 250 ml');
  assert.equal(await testo('bevuto'), '250');
  await segna('Bottiglia');
  await suOggi();
  await quante(2);
  assert.equal(await testo('bevuto'), '750');
  await clicca('#avviso-azione');
  await quante(1);

  await apri(); // resta dopo la riapertura
  await quante(1);
  const tutte = await inArchivio('leggiTutteLeBevute()');
  assert.equal(tutte.length, 2);
  assert.equal(tutte.filter((x) => x.eliminatoIl).length, 1); // dell'annullata resta il segno
  assert.equal(tutte.find((x) => !x.eliminatoIl).origine, 'app');
  assert.deepEqual(b.errori, []);
});

test('l’esempio della specifica: 1.000 ml alle 16:00, prossimo alle 17:00', async () => {
  await iniziaCon();
  await segna('Bottiglia');
  await suOggi();
  await segna('Bottiglia');
  await suOggi();
  await quante(2);
  assert.equal(await testo('promemoria'), 'Prossimo promemoria alle 17:00');
  assert.equal(await testo('ritmo'), 'Indietro di 370 ml');
  await sonoLe('2026-07-10T17:01:00+02:00');
  await apri();
  await b.aspetta(`document.getElementById('promemoria').textContent === 'Sarebbe ora di bere'`);
});

test('personalizzato: orario passato, futuro rifiutato, quantità già usate', async () => {
  await iniziaCon();
  await segna('Personalizzato');
  await visibile('bevuta');
  assert.equal(await b.esegui(`document.getElementById('ora').value`), '16:00');
  await scrivi('ml', '330');
  await scrivi('ora', '18:00');
  await clicca('#bevuta [type=submit]');
  assert.match(await b.esegui(`document.querySelector('[data-campo=ora] .errore').textContent`), /futuro/);
  await scrivi('ora', '10:15');
  await clicca('#bevuta [type=submit]');
  await suOggi();
  await quante(1);
  assert.equal(await b.esegui(`document.querySelector('.bevuta').innerText.replace(/\\s+/g, ' ')`), '10:15 Personalizzato 330 ml');

  await segna('Personalizzato');
  await b.aspetta(`document.querySelectorAll('#ml-usati button').length === 1`);
  await clicca('#ml-usati button', '330 ml');
  assert.equal(await b.esegui(`document.getElementById('ml').value`), '330');
  await b.esegui('history.back()'); // indietro porta a Oggi, non di nuovo al pannello
  await suOggi();
  await segna('Personalizzato'); // quello che avevi scritto è ancora lì
  await visibile('bevuta');
  assert.equal(await b.esegui(`document.getElementById('ml').value`), '330');
  assert.deepEqual(b.errori, []);
});

test('modificare ed eliminare con Annulla', async () => {
  await iniziaCon();
  await segna('Bicchiere');
  await suOggi();
  await clicca('.bevuta');
  await visibile('bevuta');
  await scrivi('ml', '300');
  await scrivi('ora', '09:30');
  await clicca('#bevuta [type=submit]');
  await suOggi();
  await b.aspetta(`document.querySelector('.bevuta').innerText.replace(/\\s+/g, ' ') === '09:30 Bicchiere 300 ml'`);

  await clicca('.bevuta');
  await visibile('bevuta');
  await clicca('#elimina');
  await suOggi();
  await quante(0);
  assert.equal(await testo('avviso-testo'), 'Eliminati 300 ml');
  await clicca('#avviso-azione');
  await quante(1);
  assert.equal(await testo('bevuto'), '300');
  assert.deepEqual(b.errori, []);
});

test('le tue bevute: si scelgono al primo avvio, si creano, si tolgono, e il passato resta', async () => {
  await apri();
  await visibile('profilo');
  await scrivi('pesoKg', '80');
  await clicca('[data-sesso]', 'Maschio');
  const righe = () => b.esegui(`[...document.querySelectorAll('.mia-misura')].map((r) => r.querySelector('.mia-nome').value)`);
  assert.deepEqual(await righe(), ['Sorso', 'Bicchiere', 'Bottiglia']);
  await clicca('#altre-misure button', 'Borraccia');
  await scriviMisura('borraccia', 'ml', '600');
  await clicca('#mie-misure [data-id=borraccia] .stella');
  assert.match(await testo('abituale'), /Borraccia/);
  await clicca('#mie-misure [data-id=bottiglia] [aria-label^=Togli]');
  await clicca('#altre-misure button', 'Crea la tua');
  assert.equal(await b.esegui(`document.activeElement.className`), 'mia-nome'); // pronto da scrivere
  await clicca('#profilo-salva');
  assert.match(await b.esegui(`document.querySelector('[data-campo=misure] .errore').textContent`), /senza nome/);
  await b.esegui(`{ const r = [...document.querySelectorAll('.mia-misura')].at(-1); for (const [c, v] of [['.mia-nome', '<b>Tè</b>'], ['.mia-ml', '180']]) { const i = r.querySelector(c); i.value = v; i.dispatchEvent(new Event('input')); } }`);
  await clicca('#profilo-salva');
  await suOggi();
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  assert.deepEqual(await b.esegui(`[...document.querySelectorAll('.misura')].map((m) => m.innerText.replace(/\\s+/g, ' '))`),
    ['Sorso 50 ml', '<b>Tè</b> 180 ml', 'Bicchiere 250 ml', 'Borraccia 600 ml', 'Personalizzato ml e orario']);
  await clicca('.misura', 'Borraccia');
  await suOggi();
  await quante(1);
  // Tolta la borraccia abituale, la stella passa alla più simile e la bevuta segnata non cambia.
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await clicca('#mie-misure [data-id=borraccia] [aria-label^=Togli]');
  assert.match(await testo('abituale'), /Bicchiere/);
  await clicca('#profilo-salva');
  await suOggi();
  assert.equal(await b.esegui(`document.querySelector('.bevuta').innerText.replace(/\\s+/g, ' ')`), '16:00 Borraccia 600 ml');
  assert.deepEqual(b.errori, []);
});

test('Sport e Caldo cambiano l’obiettivo e restano quando cambia il profilo', async () => {
  await iniziaCon();
  await clicca('#sport');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  await clicca('#caldo');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 3.350 ml'`);
  await clicca('#caldo');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await scrivi('pesoKg', '90');
  await scriviMisura('bicchiere', 'ml', '200');
  await clicca('#profilo-salva');
  await suOggi();
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 3.200 ml'`);
  await segna('Bicchiere');
  await suOggi();
  await b.aspetta(`document.getElementById('bevuto').textContent === '200'`);
  assert.deepEqual(b.errori, []);
});

test('giorno nuovo: riparte da zero, e cambiare profilo non tocca ieri', async () => {
  await iniziaCon();
  await clicca('#sport');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  await segna('Bicchiere');
  await suOggi();
  await quante(1);
  // Mezzanotte e mezza con l'app aperta: la bevuta va nel giorno nuovo.
  await b.esegui(`globalThis.spostamento += 8.5 * 3600 * 1000`);
  await segna('Sorso');
  await suOggi();
  await b.aspetta(`document.getElementById('bevuto').textContent === '50'`);
  assert.equal(await testo('obiettivo'), '/ 2.400 ml'); // Sport riparte spento
  assert.equal(await testo('ritmo'), 'La giornata inizia alle 08:00');
  assert.equal(await testo('promemoria'), 'Prossimo promemoria alle 08:00');

  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await scrivi('pesoKg', '100');
  await clicca('#profilo-salva');
  await suOggi();
  const giornate = await inArchivio('leggiGiornate()');
  assert.deepEqual(giornate.map((g) => [g.id, g.obiettivoMl, g.pesoUsato]), [['2026-07-10', 2900, 80], ['2026-07-11', 3000, 100]]);
  assert.deepEqual(b.errori, []);
});

const gradi = () => b.esegui(`Number(/rotate\\(([\\d.]+)/.exec(document.getElementById('tacca').getAttribute('transform'))[1])`);
const etichetta = () => b.esegui(`document.getElementById('quadro').getAttribute('aria-label')`);
test('la tacca segue l’ora, anche con la pagina aperta, e sta sopra il riempimento', async () => {
  await sonoLe('2026-07-10T07:30:00+02:00');
  await iniziaCon();
  assert.equal(await gradi(), 0);
  await sonoLe('2026-07-10T15:00:00+02:00');
  await apri();
  await visibile('oggi');
  assert.ok(Math.abs(await gradi() - 180) < 0.5);
  assert.equal(await etichetta(), 'Bevuti 0 di 2.400 ml, 0%. Dovresti essere a 1.200 ml');
  await b.esegui(`globalThis.spostamento += 3.5 * 3600 * 1000; document.dispatchEvent(new Event('visibilitychange'))`);
  await b.aspetta(`document.getElementById('quadro').getAttribute('aria-label').endsWith('Dovresti essere a 1.800 ml')`);
  assert.ok(Math.abs(await gradi() - 270) < 0.5);
  assert.ok(await b.esegui(`!!(document.getElementById('arco').compareDocumentPosition(document.getElementById('tacca')) & Node.DOCUMENT_POSITION_FOLLOWING)`));
  await sonoLe('2026-07-10T22:30:00+02:00');
  await apri();
  await visibile('oggi');
  assert.equal(await gradi(), 360);
});

test('un profilo salvato dalle prime versioni si converte da solo, senza cambiare gli orari', async () => {
  await iniziaCon();
  await b.esegui(`new Promise((ok) => { const r = indexedDB.open('acqua_reminder_dati'); r.onsuccess = () => {
    const t = r.result.transaction('info', 'readwrite'); const s = t.objectStore('info');
    s.get('profilo').onsuccess = (e) => { const { pausaMassimaMin, misure, abituale, ...p } = e.target.result; s.put({ ...p, intervalloBaseMin: 40, mlSorso: 50, mlBicchiere: 200, mlBottiglia: 500 }, 'profilo'); };
    t.oncomplete = () => { r.result.close(); ok(); }; }; })`);
  await apri();
  await visibile('oggi');
  const salvato = await b.esegui(`new Promise((ok) => { const r = indexedDB.open('acqua_reminder_dati'); r.onsuccess = () => {
    r.result.transaction('info').objectStore('info').get('profilo').onsuccess = (e) => { r.result.close(); ok(e.target.result); }; }; })`);
  assert.equal(salvato.pausaMassimaMin, 80);
  assert.ok(!('intervalloBaseMin' in salvato) && !('mlBicchiere' in salvato));
  assert.deepEqual(salvato.misure.map((m) => m.ml), [50, 200, 500]);
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  assert.equal(await b.esegui(`document.getElementById('pausaMassimaMin').value`), '80');
  assert.deepEqual(b.errori, []);
});

test('obiettivo raggiunto e fine giornata', async () => {
  await iniziaCon({ peso: '50', sesso: 'Femmina' });
  for (let i = 1; i <= 4; i++) {
    await segna('Bottiglia');
    await suOggi();
    await quante(i);
  }
  assert.equal(await testo('promemoria'), 'Obiettivo raggiunto 🎉');
  assert.equal(await testo('percento'), '125%');
  await sonoLe('2026-07-10T22:30:00+02:00');
  await apri();
  await b.aspetta(`document.getElementById('ritmo').textContent.startsWith('Giornata finita: hai bevuto 2.000 ml')`);
});

test('indietro chiude la schermata e non l’app, anche aprendo un indirizzo diretto', async () => {
  await iniziaCon();
  await apri('#aiuto');
  await visibile('aiuto');
  await clicca('#aiuto [data-chiudi]');
  await suOggi();
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  await b.esegui('history.back()');
  await suOggi();
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  await clicca('#aggiungi [data-chiudi]');
  await suOggi();
  await b.esegui(`location.hash = 'modifica-che-non-esiste'`);
  await suOggi();
});

test('riaprire il + appena chiuso con indietro non torna indietro due volte', async () => {
  await iniziaCon();
  await clicca('.aggiungi');
  await b.aspetta(`document.getElementById('aggiungi').open`);
  // Tocca + nell'istante in cui la pagina cambia, prima che arrivi l'evento "pannello chiuso".
  await b.esegui(`addEventListener('hashchange', () => document.querySelector('.aggiungi').click(), { once: true }); history.back()`);
  await pausa(400);
  assert.ok(await b.esegui(`location.hash === '#aggiungi' && document.getElementById('aggiungi').open`));
});

test('la lista scorre e l’anello resta fermo; tornando si ritrova il punto', async () => {
  await iniziaCon();
  await b.esegui(`Promise.all([import('/js/archivio.js'), import('/js/modello.js')]).then(async ([a, m]) => {
    for (let i = 0; i < 20; i++) await a.salvaBevuta(m.nuovaBevuta({ ml: 50, tipo: 'sorso' }, { id: 'b' + i, adesso: new Date(Date.now() - i * 60000) }));
  })`);
  await apri();
  await quante(20);
  const alto = (s) => b.esegui(`Math.round(document.querySelector('${s}').getBoundingClientRect().top)`);
  const [anello, riga] = [await alto('#quadro'), await alto('.bevuta')];
  // Con #oggi nell'indirizzo il browser può saltare da solo alla sezione: la prima riga deve restare visibile.
  await b.esegui(`document.getElementById('oggi').scrollIntoView()`);
  assert.equal(await b.esegui('scrollY'), 0);
  await b.esegui(`scrollTo(0, 300)`);
  assert.equal(await alto('#quadro'), anello);
  assert.equal(await alto('.bevuta'), riga - 300);
  // L'ultima riga si raggiunge e non resta sotto il +.
  await b.esegui(`scrollTo(0, 99999)`);
  assert.ok(await b.esegui(`[...document.querySelectorAll('.bevuta')].at(-1).getBoundingClientRect().bottom <= document.querySelector('.aggiungi').getBoundingClientRect().top`));
  await b.esegui(`scrollTo(0, 300)`);
  await clicca('.bevuta');
  await visibile('bevuta');
  await b.esegui('history.back()');
  await suOggi();
  assert.equal(await b.esegui('scrollY'), 300);
});

test('l’avvertenza è la prima cosa dell’Aiuto, c’è al primo avvio e nel Profilo, non in Oggi', async () => {
  await apri();
  await visibile('profilo');
  const vede = async (id) => assert.match(await b.esegui(`document.getElementById('${id}').innerText`), /approssimativ[ao][\s\S]*consiglio medico|consiglio medico[\s\S]*approssimativ[ao]/i, id);
  await vede('profilo');
  await iniziaCon();
  assert.doesNotMatch(await b.esegui(`document.getElementById('oggi').innerText`), /medico/i);
  await apri('#aiuto');
  await visibile('aiuto');
  await vede('aiuto');
  assert.ok(await b.esegui(`document.querySelector('#aiuto .sopra-testa').nextElementSibling.matches('.avvertenza')`));
  await apri('#profilo');
  await visibile('profilo');
  await vede('profilo');
});

// Giorni passati inventati: ogni giorno due bevute, sopra o sotto l'obiettivo.
const riempiGiorni = (n) => b.esegui(`Promise.all([import('/js/archivio.js'), import('/js/modello.js')]).then(async ([a, m]) => {
  const p = await a.leggiProfilo();
  for (let i = 1; i <= ${n}; i++) {
    const d = new Date(); d.setDate(d.getDate() - i); d.setHours(9, 0);
    await a.salvaGiornata(m.creaGiornata(p, m.dataLocale(d), {}, d));
    await a.salvaBevuta(m.nuovaBevuta({ ml: 1000, tipo: 'bicchiere' }, { id: 'm' + i, adesso: d }));
    d.setHours(18);
    await a.salvaBevuta(m.nuovaBevuta({ ml: i % 3 ? 1500 : 800, tipo: 'bicchiere' }, { id: 's' + i, adesso: d }));
  }
})`);
const titoli = `[...document.querySelectorAll('#statistiche .riquadro-valore')].map((e) => e.textContent)`;

const casella = (giorno) => `document.querySelector('.casella[href="#giorno-${giorno}"]').getAttribute('aria-label')`;
const suStatistiche = () => b.aspetta(`document.querySelectorAll('a.casella').length === 10`); // luglio, fino a oggi
const apriGiorno = async (giorno, quanteBevute) => {
  await clicca(`.casella[href="#giorno-${giorno}"]`);
  await visibile('giorno');
  await b.aspetta(`document.querySelectorAll('#giorno-lista .bevuta').length === ${quanteBevute}`);
};

test('statistiche: primo giorno, poi 7 e 30 giorni, e da toccare solo periodo e giorni', async () => {
  await iniziaCon();
  await clicca('#menu a', 'Statistiche');
  await b.aspetta(`document.querySelectorAll('#statistiche .riquadro').length === 4`);
  assert.deepEqual(await b.esegui(titoli), ['–', '–', '0', '0']);
  await riempiGiorni(40);
  await apri('#statistiche');
  await b.aspetta(`document.querySelectorAll('#statistiche .colonne').length === 3`);
  // Ultimi 6 giorni interi: 4 da 2.500 e 2 da 1.800, obiettivo 2.400.
  assert.deepEqual(await b.esegui(titoli), ['2.267 ml', '4 su 6', '2', '2']);
  assert.match(await b.esegui(`document.querySelector('#statistiche .frase').textContent`), /^Bevi di più tra le 18 e le 21 e (il|la) \S+\.$/);
  assert.equal(await b.esegui(casella('2026-07-10')), 'Venerdì 10 luglio: nessuna bevuta');
  assert.equal(await b.esegui(casella('2026-07-09')), 'Giovedì 9 luglio: 2.500 ml su 2.400 ml, obiettivo raggiunto');
  assert.equal(await b.esegui(casella('2026-07-07')), 'Martedì 7 luglio: 1.800 ml su 2.400 ml');
  assert.equal(await b.esegui(`document.querySelectorAll('#statistiche .risultati :is(button, a, summary, input)').length`), 2 + 10); // frecce e giorni
  await clicca('.periodo .scelta', '30');
  assert.equal(await b.esegui(`document.querySelector('.colonne').querySelectorAll('.colonna').length`), 29); // oggi è ancora vuoto
  await clicca('.periodo .scelta', '1 anno');
  assert.deepEqual(await b.esegui(`[...document.querySelectorAll('.colonne')[0].querySelectorAll('text:not(.valore)')].map((e) => e.textContent)`),
    ['ago', 'set', 'ott', 'nov', 'dic', 'gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug']);
  assert.equal(await b.esegui(`document.querySelectorAll('.colonne')[0].querySelectorAll('.valore').length`), 3); // il 31 maggio, giugno e luglio
  assert.deepEqual(b.errori, []);
});

test('statistiche tra due date scelte, con gli errori spiegati', async () => {
  await iniziaCon();
  await riempiGiorni(40);
  await apri('#statistiche');
  await suStatistiche();
  await clicca('.periodo .scelta', 'Scegli');
  const data = (nome, valore) => b.esegui(`{ const c = document.querySelector('.date [name=${nome}]'); c.focus(); c.value = '${valore}'; c.dispatchEvent(new Event('change')); }`);
  const errore = () => b.esegui(`document.querySelector('.date .errore').textContent`);
  assert.deepEqual(await b.esegui(`[...document.querySelectorAll('.date input')].map((c) => c.value)`), ['2026-07-01', '2026-07-10']);
  await data('al', '2026-07-08');
  await data('dal', '2026-07-07');
  assert.deepEqual((await b.esegui(titoli)).slice(0, 2), ['2.150 ml', '1 su 2']);
  assert.ok(await b.esegui(`document.activeElement.name === 'dal'`)); // il campo non sparisce mentre si scrive
  await data('dal', '2026-07-09');
  assert.match(await errore(), /dopo la seconda/);
  await data('al', '2026-07-11');
  assert.match(await errore(), /futuro/);
  await data('al', '');
  assert.match(await errore(), /tutte e due/);
  await data('al', '2026-07-10');
  await data('dal', '0002-01-01'); // si parte dal primo giorno con dei dati, il 31 maggio
  assert.equal(await errore(), '');
  assert.equal((await b.esegui(titoli))[1], '27 su 40');
  await data('al', '2026-05-01'); // tutto prima dei dati
  await data('dal', '2026-04-01');
  assert.deepEqual((await b.esegui(titoli)).slice(0, 2), ['–', '–']);
  await clicca('.periodo .scelta', '7 giorni');
  assert.ok(await b.esegui(`document.querySelector('.date').hidden`));
  assert.deepEqual(b.errori, []);
});

test('il primo del mese, appena iniziato, si può segnare la bevuta di ieri', async () => {
  await sonoLe('2026-07-01T16:00:00+02:00');
  await iniziaCon();
  await clicca('#menu a', 'Statistiche');
  await b.aspetta(`!!document.querySelector('.mese-testa')`);
  await clicca('[aria-label="Mese prima"]');
  await apriGiorno('2026-06-30', 0);
  await clicca('#giorno-aggiungi');
  await visibile('bevuta');
  await clicca('#ml-usati button', 'Bicchiere');
  await scrivi('ora', '20:00');
  await clicca('#bevuta [type=submit]');
  await visibile('giorno');
  await b.aspetta(`document.getElementById('giorno-totale').textContent === '250 ml'`);
  await b.esegui('history.back()');
  await visibile('statistiche');
  await b.aspetta(`${casella('2026-06-30')} === 'Martedì 30 giugno: 250 ml su 2.400 ml'`);
  assert.deepEqual(b.errori, []);
});

test('il calendario cambia mese con le frecce e col dito, e lo ritrovi tornando', async () => {
  await iniziaCon();
  await riempiGiorni(40); // dal 31 maggio
  await apri('#statistiche');
  await suStatistiche();
  const mese = () => b.esegui(`document.querySelector('.mese-testa h2').textContent`);
  const dito = (dx, dy = 0) => b.esegui(`{ const g = document.querySelector('.mese'); const e = (t, x, y) => g.dispatchEvent(new PointerEvent(t, { pointerType: 'touch', clientX: x, clientY: y })); e('pointerdown', 200, 300); e('pointerup', ${200 + dx}, ${300 + dy}); }`);
  assert.equal(await mese(), 'Luglio 2026');
  assert.ok(await b.esegui(`document.querySelector('[aria-label="Mese dopo"]').disabled`));
  await clicca('[aria-label="Mese prima"]');
  assert.equal(await mese(), 'Giugno 2026');
  assert.equal(await b.esegui(`document.querySelectorAll('a.casella').length`), 30);
  await dito(90, 80); // in diagonale: si sta scorrendo la pagina
  assert.equal(await mese(), 'Giugno 2026');
  await dito(90);
  assert.equal(await mese(), 'Maggio 2026');
  await dito(90); // anche i mesi vuoti
  assert.equal(await mese(), 'Aprile 2026');
  await dito(-90);
  await dito(-90);
  assert.equal(await mese(), 'Giugno 2026');
  await apriGiorno('2026-06-15', 2);
  await b.esegui('history.back()');
  await visibile('statistiche');
  await b.aspetta(`!!document.querySelector('.mese-testa')`);
  assert.equal(await mese(), 'Giugno 2026');
  assert.deepEqual(b.errori, []);
});

test('statistiche: il + si apre sopra, la bevuta si vede subito, e si torna a Oggi', async () => {
  await iniziaCon();
  await clicca('#menu a', 'Statistiche');
  await visibile('statistiche');
  await segna('Bicchiere');
  await b.aspetta(`location.hash === '#statistiche' && document.querySelector('.casella[aria-current]')?.getAttribute('aria-label').includes('250 ml')`);
  await clicca('#avviso-azione');
  await b.aspetta(`document.querySelector('.casella[aria-current]').getAttribute('aria-label').includes('nessuna bevuta')`);
  await clicca('#menu a', 'Oggi');
  await suOggi();
  assert.equal(await b.esegui(`document.querySelector('#menu [aria-current]').textContent`), 'Oggi');
  assert.deepEqual(b.errori, []);
});

test('un giorno passato si corregge: modifica, elimina con Annulla, aggiungi, Sport', async () => {
  await iniziaCon();
  await riempiGiorni(3);
  await apri('#statistiche');
  await suStatistiche();
  await apriGiorno('2026-07-08', 2);
  assert.equal(await testo('giorno-titolo'), 'Mercoledì 8 luglio');
  assert.equal(await testo('giorno-totale'), '2.500 ml');

  await clicca('#giorno-lista .bevuta', '1.500 ml');
  await visibile('bevuta');
  assert.equal(await testo('bevuta-giorno'), 'Mercoledì 8 luglio');
  await scrivi('ml', '1200');
  await scrivi('ora', '22:10'); // oggi sarebbe nel futuro
  await clicca('#bevuta [type=submit]');
  await visibile('giorno');
  await b.aspetta(`document.getElementById('giorno-totale').textContent === '2.200 ml'`);

  await clicca('#giorno-lista .bevuta', '1.200 ml');
  await visibile('bevuta');
  await clicca('#elimina');
  await b.aspetta(`document.getElementById('giorno-totale').textContent === '1.000 ml'`);
  await clicca('#avviso-azione');
  await b.aspetta(`document.getElementById('giorno-totale').textContent === '2.200 ml'`);

  await clicca('#giorno-aggiungi');
  await visibile('bevuta');
  assert.equal(await b.esegui(`document.getElementById('ora').value`), ''); // l'orario va scelto
  await clicca('#ml-usati button', 'Bicchiere');
  await scrivi('ora', '13:00');
  await clicca('#bevuta [type=submit]');
  await visibile('giorno');
  await b.aspetta(`document.getElementById('giorno-totale').textContent === '2.450 ml'`);
  assert.equal(await b.esegui(`[...document.querySelectorAll('#giorno-lista .bevuta')][1].innerText.replace(/\\s+/g, ' ')`), '13:00 Bicchiere 250 ml');

  await clicca('#giorno-sport');
  await b.aspetta(`document.getElementById('giorno-obiettivo').textContent === 'su 2.900 ml, il 84%'`);
  await b.esegui('history.back()');
  await visibile('statistiche');
  await b.aspetta(`${casella('2026-07-08')}.includes('2.450 ml su 2.900 ml')`);
  await clicca('#menu a', 'Oggi'); // oggi non è cambiato
  await suOggi();
  assert.equal(await testo('bevuto'), '0');
  assert.equal(await testo('obiettivo'), '/ 2.400 ml');
  assert.deepEqual(b.errori, []);
});

test('le frecce scorrono i giorni e indietro torna subito alle Statistiche', async () => {
  await iniziaCon();
  await riempiGiorni(2);
  await apri('#statistiche');
  await suStatistiche();
  await apriGiorno('2026-07-09', 2);
  await clicca('#giorno-prima');
  await b.aspetta(`document.getElementById('giorno-titolo').textContent === 'Mercoledì 8 luglio'`);
  await clicca('#giorno-prima');
  await b.aspetta(`document.getElementById('giorno-titolo').textContent === 'Martedì 7 luglio'`);
  assert.equal(await testo('giorno-obiettivo'), 'Quel giorno non hai usato l’app.');
  assert.ok(await b.esegui(`document.getElementById('giorno-scelte').hidden`));
  // Una bevuta in un giorno mai usato crea anche la giornata.
  await clicca('#giorno-aggiungi');
  await visibile('bevuta');
  await scrivi('ml', '400');
  await scrivi('ora', '10:00');
  await clicca('#bevuta [type=submit]');
  await visibile('giorno');
  await b.aspetta(`document.getElementById('giorno-obiettivo').textContent === 'su 2.400 ml, il 17%'`);
  for (const titolo of ['Mercoledì 8 luglio', 'Giovedì 9 luglio', 'Oggi']) {
    await clicca('#giorno-dopo');
    await b.aspetta(`document.getElementById('giorno-titolo').textContent === '${titolo}'`);
  }
  assert.ok(await b.esegui(`document.getElementById('giorno-dopo').disabled`));
  await clicca('#giorno [data-chiudi]');
  await visibile('statistiche');
  for (const storto of ['giorno-2026-07-11', 'giorno-2026-02-31', 'nuova-2027-01-01']) {
    await b.esegui(`location.hash = '${storto}'`);
    await suOggi();
  }
  assert.deepEqual(b.errori, []);
});

test('"Non contare questo giorno": resta anche cambiando Sport o il profilo', async () => {
  await iniziaCon();
  await riempiGiorni(3);
  await apri('#statistiche');
  await suStatistiche();
  assert.deepEqual(await b.esegui(titoli), ['2.267 ml', '2 su 3', '2', '2']);
  await apriGiorno('2026-07-07', 2);
  await clicca('#giorno-esclusa');
  await b.aspetta(`document.getElementById('giorno-esclusa').getAttribute('aria-checked') === 'true'`);
  await b.esegui('history.back()');
  await visibile('statistiche');
  await b.aspetta(`${titoli}[1] === '2 su 2'`);
  assert.match(await b.esegui(casella('2026-07-07')), /1\.800 ml.*non contato/);

  await apriGiorno('2026-07-10', 0);
  await clicca('#giorno-esclusa');
  await b.aspetta(`document.getElementById('giorno-esclusa').getAttribute('aria-checked') === 'true'`);
  await apri();
  await visibile('oggi');
  await clicca('#sport');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await scrivi('pesoKg', '90');
  await clicca('#profilo-salva');
  await suOggi();
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 3.200 ml'`);
  const oggi = (await inArchivio('leggiGiornate()')).find((g) => g.id === '2026-07-10');
  assert.deepEqual([oggi.esclusa, oggi.sport, oggi.pesoUsato], [true, true, 90]);
  assert.deepEqual(b.errori, []);
});

test('Ricomincia da zero: chiede conferma, cancella le bevute e tiene il profilo', async () => {
  await iniziaCon();
  await riempiGiorni(3);
  await segna('Bicchiere');
  await suOggi();
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await b.esegui(`globalThis.confirm = (t) => { globalThis.chiesto = t; return false; }`);
  await clicca('#ricomincia');
  await b.aspetta(`!!globalThis.chiesto`);
  assert.match(await b.esegui('chiesto'), /\(7\).*Non si può annullare/);
  assert.equal((await inArchivio('leggiBevute()')).length, 7); // "Annulla" non tocca nulla
  await b.esegui(`globalThis.confirm = () => true`);
  await clicca('#ricomincia');
  await suOggi();
  await quante(0);
  assert.equal(await testo('bevuto'), '0');
  assert.equal((await inArchivio('leggiTutteLeBevute()')).length, 0);
  assert.deepEqual((await inArchivio('leggiGiornate()')).map((g) => g.id), ['2026-07-10']);
  assert.equal((await inArchivio('leggiProfilo()')).pesoKg, 80);
  await apri();
  await visibile('oggi');
  assert.deepEqual(b.errori, []);
});

/* ---------- Account, con un Firebase finto ---------- */

const FINTO = readFileSync(new URL('firebase_finto.js', import.meta.url), 'utf8');
const conFinto = () => b.sostituisci('js/firebase.js', FINTO);
const stato = (testoAtteso) => b.aspetta(`document.getElementById('stato-breve').textContent === '${testoAtteso}'`);
const online = () => b.esegui(`JSON.parse(localStorage.online ?? '{}')`);
const bevuteOnline = async () => Object.values(await online()).filter((v) => v.tipo === 'bevute' && !v.dato.eliminatoIl);
const altroDispositivo = () => b.invia('Storage.clearDataForOrigin', { origin: URL_APP.slice(0, -1), storageTypes: 'indexeddb' });
const daAltrove = (codice) => b.esegui(`import('/js/modello.js').then((m) => { const adesso = new Date(); daAltrove(${codice}); })`);
async function accedi() {
  await b.esegui(`location.hash = 'account'`);
  await visibile('account');
  await clicca('#account-accedi');
}
const tornaAOggi = async () => { await b.esegui(`location.hash = 'oggi'`); await suOggi(); };

test('account: carica nel mio account, poi un altro dispositivo ritrova tutto', async () => {
  await conFinto();
  await iniziaCon();
  await segna('Bicchiere');
  await suOggi();
  await accedi();
  await visibile('da-scegliere');
  assert.equal(await testo('da-scegliere-titolo'), 'Una bevuta solo qui');
  assert.deepEqual(await online(), {}); // finché non si sceglie non si tocca nulla
  await clicca('#scelta-carica');
  await stato('Sincronizzato');
  assert.equal((await bevuteOnline()).length, 1);
  assert.deepEqual(Object.keys(await online()).filter((c) => !c.startsWith('bevute')).sort(), ['giornate-2026-07-10', 'profilo']);
  await tornaAOggi();
  await clicca('#sport');
  await b.aspetta(`JSON.parse(localStorage.online)['giornate-2026-07-10'].dato.sport === true`);

  // Telefono nuovo: basta accedere, senza compilare il profilo.
  await altroDispositivo();
  await apri();
  await visibile('profilo');
  await clicca('#benvenuto-account [data-accedi]');
  await suOggi();
  await quante(1);
  assert.equal(await testo('obiettivo'), '/ 2.900 ml'); // anche Sport
  await stato('Sincronizzato');
  await segna('Sorso');
  await suOggi();
  await b.aspetta(`Object.values(JSON.parse(localStorage.online)).filter((v) => v.tipo === 'bevute').length === 2`);
  await apri(); // alla riapertura si leggono solo le novità
  await stato('Sincronizzato');
  assert.ok(await b.esegui(`Number(localStorage.lette)`) <= 1);
  await quante(2);
  assert.deepEqual(b.errori, []);
});

test('account: in alto la foto, o l’iniziale se manca o non si carica', async () => {
  await conFinto();
  await iniziaCon();
  const cerchio = `document.getElementById('apri-profilo')`;
  assert.ok(await b.esegui(`!!${cerchio}.querySelector('svg')`));
  await b.esegui(`localStorage.foto = '${URL_APP}icons/icon-192.png'`);
  await accedi();
  await stato('Sincronizzato');
  await b.aspetta(`${cerchio}.querySelector('img')?.naturalWidth > 0`);
  await clicca('#account-esci');
  await stato('Solo in locale');
  assert.ok(await b.esegui(`!!${cerchio}.querySelector('svg')`));
  await b.esegui(`localStorage.foto = '${URL_APP}non-esiste.png'`);
  await clicca('#account-accedi');
  await b.aspetta(`${cerchio}.textContent === 'P'`);
  assert.deepEqual(b.errori, []);
});

test('account: il profilo e lo Sport già online non si perdono provando l’app altrove', async () => {
  await conFinto();
  await iniziaCon({ peso: '80' });
  await clicca('#sport');
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  await accedi();
  await stato('Sincronizzato');
  await altroDispositivo();
  await sonoLe('2026-07-10T18:00:00+02:00');
  await iniziaCon({ peso: '120' });
  await accedi();
  await stato('Sincronizzato');
  await tornaAOggi();
  await b.aspetta(`document.getElementById('obiettivo').textContent === '/ 2.900 ml'`);
  assert.equal((await inArchivio('leggiProfilo()')).pesoKg, 80);
  // Da qui in poi vince la modifica più recente, anche dopo essere usciti e rientrati.
  await b.esegui(`location.hash = 'account'`);
  await visibile('account');
  await clicca('#account-esci');
  await stato('Solo in locale');
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await scrivi('pesoKg', '90');
  await clicca('#profilo-salva');
  await visibile('account');
  await clicca('#account-accedi');
  await stato('Sincronizzato');
  assert.equal((await online()).profilo.dato.pesoKg, 90);
  assert.equal((await online())['giornate-2026-07-10'].dato.obiettivoMl, 3200);
  assert.deepEqual(b.errori, []);
});

test('account: "Lascia solo qui" ed "Elimina definitivamente"', async () => {
  await conFinto();
  await iniziaCon();
  await riempiGiorni(3);
  await accedi();
  await visibile('da-scegliere');
  assert.equal(await b.esegui(`document.querySelector('#da-scegliere-lista li').textContent`), 'Giovedì 9 luglio: 2.500 ml');
  assert.ok(await b.esegui(`document.getElementById('avviso').hidden`)); // non copre i tasti
  await apri(); // si può decidere dopo: l'app lo richiede
  await b.aspetta(`document.getElementById('avviso-azione').textContent === 'Scegli'`);
  await clicca('#avviso-azione');
  await visibile('account');
  assert.ok(await b.esegui(`document.getElementById('avviso').hidden`));
  await clicca('#scelta-lascia');
  await stato('Sincronizzato');
  assert.deepEqual(Object.keys(await online()).sort(), ['giornate-2026-07-10', 'profilo']);
  assert.equal((await inArchivio('leggiBevute()')).length, 6);
  await tornaAOggi();
  await segna('Bicchiere'); // quelle nuove invece si copiano
  await suOggi();
  await b.aspetta(`Object.values(JSON.parse(localStorage.online)).filter((v) => v.tipo === 'bevute').length === 1`);

  await b.esegui(`location.hash = 'account'`);
  await visibile('account');
  await clicca('#account-esci');
  await stato('Solo in locale');
  await clicca('#account-accedi');
  await visibile('da-scegliere');
  assert.equal(await testo('da-scegliere-titolo'), '6 bevute solo qui');
  await b.esegui(`globalThis.confirm = () => true`);
  await clicca('#scelta-elimina');
  await stato('Sincronizzato');
  assert.equal((await inArchivio('leggiTutteLeBevute()')).length, 1);
  assert.deepEqual((await inArchivio('leggiGiornate()')).map((g) => g.id), ['2026-07-10']);
  assert.deepEqual(b.errori, []);
});

test('account: le novità di un altro dispositivo arrivano da sole, e senza rete ci si mette in pari dopo', async () => {
  await conFinto();
  await iniziaCon();
  await accedi();
  await stato('Sincronizzato');
  await tornaAOggi();
  await daAltrove(`[{ chiave: 'bevute-x', tipo: 'bevute', dato: m.nuovaBevuta({ ml: 330, tipo: 'personalizzato' }, { id: 'x', adesso }) }]`);
  await quante(1);
  assert.equal(await testo('bevuto'), '330');

  await rete(false);
  await stato('Offline');
  await segna('Bicchiere');
  await suOggi();
  await quante(2);
  await clicca('.bevuta', '330');
  await visibile('bevuta');
  await clicca('#elimina');
  await suOggi();
  await quante(1);
  assert.equal((await bevuteOnline()).length, 1);
  await rete(true);
  await stato('Sincronizzato');
  assert.deepEqual((await bevuteOnline()).map((v) => v.dato.ml), [250]);
  assert.ok((await online())['bevute-x'].dato.eliminatoIl);
  assert.deepEqual(b.errori, []);
});

test('account: Ricomincia da zero cancella anche online, e un altro dispositivo lo riceve', async () => {
  await conFinto();
  await iniziaCon();
  await riempiGiorni(3);
  await accedi();
  await visibile('da-scegliere');
  await clicca('#scelta-carica');
  await stato('Sincronizzato');
  assert.equal((await bevuteOnline()).length, 6);
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  await b.esegui(`globalThis.confirm = (t) => { globalThis.chiesto = t; return true; }`);
  await clicca('#ricomincia');
  await b.aspetta(`Object.keys(JSON.parse(localStorage.online)).sort().join() === 'azzeramento,giornate-2026-07-10,profilo'`);
  assert.match(await b.esegui('chiesto'), /anche online/);

  // Adesso è l'altro dispositivo a ripartire da zero.
  await tornaAOggi();
  await stato('Sincronizzato');
  await segna('Bicchiere');
  await suOggi();
  await quante(1);
  await b.aspetta(`Object.values(JSON.parse(localStorage.online)).some((v) => v.tipo === 'bevute')`);
  await pausa(20);
  await daAltrove(`[{ chiave: 'azzeramento', tipo: 'azzeramento', dato: { modificatoIl: adesso.toISOString() } }]`);
  await quante(0);
  assert.equal((await inArchivio('leggiTutteLeBevute()')).length, 0);
  await segna('Sorso'); // quelle dopo valgono
  await suOggi();
  await quante(1);
  await apri();
  await stato('Sincronizzato');
  await quante(1);
  assert.deepEqual(b.errori, []);
});

test('account: ripartire da zero senza account non cancella poi quello che c’è online', async () => {
  await conFinto();
  await iniziaCon();
  await segna('Bottiglia');
  await suOggi();
  await accedi();
  await visibile('da-scegliere');
  await clicca('#scelta-carica');
  await stato('Sincronizzato');
  await altroDispositivo();
  await iniziaCon();
  await segna('Sorso');
  await suOggi();
  await b.esegui(`globalThis.confirm = () => true; location.hash = 'profilo'`);
  await visibile('profilo');
  await clicca('#ricomincia');
  await quante(0);
  await accedi();
  await stato('Sincronizzato');
  await tornaAOggi();
  await quante(1);
  assert.equal(await testo('bevuto'), '500');
  assert.deepEqual(b.errori, []);
});

test('account: cancellare i dati online li toglie tutti, scollega gli altri e lascia quelli qui', async () => {
  await conFinto();
  await iniziaCon();
  await segna('Bicchiere');
  await suOggi();
  await accedi();
  await visibile('da-scegliere');
  await clicca('#scelta-carica');
  await stato('Sincronizzato');
  await b.esegui(`globalThis.confirm = () => true`);
  await b.esegui(`localStorage.guasto = 'permission-denied'`);
  await clicca('#account-cancella');
  await stato('Non sincronizzato');
  assert.match(await b.esegui(`document.querySelector('.stato-account').textContent`), /regole di Firestore/);
  await b.esegui(`delete localStorage.guasto`);
  await clicca('#account-cancella');
  await stato('Solo in locale');
  assert.deepEqual(Object.keys(await online()), ['cancellazione']);
  assert.equal((await inArchivio('leggiBevute()')).length, 1);

  await clicca('#account-accedi'); // si può ricominciare: il vecchio segno non scollega
  await visibile('da-scegliere');
  await clicca('#scelta-carica');
  await stato('Sincronizzato');
  await daAltrove(`[{ chiave: 'cancellazione', tipo: 'cancellazione', dato: { modificatoIl: adesso.toISOString() } }]`);
  await stato('Solo in locale');
  assert.match(await b.esegui(`document.querySelector('.stato-account').textContent`), /cancellati da un altro dispositivo/);
  assert.equal((await inArchivio('leggiBevute()')).length, 1);
  assert.deepEqual(b.errori, []);
});

test('se un file non arriva lo dice, invece di restare vuota, e Riprova funziona', async () => {
  await b.invia('Network.setBlockedURLs', { urls: ['*/js/statistiche.js'] });
  try {
    await b.vai(URL_APP);
    await b.aspetta(`document.querySelector('.avviso-caricamento').getBoundingClientRect().height > 0`);
  } finally {
    await b.invia('Network.setBlockedURLs', { urls: [] });
  }
  await clicca('.avviso-caricamento button');
  await visibile('profilo');
  assert.equal(await b.esegui(`document.querySelector('.avviso-caricamento').getBoundingClientRect().height`), 0);
});

test('nell’app Android: tasto indietro, niente copia offline, errori del login', async () => {
  const { identifier } = await b.invia('Page.addScriptToEvaluateOnNewDocument', { source: `
    globalThis.Capacitor = { isNativePlatform: () => true, Plugins: {
      App: { addListener: (nome, f) => { globalThis.premiIndietro = f; }, minimizeApp: () => { globalThis.allaHome = (globalThis.allaHome ?? 0) + 1; } },
      FirebaseAuthentication: { signOut: async () => {}, signInWithGoogle: async () => { if (globalThis.no) throw Object.assign(new Error(no[1]), { code: no[0] }); return { credential: { idToken: 'gettone' } }; } },
    } };` });
  try {
    await apri('?offline=1');
    await visibile('profilo');
    await b.esegui('premiIndietro()'); // primo avvio: non c'è una pagina sotto
    assert.equal(await b.esegui('allaHome'), 1);
    await iniziaCon();
    await clicca('.aggiungi');
    await b.aspetta(`document.getElementById('aggiungi').open`);
    await b.esegui('premiIndietro()');
    await suOggi();
    await b.esegui(`location.hash = 'statistiche'`);
    await visibile('statistiche');
    await b.esegui('premiIndietro()');
    await suOggi();
    assert.equal(await b.esegui('globalThis.allaHome ?? 0'), 0);
    await b.esegui('premiIndietro()');
    assert.equal(await b.esegui('allaHome'), 1);
    assert.equal(await b.esegui(`navigator.serviceWorker.getRegistrations().then((r) => r.length)`), 0);

    const gettone = (no) => b.esegui(`globalThis.no = ${JSON.stringify(no)}; import('/js/nativo.js').then((n) => n.gettoneGoogle()).catch((e) => e.code)`);
    assert.equal(await gettone(null), 'gettone');
    assert.equal(await gettone(['SIGN_IN_CANCELED', 'The user canceled the sign-in flow.']), 'auth/popup-closed-by-user');
    assert.equal(await gettone(['CREDENTIAL_NOT_AVAILABLE', 'No credentials']), 'nessun-account');
    assert.equal(await gettone([null, '[16] Account reauth failed.']), '[16] Account reauth failed.');
    assert.deepEqual(b.errori, []);
  } finally {
    await b.invia('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
});

// Al posto di PromemoriaPlugin.java: ricorda quello che riceve. "androidFinto" resta anche ricaricando.
const ANDROID_FINTO = `if (location.protocol === 'http:') {
  const f = globalThis.androidFinto = { permesso: true, coda: [], stati: [], prossimo: Date.parse('2026-07-10T17:00:00+02:00'), chiamate: [], ...JSON.parse(sessionStorage.getItem('finto') ?? '{}') };
  const esito = () => ({ permesso: f.permesso, prossimo: f.prossimo });
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: {
    App: { addListener() {}, minimizeApp() {} },
    FirebaseAuthentication: {},
    Promemoria: {
      addListener: (nome, fai) => { f.cambiato = fai; },
      bevute: async () => ({ bevute: [...f.coda] }),
      prese: async ({ id }) => { f.coda = f.coda.filter((b) => !id.includes(b.id)); },
      aggiorna: async (stato) => { const accettato = !f.coda.length; if (accettato) f.stati.push(stato); return { ...esito(), accettato }; },
      chiedi: async () => { f.permesso = true; return esito(); },
      prova: async () => { f.chiamate.push('prova'); },
      impostazioni: async () => { f.chiamate.push('impostazioni'); },
    },
  } };
}`;
async function conAndroid(prova) {
  const { identifier } = await b.invia('Page.addScriptToEvaluateOnNewDocument', { source: ANDROID_FINTO });
  try {
    await prova();
    assert.deepEqual(b.errori, []);
  } finally {
    await b.invia('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
}
const ultimoStato = () => b.esegui('androidFinto.stati.at(-1)');

test('notifiche: Android riceve i conti, e le bevute dei pulsanti entrano una volta sola', () => conAndroid(async () => {
  await iniziaCon();
  await b.aspetta('androidFinto.stati.at(-1)?.obiettivoMl === 2400');
  assert.deepEqual((await ultimoStato()).tasti.map((t) => t.testo), ['Sorso', 'Bicchiere', 'Rimanda']);
  await segna('Bicchiere');
  await b.aspetta('androidFinto.stati.at(-1).bevutoMl === 250');
  assert.equal((await ultimoStato()).ultimaIl, Date.parse((await inArchivio('leggiBevute()'))[0].istante));

  // Pulsante premuto con l'app aperta, una bevuta di ieri mai presa, e una che c'era già
  const gia = (await inArchivio('leggiBevute()'))[0].id;
  await b.esegui(`androidFinto.coda = [
    { id: '${gia}', istante: Date.now(), ml: 999, tipo: 'sorso', nome: 'Sorso' },
    { id: 'p1', istante: Date.now(), ml: 50, tipo: 'sorso', nome: 'Sorso' },
    { id: 'p2', istante: Date.parse('2026-07-09T12:00:00+02:00'), ml: 250, tipo: 'bicchiere', nome: 'Bicchiere' },
  ]; androidFinto.cambiato()`);
  await quante(2);
  await b.aspetta('androidFinto.stati.at(-1).bevutoMl === 300 && !androidFinto.coda.length');
  assert.equal(await testo('bevuto'), '300');
  const tutte = await inArchivio('leggiBevute()');
  assert.equal(tutte.length, 3);
  assert.equal(tutte.find((x) => x.id === gia).ml, 250);
  assert.equal(tutte.find((x) => x.id === 'p1').origine, 'notifica');
  assert.equal((await inArchivio(`leggiGiornata('2026-07-09')`)).obiettivoMl, 2400);
}));

test('notifiche: pagina Promemoria', () => conAndroid(async () => {
  await iniziaCon();
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  assert.equal(await testo('stato-notifiche'), 'Attivi');
  await scrivi('pesoKg', '90'); // profilo lasciato a metà: salvandolo dopo non deve annullare le scelte
  await clicca('#apri-notifiche');
  await visibile('notifiche');
  const cambia = (id, valore) => b.esegui(`{ const s = document.getElementById('${id}'); s.value = '${valore}'; s.dispatchEvent(new Event('change')); }`);
  assert.equal(await b.esegui(`document.getElementById('posto-3').value`), 'rimanda 15');
  await cambia('posto-1', 'rimanda 5');
  await b.aspetta(`androidFinto.stati.at(-1).tasti[0].testo === 'Rimanda 5 min'`);
  await cambia('posto-2', '');
  await b.aspetta(`androidFinto.stati.at(-1).tasti.length === 2`);
  await cambia('scartata', '');
  await b.aspetta(`androidFinto.stati.at(-1).scartataMin === 0`);
  await clicca('#notifiche-prova');
  await clicca('#notifiche-android');
  assert.deepEqual(await b.esegui('androidFinto.chiamate'), ['prova', 'impostazioni']);

  await b.esegui('history.back()');
  await visibile('profilo');
  assert.equal(await b.esegui(`document.getElementById('pesoKg').value`), '90');
  await clicca('#profilo-salva');
  await suOggi();
  await b.aspetta('androidFinto.stati.at(-1).obiettivoMl === 2700');
  assert.equal((await ultimoStato()).tasti.length, 2);

  await b.esegui(`location.hash = 'notifiche'`);
  await visibile('notifiche');
  await clicca('#notifiche-attive');
  await b.aspetta('androidFinto.stati.at(-1).attivi === false');
  await b.aspetta(`document.getElementById('notifiche-scelte').hidden`);
  await b.esegui('history.back()');
  await suOggi();
  assert.equal(await testo('promemoria'), 'Sarebbe ora di bere');
}));

test('notifiche: senza permesso lo dice in Oggi, e si attivano da lì', () => conAndroid(async () => {
  await b.vai(URL_APP);
  await b.esegui(`sessionStorage.setItem('finto', '{"permesso":false}')`);
  await iniziaCon();
  await visibile('attiva-notifiche');
  await b.esegui(`location.hash = 'notifiche'`);
  await visibile('notifiche-permesso');
  assert.equal(await b.esegui(`document.getElementById('notifiche-prova').disabled`), true);
  await b.esegui('history.back()');
  await suOggi();
  await clicca('#attiva-notifiche');
  await b.aspetta(`document.getElementById('attiva-notifiche').hidden`);
  assert.equal(await testo('promemoria'), 'Sarebbe ora di bere. Te lo ricordo alle 17:00');
}));

test('nel sito niente notifiche', async () => {
  await iniziaCon();
  assert.equal(await b.esegui(`document.getElementById('attiva-notifiche').hidden`), true);
  await b.esegui(`location.hash = 'profilo'`);
  await visibile('profilo');
  assert.equal(await b.esegui(`document.getElementById('apri-notifiche').hidden`), true);
  await b.esegui(`location.hash = 'notifiche'`);
  await b.aspetta(`!document.getElementById('oggi').hidden`);
  assert.deepEqual(b.errori, []);
});

test('se l’archivio non si apre lo dice, e Riprova funziona', async () => {
  await iniziaCon();
  await b.esegui(`new Promise((ok) => { const r = indexedDB.open('acqua_reminder_dati'); r.onsuccess = () => {
    const t = r.result.transaction('info', 'readwrite'); t.objectStore('info').put({ tipo: 'acqua_reminder', versione: 99 }, 'formato');
    t.oncomplete = () => { r.result.close(); ok(); }; }; })`);
  await apri();
  await visibile('guasto');
  assert.match(await testo('guasto-testo'), /trovato: 99.*Non ho modificato nulla/);
  await b.esegui(`new Promise((ok) => { const r = indexedDB.open('acqua_reminder_dati'); r.onsuccess = () => {
    const t = r.result.transaction('info', 'readwrite'); t.objectStore('info').put({ tipo: 'acqua_reminder', versione: 1 }, 'formato');
    t.oncomplete = () => { r.result.close(); ok(); }; }; })`);
  await clicca('#riprova');
  await visibile('oggi');
});

test('nessuna schermata esce dai bordi a 360 px', () => conAndroid(async () => {
  await b.schermo(360, 740);
  try {
    await iniziaCon();
    await segna('Bicchiere');
    await suOggi();
    for (const pagina of ['oggi', 'aggiungi', 'statistiche', 'nuova', 'giorno-2026-07-10', 'nuova-2026-07-09', 'profilo', 'aiuto', 'account', 'privacy', 'notifiche']) {
      await b.esegui(`location.hash = '${pagina}'`);
      await b.aspetta(`location.hash === '#${pagina}'`);
      if (pagina === 'statistiche') {
        await b.aspetta(`!!document.querySelector('a.casella')`);
        await clicca('.periodo .scelta', 'Scegli');
        assert.ok(await b.esegui(`document.querySelector('a.casella').getBoundingClientRect().width >= 44`), 'giorni troppo stretti da toccare');
      }
      assert.ok(await b.esegui(`document.documentElement.scrollWidth <= 360`), pagina);
    }
    await b.esegui(`location.hash = 'oggi'`);
    await suOggi();
    assert.ok(await b.esegui(`document.querySelector('.marchio-stato').getBoundingClientRect().height < 20`), 'intestazione a capo');
  } finally {
    await b.schermo(390, 844);
  }
}));

test('funziona offline, e ricostruisce la copia se un’altra app la cancella', async () => {
  const quanti = `(async () => { const n = (await caches.keys()).find((k) => k.startsWith('acqua-reminder-')); return n ? (await (await caches.open(n)).keys()).length : 0; })()`;
  await apri('?offline=1');
  await b.aspetta(`!!navigator.serviceWorker.controller`);
  await b.esegui(`caches.open('altra-app-v1')`);
  const pieni = await b.esegui(quanti);
  assert.ok(pieni > 5);
  await b.esegui(`caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('acqua-reminder-')).map((n) => caches.delete(n))))`);
  await apri('?offline=1');
  await b.aspetta(`${quanti}.then((n) => n === ${pieni})`);
  assert.ok(await b.esegui(`caches.has('altra-app-v1')`));

  await rete(false);
  server.kill(); // il telefono senza rete: nemmeno il server risponde
  try {
    await iniziaConOffline();
    await segna('Bicchiere');
    await suOggi();
    await quante(1);
  } finally {
    server = await avviaServer(PORTA);
  }
});
async function iniziaConOffline() {
  await apri('?offline=1');
  await visibile('profilo');
  await scrivi('pesoKg', '80');
  await clicca('[data-sesso]', 'Maschio');
  await clicca('#profilo-salva');
  await suOggi();
}
