// Schermate e tocchi. I dati passano sempre da archivio.js, le regole da modello.js.
import {
  CATALOGO, MASSIMO_MISURE, PROFILO_PREDEFINITO, bevutaDaModulo, calcolaObiettivo, calcolaRitmo, creaGiornata, creaProfilo,
  dataLocale, leggiIntero, leggiPeso, mlGiaUsati, nomeBevuta, numero, nuovaBevuta, oraLocale, ordinaRecenti, pesoValido, prossimoPromemoria,
  ripristinata, segnaEliminata, testoMl, totaleMl,
} from './modello.js';
import {
  chiediPersistenza, leggiBevute, leggiBevuteDel, leggiGiornata, leggiGiornate, leggiProfilo, salvaBevuta, salvaGiornata, salvaProfilo,
} from './archivio.js';
import { NOVITA } from './changelog.js';
import { crea } from './elementi.js';
import { disegnaStatistiche } from './pagina-statistiche.js';

const $ = (id) => document.getElementById(id);
const PAGINE = ['oggi', 'aggiungi', 'nuova', 'statistiche', 'profilo', 'aiuto'];
const MODIFICA = 'modifica-'; // indirizzo #modifica-<id>: stesso modulo di "nuova"

let profilo = null; // null = primo avvio
let giornata = null; // quella di oggi
let bevute = []; // di oggi, dalla più recente
let altezzaOggi = 0; // dov'eri nella lista prima di aprire un'altra pagina
let guasto = false;
let lettura = 0; // conta le riletture: vale solo l'ultima
let pannelloAtteso = false; // il pannello del + deve essere aperto
let occupato = false; // sta scrivendo: un doppio tocco non segna due bevute

/* ---------- Avviso in basso ---------- */

let timerAvviso;
let avvisoFisso = null; // resta finché non lo si tocca; gli altri lo coprono solo per un po'

function avvisa(testo, azione, secondi = 5) {
  mostraAvviso(testo, azione);
  timerAvviso = setTimeout(chiudiAvviso, secondi * 1000);
}

function avvisaFisso(testo, azione) {
  avvisoFisso = [testo, azione];
  if ($('avviso').hidden) mostraAvviso(testo, azione);
}

function mostraAvviso(testo, azione) {
  clearTimeout(timerAvviso);
  $('avviso-testo').textContent = testo;
  $('avviso-azione').hidden = !azione;
  $('avviso-azione').textContent = azione?.nome ?? '';
  $('avviso-azione').onclick = () => { chiudiAvviso(); azione.fai(); };
  $('avviso').hidden = false;
}

function chiudiAvviso() {
  clearTimeout(timerAvviso);
  $('avviso').hidden = true;
  if (avvisoFisso) mostraAvviso(...avvisoFisso);
}

/* ---------- Dati di oggi ---------- */

// Rilegge tutto dall'archivio. La giornata di oggi, se manca, si crea qui.
async function rileggi() {
  const questa = ++lettura;
  const adesso = new Date();
  const giorno = dataLocale(adesso);
  const letto = await leggiProfilo();
  let nuova = await leggiGiornata(giorno);
  if (letto && !nuova) {
    nuova = creaGiornata(letto, giorno, {}, adesso);
    await salvaGiornata(nuova);
  }
  const lette = await leggiBevuteDel(giorno);
  if (questa !== lettura) return;
  bevute = ordinaRecenti(lette);
  profilo = letto;
  giornata = nuova;
}

// Passata la mezzanotte con l'app aperta, si passa al giorno nuovo.
async function controllaGiorno() {
  if (profilo && giornata?.id !== dataLocale(new Date())) await rileggi();
}

// Una scrittura alla volta. Restituisce false se non è riuscita o se ce n'era già una in corso.
async function scriviDati(operazione, seFallisce) {
  if (occupato) return false;
  occupato = true;
  try {
    await controllaGiorno();
    await operazione();
    await rileggi();
    return true;
  } catch (e) {
    console.error(e);
    avvisa(seFallisce);
    return false;
  } finally {
    occupato = false;
    ridisegna();
  }
}

/* ---------- Pagine ---------- */

// "aggiungi" non è una pagina: è un pannello sopra Oggi o Statistiche.
function mostraPagina() {
  const richiesta = location.hash.slice(1);
  const daModificare = richiesta.startsWith(MODIFICA) ? richiesta.slice(MODIFICA.length) : null;
  if (daModificare && profilo && !guasto && !bevute.some((b) => b.id === daModificare)) {
    location.replace('#oggi'); // bevuta che non esiste più
    return;
  }
  let pagina = daModificare || richiesta === 'nuova' ? 'bevuta' : PAGINE.includes(richiesta) ? richiesta : 'oggi';
  if (guasto && pagina !== 'aiuto') pagina = 'guasto';
  else if (!profilo && pagina !== 'aiuto') pagina = 'profilo';

  const pannello = pagina === 'aggiungi';
  if (pannello) pagina = $('statistiche').hidden ? 'oggi' : 'statistiche';
  const eraNascosta = $(pagina).hidden;
  if (!$('oggi').hidden && pagina !== 'oggi') altezzaOggi = scrollY;
  for (const s of document.querySelectorAll('.pagina')) s.hidden = s.id !== pagina;
  $('testata').hidden = $(pagina).classList.contains('sopra');
  $('menu').hidden = $('testata').hidden || pagina === 'guasto';
  for (const a of document.querySelectorAll('#menu a')) {
    if (a.hash === `#${pagina}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  ridisegna();
  if (pagina === 'bevuta') apriModulo(daModificare ?? 'nuova');
  if (pagina === 'profilo') apriModulo('profilo');
  pannelloAtteso = pannello;
  if (pannello) apriPannello();
  else $('aggiungi').close();
  if (eraNascosta) scrollTo(0, pagina === 'oggi' ? altezzaOggi : 0);
}

// La X fa come il tasto "indietro" del telefono. Sotto c'è sempre Oggi: vedi l'avvio.
const chiudiPagina = () => history.back();

function ridisegna() {
  if (!$('oggi').hidden) disegnaOggi();
  if (!$('statistiche').hidden) mostraStatistiche().catch(console.error);
}

async function mostraStatistiche() {
  const [giornate, tutte] = await Promise.all([leggiGiornate(), leggiBevute()]);
  if (!$('statistiche').hidden) disegnaStatistiche($('statistiche'), { giornate, bevute: tutte, adesso: new Date() });
}

/* ---------- Oggi ---------- */

function disegnaOggi() {
  if (!profilo || !giornata) return;
  const adesso = new Date();
  const { obiettivoMl } = giornata;
  const bevutoMl = totaleMl(bevute);
  const percento = Math.round((bevutoMl / obiettivoMl) * 100);
  $('bevuto').textContent = numero(bevutoMl);
  $('obiettivo').textContent = `/ ${testoMl(obiettivoMl)}`;
  $('percento').textContent = `${percento}%`;
  $('arco').style.strokeDashoffset = 100 - Math.min(percento, 100);
  $('arco').classList.toggle('niente', percento === 0); // altrimenti la punta arrotondata si vede anche a zero

  // Si scrive solo se cambia, o i lettori di schermo lo ripetono ogni volta.
  const scrivi = (id, testo) => { if ($(id).textContent !== testo) $(id).textContent = testo; };
  const ritmo = calcolaRitmo({ profilo, obiettivoMl, bevutoMl, adesso });
  scrivi('ritmo', ritmo.testo);
  // La tacca: dove dovresti essere adesso.
  $('tacca').setAttribute('transform', `rotate(${(ritmo.attesoMl / obiettivoMl) * 360} 116 116)`);
  const atteso = testoMl(Math.round(ritmo.attesoMl / 10) * 10);
  $('quadro').setAttribute('aria-label', `Bevuti ${numero(bevutoMl)} di ${testoMl(obiettivoMl)}, ${percento}%. Dovresti essere a ${atteso}`);
  const { stato, quando } = prossimoPromemoria({ profilo, obiettivoMl, bevutoMl, ultimaIl: bevute[0]?.istante, adesso });
  scrivi('promemoria', {
    raggiunto: 'Obiettivo raggiunto 🎉',
    ora: 'Sarebbe ora di bere',
    programmato: `Prossimo promemoria alle ${quando && oraLocale(quando)}`,
    nessuno: ritmo.fase === 'dopo' ? '' : 'Per oggi nessun altro promemoria',
  }[stato]);

  for (const id of ['sport', 'caldo']) $(id).setAttribute('aria-checked', giornata[id]);
  $('lista-vuota').hidden = bevute.length > 0;
  $('lista').replaceChildren(...bevute.map((b) => {
    const voce = crea('li');
    const riga = crea('a', 'bevuta');
    riga.href = `#${MODIFICA}${b.id}`;
    riga.append(
      crea('span', 'bevuta-ora', oraLocale(new Date(b.istante))),
      crea('span', 'bevuta-tipo', nomeBevuta(b)),
      crea('span', 'bevuta-ml', testoMl(b.ml)),
    );
    voce.append(riga);
    return voce;
  }));
}

async function cambiaInterruttore(nome) {
  await scriviDati(() => {
    const scelte = { sport: giornata.sport, caldo: giornata.caldo, [nome]: !giornata[nome] };
    return salvaGiornata(creaGiornata(profilo, giornata.id, scelte, new Date()));
  }, 'Non sono riuscito a salvare. Riprova.');
}

/* ---------- Pannello del + ---------- */

function apriPannello() {
  $('misure').replaceChildren(...[...profilo.misure, null].map((m) => { // null = quantità a scelta
    const b = crea('button', 'misura', m?.nome ?? 'Personalizzato');
    b.append(crea('small', '', m ? testoMl(m.ml) : 'ml e orario'));
    // "replace": dal modulo, indietro porta a Oggi e non di nuovo al pannello.
    b.onclick = () => (m ? segna(m) : location.replace('#nuova'));
    return b;
  }));
  if (!$('aggiungi').open) $('aggiungi').showModal();
}

async function segna(misura) {
  if (!$('aggiungi').open) return;
  const bevuta = nuovaBevuta({ ml: misura.ml, tipo: misura.id, nome: misura.nome }, { id: crypto.randomUUID(), adesso: new Date() });
  if (!await scriviDati(() => salvaBevuta(bevuta), 'Non sono riuscito a segnarla. Riprova.')) return;
  $('aggiungi').close();
  if (!$('oggi').hidden) scrollTo(0, 0); // la bevuta nuova è in cima alla lista
  avvisaSegnata(bevuta);
}

function avvisaSegnata(bevuta) {
  avvisa(`Segnati ${testoMl(bevuta.ml)}`, {
    nome: 'Annulla',
    fai: () => scriviDati(() => salvaBevuta(segnaEliminata(bevuta, new Date())), 'Non sono riuscito ad annullare. La trovi nella lista.'),
  });
}

/* ---------- Moduli: bevuta e profilo ---------- */

const CAMPI_BEVUTA = ['ml', 'ora'];
const CAMPI_PROFILO = ['pesoKg', 'inizioGiornata', 'fineGiornata', 'pausaMassimaMin'];

// Una bozza per ogni modulo aperto, così uscendo per sbaglio non si perde nulla.
// La chiave è "nuova", "profilo" o l'id della bevuta.
const bozze = new Map();
let modulo = null; // { chiave, campi, bozza, iniziale, originale }

function preparaModulo(chiave) {
  const base = { chiave, campi: CAMPI_BEVUTA, originale: null };
  if (chiave === 'profilo') {
    const p = profilo ?? PROFILO_PREDEFINITO;
    base.campi = CAMPI_PROFILO;
    base.bozza = { ...p, pesoKg: String(p.pesoKg ?? '').replace('.', ',') };
    for (const c of CAMPI_PROFILO) base.bozza[c] = String(base.bozza[c]);
    base.bozza.misure = p.misure.map((m) => ({ ...m, ml: String(m.ml) }));
  } else if (chiave === 'nuova') {
    base.bozza = { ml: '', ora: oraLocale(new Date()) };
  } else {
    base.originale = bevute.find((b) => b.id === chiave);
    base.bozza = { ml: String(base.originale.ml), ora: oraLocale(new Date(base.originale.istante)) };
  }
  return { ...base, iniziale: JSON.stringify(base.bozza) };
}

function apriModulo(chiave) {
  if (modulo?.chiave === chiave) return; // già aperto: non si tocca quello che stai scrivendo
  const ripresa = bozze.has(chiave);
  if (!ripresa) bozze.set(chiave, preparaModulo(chiave));
  usaModulo(bozze.get(chiave));
  if (!ripresa) return;
  avvisa('Ho ripreso quello che stavi scrivendo.', {
    nome: 'Ricomincia',
    fai: () => {
      bozze.delete(chiave);
      if (modulo?.chiave !== chiave) return;
      bozze.set(chiave, preparaModulo(chiave));
      usaModulo(bozze.get(chiave));
    },
  });
}

function usaModulo(m) {
  modulo = m;
  for (const id of m.campi) $(id).value = m.bozza[id];
  mostraErrori([]);
  if (m.chiave === 'profilo') {
    $('profilo-titolo').textContent = profilo ? 'Profilo' : 'Benvenuto in Acqua Reminder';
    $('profilo-salva').textContent = profilo ? 'Salva' : 'Inizia';
    $('profilo-chiudi').hidden = !profilo;
    $('benvenuto').hidden = !!profilo;
    $('altri-campi').hidden = !profilo;
    disegnaScelte();
    disegnaMisure();
    return;
  }
  $('bevuta-titolo').textContent = m.originale ? 'Modifica bevuta' : 'Quantità personalizzata';
  $('elimina').hidden = !m.originale;
  $('ml-usati').replaceChildren();
  if (m.originale) return;
  leggiBevute().then((tutte) => {
    if (modulo !== m) return;
    $('ml-usati').replaceChildren(...mlGiaUsati(tutte).map((ml) => {
      const b = crea('button', 'suggerimento', testoMl(ml));
      b.type = 'button';
      b.onclick = () => { $('ml').value = ml; };
      return b;
    }));
  }).catch(console.error); // senza suggerimenti il modulo funziona lo stesso
}

// Porta nella bozza quello che è scritto nei campi.
function leggiCampi() {
  for (const id of modulo.campi) modulo.bozza[id] = $(id).type === 'time' ? $(id).value.slice(0, 5) : $(id).value;
}

// Le bozze non toccate si buttano. Restituisce quante ne restano.
function riordinaBozze() {
  if (modulo) leggiCampi();
  for (const [chiave, m] of bozze) if (JSON.stringify(m.bozza) === m.iniziale) bozze.delete(chiave);
  return bozze.size;
}

function mostraErrori(errori) {
  const mostra = (campo, testo) => { document.querySelector(`[data-campo="${campo}"] .errore`).textContent = testo; };
  for (const c of document.querySelectorAll('[data-campo]')) mostra(c.dataset.campo, '');
  for (const { campo, messaggio } of errori) mostra(campo, messaggio);
  if (errori.length) document.querySelector(`[data-campo="${errori[0].campo}"]`).scrollIntoView({ block: 'center' });
}

function chiudiModulo() {
  bozze.delete(modulo.chiave);
  modulo = null;
  chiudiPagina();
}

async function salvaModuloBevuta() {
  leggiCampi();
  const { bozza, originale } = modulo;
  const { bevuta, errori } = bevutaDaModulo(bozza, { id: crypto.randomUUID(), adesso: new Date(), originale });
  mostraErrori(errori);
  if (!bevuta) return;
  if (!await scriviDati(() => salvaBevuta(bevuta), 'Non sono riuscito a salvare. Quello che hai scritto è ancora qui: riprova.')) return;
  chiudiModulo();
  if (originale) avvisa('Modifiche salvate');
  else avvisaSegnata(bevuta);
}

async function elimina() {
  const { originale } = modulo;
  if (!await scriviDati(() => salvaBevuta(segnaEliminata(originale, new Date())), 'Non sono riuscito a eliminarla. Riprova.')) return;
  chiudiModulo();
  avvisa(`Eliminati ${testoMl(originale.ml)}`, {
    nome: 'Annulla',
    fai: () => scriviDati(() => salvaBevuta(ripristinata(originale, new Date())), 'Non sono riuscito a ripristinarla. Segnala di nuovo con il +.'),
  });
}

function disegnaScelte() {
  for (const b of document.querySelectorAll('[data-sesso]')) b.setAttribute('aria-pressed', modulo.bozza.sesso === b.dataset.sesso);
  const pesoKg = leggiPeso($('pesoKg').value);
  const { sesso } = modulo.bozza;
  $('anteprima').textContent = pesoValido(pesoKg) && sesso
    ? `Il tuo obiettivo base è ${testoMl(calcolaObiettivo({ pesoKg, sesso }))}`
    : 'Scrivi il peso e scegli il sesso per vedere il tuo obiettivo.';
}

/* Le tue bevute: si scrive direttamente nella bozza del profilo */
function disegnaMisure() {
  const { bozza } = modulo;
  const ridisegna = (fuoco) => { disegnaMisure(); if (fuoco) document.querySelector(`#mie-misure [data-id="${fuoco}"] input`)?.focus(); };
  $('mie-misure').replaceChildren(...bozza.misure.map((m) => {
    const riga = crea('li', 'mia-misura');
    riga.dataset.id = m.id;
    const nome = crea('input', 'mia-nome');
    Object.assign(nome, { value: m.nome, maxLength: 24, autocomplete: 'off', placeholder: 'Nome' });
    nome.setAttribute('aria-label', 'Nome della bevuta');
    nome.oninput = () => { m.nome = nome.value; disegnaAbituale(); };
    const ml = crea('input', 'mia-ml');
    Object.assign(ml, { value: m.ml, inputMode: 'numeric', autocomplete: 'off', placeholder: 'ml' });
    ml.setAttribute('aria-label', `Millilitri: ${m.nome || 'bevuta nuova'}`);
    ml.oninput = () => { m.ml = ml.value; disegnaAbituale(); };
    const abituale = bozza.abituale === m.id;
    const stella = crea('button', 'mia-tasto stella', abituale ? '★' : '☆');
    stella.setAttribute('aria-pressed', abituale);
    stella.setAttribute('aria-label', `Bevuta abituale: ${m.nome}`);
    stella.onclick = () => { bozza.abituale = m.id; ridisegna(); };
    const togli = crea('button', 'mia-tasto', '×');
    togli.setAttribute('aria-label', `Togli ${m.nome}`);
    togli.disabled = bozza.misure.length === 1;
    togli.onclick = () => {
      bozza.misure = bozza.misure.filter((x) => x !== m);
      if (abituale) { // passa a quella più simile
        const distanza = (x) => Math.abs((leggiIntero(x.ml) || 0) - (leggiIntero(m.ml) || 0));
        bozza.abituale = bozza.misure.reduce((a, x) => (distanza(x) < distanza(a) ? x : a)).id;
      }
      ridisegna();
    };
    riga.append(nome, ml, stella, togli);
    return riga;
  }));

  const pieno = bozza.misure.length >= MASSIMO_MISURE;
  const aggiungi = (testo, nuova) => {
    const b = crea('button', 'suggerimento', testo);
    b.disabled = pieno;
    b.onclick = () => { const m = nuova(); bozza.misure.push(m); ridisegna(m.nome ? null : m.id); };
    return b;
  };
  $('altre-misure').replaceChildren(
    ...CATALOGO.filter((c) => !bozza.misure.some((m) => m.id === c.id))
      .map((c) => aggiungi(`+ ${c.nome} · ${testoMl(c.ml)}`, () => ({ ...c, ml: String(c.ml) }))),
    aggiungi('+ Crea la tua', () => ({ id: crypto.randomUUID(), nome: '', ml: '' })),
  );
  $('misure-piene').hidden = !pieno;
  disegnaAbituale();
}

function disegnaAbituale() {
  const m = modulo.bozza.misure.find((x) => x.id === modulo.bozza.abituale);
  const ml = leggiIntero(m?.ml);
  $('abituale').textContent = `★ Bevuta abituale: ${m?.nome || 'senza nome'}. Serve a calcolare ogni quanto ricordarti di bere.${
    ml < 100 ? ' È piccola: i promemoria sarebbero molto fitti, anche ogni 30 minuti.' : ''}`;
}

async function salvaModuloProfilo() {
  leggiCampi();
  const primaVolta = !profilo;
  const { profilo: nuovo, errori } = creaProfilo(modulo.bozza);
  mostraErrori(errori);
  if (!nuovo) return;
  const salvato = await scriviDati(
    // Al primo avvio la giornata non c'è ancora. Dopo, si tengono Sport e Caldo di oggi.
    () => salvaProfilo(nuovo, creaGiornata(nuovo, dataLocale(new Date()), giornata ?? {}, new Date())),
    'Non sono riuscito a salvare. Quello che hai scritto è ancora qui: riprova.',
  );
  if (!salvato) return;
  chiediPersistenza().catch(console.error);
  if (primaVolta) {
    bozze.delete('profilo');
    modulo = null;
    if (location.hash === '#oggi') mostraPagina();
    else location.replace('#oggi');
  } else {
    chiudiModulo();
    avvisa('Profilo salvato');
  }
}

/* ---------- Informazioni ---------- */

function disegnaInformazioni() {
  for (const e of document.querySelectorAll('[data-versione]')) e.textContent = `v${APP_VERSION}`;
  for (const n of NOVITA) {
    const elenco = crea('ul');
    elenco.append(...n.voci.map((v) => crea('li', '', v)));
    $('novita').append(crea('p', '', `v${n.versione} “${n.nome}”, ${n.data}`), elenco);
  }
}

/* ---------- Uso offline e aggiornamenti ---------- */

async function avviaOffline() {
  if (!('serviceWorker' in navigator)) return;
  // In anteprima sul PC la copia offline nasconderebbe le modifiche appena fatte:
  // lì si attiva solo aprendo http://localhost:8440/?offline=1
  const locale = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (locale && !new URLSearchParams(location.search).has('offline')) return;

  const registrazione = await navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' });
  let richiesto = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (richiesto) location.reload(); });

  const proponi = () => {
    if (!registrazione.waiting || !navigator.serviceWorker.controller) return;
    avvisaFisso('C’è una versione nuova.', {
      nome: 'Aggiorna',
      fai: () => {
        if (riordinaBozze() && !confirm('Hai scritto qualcosa che non è salvato: aggiornando lo perdi. Aggiorno?')) return;
        avvisoFisso = null;
        chiudiAvviso();
        richiesto = true;
        registrazione.waiting?.postMessage('aggiorna');
      },
    });
  };
  proponi();
  registrazione.addEventListener('updatefound', () => {
    registrazione.installing?.addEventListener('statechange', proponi);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registrazione.update().catch(() => {}); // offline: riproverà
  });
  // Un'altra app sullo stesso indirizzo può aver cancellato la nostra copia offline.
  (await navigator.serviceWorker.ready).active.postMessage('controlla-copia');
}

/* ---------- Avvio ---------- */

async function caricaDati() {
  try {
    await rileggi();
    guasto = false;
  } catch (e) {
    console.error(e);
    guasto = true;
    $('guasto-testo').textContent = e.message;
  }
  mostraPagina();
}

for (const id of ['sport', 'caldo']) $(id).onclick = () => cambiaInterruttore(id);
$('modulo-bevuta').onsubmit = (e) => { e.preventDefault(); salvaModuloBevuta(); };
$('modulo-profilo').onsubmit = (e) => { e.preventDefault(); salvaModuloProfilo(); };
$('elimina').onclick = elimina;
$('pesoKg').oninput = disegnaScelte;
for (const b of document.querySelectorAll('[data-sesso]')) b.onclick = () => { modulo.bozza.sesso = b.dataset.sesso; disegnaScelte(); };
$('riprova').onclick = caricaDati;
// Oggi sta sempre sotto Statistiche: ci si torna, invece di aprirne un'altra copia.
for (const a of document.querySelectorAll('a[href="#oggi"]')) {
  a.onclick = (e) => { e.preventDefault(); if (location.hash !== '#oggi') chiudiPagina(); };
}
for (const b of document.querySelectorAll('.pagina [data-chiudi]')) b.onclick = chiudiPagina;

// Il pannello si chiude con la X, toccando fuori, con Esc o con "indietro".
$('aggiungi').onclick = (e) => { if (e.target === $('aggiungi') || e.target.closest('[data-chiudi]')) $('aggiungi').close(); };
// L'evento arriva un attimo dopo la chiusura: se intanto si è cambiata pagina, o riaperto il
// pannello, non si torna indietro una volta di troppo.
$('aggiungi').onclose = () => {
  if (!pannelloAtteso || $('aggiungi').open) return;
  pannelloAtteso = false;
  chiudiPagina();
};

addEventListener('hashchange', () => {
  riordinaBozze();
  modulo = null;
  mostraPagina();
});

// Con il tempo che passa cambiano il ritmo, il promemoria e, a mezzanotte, il giorno.
async function passaIlTempo() {
  if (document.hidden || occupato || guasto || !profilo) return;
  try {
    await controllaGiorno();
    if (!$('oggi').hidden) disegnaOggi();
  } catch (e) { console.error(e); }
}
setInterval(passaIlTempo, 20 * 1000);
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || occupato || guasto || !profilo) return;
  await rileggi().catch(console.error); // un'altra scheda può aver segnato qualcosa
  ridisegna();
});

disegnaInformazioni();
// Aprendo direttamente un'altra pagina, sotto si mette Oggi: "indietro" non esce dall'app.
if (location.hash !== '#oggi') {
  const richiesta = location.hash;
  history.replaceState(null, '', '#oggi');
  if (richiesta) history.pushState(null, '', richiesta);
}
await caricaDati();
avviaOffline().catch(console.error);
