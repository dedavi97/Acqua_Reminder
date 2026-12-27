// Rigenera i PNG da icons/icona.svg:  node strumenti/crea_icone.js
import { readFileSync, writeFileSync } from 'node:fs';
import { apriBrowser } from './browser.js';

const cartella = new URL('../icons/', import.meta.url);
const svg = readFileSync(new URL('icona.svg', cartella), 'utf8');
const b = await apriBrowser();
// La "maskable" ha più margine: Android ne ritaglia i bordi.
for (const [nome, lato, scala] of [['icon-192', 192, 1.18], ['icon-512', 512, 1.18], ['icon-maskable-512', 512, 0.95]]) {
  await b.schermo(lato, lato, false);
  await b.esegui(`document.documentElement.innerHTML = ${JSON.stringify(
    `<body style="margin:0;background:#141c22;overflow:hidden"><div style="width:${lato}px;height:${lato}px;transform:scale(${scala})">${svg}</div></body>`,
  )}`);
  writeFileSync(new URL(`${nome}.png`, cartella), await b.foto());
}
// Icona dell'app Android: trasparente, e più piccola perché Android ne mostra solo i due terzi al centro.
await b.schermo(432, 432, false);
await b.invia('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
await b.esegui(`document.documentElement.innerHTML = ${JSON.stringify(
  `<body style="margin:0;overflow:hidden"><div style="width:432px;height:432px;transform:scale(0.63)">${svg.replace(/<rect[^>]*\/>/, '')}</div></body>`,
)}`);
writeFileSync(new URL('../app-android/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', import.meta.url), await b.foto());
await b.chiudi();
