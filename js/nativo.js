// UNICO modulo che sa se l'app gira dentro Android (APK) e parla con le sue parti native.
// Nel sito "ponte" è null e tutto il resto qui dentro non si usa.
const capacitor = globalThis.Capacitor;
const ponte = capacitor?.isNativePlatform?.() ? capacitor.Plugins : null;

export const nelTelefono = !!ponte;

// Il tasto indietro di Android. "fai" restituisce false se non c'è dove tornare: si va alla home.
export function quandoIndietro(fai) {
  ponte?.App.addListener('backButton', () => { if (!fai()) ponte.App.minimizeApp(); });
}

// Nell'app la finestra di Google del browser è vietata: si usa quella di Android,
// che dà un gettone da consegnare a Firebase.
export async function gettoneGoogle() {
  try {
    const { credential } = await ponte.FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    return credential.idToken;
  } catch (e) {
    if (/cancell?ed/i.test(`${e.code} ${e.message}`)) throw Object.assign(new Error('Annullato'), { code: 'auth/popup-closed-by-user' });
    if (e.code === 'CREDENTIAL_NOT_AVAILABLE') throw Object.assign(new Error(e.message), { code: 'nessun-account' });
    throw Object.assign(new Error(e.message), { code: e.code ?? e.message });
  }
}

// Così al prossimo accesso Android chiede di nuovo quale account usare.
export const dimenticaGoogle = () => ponte?.FirebaseAuthentication.signOut();

// Le notifiche: vedi PromemoriaPlugin.java. null nel sito.
export const notifiche = ponte?.Promemoria ?? null;
