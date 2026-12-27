package com.dedavi97.acquareminder;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;

// Il ponte tra le pagine dell'app (js/promemoria.js) e le notifiche.
@CapacitorPlugin(name = "Promemoria", permissions = @Permission(alias = "notifiche", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class PromemoriaPlugin extends Plugin {
    private static final int ATTESA_PROVA = 5000;
    private static PromemoriaPlugin aperto;

    @Override
    public void load() {
        Promemoria.creaCanale(getContext());
        aperto = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (aperto == this) aperto = null;
    }

    // È successo qualcosa nelle notifiche mentre l'app è in memoria.
    static void avvisa() {
        if (aperto != null) aperto.notifyListeners("cambiato", new JSObject());
    }

    private JSObject situazione() {
        NotificationManager n = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel canale = n.getNotificationChannel(Promemoria.CANALE);
        boolean permesso = n.areNotificationsEnabled() && (canale == null || canale.getImportance() != NotificationManager.IMPORTANCE_NONE);
        return new JSObject().put("permesso", permesso).put("prossimo", Promemoria.prossimo(getContext()));
    }

    @PluginMethod
    public void aggiorna(PluginCall call) {
        try {
            boolean accettato = Promemoria.aggiorna(getContext(), call.getData());
            call.resolve(situazione().put("accettato", accettato));
        } catch (JSONException e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void bevute(PluginCall call) {
        call.resolve(new JSObject().put("bevute", Promemoria.coda(getContext())));
    }

    @PluginMethod
    public void prese(PluginCall call) {
        try {
            Promemoria.prese(getContext(), call.getArray("id"));
            call.resolve();
        } catch (JSONException e) {
            call.reject(e.getMessage(), e);
        }
    }

    // La domanda di Android compare al massimo due volte: dopo restano solo le impostazioni.
    @PluginMethod
    public void chiedi(PluginCall call) {
        PermissionState stato = getPermissionState("notifiche");
        if (Build.VERSION.SDK_INT >= 33 && stato != PermissionState.GRANTED && stato != PermissionState.DENIED) {
            requestPermissionForAlias("notifiche", call, "risposta");
        } else {
            impostazioni(call);
        }
    }

    @PermissionCallback
    private void risposta(PluginCall call) {
        call.resolve(situazione());
    }

    @PluginMethod
    public void impostazioni(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve(situazione());
    }

    @PluginMethod
    public void prova(PluginCall call) {
        Context c = getContext().getApplicationContext();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                Promemoria.prova(c);
            } catch (JSONException e) {
                Log.e("Promemoria", "Prova non riuscita", e);
            }
        }, ATTESA_PROVA);
        call.resolve();
    }
}
