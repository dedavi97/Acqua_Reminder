package com.dedavi97.acquareminder;

import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PromemoriaPlugin.class); // prima di super, che crea il ponte
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER); // niente stiramento a fine lista
    }
}
