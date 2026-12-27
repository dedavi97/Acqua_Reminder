// Costruisce l'APK firmato:  node app-android/crea-apk.mjs   (oppure doppio clic su crea-apk.bat)
// Copia i file dell'app, li mette nell'involucro Android e firma con la chiave in Documenti.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = dirname(fileURLToPath(import.meta.url));
const APP = join(QUI, '..');
const CHIAVI = join(homedir(), 'Documents', 'Chiavi_Acqua_Reminder');
const PROGRAMMI = join(process.env.LOCALAPPDATA, 'Android');

const ferma = (testo) => { console.error(`\nNon riuscito: ${testo}`); process.exit(1); };
const esegui = (comando, cartella) => {
  const r = spawnSync(comando, { cwd: cartella, shell: true, stdio: 'inherit', env: { ...process.env, JAVA_HOME: join(PROGRAMMI, 'jdk-21'), ANDROID_HOME: join(PROGRAMMI, 'Sdk') } });
  if (r.status !== 0) ferma(comando);
};

if (!existsSync(join(CHIAVI, 'firma.properties'))) ferma(`manca la chiave di firma in ${CHIAVI}`);
const servizi = join(QUI, 'android', 'app', 'google-services.json');
if (!existsSync(servizi)) ferma('manca app-android/android/app/google-services.json, da scaricare dalla console Firebase');
const progetto = JSON.parse(readFileSync(servizi, 'utf8'));
const cliente = progetto.client?.find((c) => c.client_info.android_client_info?.package_name === 'com.dedavi97.acquareminder');
if (!cliente) ferma('google-services.json non è quello di com.dedavi97.acquareminder');
if (!cliente.oauth_client?.some((c) => c.client_type === 1)) ferma('in google-services.json manca l’impronta SHA-1: aggiungila nella console e scaricalo di nuovo');

const versione = /'(\d+\.\d+\.\d+)'/.exec(readFileSync(join(APP, 'js', 'version.js'), 'utf8'))[1];
const file = [...(/const FILE = \[([^\]]*)\]/.exec(readFileSync(join(APP, 'service-worker.js'), 'utf8'))[1]).matchAll(/'([^']+)'/g)].map((m) => (m[1] === './' ? 'index.html' : m[1]));
rmSync(join(QUI, 'www'), { recursive: true, force: true });
for (const f of [...file, 'js/vendor/firebase/LICENSE']) {
  mkdirSync(dirname(join(QUI, 'www', f)), { recursive: true });
  cpSync(join(APP, f), join(QUI, 'www', f));
}

if (!existsSync(join(QUI, 'node_modules'))) esegui('npm ci --legacy-peer-deps --no-audit --no-fund', QUI);
esegui('npx cap sync android', QUI);
esegui('.\\gradlew.bat testDebugUnitTest --console=plain -q', join(QUI, 'android')); // le notifiche: PromemoriaTest.java
esegui('.\\gradlew.bat assembleRelease --console=plain -q', join(QUI, 'android'));
const uscita = join(APP, `Acqua_Reminder_${versione}.apk`);
cpSync(join(QUI, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), uscita);
console.log(`\nPronto: ${uscita}`);
