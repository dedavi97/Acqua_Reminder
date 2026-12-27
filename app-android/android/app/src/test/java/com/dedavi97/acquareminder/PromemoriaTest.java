package com.dedavi97.acquareminder;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager.ScheduledAlarm;

// Le notifiche come le vede il telefono: sveglia programmata, notifica mostrata, pulsanti.
// Si parte dalle 16:00 del 10 luglio 2026: 1.000 ml su 2.400, ultima bevuta adesso.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36, application = Application.class)
public class PromemoriaTest {
    private Application c;

    @Before
    public void prepara() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Rome"));
        c = RuntimeEnvironment.getApplication();
        sono("2026-07-10T16:00");
        assertTrue(Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00")));
    }

    private static long alle(String quando) {
        return LocalDateTime.parse(quando).atZone(ZoneId.of("Europe/Rome")).toInstant().toEpochMilli();
    }

    private static void sono(String quando) {
        Promemoria.orologio = () -> alle(quando);
    }

    private static JSONObject stato(int bevutoMl, String ultima) throws Exception {
        return new JSONObject().put("attivi", true).put("giorno", ultima.substring(0, 10)).put("inizio", "08:00").put("fine", "22:00")
            .put("pausaMassimaMin", 150).put("mlAbituale", 250).put("obiettivoMl", 2400).put("obiettivoBaseMl", 2000)
            .put("bevutoMl", bevutoMl).put("ultimaIl", alle(ultima)).put("scartataMin", 15)
            .put("tasti", new JSONArray("[{testo:'Sorso',tipo:'sorso',nome:'Sorso',ml:50},{testo:'Bicchiere',tipo:'bicchiere',nome:'Bicchiere',ml:250},{testo:'Rimanda',rimanda:20}]"));
    }

    private List<ScheduledAlarm> sveglie() {
        return Shadows.shadowOf((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).getScheduledAlarms();
    }

    private void prossima(String quando) {
        assertEquals("una sveglia sola", 1, sveglie().size());
        assertEquals(LocalDateTime.parse(quando), LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(sveglie().get(0).getTriggerAtMs()), ZoneId.of("Europe/Rome")));
    }

    private Notification mostrata() {
        List<Notification> tutte = Shadows.shadowOf((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).getAllNotifications();
        assertTrue(tutte.size() < 2);
        return tutte.isEmpty() ? null : tutte.get(0);
    }

    private static String titolo(Notification n) {
        return n.extras.getString(Notification.EXTRA_TITLE);
    }

    private static String testo(Notification n) {
        return n.extras.getString(Notification.EXTRA_TEXT);
    }

    // Come fa Android: consegna al ricevitore l'Intent che sta dentro il PendingIntent.
    private void consegna(PendingIntent p) {
        new Ricevitore().onReceive(c, Shadows.shadowOf(p).getSavedIntent());
    }

    private void suona(String quando) {
        sono(quando);
        new Ricevitore().onReceive(c, new Intent(Ricevitore.SUONA));
    }

    @Test
    public void ignorata_quellaDopoLaSostituisce() {
        prossima("2026-07-10T17:00"); // 6 bicchieri in 360 minuti
        suona("2026-07-10T17:04");
        assertEquals("È ora di bere 💧", titolo(mostrata()));
        assertEquals("Ti mancano 1.400 ml", testo(mostrata()));
        assertEquals(3, mostrata().actions.length);
        assertEquals(0, mostrata().flags & Notification.FLAG_ONLY_ALERT_ONCE);
        prossima("2026-07-10T17:53"); // 296 minuti diviso 6
        suona("2026-07-10T17:53");
        assertEquals("È ora di bere 💧", titolo(mostrata()));
        prossima("2026-07-10T18:34");
    }

    @Test
    public void pulsanteBevuta_ancheConDueTocchi() throws Exception {
        suona("2026-07-10T17:00");
        PendingIntent bicchiere = mostrata().actions[1].actionIntent;
        consegna(bicchiere);
        consegna(bicchiere);
        assertEquals(1, Promemoria.coda(c).length());
        JSONObject b = Promemoria.coda(c).getJSONObject(0);
        assertEquals(250, b.getInt("ml"));
        assertEquals("bicchiere", b.getString("tipo"));
        assertEquals(alle("2026-07-10T17:00"), b.getLong("istante"));
        assertEquals("Segnati 250 ml ✓", titolo(mostrata()));
        assertEquals("Prossimo promemoria alle 18:00", testo(mostrata())); // 5 bicchieri in 300 minuti
        assertNull(mostrata().actions);
        prossima("2026-07-10T18:00");

        // L'app si apre: prima prende la bevuta, poi manda i suoi conti
        assertFalse(Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00")));
        Promemoria.prese(c, new JSONArray().put(b.getString("id")));
        assertEquals(0, Promemoria.coda(c).length());
        sono("2026-07-10T17:10");
        assertTrue(Promemoria.aggiorna(c, stato(1250, "2026-07-10T17:00")));
        prossima("2026-07-10T18:00");
    }

    @Test
    public void rimandaEScartata() throws Exception {
        suona("2026-07-10T17:00");
        consegna(mostrata().actions[2].actionIntent);
        assertEquals("Rimandato", titolo(mostrata()));
        prossima("2026-07-10T17:20");
        assertEquals(0, Promemoria.coda(c).length());
        sono("2026-07-10T17:05"); // aprire l'app non annulla il rimando
        assertTrue(Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00")));
        prossima("2026-07-10T17:20");

        suona("2026-07-10T17:20");
        PendingIntent scarta = mostrata().deleteIntent;
        consegna(scarta);
        prossima("2026-07-10T17:35");

        assertTrue(Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00").put("scartataMin", 0)));
        prossima("2026-07-10T17:35");
        suona("2026-07-10T17:35");
        String dopo = "2026-07-10T18:19"; // 265 minuti diviso 6
        prossima(dopo);
        consegna(mostrata().deleteIntent);
        prossima(dopo);
    }

    @Test
    public void maiFuoriOrarioNeDopoObiettivo() throws Exception {
        suona("2026-07-10T21:55");
        prossima("2026-07-11T08:00");
        consegna(mostrata().actions[2].actionIntent); // rimanda oltre la fine
        prossima("2026-07-11T08:00");

        Promemoria.aggiorna(c, stato(1000, "2026-07-10T21:58"));
        assertNull(mostrata());
        suona("2026-07-10T22:03");
        assertNull(mostrata());
        prossima("2026-07-11T08:00");

        sono("2026-07-10T18:00");
        Promemoria.aggiorna(c, stato(2300, "2026-07-10T18:00"));
        suona("2026-07-10T20:30");
        consegna(mostrata().actions[1].actionIntent);
        assertEquals("Obiettivo raggiunto 🎉", testo(mostrata()));
        prossima("2026-07-11T08:00");
    }

    @Test
    public void domaniSenzaAprireLApp() throws Exception {
        suona("2026-07-11T08:03");
        assertEquals("Ti mancano 2.000 ml", testo(mostrata())); // senza Sport e Caldo di ieri
        prossima("2026-07-11T09:48"); // 837 minuti diviso 8
        sono("2026-07-11T08:10"); // l'app aperta senza bevute ha gli stessi conti
        Promemoria.aggiorna(c, stato(0, "2026-07-11T00:00").put("ultimaIl", 0).put("obiettivoMl", 2000));
        prossima("2026-07-11T09:48");
        assertEquals("È ora di bere 💧", titolo(mostrata()));
    }

    @Test
    public void spenti_eRiaccesi() throws Exception {
        suona("2026-07-10T17:00");
        PendingIntent vecchio = mostrata().actions[0].actionIntent;
        Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00").put("attivi", false));
        assertEquals(0, sveglie().size());
        assertNull(mostrata());
        consegna(vecchio);
        assertEquals(0, Promemoria.coda(c).length());
        new Ricevitore().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        new Ricevitore().onReceive(c, new Intent(Intent.ACTION_TIMEZONE_CHANGED));
        assertEquals(0, sveglie().size());
        Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00"));
        prossima("2026-07-10T17:50"); // le 17:00 sono passate: 300 minuti diviso 6 da adesso
    }

    @Test
    public void telefonoRiacceso() {
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancelAll();
        new Ricevitore().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        prossima("2026-07-10T17:00");
    }

    @Test
    public void nessunPulsante_eProva() throws Exception {
        Promemoria.aggiorna(c, stato(1000, "2026-07-10T16:00").put("tasti", new JSONArray()));
        prossima("2026-07-10T17:00"); // cambiare i pulsanti non sposta il promemoria
        Promemoria.prova(c);
        assertNull(mostrata().actions);
        prossima("2026-07-10T17:00");
    }
}
