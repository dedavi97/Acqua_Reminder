// Notifiche dell'app Android: tiene allineati l'app e il telefono, e disegna la pagina Promemoria.
// Nel sito "notifiche" è null e qui non succede nulla.
import { MINUTI_RIMANDA, dataLocale, giornataAutomatica, notificheDi, nuovaBevuta, statoPerNotifiche, testoMl } from './modello.js';
import { importaBevute } from './archivio.js';
import { notifiche } from './nativo.js';
import { crea } from './elementi.js';

const $ = (id) => document.getElementById(id);

let app = null; // { dati(), arrivate(), cambia(), salva(profilo), avvisa(testo) }
let situazione = null; // { permesso, prossimo } detti da Android
let inCorso = false;
let ancora = false;

export const conNotifiche = !!notifiche;

// Quello che serve alla pagina Oggi. quando = prossima notifica, anche rimandata.
export function statoNotifiche() {
  if (!situazione) return null;
  return { permesso: situazione.permesso, quando: situazione.prossimo ? new Date(situazione.prossimo) : null };
}

export function avviaNotifiche(collegamenti) {
  if (!notifiche) return;
  app = collegamenti;
  notifiche.addListener('cambiato', allinea);
  // Tornando dalle impostazioni di Android il permesso può essere cambiato: ci pensa la rilettura dei dati.
  preparaPagina();
  allinea();
}

// Prima si prendono le bevute segnate dai pulsanti, poi si mandano ad Android i conti aggiornati.
// Si può chiamare quanto si vuole: se non è cambiato nulla, il promemoria resta dov'è.
export async function allinea() {
  if (!app) return;
  if (inCorso) { ancora = true; return; }
  inCorso = true;
  let cambiata = false;
  try {
    do {
      ancora = false;
      await prendiBevute();
      const { profilo, giornata, bevute } = app.dati();
      if (!profilo || !giornata) break;
      const esito = await notifiche.aggiorna(statoPerNotifiche({ profilo, giornata, bevute }));
      if (!esito.accettato) ancora = true; // un pulsante è stato premuto proprio adesso
      if (esito.permesso !== situazione?.permesso || esito.prossimo !== situazione?.prossimo) cambiata = true;
      situazione = esito;
    } while (ancora);
  } catch (e) {
    console.error(e);
  } finally {
    inCorso = false;
  }
  if (cambiata) app.cambia();
}

async function prendiBevute() {
  const { profilo } = app.dati();
  const { bevute } = await notifiche.bevute();
  if (!bevute.length || !profilo) return;
  const nuove = bevute.map(({ id, istante, ml, tipo, nome }) => nuovaBevuta({ ml, tipo, nome, origine: 'notifica' }, { id, adesso: new Date(istante) }));
  const giorni = [...new Set(nuove.map((b) => dataLocale(new Date(b.istante))))];
  await importaBevute(nuove, giorni.map((g) => giornataAutomatica(profilo, g)));
  await notifiche.prese({ id: nuove.map((b) => b.id) }); // solo ora che sono al sicuro nell'archivio
  await app.arrivate();
}

export async function chiediPermesso() {
  situazione = { ...situazione, ...await notifiche.chiedi() };
  app.cambia();
}

/* ---------- Pagina Promemoria ---------- */

const POSTI = ['posto-1', 'posto-2', 'posto-3'];
const inTesto = (t) => (t?.rimanda ? `rimanda ${t.rimanda}` : t?.misura ? `misura ${t.misura}` : '');
function daTesto(testo) {
  const [, cosa, valore] = /^(\S+) (.+)$/.exec(testo) ?? [];
  return cosa === 'rimanda' ? { rimanda: Number(valore) } : cosa ? { misura: valore } : null;
}

function riempi(select, voci, scelta) {
  select.replaceChildren(...voci.map(([valore, testo]) => {
    const o = crea('option', '', testo);
    o.value = valore;
    return o;
  }));
  select.value = scelta;
  if (select.selectedIndex < 0) select.value = ''; // era una bevuta che non c'è più
}

export function disegnaPaginaNotifiche() {
  const { profilo } = app?.dati() ?? {};
  if (!profilo) return;
  const attivi = profilo.promemoriaAttivi !== false;
  const { tasti, scartataMin } = notificheDi(profilo);
  $('notifiche-attive').setAttribute('aria-checked', attivi);
  $('notifiche-permesso').hidden = !attivi || situazione?.permesso !== false;
  $('notifiche-scelte').hidden = !attivi;
  $('notifiche-prova').disabled = !situazione?.permesso;
  const voci = [
    ...profilo.misure.map((m) => [inTesto({ misura: m.id }), `${m.nome} · ${testoMl(m.ml)}`]),
    ...MINUTI_RIMANDA.map((n) => [inTesto({ rimanda: n }), `Rimanda di ${n} minuti`]),
    ['', 'Niente'],
  ];
  POSTI.forEach((id, i) => riempi($(id), voci, inTesto(tasti[i])));
  riempi($('scartata'), [...MINUTI_RIMANDA.map((n) => [String(n), `Torna dopo ${n} minuti`]), ['', 'Aspetta il promemoria dopo']], scartataMin ? String(scartataMin) : '');
}

// Nel Profilo, sotto la voce "Promemoria".
export function disegnaVoceNotifiche() {
  const { profilo } = app?.dati() ?? {};
  $('apri-notifiche').hidden = !notifiche || !profilo;
  if (!notifiche || !profilo) return;
  $('stato-notifiche').textContent = profilo.promemoriaAttivi === false ? 'Spenti' : situazione?.permesso === false ? 'Android non li lascia passare' : 'Attivi';
}

function preparaPagina() {
  const salva = (cambi) => app.salva({ ...app.dati().profilo, ...cambi, modificatoIl: new Date().toISOString() });
  $('notifiche-attive').onclick = () => salva({ promemoriaAttivi: app.dati().profilo.promemoriaAttivi === false });
  for (const id of [...POSTI, 'scartata']) {
    $(id).onchange = () => salva({ notifiche: { tasti: POSTI.map((p) => daTesto($(p).value)), scartataMin: Number($('scartata').value) } });
  }
  for (const b of document.querySelectorAll('[data-chiedi]')) b.onclick = () => chiediPermesso().catch(console.error);
  $('notifiche-prova').onclick = async () => {
    await notifiche.prova();
    app.avvisa('Arriva fra 5 secondi');
  };
  $('notifiche-android').onclick = () => notifiche.impostazioni();
}
