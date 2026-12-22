package com.atmraven.dailypushups.plugins.apkinstaller;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    private volatile boolean cancelRequested = false;

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        Context context = getContext();
        boolean canInstall = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canInstall = context.getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("value", canInstall);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested = true;
        call.resolve();
    }

    @PluginMethod
    public void checkManifest(PluginCall call) {
        String manifestUrl = call.getString("url");
        if (manifestUrl == null || manifestUrl.trim().isEmpty()) {
            call.reject("Missing required argument 'url'");
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openWithRedirects(manifestUrl, 15000, 15000);
                int code = conn.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    call.reject("Manifest request failed with HTTP " + code);
                    return;
                }
                InputStream in = conn.getInputStream();
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                in.close();
                JSObject ret = new JSObject();
                ret.put("json", bos.toString(StandardCharsets.UTF_8.name()));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to fetch manifest: " + e.getMessage(), e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url");
        String expectedSha256 = call.getString("sha256");
        if (downloadUrl == null || downloadUrl.trim().isEmpty()) {
            call.reject("Missing required argument 'url'");
            return;
        }

        cancelRequested = false;

        new Thread(() -> {
            HttpURLConnection conn = null;
            File outputFile = new File(getContext().getCacheDir(), "app-update.apk");
            try {
                if (outputFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outputFile.delete();
                }

                conn = openWithRedirects(downloadUrl, 15000, 60000);
                int code = conn.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    call.reject("Server returned HTTP " + code);
                    return;
                }

                long totalLength = conn.getContentLengthLong();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                InputStream input = conn.getInputStream();
                FileOutputStream output = new FileOutputStream(outputFile);
                byte[] buffer = new byte[16384];
                long loaded = 0;
                int count;
                long lastEmit = 0;

                while ((count = input.read(buffer)) != -1) {
                    if (cancelRequested) {
                        output.close();
                        input.close();
                        //noinspection ResultOfMethodCallIgnored
                        outputFile.delete();
                        call.reject("Download cancelled");
                        return;
                    }
                    output.write(buffer, 0, count);
                    digest.update(buffer, 0, count);
                    loaded += count;

                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 120 || (totalLength > 0 && loaded == totalLength)) {
                        lastEmit = now;
                        int percent = totalLength > 0 ? (int) Math.min(100, (loaded * 100L) / totalLength) : 0;
                        JSObject progress = new JSObject();
                        progress.put("percent", percent);
                        progress.put("loaded", loaded);
                        progress.put("total", totalLength);
                        notifyListeners("downloadProgress", progress);
                    }
                }

                output.flush();
                output.close();
                input.close();

                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    String actualSha256 = toHex(digest.digest());
                    if (!actualSha256.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        outputFile.delete();
                        call.reject("SHA-256 mismatch. Expected " + expectedSha256 + ", got " + actualSha256);
                        return;
                    }
                }

                launchInstaller(outputFile, call);
            } catch (Exception e) {
                if (outputFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outputFile.delete();
                }
                call.reject("Update download failed: " + e.getMessage(), e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath");
        if (filePath == null || filePath.trim().isEmpty()) {
            call.reject("Missing required argument 'filePath'");
            return;
        }
        String cleanPath = filePath.startsWith("file://") ? filePath.substring(7) : filePath;
        File apkFile = new File(cleanPath);
        if (!apkFile.exists()) {
            call.reject("Target APK file does not exist at path: " + cleanPath);
            return;
        }
        launchInstaller(apkFile, call);
    }

    @PluginMethod
    public void cleanupCachedApk(PluginCall call) {
        File f = new File(getContext().getCacheDir(), "app-update.apk");
        if (f.exists()) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
        call.resolve();
    }

    private void launchInstaller(File apkFile, PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                Context context = getContext();
                String authority = context.getPackageName() + ".fileprovider";
                Uri contentUri = FileProvider.getUriForFile(context, authority, apkFile);

                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);

                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to launch package installer: " + e.getMessage(), e);
            }
        });
    }

    private HttpURLConnection openWithRedirects(String urlStr, int connectTimeout, int readTimeout) throws Exception {
        String current = urlStr;
        for (int i = 0; i < 6; i++) {
            URL url = new URL(current);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new SecurityException("Only HTTPS update URLs are permitted");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "*/*");
            conn.setRequestProperty("User-Agent", "DailyPushups-Android-Updater/1.0");
            conn.setConnectTimeout(connectTimeout);
            conn.setReadTimeout(readTimeout);
            conn.connect();
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == 303
                    || code == 307
                    || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new Exception("Redirect without Location header");
                }
                current = new URL(url, loc).toString();
                continue;
            }
            return conn;
        }
        throw new Exception("Too many redirects");
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }
}
