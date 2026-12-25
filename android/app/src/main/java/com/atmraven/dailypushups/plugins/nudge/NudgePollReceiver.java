package com.atmraven.dailypushups.plugins.nudge;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.atmraven.dailypushups.MainActivity;
import com.atmraven.dailypushups.R;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class NudgePollReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "plusone-reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(NudgeBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String apiUrl = prefs.getString(NudgeBridgePlugin.KEY_API_URL, "");
        String token = prefs.getString(NudgeBridgePlugin.KEY_TOKEN, "");
        if (apiUrl == null || apiUrl.isEmpty() || token == null || token.isEmpty()) return;

        final PendingResult result = goAsync();
        Executors.newSingleThreadExecutor().execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiUrl + "/api/nudges/poll");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                conn.setRequestProperty("Authorization", "Bearer " + token);
                if (conn.getResponseCode() != 200) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }
                JSONObject json = new JSONObject(sb.toString());
                JSONArray nudges = json.optJSONArray("nudges");
                if (nudges == null || nudges.length() == 0) return;

                ensureChannel(context);
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return;

                Intent openIntent = new Intent(context, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent openPi = PendingIntent.getActivity(
                    context,
                    7202,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );

                for (int i = 0; i < nudges.length(); i++) {
                    JSONObject n = nudges.optJSONObject(i);
                    if (n == null) continue;
                    String msg = n.optString("message", "Your squad is waiting for today's push-ups!");
                    NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL_ID)
                        .setSmallIcon(R.drawable.ic_stat_plusone)
                        .setColor(Color.parseColor("#EF233C"))
                        .setContentTitle("+1 Push-Ups Nudge")
                        .setContentText(msg)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(msg))
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setAutoCancel(true)
                        .setContentIntent(openPi);
                    nm.notify(7300 + i, b.build());
                }
            } catch (Exception ignored) {
                // Silent fail when offline or battery restricted
            } finally {
                if (conn != null) conn.disconnect();
                result.finish();
            }
        });
    }

    private void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Daily Push-Up Reminders", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Scheduled reminders and friend nudges");
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }
}
