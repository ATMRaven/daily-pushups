package com.atmraven.dailypushups.plugins.nudge;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        SharedPreferences prefs = context.getSharedPreferences(NudgeBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String token = prefs.getString(NudgeBridgePlugin.KEY_TOKEN, "");
        if (token != null && !token.isEmpty()) {
            NudgeBridgePlugin.schedulePoller(context);
        }
    }
}
