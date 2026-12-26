// Piccoli pezzi di pagina usati da più schermate.

// I testi passano sempre da textContent, mai da innerHTML.
export function crea(tag, classe, testo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (testo !== undefined) e.textContent = testo;
  if (tag === 'button') e.type = 'button';
  return e;
}

export function creaSvg(tag, attributi = {}) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [nome, valore] of Object.entries(attributi)) e.setAttribute(nome, valore);
  return e;
}
