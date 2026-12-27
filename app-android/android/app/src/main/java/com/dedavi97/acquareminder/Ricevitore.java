package com.dedavi97.acquareminder;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import org.json.JSONException;

// Android chiama qui, anche ad app chiusa: sveglia, pulsanti, notifica scartata, telefono riacceso.
public class Ricevitore extends BroadcastReceiver {
    static final String SUONA = "suona";
    static final String PREMUTO = "premuto";
    static final String SCARTATA = "scartata";

    @Override
    public void onReceive(Context c, Intent i) {
        try {
            switch (String.valueOf(i.getAction())) {
                case SUONA: Promemoria.suona(c); break;
                case PREMUTO: Promemoria.premuto(c, i.getIntExtra("numero", 0), i.getStringExtra("scelta")); break;
                case SCARTATA: Promemoria.scartata(c, i.getIntExtra("numero", 0)); break;
                case Intent.ACTION_BOOT_COMPLETED:
                case Intent.ACTION_MY_PACKAGE_REPLACED: Promemoria.riprendi(c); break;
                case Intent.ACTION_TIMEZONE_CHANGED: Promemoria.cambiaFuso(c); break;
                default: return;
            }
        } catch (JSONException e) {
            Log.e("Promemoria", "Stato non leggibile", e);
        }
        PromemoriaPlugin.avvisa();
    }
}
