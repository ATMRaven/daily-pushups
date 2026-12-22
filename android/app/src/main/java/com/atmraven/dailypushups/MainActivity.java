package com.atmraven.dailypushups;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.atmraven.dailypushups.plugins.apkinstaller.ApkInstallerPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
