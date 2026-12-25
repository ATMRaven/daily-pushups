package com.atmraven.dailypushups;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.atmraven.dailypushups.plugins.apkinstaller.ApkInstallerPlugin;
import com.atmraven.dailypushups.plugins.nudge.NudgeBridgePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        registerPlugin(NudgeBridgePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
