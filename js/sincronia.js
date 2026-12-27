// Come si uniscono i dati del dispositivo e quelli dell'account.
// Non sa nulla di Firebase: riceve i due archivi da fuori, così si prova con archivi finti.
//
// Una "voce" è { chiave, tipo, modificatoIl, dato }, con tipo "bevute", "giornate", "profilo"
// o "azzeramento" ("Ricomincia da zero": annulla bevute e giornate modificate prima).
import { VERSIONE_DATI } from './modello.js';

export const chiaveDi = (tipo, dato) => (['bevute', 'giornate'].includes(tipo) ? `${tipo}-${dato.id}` : tipo);
export const comeVoce = (tipo, dato) => ({ chiave: chiaveDi(tipo, dato), tipo, modificatoIl: dato.modificatoIl, dato });
export const CANCELLAZIONE = 'cancellazione'; // segno lasciato da "Cancella i miei dati online"

const annullata = (voce, azzeratoIl) => ['bevute', 'giornate'].includes(voce.tipo) && voce.modificatoIl < azzeratoIl;

// Deve sostituire quella che c'è qui? Vince la modifica più recente.
// prevale: al primo incontro con un account, per profilo e giornate vale quello che c'è
// già online: il profilo appena scritto per provare l'app non deve cancellare quello vero.
export function sostituisce(arrivata, qui, prevale = false) {
  if (!qui) return !arrivata.dato.eliminatoIl; // il segno di una bevuta mai vista non serve
  if (prevale && arrivata.tipo !== 'bevute') return arrivata.modificatoIl !== qui.modificatoIl;
  // Le giornate create da sole hanno la stessa ora: a parità vale quella online, così tutti concordano.
  if (arrivata.modificatoIl === qui.modificatoIl) return arrivata.tipo === 'giornate' && arrivata.dato.obiettivoMl !== qui.dato.obiettivoMl;
  return arrivata.modificatoIl > qui.modificatoIl;
}

// collegamento: { collegato, prevale, soloQui: [chiavi], finoA }
// - collegato = false: se ci sono bevute che l'account non ha, non si tocca nulla e si chiede.
// - finoA = null: confronto completo. Poi basta scambiarsi le novità.
export async function unisci({ locale, remoto, collegamento }) {
  const { collegato, prevale, finoA } = collegamento;
  const soloQui = new Set(collegamento.soloQui);
  const ricevute = await remoto.leggi();
  if (ricevute.some((d) => !(d.v <= VERSIONE_DATI))) {
    throw Object.assign(new Error('Dati online più recenti dell’app'), { code: 'app-vecchia' });
  }
  const nuovoFinoA = ricevute.reduce((m, d) => Math.max(m, d.salvatoIl), finoA ?? 0);
  if (finoA !== null && ricevute.some((d) => d.tipo === CANCELLAZIONE && d.salvatoIl > finoA)) {
    throw Object.assign(new Error('Dati online cancellati'), { code: 'cancellati' });
  }
  const azzeramento = ricevute.find((d) => d.tipo === 'azzeramento');
  const azzeratoIl = azzeramento?.modificatoIl ?? '';
  const remote = ricevute.filter((d) => ['bevute', 'giornate', 'profilo'].includes(d.tipo) && !annullata(d, azzeratoIl));

  if (finoA === null) {
    const locali = await locale.leggiTutto();
    const la = new Map(remote.map((r) => [r.chiave, r]));
    const soloLocali = locali.filter((l) => !la.has(l.chiave) && !l.dato.eliminatoIl && !soloQui.has(l.chiave));
    if (!collegato && soloLocali.some((l) => l.tipo === 'bevute')) return { daConfermare: soloLocali };
    const scaricate = await locale.accogli(remote, prevale);
    const daCaricare = (await locale.leggiTutto()).filter((l) => !soloQui.has(l.chiave)
      && (la.has(l.chiave) ? l.modificatoIl > la.get(l.chiave).modificatoIl : !l.dato.eliminatoIl) && !annullata(l, azzeratoIl));
    await invia(daCaricare, { locale, remoto });
    if (azzeramento) await locale.azzera(azzeramento.dato, soloQui);
    return { scaricate, caricate: daCaricare.length, finoA: nuovoFinoA, completo: true };
  }

  let scaricate = await locale.accogli(remote);
  if (azzeramento && await locale.azzera(azzeramento.dato, soloQui)) scaricate++;
  const daCaricare = (await locale.leggiDaInviare()).filter((l) => !soloQui.has(l.chiave) && !annullata(l, azzeratoIl));
  await invia(daCaricare, { locale, remoto });
  return { scaricate, caricate: daCaricare.length, finoA: nuovoFinoA };
}

async function invia(voci, { locale, remoto }) {
  if (!voci.length) return;
  await remoto.scrivi(voci.map((l) => ({ ...l, v: VERSIONE_DATI })));
  const azzeramento = voci.find((l) => l.tipo === 'azzeramento');
  if (azzeramento) await remoto.togliPrimaDi(azzeramento.modificatoIl);
  await locale.segnaInviate(voci);
}
