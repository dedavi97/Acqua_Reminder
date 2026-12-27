package com.dedavi97.acquareminder;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

// Quando ricordare di bere, ad app chiusa. Stesse regole di prossimoPromemoria() in js/modello.js:
// un test le confronta. Solo calcoli, niente Android, così si prova anche sul PC.
final class Calcolo {
    static final long MINUTO = 60_000;
    static final int INTERVALLO_MINIMO = 30;

    LocalTime inizio;
    LocalTime fine;
    int pausaMassimaMin;
    int mlAbituale;
    int obiettivoMl;
    int bevutoMl;
    long ultimaIl; // 0 = oggi ancora nessuna bevuta

    static LocalDate giorno(long istante) {
        return Instant.ofEpochMilli(istante).atZone(ZoneId.systemDefault()).toLocalDate();
    }

    private static long istante(LocalDate giorno, LocalTime ora) {
        return giorno.atTime(ora).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    static long mezzanotteDopo(long adesso) {
        return istante(giorno(adesso).plusDays(1), LocalTime.MIDNIGHT);
    }

    int rimanente() {
        return obiettivoMl - bevutoMl;
    }

    // Si può mostrare adesso? Mai fuori orario né a obiettivo raggiunto.
    boolean valido(long adesso) {
        LocalDate oggi = giorno(adesso);
        return rimanente() > 0 && adesso >= istante(oggi, inizio) && adesso < istante(oggi, fine);
    }

    private long intervallo(long da) {
        LocalDate oggi = giorno(da);
        long tappe = (rimanente() + mlAbituale - 1) / mlAbituale;
        double minuti = (istante(oggi, fine) - Math.max(da, istante(oggi, inizio))) / (double) MINUTO / tappe;
        return Math.round(Math.max(INTERVALLO_MINIMO, Math.min(minuti, pausaMassimaMin))) * MINUTO;
    }

    // Se l'ora è già passata (notifica ignorata, o app aperta tardi) si conta da adesso.
    // Se per oggi non serve altro, è l'inizio della giornata di domani.
    long prossimo(long adesso) {
        LocalDate oggi = giorno(adesso);
        long inizioOggi = istante(oggi, inizio);
        if (rimanente() <= 0) return domani(adesso);
        long quando = ultimaIl == 0 ? inizioOggi : Math.max(inizioOggi, ultimaIl + intervallo(ultimaIl));
        if (quando <= adesso && adesso < istante(oggi, fine)) quando = adesso + intervallo(adesso);
        return entroOggi(quando, adesso);
    }

    long rimandato(long adesso, int minuti) {
        return rimanente() <= 0 ? domani(adesso) : entroOggi(Math.max(istante(giorno(adesso), inizio), adesso + minuti * MINUTO), adesso);
    }

    private long entroOggi(long quando, long adesso) {
        long fineOggi = istante(giorno(adesso), fine);
        return adesso >= fineOggi || quando > fineOggi ? domani(adesso) : quando;
    }

    private long domani(long adesso) {
        return istante(giorno(adesso).plusDays(1), inizio);
    }
}
