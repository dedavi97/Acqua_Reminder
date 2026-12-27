// Schermate e tocchi. I dati passano sempre da archivio.js, le regole da modello.js.
import {
  CATALOGO, MASSIMO_MISURE, PROFILO_PREDEFINITO, bevutaDaModulo, calcolaObiettivo, calcolaRitmo, correggiGiornata, creaGiornata, creaProfilo,
  dataLocale, giornataAutomatica, istanteLocale, leggiIntero, leggiPeso, mlGiaUsati, nomeBevuta, numero, nuovaBevuta, oraLocale, ordinaRecenti, pesoValido, prossimoPromemoria,
  ripristinata, segnaEliminata, testoMl, totaleMl,
} from './modello.js';
import {
  cancellaBevute, chiediPersistenza, leggiBevute, leggiBevuteDel, leggiGiornata, leggiGiornate, leggiProfilo, salvaBevuta, salvaBevutaEGiornata, salvaGiornata, salvaProfilo,
} from './archivio.js';
import {
  accedi, avviaAccount, cancellaOnline, caricaTutti, eliminaDaQui, esci, lasciaSoloQui, preparaAccesso, sincronizza, statoAccount,
} from './account.js';
import { nelTelefono, quandoIndietro } from './nativo.js';
import { allinea, avviaNotifiche, conNotifiche, disegnaPaginaNotifiche, disegnaVoceNotifiche, statoNotifiche } from './promemoria.js';
import { NOVITA } from './changelog.js';
import { crea } from './elementi.js';
import { disegnaStatistiche, nomeGiorno } from './pagina-statistiche.js';
import { spostaGiorno } from './statistiche.js';

const $ = (id) => document.getElementById(id);
const PAGINE = ['oggi', 'aggiungi', 'nuova', 'statistiche', 'profilo', 'aiuto', 'account', 'privacy', ...(conNotifiche ? ['notifiche'] : [])];
const SEMPRE = ['aiuto', 'privacy']; // si aprono anche senza profilo o con i dati guasti
const DEL_GIORNO = /^(giorno|nuova)-(\d{4}-\d{2}-\d{2})$/; // #giorno-2026-07-09, e #nuova-... per aggiungervi una bevuta
const MODIFICA = 'modifica-'; // indirizzo #modifica-<id>: stesso modulo di "nuova"

let profilo = null; // null = primo avvio
let giornata = null; // quella di oggi
let bevute = []; // di oggi, dalla più recente
let aperto = null; // giorno aperto dalle Statistiche: { giorno, giornata, bevute }
const altezze = { oggi: 0, statistiche: 0 }; // dov'eri prima di aprire un'altra pagina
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
    nuova = giornataAutomatica(letto, giorno);
    await salvaGiornata(nuova);
  } else if (letto && (nuova.pesoUsato !== letto.pesoKg || nuova.sessoUsato !== letto.sesso)) {
    nuova = creaGiornata(letto, giorno, nuova, adesso); // il profilo è arrivato da un altro dispositivo
    await salvaGiornata(nuova);
  }
  const lette = await leggiBevuteDel(giorno);
  if (questa !== lettura) return;
  bevute = ordinaRecenti(lette);
  profilo = letto;
  giornata = nuova;
  allinea(); // non si aspetta: aggiorna le notifiche con i dati appena letti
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
    sincronizza().catch(console.error); // non si aspetta: prima viene il dispositivo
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
  const [, cosa, giorno] = DEL_GIORNO.exec(richiesta) ?? [];
  if (profilo && !guasto && ((daModificare && !trovaBevuta(daModificare)) || (giorno && !giornoValido(giorno)))) {
    location.replace('#oggi'); // bevuta o giorno che non esiste
    return;
  }
  let pagina = daModificare || richiesta === 'nuova' || cosa === 'nuova' ? 'bevuta' : cosa === 'giorno' ? 'giorno' : PAGINE.includes(richiesta) ? richiesta : 'oggi';
  if (guasto && !SEMPRE.includes(pagina)) pagina = 'guasto';
  else if (!profilo && !SEMPRE.includes(pagina)) pagina = 'profilo';

  const pannello = pagina === 'aggiungi';
  if (pannello) pagina = $('statistiche').hidden ? 'oggi' : 'statistiche';
  const eraNascosta = $(pagina).hidden;
  for (const id of Object.keys(altezze)) if (!$(id).hidden && pagina !== id) altezze[id] = scrollY;
  if (pagina === 'oggi') altezze.statistiche = 0;
  for (const s of document.querySelectorAll('.pagina[id]')) s.hidden = s.id !== pagina;
  $('testata').hidden = $(pagina).classList.contains('sopra');
  $('menu').hidden = $('testata').hidden || pagina === 'guasto';
  for (const a of document.querySelectorAll('#menu a')) {
    if (a.hash === `#${pagina}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (pagina === 'giorno' && aperto?.giorno !== giorno) aperto = null;
  ricordaDiScegliere();
  ridisegna();
  if (pagina === 'bevuta') apriModulo(daModificare ?? richiesta);
  if (pagina === 'profilo') apriModulo('profilo');
  if ((pagina === 'account' || (pagina === 'profilo' && !profilo)) && !statoAccount().account) preparaAccesso();
  pannelloAtteso = pannello;
  if (pannello) apriPannello();
  else $('aggiungi').close();
  if (eraNascosta) scrollTo(0, altezze[pagina] ?? 0);
}

// La X fa come il tasto "indietro" del telefono. Sotto c'è sempre Oggi: vedi l'avvio.
const chiudiPagina = () => history.back();

function ridisegna() {
  if (!$('oggi').hidden) disegnaOggi();
  if (!$('statistiche').hidden) mostraStatistiche().catch(console.error);
  if (!$('giorno').hidden) mostraGiorno().catch(console.error);
  if (!$('notifiche').hidden) disegnaPaginaNotifiche();
}

async function mostraStatistiche() {
  const [giornate, tutte] = await Promise.all([leggiGiornate(), leggiBevute()]);
  if (!$('statistiche').hidden) disegnaStatistiche($('statistiche'), { giornate, bevute: tutte, adesso: new Date() });
}

const trovaBevuta = (id) => [...bevute, ...(aperto?.bevute ?? [])].find((b) => b.id === id);
const giornoValido = (g) => g <= dataLocale(new Date()) && dataLocale(istanteLocale(g, '12:00')) === g;

/* ---------- Un giorno, dalle Statistiche ---------- */

async function mostraGiorno() {
  const giorno = DEL_GIORNO.exec(location.hash.slice(1))[2];
  const [giornataLetta, lette] = await Promise.all([leggiGiornata(giorno), leggiBevuteDel(giorno)]);
  if ($('giorno').hidden || !location.hash.endsWith(giorno)) return; // intanto si è cambiata pagina
  aperto = { giorno, giornata: giornataLetta, bevute: ordinaRecenti(lette) };
  const oggi = dataLocale(new Date());
  const bevutoMl = totaleMl(aperto.bevute);
  const g = aperto.giornata;
  $('giorno-titolo').textContent = giorno === oggi ? 'Oggi' : nomeGiorno(giorno);
  $('giorno-totale').textContent = testoMl(bevutoMl);
  $('giorno-obiettivo').textContent = g ? `su ${testoMl(g.obiettivoMl)}, ${bevutoMl >= g.obiettivoMl ? 'obiettivo raggiunto ✓' : `il ${Math.round((bevutoMl / g.obiettivoMl) * 100)}%`}` : 'Quel giorno non hai usato l’app.';
  $('giorno-dopo').disabled = giorno === oggi;
  $('giorno-aggiungi').href = `#nuova-${giorno}`;
  $('giorno-lista').replaceChildren(...aperto.bevute.map(rigaBevuta));
  $('giorno-vuoto').hidden = aperto.bevute.length > 0;
  $('giorno-scelte').hidden = !g;
  for (const nome of ['sport', 'caldo', 'esclusa']) $(`giorno-${nome}`).setAttribute('aria-checked', !!g?.[nome]);
}

// "replace": dopo aver scorso i giorni, indietro porta subito alle Statistiche.
const cambiaGiorno = (quanti) => { if (aperto) location.replace(`#giorno-${spostaGiorno(aperto.giorno, quanti)}`); };

async function cambiaNelGiorno(nome) {
  if (!aperto?.giornata) return;
  const corretta = correggiGiornata(aperto.giornata, { [nome]: !aperto.giornata[nome] }, new Date());
  await scriviDati(() => salvaGiornata(corretta), 'Non sono riuscito a salvare. Riprova.');
}

async function ricomincia() {
  const quante = (await leggiBevute()).length;
  const ovunque = statoAccount().account ? ' Spariscono anche online e sugli altri tuoi dispositivi.' : '';
  if (!confirm(`Cancello tutte le bevute (${quante}) e le statistiche?${ovunque} Il profilo resta com’è. Non si può annullare.`)) return;
  const nuova = creaGiornata(profilo, dataLocale(new Date()));
  if (!await scriviDati(() => cancellaBevute(nuova), 'Non sono riuscito a cancellare. Non è cambiato nulla: riprova.')) return;
  for (const chiave of bozze.keys()) if (chiave !== 'profilo') bozze.delete(chiave);
  aperto = null;
  chiudiPagina();
  avvisa('Si riparte da zero');
}

/* ---------- Account e copia online ---------- */

const quando = (istante) => {
  const d = new Date(istante);
  return `${dataLocale(d) === dataLocale(new Date()) ? 'oggi' : nomeGiorno(dataLocale(d)).toLowerCase()} alle ${oraLocale(d)}`;
};

// In alto, al posto dell'omino: la foto dell'account, o l'iniziale se non si può caricare.
const OMINO = [...$('apri-profilo').childNodes];
function disegnaFoto(account) {
  const cerchio = $('apri-profilo');
  cerchio.classList.toggle('iniziale', !!account);
  if (!account) { cerchio.replaceChildren(...OMINO); return; }
  const iniziale = (account.nome || account.email || '?').charAt(0).toUpperCase();
  if (!account.foto || !navigator.onLine) { cerchio.textContent = iniziale; return; }
  if (cerchio.querySelector('img')?.src === account.foto) return;
  const foto = crea('img');
  foto.alt = '';
  foto.referrerPolicy = 'no-referrer'; // senza, Google a volte la rifiuta
  foto.onerror = () => { if (foto.isConnected) cerchio.textContent = iniziale; };
  foto.src = account.foto;
  cerchio.replaceChildren(foto);
}

function disegnaAccount() {
  const { account, fase, daConfermare, messaggio } = statoAccount();
  disegnaFoto(account);
  $('stato-breve').textContent = !account ? 'Solo in locale'
    : { fermo: 'Sincronizzato', 'in-corso': 'Sincronizzo…', 'da-confermare': 'Da scegliere', offline: 'Offline', errore: 'Non sincronizzato' }[fase];
  const stato = fase === 'errore' ? messaggio
    : !account ? 'Non attivo: i dati stanno solo qui.'
      : {
        fermo: `Sincronizzato ${account.ultimaIl ? quando(account.ultimaIl) : ''}`,
        'in-corso': 'Sincronizzo…',
        'da-confermare': 'Ci sono bevute da scegliere.',
        offline: 'Senza rete: mi metto in pari appena torna.',
      }[fase];
  for (const e of document.querySelectorAll('[data-stato-account]')) if (e.textContent !== stato) e.textContent = stato;
  if (!profilo && fase !== 'errore') {
    document.querySelector('#benvenuto-account [data-stato-account]').textContent = !account ? ''
      : fase === 'fermo' ? `Accesso fatto con ${account.email}. Nell’account non c’è ancora un profilo: compilalo qui sotto.` : stato;
  }
  document.querySelector('#benvenuto-account [data-accedi]').hidden = !!account;
  $('account-email').textContent = account ? `Account: ${account.email}` : '';
  $('account-accedi').hidden = !!account;
  $('account-esci').hidden = !account;
  $('account-ora').hidden = !account || ['in-corso', 'da-confermare'].includes(fase);
  $('zona-online').hidden = !account || fase === 'da-confermare';

  $('da-scegliere').hidden = fase !== 'da-confermare';
  $('da-scegliere-titolo').textContent = daConfermare.length === 1 ? 'Una bevuta solo qui' : `${numero(daConfermare.length)} bevute solo qui`;
  const giorni = new Map();
  for (const b of daConfermare) {
    const g = dataLocale(new Date(b.istante));
    giorni.set(g, [...(giorni.get(g) ?? []), b]);
  }
  $('da-scegliere-lista').replaceChildren(...[...giorni].sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([g, sue]) => crea('li', '', `${nomeGiorno(g)}: ${testoMl(totaleMl(sue))}`)));
  ricordaDiScegliere();
}

// Avviso fisso, ma non nella pagina Account: lì coprirebbe proprio i tasti della scelta.
const INVITO = ['Ci sono bevute che il tuo account non ha.', { nome: 'Scegli', fai: () => { location.hash = 'account'; } }];
function ricordaDiScegliere() {
  const serve = statoAccount().fase === 'da-confermare' && $('account').hidden;
  if (serve === (avvisoFisso === INVITO)) return;
  if (serve) {
    if (!avvisoFisso) { avvisoFisso = INVITO; if ($('avviso').hidden) mostraAvviso(...INVITO); }
  } else {
    avvisoFisso = null;
    chiudiAvviso();
  }
}

// Sono arrivati dati da un altro dispositivo.
async function arrivanoDati() {
  const primaVolta = !profilo;
  await rileggi();
  if (primaVolta && profilo) { // il profilo era nell'account: niente da compilare
    bozze.delete('profilo');
    modulo = null;
    if (location.hash === '#oggi') mostraPagina();
    else location.replace('#oggi');
    return;
  }
  // Un profilo aperto ma non toccato si aggiorna. Quello che stai scrivendo resta.
  if (modulo?.chiave === 'profilo') {
    riordinaBozze();
    if (!bozze.has('profilo')) { modulo = null; apriModulo('profilo'); }
  }
  ridisegna();
}

async function scegli(azione, testo) {
  for (const b of document.querySelectorAll('#da-scegliere button')) b.disabled = true;
  try {
    await azione();
    avvisa(testo);
  } catch (e) {
    console.error(e);
    avvisa('Non sono riuscito. Riprova.');
  } finally {
    for (const b of document.querySelectorAll('#da-scegliere button')) b.disabled = false;
  }
}

async function cancellaCopia() {
  if (!confirm('Cancello la copia online ed esco dall’account, anche sugli altri tuoi dispositivi? Quello che c’è sui dispositivi resta. Non si può annullare.')) return;
  avvisa(await cancellaOnline() ? 'Dati online cancellati' : 'Non sono riuscito a cancellare tutto. Riprova.');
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
  const android = statoNotifiche(); // null nel sito
  const spenti = conNotifiche && profilo.promemoriaAttivi === false;
  const torna = android?.permesso && !spenti && android.quando > adesso && dataLocale(android.quando) === giornata.id;
  scrivi('promemoria', {
    raggiunto: 'Obiettivo raggiunto 🎉',
    ora: `Sarebbe ora di bere${torna ? `. Te lo ricordo alle ${oraLocale(android.quando)}` : ''}`,
    programmato: spenti ? 'Promemoria spenti' : `Prossimo promemoria alle ${quando && oraLocale(quando)}`,
    nessuno: ritmo.fase === 'dopo' ? '' : 'Per oggi nessun altro promemoria',
  }[stato]);
  $('attiva-notifiche').hidden = spenti || android?.permesso !== false;

  for (const id of ['sport', 'caldo']) $(id).setAttribute('aria-checked', giornata[id]);
  $('lista-vuota').hidden = bevute.length > 0;
  $('lista').replaceChildren(...bevute.map(rigaBevuta));
}

function rigaBevuta(b) {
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
}

async function cambiaInterruttore(nome) {
  await scriviDati(() => {
    const scelte = { ...giornata, [nome]: !giornata[nome] };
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
  } else if (chiave.startsWith('nuova')) {
    base.giorno = DEL_GIORNO.exec(chiave)?.[2]; // assente = oggi, adesso
    base.bozza = { ml: '', ora: base.giorno ? '' : oraLocale(new Date()), misura: null };
  } else {
    base.originale = trovaBevuta(chiave);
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
    $('benvenuto-account').hidden = !!profilo;
    $('apri-account').hidden = !profilo;
    disegnaVoceNotifiche();
    $('altri-campi').hidden = !profilo;
    $('zona-ricomincia').hidden = !profilo;
    disegnaScelte();
    disegnaMisure();
    return;
  }
  $('bevuta-titolo').textContent = m.originale ? 'Modifica bevuta' : m.giorno ? 'Aggiungi una bevuta' : 'Quantità personalizzata';
  $('bevuta-giorno').textContent = nomeGiorno(m.giorno ?? dataLocale(m.originale ? new Date(m.originale.istante) : new Date()));
  $('elimina').hidden = !m.originale;
  $('ml-usati').replaceChildren();
  if (m.originale) return;
  if (m.giorno) { disegnaMisureDaSegnare(); return; }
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

// In un giorno passato si può scegliere anche tra le proprie bevute.
function disegnaMisureDaSegnare() {
  const { bozza } = modulo;
  $('ml-usati').replaceChildren(...profilo.misure.map((m) => {
    const b = crea('button', 'suggerimento', `${m.nome} · ${testoMl(m.ml)}`);
    b.setAttribute('aria-pressed', bozza.misura === m.id);
    b.onclick = () => { $('ml').value = m.ml; bozza.misura = m.id; disegnaMisureDaSegnare(); };
    return b;
  }));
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
  const { bozza, originale, giorno } = modulo;
  const misura = profilo.misure.find((m) => m.id === bozza.misura);
  const { bevuta, errori } = bevutaDaModulo(bozza, { id: crypto.randomUUID(), adesso: new Date(), originale, giorno, misura });
  mostraErrori(errori);
  if (!bevuta) return;
  const salvaTutto = async () => {
    if (!giorno) return salvaBevuta(bevuta);
    const manca = !await leggiGiornata(giorno);
    return salvaBevutaEGiornata(bevuta, manca ? creaGiornata(profilo, giorno) : null);
  };
  if (!await scriviDati(salvaTutto, 'Non sono riuscito a salvare. Quello che hai scritto è ancora qui: riprova.')) return;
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
  const { profilo: nuovo, errori } = creaProfilo({ ...modulo.bozza, promemoriaAttivi: profilo?.promemoriaAttivi, notifiche: profilo?.notifiche }); // cambiano nella loro pagina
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
  if (nelTelefono || !('serviceWorker' in navigator)) return; // nell'APK i file sono già sul telefono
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
$('ml').oninput = () => { // una quantità scritta a mano non è più la misura toccata
  if (!modulo?.bozza.misura) return;
  modulo.bozza.misura = null;
  disegnaMisureDaSegnare();
};
$('giorno-prima').onclick = () => cambiaGiorno(-1);
$('giorno-dopo').onclick = () => cambiaGiorno(1);
for (const nome of ['sport', 'caldo', 'esclusa']) $(`giorno-${nome}`).onclick = () => cambiaNelGiorno(nome);
$('ricomincia').onclick = ricomincia;
for (const b of document.querySelectorAll('[data-accedi]')) b.onclick = accedi;
$('account-esci').onclick = () => esci();
$('account-ora').onclick = () => sincronizza();
$('account-cancella').onclick = cancellaCopia;
$('scelta-carica').onclick = () => scegli(caricaTutti, 'Bevute aggiunte al tuo account');
$('scelta-lascia').onclick = () => scegli(lasciaSoloQui, 'Restano solo su questo dispositivo');
$('scelta-elimina').onclick = () => {
  if (confirm(`Elimino da questo dispositivo ${statoAccount().daConfermare.length} bevute che non sono nel tuo account? Non si può annullare.`)) scegli(eliminaDaQui, 'Bevute eliminate');
};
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

quandoIndietro(() => {
  if (location.hash === '#oggi' || (!profilo && location.hash !== '#aiuto' && location.hash !== '#privacy')) return false;
  chiudiPagina();
  return true;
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
avviaNotifiche({
  dati: () => ({ profilo, giornata, bevute }),
  arrivate: async () => { await rileggi(); ridisegna(); sincronizza().catch(console.error); },
  cambia: () => { ridisegna(); disegnaVoceNotifiche(); },
  salva: (nuovo) => scriviDati(() => salvaProfilo(nuovo, giornata), 'Non sono riuscito a salvare. Riprova.'),
  avvisa,
});
if (!guasto) avviaAccount({ cambia: disegnaAccount, arrivano: arrivanoDati }).catch(console.error);
