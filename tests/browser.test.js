// Prova l'app vera in un browser invisibile: archivio, schermate, uso offline.
// L'orologio della pagina è finto: parte sempre dalle 16:00 del 10 luglio 2026.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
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
  await b.aspetta(`!!document.querySelector('.pagina:not([hidden])')`);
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

test('statistiche: primo giorno, poi 7 e 30 giorni, lettura al tocco e da tastiera', async () => {
  await iniziaCon();
  await clicca('#menu a', 'Statistiche');
  await b.aspetta(`document.querySelectorAll('#statistiche .riquadro').length === 4`);
  assert.deepEqual(await b.esegui(titoli), ['–', '–', '0', '0']);
  await riempiGiorni(40);
  await apri('#statistiche');
  await b.aspetta(`document.querySelectorAll('#statistiche .colonne').length === 3`);
  // Ultimi 6 giorni interi: 4 da 2.500 e 2 da 1.800, obiettivo 2.400.
  assert.deepEqual(await b.esegui(titoli), ['2.267 ml', '67%', '2', '2']);
  const lettura = () => b.esegui(`document.querySelector('#statistiche .lettura').textContent`);
  assert.equal(await lettura(), 'Oggi: 0 ml su 2.400 ml');
  await b.esegui(`{ const s = document.querySelector('.colonne'); const r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 5.5 / 7 })); }`);
  assert.equal(await lettura(), 'Giovedì 9 lug: 2.500 ml su 2.400 ml ✓');
  await b.esegui(`document.querySelector('.colonne').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`);
  assert.match(await lettura(), /^Oggi/);
  await clicca('.periodo .scelta', '30');
  assert.equal(await b.esegui(`document.querySelector('.colonne').querySelectorAll('.colonna').length`), 30);
  assert.equal(await b.esegui(`document.querySelector('.numeri').querySelectorAll('li').length`), 30);
  assert.deepEqual(b.errori, []);
});

test('statistiche: il + si apre sopra, la bevuta si vede subito, e si torna a Oggi', async () => {
  await iniziaCon();
  await clicca('#menu a', 'Statistiche');
  await visibile('statistiche');
  await segna('Bicchiere');
  await b.aspetta(`location.hash === '#statistiche' && document.querySelector('#statistiche .lettura')?.textContent === 'Oggi: 250 ml su 2.400 ml'`);
  await clicca('#avviso-azione');
  await b.aspetta(`document.querySelector('#statistiche .lettura').textContent === 'Oggi: 0 ml su 2.400 ml'`);
  await clicca('#menu a', 'Oggi');
  await suOggi();
  assert.equal(await b.esegui(`document.querySelector('#menu [aria-current]').textContent`), 'Oggi');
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

test('nessuna schermata esce dai bordi a 360 px', async () => {
  await b.schermo(360, 740);
  try {
    await iniziaCon();
    await segna('Bicchiere');
    await suOggi();
    for (const pagina of ['oggi', 'aggiungi', 'statistiche', 'nuova', 'profilo', 'aiuto']) {
      await b.esegui(`location.hash = '${pagina}'`);
      await b.aspetta(`location.hash === '#${pagina}'`);
      assert.ok(await b.esegui(`document.documentElement.scrollWidth <= 360`), pagina);
    }
    await b.esegui(`location.hash = 'oggi'`);
    await suOggi();
    assert.ok(await b.esegui(`document.querySelector('.marchio-stato').getBoundingClientRect().height < 20`), 'intestazione a capo');
  } finally {
    await b.schermo(390, 844);
  }
});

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
