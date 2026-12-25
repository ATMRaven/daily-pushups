package com.atmraven.dailypushups;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import com.atmraven.dailypushups.plugins.apkinstaller.ApkInstallerPlugin;
import com.atmraven.dailypushups.plugins.nudge.NudgeBridgePlugin;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        registerPlugin(NudgeBridgePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
            getBridge().getWebView().setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public Bitmap getDefaultVideoPoster() {
                    // Prevents Android WebView's giant stretched gray play-triangle poster
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                }

                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    boolean wantsVideo = false;
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            wantsVideo = true;
                            break;
                        }
                    }
                    Uri origin = request.getOrigin();
                    boolean isLocalApp = origin == null || (
                        "https".equalsIgnoreCase(origin.getScheme()) &&
                        "localhost".equalsIgnoreCase(origin.getHost())
                    );
                    if (wantsVideo && isLocalApp &&
                        ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        runOnUiThread(() -> request.grant(request.getResources()));
                        return;
                    }
                    super.onPermissionRequest(request);
                }
            });
        }
    }
}
