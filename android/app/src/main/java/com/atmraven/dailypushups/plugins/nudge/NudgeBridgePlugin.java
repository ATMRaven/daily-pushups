package com.atmraven.dailypushups.plugins.nudge;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NudgeBridge")
public class NudgeBridgePlugin extends Plugin {
    static final String PREFS_NAME = "plusone_nudge_prefs";
    static final String KEY_API_URL = "api_url";
    static final String KEY_TOKEN = "token";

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
