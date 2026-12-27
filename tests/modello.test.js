// Regole sull'acqua. Tutti i dati sono inventati.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGO, PROFILO_PREDEFINITO, bevutaDaModulo, calcolaObiettivo, calcolaRitmo, convertiProfilo, correggiGiornata, creaGiornata, creaProfilo, dataLocale, istanteLocale,
  leggiIntero, leggiPeso, limitiGiorno, mlGiaUsati, nomeBevuta, notificheDi, nuovaBevuta, numero, oraLocale, prossimoPromemoria, ripristinata, segnaEliminata, statoPerNotifiche,
} from '../js/modello.js';

process.env.TZ = 'Europe/Rome'; // gli orari qui sotto sono italiani, su qualunque PC

const profilo = { ...PROFILO_PREDEFINITO, pesoKg: 80, sesso: 'M' };
const alle = (ora, giorno = '2026-07-10') => istanteLocale(giorno, ora);

test('obiettivo: i 5 casi della specifica', () => {
  for (const [pesoKg, sesso, sport, caldo, atteso] of [
    [80, 'M', false, false, 2400],
    [55, 'F', false, false, 1650],
    [50, 'F', false, false, 1600],
    [80, 'M', true, true, 3350],
    [140, 'M', true, true, 4000],
  ]) assert.equal(calcolaObiettivo({ pesoKg, sesso, sport, caldo }), atteso, `${pesoKg} ${sesso}`);
});

test('obiettivo: arrotondamento a metà strada e peso con decimali', () => {
  // (2.000 + 500) × 1,15 = 2.875 esatti: si arrotonda in su. Con "* 1.15" il computer darebbe 2.874,99.
  assert.equal(calcolaObiettivo({ pesoKg: 60, sesso: 'M', sport: true, caldo: true }), 2900);
  assert.equal(calcolaObiettivo({ pesoKg: 72.5, sesso: 'M' }), 2200);
});

test('ritmo: prima, durante e dopo la giornata', () => {
  const ritmo = (bevutoMl, ora) => calcolaRitmo({ profilo, obiettivoMl: 2400, bevutoMl, adesso: alle(ora) });
  assert.equal(ritmo(0, '07:59').testo, 'La giornata inizia alle 08:00');
  assert.equal(ritmo(0, '07:59').attesoMl, 0);
  assert.equal(ritmo(0, '22:00').attesoMl, 2400);
  assert.equal(ritmo(1200, '15:00').attesoMl, 1200); // esattamente a metà
  assert.equal(ritmo(1200, '15:00').testo, 'In pari');
  assert.equal(ritmo(1325, '15:00').testo, 'In pari'); // mezzo bicchiere giusto
  assert.equal(ritmo(1500, '15:00').testo, 'Avanti di 300 ml');
  assert.equal(ritmo(750, '15:00').testo, 'Indietro di 450 ml');
  assert.equal(ritmo(1000, '16:00').testo, 'Indietro di 370 ml'); // 371 arrotondato
  assert.equal(ritmo(1800, '22:00').testo, 'Giornata finita: hai bevuto 1.800 ml, il 75% dell’obiettivo');
});

const promemoria = (bevutoMl, ultima, adesso, altro = {}) => {
  const p = prossimoPromemoria({
    profilo: { ...profilo, ...altro }, obiettivoMl: 2400, bevutoMl, ultimaIl: ultima && alle(ultima).toISOString(), adesso: alle(adesso),
  });
  return [p.stato, p.quando && oraLocale(p.quando)];
};

test('promemoria: esempio della specifica', () => {
  assert.deepEqual(promemoria(1000, '16:00', '16:00'), ['programmato', '17:00']);
});

test('promemoria: l’orario resta fermo mentre il tempo passa, e poi risulta passato', () => {
  assert.deepEqual(promemoria(1000, '14:00', '14:00'), ['programmato', '15:20']);
  assert.deepEqual(promemoria(1000, '14:00', '15:19'), ['programmato', '15:20']);
  assert.deepEqual(promemoria(1000, '14:00', '16:00'), ['ora', '15:20']);
});

test('promemoria: il primo è all’inizio della giornata', () => {
  assert.deepEqual(promemoria(0, null, '06:00'), ['programmato', '08:00']);
  assert.deepEqual(promemoria(0, null, '08:00'), ['ora', '08:00']);
  assert.deepEqual(promemoria(250, '00:30', '07:00'), ['programmato', '08:00']); // bevuta di notte
});

test('promemoria: mai meno di 30 minuti, mai più della pausa massima', () => {
  assert.deepEqual(promemoria(500, '20:30', '20:30'), ['programmato', '21:00']); // sarebbero 11 minuti
  assert.deepEqual(promemoria(2300, '14:00', '14:00'), ['programmato', '16:30']); // sarebbero 8 ore
  assert.deepEqual(promemoria(2300, '14:00', '14:00', { pausaMassimaMin: 60 }), ['programmato', '15:00']);
  assert.deepEqual(promemoria(2300, '14:00', '14:00', { pausaMassimaMin: 360 }), ['programmato', '20:00']);
});

test('promemoria: obiettivo raggiunto o giornata finita', () => {
  assert.deepEqual(promemoria(2400, '14:00', '14:00'), ['raggiunto', null]);
  assert.deepEqual(promemoria(1000, '21:45', '21:45'), ['nessuno', null]); // cadrebbe alle 22:15
  assert.deepEqual(promemoria(1000, '14:00', '22:00'), ['nessuno', null]);
});

test('notifiche: pulsanti iniziali, e quelli scelti', () => {
  assert.deepEqual(notificheDi(profilo), { tasti: [{ misura: 'sorso' }, { misura: 'bicchiere' }, { rimanda: 15 }], scartataMin: 15 });
  assert.deepEqual(notificheDi({ ...profilo, abituale: 'sorso' }).tasti[1], { misura: 'bicchiere' }); // non due volte la stessa
  assert.deepEqual(notificheDi({ ...profilo, misure: [profilo.misure[0]], abituale: 'sorso' }).tasti[1], null);

  const giornata = creaGiornata(profilo, '2026-07-10', { sport: true });
  const scelte = { tasti: [{ misura: 'tolta' }, { rimanda: 10 }, { rimanda: 60 }], scartataMin: 0 };
  const stato = statoPerNotifiche({ profilo: { ...profilo, notifiche: scelte }, giornata, bevute: [{ istante: '2026-07-10T14:00:00.000Z', ml: 250 }] });
  assert.deepEqual(stato.tasti, [{ testo: 'Rimanda 10 min', rimanda: 10 }, { testo: 'Rimanda 60 min', rimanda: 60 }]);
  assert.equal(stato.obiettivoMl, 2900);
  assert.equal(stato.obiettivoBaseMl, 2400); // domani, se l'app non si apre
  assert.equal(stato.bevutoMl, 250);
  assert.equal(stato.ultimaIl, Date.parse('2026-07-10T14:00:00Z'));
  assert.equal(stato.scartataMin, 0);
  assert.deepEqual(creaProfilo({ ...profilo, pesoKg: '80', pausaMassimaMin: '150', notifiche: scelte }).profilo.notifiche, scelte);
});

test('una bevuta alle 00:30 italiane va nel giorno giusto', () => {
  const istante = alle('00:30').toISOString();
  assert.equal(istante, '2026-07-09T22:30:00.000Z'); // a Greenwich è ancora il 9
  assert.equal(dataLocale(new Date(istante)), '2026-07-10');
  const { da, a } = limitiGiorno('2026-07-10');
  assert.ok(istante >= da && istante < a);
  assert.ok(istante >= limitiGiorno('2026-07-09').a);
});

test('i giorni del cambio dell’ora durano 23 e 25 ore', () => {
  const ore = (g) => (new Date(limitiGiorno(g).a) - new Date(limitiGiorno(g).da)) / 3600000;
  assert.equal(ore('2026-03-29'), 23);
  assert.equal(ore('2026-10-25'), 25);
});

test('numeri scritti a mano', () => {
  assert.equal(leggiIntero(' 250 '), 250);
  assert.equal(leggiIntero('1.500'), 1500);
  for (const t of ['1.5', '1,5', '-3', '', 'ciao', '12345']) assert.ok(Number.isNaN(leggiIntero(t)), t);
  assert.equal(leggiPeso('72,5'), 72.5);
  assert.ok(Number.isNaN(leggiPeso('')));
  assert.equal(numero(50), '50');
  assert.equal(numero(12500), '12.500');
});

const scritto = {
  pesoKg: '80', sesso: 'M', inizioGiornata: '08:00', fineGiornata: '22:00', pausaMassimaMin: '150',
  misure: [{ id: 'bottiglia', nome: ' Bottiglia ', ml: '500' }, { id: 'sorso', nome: 'Sorso', ml: '50' }, { id: 'bicchiere', nome: 'Bicchiere', ml: '250' }], abituale: 'bicchiere',
};
test('profilo: valori giusti e limiti', () => {
  const { profilo: p, errori } = creaProfilo(scritto, alle('09:00'));
  assert.deepEqual(errori, []);
  assert.deepEqual(p, { ...profilo, modificatoIl: alle('09:00').toISOString() });
  for (const [campo, valore, atteso] of [
    ['pesoKg', '29', 'pesoKg'], ['pesoKg', '251', 'pesoKg'], ['pesoKg', '', 'pesoKg'], ['sesso', null, 'sesso'], ['fineGiornata', '08:00', 'orari'],
    ['fineGiornata', '01:00', 'orari'], ['inizioGiornata', '', 'orari'], ['misure', [], 'misure'], ['abituale', 'borraccia', 'misure'],
    ...[['', '250'], ['Tazza', '0'], ['Tazza', '2001'], ['Tazza', ''], ['x'.repeat(25), '250']].map(([nome, ml]) => ['misure', [{ id: 'bicchiere', nome, ml }], 'misure']),
    ['misure', [{ id: 'bicchiere', nome: 'Tazza', ml: '250' }, { id: 'b', nome: 'tazza ', ml: '300' }], 'misure'],
    ['misure', Array.from({ length: 9 }, (_, i) => ({ id: i ? `n${i}` : 'bicchiere', nome: `N${i}`, ml: '100' })), 'misure'],
    ['pausaMassimaMin', '29', 'pausaMassimaMin'], ['pausaMassimaMin', '361', 'pausaMassimaMin'],
  ]) {
    const r = creaProfilo({ ...scritto, [campo]: valore });
    assert.equal(r.profilo, null);
    assert.deepEqual(r.errori.map((e) => e.campo), [atteso], `${campo} ${valore}`);
  }
});

test('bevuta abituale: cambia i promemoria e il margine di "In pari"', () => {
  const con = (ml) => ({ misure: [{ id: 'x', nome: 'X', ml }], abituale: 'x' });
  assert.deepEqual(promemoria(1000, '16:00', '16:00', con(700)), ['programmato', '18:30']); // 2 bevute in 6 ore, ma la pausa massima è 150 minuti
  assert.deepEqual(promemoria(1000, '16:00', '16:00', con(350)), ['programmato', '17:30']); // 4 bevute
  assert.deepEqual(promemoria(1000, '16:00', '16:00', con(50)), ['programmato', '16:30']);
  const ritmo = (bevutoMl, ml) => calcolaRitmo({ profilo: { ...profilo, ...con(ml) }, obiettivoMl: 2400, bevutoMl, adesso: alle('15:00') }).testo;
  assert.deepEqual([ritmo(1250, 50), ritmo(1260, 50)], ['In pari', 'Avanti di 60 ml']); // mai meno di 50
  assert.deepEqual([ritmo(1450, 1000), ritmo(1460, 1000)], ['In pari', 'Avanti di 260 ml']); // mai più di 250
});

test('catalogo: valori validi, e il nome di ogni bevuta resta quello di allora', () => {
  const { profilo: p, errori } = creaProfilo({ ...scritto, misure: CATALOGO.map((c) => ({ ...c, ml: String(c.ml) })) });
  assert.deepEqual(errori, []);
  assert.deepEqual(p.misure, CATALOGO); // già in ordine di quantità
  assert.equal(nomeBevuta({ tipo: 'borraccia', nome: 'Termos' }), 'Termos');
  assert.equal(nomeBevuta({ tipo: 'bicchiere' }), 'Bicchiere'); // segnata prima della 0.3.0
  assert.equal(nomeBevuta({ tipo: 'personalizzato' }), 'Personalizzato');
  assert.equal(nomeBevuta({ tipo: 'sconosciuto' }), 'Bevuta');
});

test('profilo della 0.2.0: le tre misure restano, con i ml di prima', () => {
  const { misure, abituale, ...resto } = profilo;
  const nuovo = convertiProfilo({ ...resto, mlSorso: 40, mlBicchiere: 200, mlBottiglia: 600 });
  assert.deepEqual(nuovo, { ...resto, misure: [{ id: 'sorso', nome: 'Sorso', ml: 40 }, { id: 'bicchiere', nome: 'Bicchiere', ml: 200 }, { id: 'bottiglia', nome: 'Bottiglia', ml: 600 }], abituale: 'bicchiere' });
  assert.equal(convertiProfilo(nuovo), nuovo);
});

test('profilo della 0.1.2: la pausa massima è il doppio del vecchio intervallo', () => {
  const { pausaMassimaMin, ...resto } = profilo;
  for (const [vecchio, atteso] of [[30, 60], [75, 150], [180, 360]]) {
    assert.deepEqual(convertiProfilo({ ...resto, modificatoIl: 'x', intervalloBaseMin: vecchio }), { ...resto, modificatoIl: 'x', pausaMassimaMin: atteso });
  }
  assert.equal(convertiProfilo(profilo), profilo); // già a posto: non si tocca
  assert.deepEqual(convertiProfilo({ ...profilo, pausaMassimaMin: 90, intervalloBaseMin: 75 }), { ...profilo, pausaMassimaMin: 90 });
  assert.equal(convertiProfilo(null), null);
});

test('giornata: porta con sé i dati usati per il calcolo', () => {
  const g = creaGiornata(profilo, '2026-07-10', { sport: true }, alle('09:00'));
  assert.deepEqual(g, {
    id: '2026-07-10', modificatoIl: alle('09:00').toISOString(), obiettivoMl: 2900, sport: true, caldo: false, pesoUsato: 80, sessoUsato: 'M',
  });
});

test('correggere un giorno passato usa il peso di allora e non perde le altre scelte', () => {
  const allora = creaGiornata({ ...profilo, pesoKg: 70 }, '2026-07-01', { sport: true }, alle('09:00', '2026-07-01'));
  const esclusa = correggiGiornata(allora, { esclusa: true }, alle('16:00'));
  assert.deepEqual(esclusa, { ...allora, esclusa: true, modificatoIl: alle('16:00').toISOString() });
  const senzaSport = correggiGiornata(esclusa, { sport: false }, alle('16:00'));
  assert.deepEqual([senzaSport.obiettivoMl, senzaSport.pesoUsato, senzaSport.esclusa], [2100, 70, true]);
  assert.ok(!('esclusa' in correggiGiornata(esclusa, { esclusa: false }, alle('16:00'))));
});

test('bevuta dimenticata: va nel giorno scelto, anche a un orario che oggi deve ancora venire', () => {
  const misura = { id: 'te', nome: 'Tè', ml: 180 };
  const { bevuta } = bevutaDaModulo({ ml: '180', ora: '21:30' }, { id: 'x', adesso: alle('16:00'), giorno: '2026-07-08', misura });
  assert.equal(bevuta.istante, alle('21:30', '2026-07-08').toISOString());
  assert.deepEqual([bevuta.tipo, bevuta.nome, bevuta.creatoIl], ['te', 'Tè', alle('16:00').toISOString()]);
});

test('bevuta personalizzata: limiti, orario passato e futuro', () => {
  const crea = (ml, ora) => bevutaDaModulo({ ml, ora }, { id: 'x', adesso: alle('16:00') });
  const { bevuta } = crea('330', '10:15');
  assert.deepEqual(bevuta, {
    id: 'x', creatoIl: alle('16:00').toISOString(), modificatoIl: alle('16:00').toISOString(), istante: alle('10:15').toISOString(), ml: 330, tipo: 'personalizzato', origine: 'app',
  });
  assert.equal(crea('330', '16:00').errori.length, 0);
  assert.equal(crea('330', '16:01').errori[0].campo, 'ora');
  assert.deepEqual(crea('0', '').errori.map((e) => e.campo), ['ml', 'ora']);
  assert.equal(crea('2001', '10:00').errori[0].campo, 'ml');
});

test('correggere una bevuta: resta la stessa, nel suo giorno', () => {
  const originale = nuovaBevuta({ ml: 250, tipo: 'bicchiere' }, { id: 'a', adesso: new Date(alle('23:50').getTime() + 12345) });
  const dopo = alle('00:05', '2026-07-11'); // mezzanotte è passata con il modulo aperto
  const soloMl = bevutaDaModulo({ ml: '300', ora: '23:50' }, { id: 'altro', adesso: dopo, originale }).bevuta;
  assert.deepEqual(soloMl, { ...originale, ml: 300, modificatoIl: dopo.toISOString() }); // anche i secondi
  const ora = bevutaDaModulo({ ml: '250', ora: '00:01' }, { id: 'altro', adesso: dopo, originale }).bevuta;
  assert.equal(ora.istante, alle('00:01').toISOString());
});

test('eliminare e annullare', () => {
  const b = nuovaBevuta({ ml: 250, tipo: 'bicchiere' }, { id: 'a', adesso: alle('10:00') });
  const via = segnaEliminata(b, alle('10:01'));
  assert.equal(via.eliminatoIl, via.modificatoIl);
  const torna = ripristinata(via, alle('10:02'));
  assert.deepEqual(torna, { ...b, modificatoIl: alle('10:02').toISOString() });
  assert.ok(!('eliminatoIl' in torna));
});

test('quantità già usate: recenti prima, senza doppioni, solo personalizzate', () => {
  const b = (ml, ora, tipo = 'personalizzato') => nuovaBevuta({ ml, tipo }, { id: ora, adesso: alle(ora) });
  assert.deepEqual(mlGiaUsati([b(330, '08:00'), b(200, '09:00'), b(330, '10:00'), b(250, '11:00', 'bicchiere')]), [330, 200]);
});
