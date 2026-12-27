package com.dedavi97.acquareminder;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.format.DateFormat;
import androidx.core.app.NotificationCompat;
import java.time.LocalTime;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import java.util.function.LongSupplier;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// Le notifiche. Qui sta solo quello che serve ad app chiusa, in SharedPreferences:
// - "stato": i conti di oggi e le scelte, mandati dall'app (statoPerNotifiche() in js/modello.js)
// - "prossimo": quando suona la prossima
// - "attiva": numero della notifica che aspetta una risposta. Un secondo tocco sulla stessa non vale
// - "coda": bevute segnate dai pulsanti, che l'app non ha ancora preso
// C'è sempre una sola sveglia programmata. Suonando programma la prossima.
final class Promemoria {
    static final String CANALE = "promemoria";
    private static final int NOTIFICA = 1;
    static LongSupplier orologio = System::currentTimeMillis; // i test ne mettono uno finto

    private static SharedPreferences dati(Context c) {
        return c.getSharedPreferences("promemoria", Context.MODE_PRIVATE);
    }

    private static NotificationManager notifiche(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    /* ---------- Dall'app ---------- */

    // false: ci sono bevute da prendere prima, e i conti dell'app non le contengono.
    static synchronized boolean aggiorna(Context c, JSONObject nuovo) throws JSONException {
        if (coda(c).length() > 0) return false;
        long adesso = adesso();
        JSONObject vecchio = stato(c, adesso);
        nuovo = perOggi(nuovo, adesso);
        dati(c).edit().putString("stato", nuovo.toString()).commit();
        if (!nuovo.getBoolean("attivi")) {
            sveglie(c).cancel(sveglia(c));
            dati(c).edit().remove("prossimo").commit();
            togli(c);
        } else if (vecchio == null || prossimo(c) == 0 || !impronta(vecchio).equals(impronta(nuovo))) {
            togli(c); // diceva quanto mancava prima
            programma(c, conti(nuovo).prossimo(adesso));
        } else {
            programma(c, prossimo(c)); // stessi conti: resta com'era, Rimanda compreso
        }
        return true;
    }

    static synchronized JSONArray coda(Context c) {
        try {
            return new JSONArray(dati(c).getString("coda", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static synchronized void prese(Context c, JSONArray id) throws JSONException {
        JSONArray restano = new JSONArray();
        JSONArray coda = coda(c);
        String presi = id.toString();
        for (int i = 0; i < coda.length(); i++) {
            if (!presi.contains(coda.getJSONObject(i).getString("id"))) restano.put(coda.getJSONObject(i));
        }
        dati(c).edit().putString("coda", restano.toString()).commit();
    }

    private static long adesso() {
        return orologio.getAsLong();
    }

    static long prossimo(Context c) {
        return dati(c).getLong("prossimo", 0);
    }

    static synchronized void prova(Context c) throws JSONException {
        JSONObject s = stato(c, adesso());
        if (s != null) mostra(c, s, adesso());
    }

    /* ---------- Da Android ---------- */

    static synchronized void suona(Context c) throws JSONException {
        long adesso = adesso();
        JSONObject s = stato(c, adesso);
        if (s == null || !s.getBoolean("attivi")) return;
        Calcolo conti = conti(s);
        if (conti.valido(adesso)) mostra(c, s, adesso);
        programma(c, conti.prossimo(adesso)); // se la ignori, arriva la successiva
    }

    // Dopo un riavvio o un aggiornamento le sveglie sono sparite. Se intanto l'ora è passata, suona ora.
    static synchronized void riprendi(Context c) {
        if (prossimo(c) > 0) programma(c, prossimo(c));
    }

    static synchronized void cambiaFuso(Context c) throws JSONException {
        long adesso = adesso();
        JSONObject s = stato(c, adesso);
        if (s != null && s.getBoolean("attivi")) programma(c, conti(s).prossimo(adesso));
    }

    static synchronized void premuto(Context c, int numero, String scelta) throws JSONException {
        long adesso = adesso();
        JSONObject s = stato(c, adesso);
        if (s == null || !risposta(c, numero)) return;
        JSONObject tasto = new JSONObject(scelta);
        if (tasto.has("rimanda")) {
            long quando = conti(s).rimandato(adesso, tasto.getInt("rimanda"));
            programmaSeAttivi(c, s, quando);
            conferma(c, "Rimandato", s.getBoolean("attivi") ? prossimaVolta(c, quando, adesso) : "");
            return;
        }
        int ml = tasto.getInt("ml");
        JSONArray coda = coda(c).put(new JSONObject().put("id", UUID.randomUUID().toString()).put("istante", adesso)
            .put("ml", ml).put("tipo", tasto.getString("tipo")).put("nome", tasto.getString("nome")));
        s.put("bevutoMl", s.getInt("bevutoMl") + ml).put("ultimaIl", adesso);
        dati(c).edit().putString("coda", coda.toString()).putString("stato", s.toString()).commit(); // insieme, e subito su disco
        Calcolo conti = conti(s);
        long quando = conti.prossimo(adesso);
        programmaSeAttivi(c, s, quando);
        conferma(c, "Segnati " + numero(ml) + " ml ✓", conti.rimanente() <= 0 ? "Obiettivo raggiunto 🎉"
            : s.getBoolean("attivi") ? prossimaVolta(c, quando, adesso) : "");
    }

    static synchronized void scartata(Context c, int numero) throws JSONException {
        long adesso = adesso();
        JSONObject s = stato(c, adesso);
        if (s == null || !risposta(c, numero)) return;
        int minuti = s.getInt("scartataMin");
        if (minuti > 0) programmaSeAttivi(c, s, conti(s).rimandato(adesso, minuti));
    }

    /* ---------- Stato ---------- */

    private static JSONObject stato(Context c, long adesso) throws JSONException {
        String testo = dati(c).getString("stato", null);
        return testo == null ? null : perOggi(new JSONObject(testo), adesso);
    }

    // Se l'app non è stata aperta da ieri, si riparte da zero con l'obiettivo senza Sport e Caldo.
    private static JSONObject perOggi(JSONObject s, long adesso) throws JSONException {
        String oggi = Calcolo.giorno(adesso).toString();
        if (!oggi.equals(s.getString("giorno"))) {
            s.put("giorno", oggi).put("bevutoMl", 0).put("ultimaIl", 0).put("obiettivoMl", s.getInt("obiettivoBaseMl"));
        }
        return s;
    }

    private static Calcolo conti(JSONObject s) throws JSONException {
        Calcolo k = new Calcolo();
        k.inizio = LocalTime.parse(s.getString("inizio"));
        k.fine = LocalTime.parse(s.getString("fine"));
        k.pausaMassimaMin = s.getInt("pausaMassimaMin");
        k.mlAbituale = s.getInt("mlAbituale");
        k.obiettivoMl = s.getInt("obiettivoMl");
        k.bevutoMl = s.getInt("bevutoMl");
        k.ultimaIl = s.getLong("ultimaIl");
        return k;
    }

    // Quello che, cambiando, sposta il promemoria. I pulsanti no.
    private static String impronta(JSONObject s) throws JSONException {
        StringBuilder b = new StringBuilder();
        for (String campo : new String[] {"attivi", "giorno", "inizio", "fine", "pausaMassimaMin", "mlAbituale", "obiettivoMl", "bevutoMl", "ultimaIl"}) {
            b.append(s.get(campo)).append('|');
        }
        return b.toString();
    }

    private static boolean risposta(Context c, int numero) {
        if (numero == 0 || dati(c).getInt("attiva", 0) != numero) return false;
        dati(c).edit().remove("attiva").commit();
        return true;
    }

    /* ---------- Sveglia ---------- */

    private static AlarmManager sveglie(Context c) {
        return (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    }

    private static PendingIntent sveglia(Context c) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Ricevitore.class).setAction(Ricevitore.SUONA), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void programmaSeAttivi(Context c, JSONObject s, long quando) throws JSONException {
        if (s.getBoolean("attivi")) programma(c, quando);
    }

    // Senza il permesso delle sveglie esatte: qualche minuto di ritardo è normale.
    private static void programma(Context c, long quando) {
        dati(c).edit().putLong("prossimo", quando).commit();
        sveglie(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quando, sveglia(c));
    }

    /* ---------- Notifica ---------- */

    static void creaCanale(Context c) {
        notifiche(c).createNotificationChannel(new NotificationChannel(CANALE, "Promemoria acqua", NotificationManager.IMPORTANCE_HIGH));
    }

    private static void togli(Context c) {
        dati(c).edit().remove("attiva").commit();
        notifiche(c).cancel(NOTIFICA);
    }

    private static NotificationCompat.Builder base(Context c, String titolo, String testo) {
        creaCanale(c);
        return new NotificationCompat.Builder(c, CANALE).setSmallIcon(R.drawable.ic_goccia).setColor(0xFF5FB8E8)
            .setContentTitle(titolo).setContentText(testo).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
    }

    private static PendingIntent azione(Context c, int posto, Intent i) {
        return PendingIntent.getBroadcast(c, posto, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void mostra(Context c, JSONObject s, long adesso) throws JSONException {
        int numero = dati(c).getInt("numero", 0) + 1;
        dati(c).edit().putInt("numero", numero).putInt("attiva", numero).commit();
        int manca = conti(s).rimanente();
        NotificationCompat.Builder b = base(c, "È ora di bere 💧", manca > 0 ? "Ti mancano " + numero(manca) + " ml" : "Hai già raggiunto l’obiettivo")
            .setTimeoutAfter(Calcolo.mezzanotteDopo(adesso) - adesso) // domani i numeri sarebbero sbagliati
            .setDeleteIntent(azione(c, 10, new Intent(c, Ricevitore.class).setAction(Ricevitore.SCARTATA).putExtra("numero", numero)));
        JSONArray tasti = s.getJSONArray("tasti");
        for (int i = 0; i < tasti.length(); i++) {
            Intent premi = new Intent(c, Ricevitore.class).setAction(Ricevitore.PREMUTO).putExtra("numero", numero).putExtra("scelta", tasti.getJSONObject(i).toString());
            b.addAction(0, tasti.getJSONObject(i).getString("testo"), azione(c, i + 1, premi));
        }
        notifiche(c).notify(NOTIFICA, b.build());
    }

    // Al posto della notifica, in silenzio, e sparisce da sola.
    private static void conferma(Context c, String titolo, String testo) {
        notifiche(c).notify(NOTIFICA, base(c, titolo, testo).setOnlyAlertOnce(true).setTimeoutAfter(4000).build());
    }

    private static String prossimaVolta(Context c, long quando, long adesso) {
        return Calcolo.giorno(quando).equals(Calcolo.giorno(adesso))
            ? "Prossimo promemoria alle " + DateFormat.format("HH:mm", new Date(quando)) : "Per oggi nessun altro promemoria";
    }

    private static String numero(int n) {
        return String.format(Locale.ITALY, "%,d", n);
    }
}
