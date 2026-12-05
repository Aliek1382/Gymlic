package ir.gymlic.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(SessionStoragePlugin.class);
        registerPlugin(GymlicNotificationsPlugin.class);
        registerPlugin(FileExportPlugin.class);
        super.onCreate(state);
        if (bridge != null) {
            bridge.setWebViewClient(new StaticExportWebViewClient(bridge, getAssets()));
        }
    }
}
