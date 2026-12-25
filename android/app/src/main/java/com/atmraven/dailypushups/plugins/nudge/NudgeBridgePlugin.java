package com.atmraven.dailypushups.plugins.nudge;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Locale;

@CapacitorPlugin(
    name = "NudgeBridge",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
    }
)
public class NudgeBridgePlugin extends Plugin {
    static final String PREFS_NAME = "plusone_nudge_prefs";
    static final String KEY_API_URL = "api_url";
    static final String KEY_TOKEN = "token";

    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile boolean ttsInitializing = false;
    private volatile String pendingText = null;

    private synchronized void ensureTts() {
        if (ttsReady || ttsInitializing) return;
        ttsInitializing = true;
        Context appCtx = getContext().getApplicationContext();
        tts = new TextToSpeech(appCtx, (status) -> {
            ttsInitializing = false;
            if (status == TextToSpeech.SUCCESS && tts != null) {
                int langRes = tts.setLanguage(Locale.US);
                if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
                    tts.setLanguage(Locale.getDefault());
                }
                tts.setSpeechRate(1.15f);
                tts.setPitch(1.0f);
                ttsReady = true;
                String queued = pendingText;
                pendingText = null;
                if (queued != null && !queued.isEmpty()) {
                    tts.speak(queued, TextToSpeech.QUEUE_FLUSH, null, "plusone_rep");
                }
            }
        });
    }

    @PluginMethod
    public void warmupTts(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(this::ensureTts);
        } else {
            ensureTts();
        }
        call.resolve();
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.resolve();
            return;
        }
        Runnable task = () -> {
            if (!ttsReady || tts == null) {
                pendingText = text;
                ensureTts();
                return;
            }
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "plusone_rep");
        };
        if (getActivity() != null) {
            getActivity().runOnUiThread(task);
        } else {
            task.run();
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
            ttsReady = false;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void ensureCameraPermission(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("camera", call, "cameraPermissionCallback");
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("camera") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", getContext().getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void configure(PluginCall call) {
        String apiUrl = call.getString("apiUrl", "https://daily-pushups.atmr.workers.dev");
        String token = call.getString("token", "");
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_API_URL, apiUrl).putString(KEY_TOKEN, token).apply();
        schedulePoller(ctx);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
        cancelPoller(ctx);
        call.resolve();
    }

    public static void schedulePoller(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildPendingIntent(ctx);
        long firstTrigger = System.currentTimeMillis() + 60_000L;
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, firstTrigger, AlarmManager.INTERVAL_FIFTEEN_MINUTES, pi);
    }

    public static void cancelPoller(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.cancel(buildPendingIntent(ctx));
    }

    private static PendingIntent buildPendingIntent(Context ctx) {
        Intent intent = new Intent(ctx, NudgePollReceiver.class);
        return PendingIntent.getBroadcast(
            ctx,
            7201,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
