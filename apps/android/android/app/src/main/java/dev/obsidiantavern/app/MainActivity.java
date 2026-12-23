package dev.obsidiantavern.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TavernNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (bridge != null) {
            getOnBackPressedDispatcher().addCallback(this, new PageBack(bridge.getWebView(), getOnBackPressedDispatcher()));
        }
    }
}
