// Sostituisce js/firebase.js nei test: stesso contratto, "online" è un localStorage.
const tutto = () => JSON.parse(localStorage.online ?? '{}');
const controlla = () => {
  if (localStorage.guasto) throw Object.assign(new Error('guasto'), { code: localStorage.guasto });
};
const ora = () => { localStorage.ora = Math.max(Date.now(), Number(localStorage.ora ?? 0) + 1); return Number(localStorage.ora); };
const metti = (voci) => {
  const online = tutto();
  for (const v of voci) online[v.chiave] = { ...v, salvatoIl: ora() };
  localStorage.online = JSON.stringify(online);
};
const togli = (via) => { localStorage.online = JSON.stringify(Object.fromEntries(Object.entries(tutto()).filter(([, v]) => !via(v)))); };

export const prepara = async () => {};
export const utenteAttuale = async () => JSON.parse(localStorage.utente ?? 'null');
export async function accedi() {
  localStorage.utente = JSON.stringify({ uid: localStorage.chi ?? 'u1', email: 'prova@example.com', nome: 'Prova', foto: localStorage.foto ?? null });
  return utenteAttuale();
}
export async function esci() { delete localStorage.utente; }
// Un altro dispositivo si simula con daAltrove() e basta.
export async function collegaArchivio(uid, { finoA, cambia }) {
  addEventListener('novita-online', cambia);
  return {
    chiudi: () => removeEventListener('novita-online', cambia),
    async leggi() {
      controlla();
      const lette = Object.values(tutto()).filter((v) => finoA === null || v.salvatoIl > finoA);
      localStorage.lette = lette.length;
      return lette;
    },
    async scrivi(voci) { controlla(); metti(voci); cambia(); },
    async togliPrimaDi(istante) { controlla(); togli((v) => ['bevute', 'giornate'].includes(v.tipo) && v.modificatoIl < istante); },
  };
}
export async function cancellaTutto(uid, segno) { controlla(); metti([segno]); togli((v) => v.chiave !== segno.chiave); }
globalThis.daAltrove = (voci) => { metti(voci.map((v) => ({ v: 1, ...v, modificatoIl: v.dato.modificatoIl }))); dispatchEvent(new Event('novita-online')); };
