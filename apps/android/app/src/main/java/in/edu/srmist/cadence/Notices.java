package in.edu.srmist.cadence;

import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Asks the site for new notices and shows them, also while the app is closed. */
final class Notices {
    private static final String CHANNEL = "cadence_notices";
    private static final String WORK = "cadence_notices";
    static final String EXTRA_PATH = "path";

    private Notices() {}

    private static SharedPreferences saved(Context context) {
        return context.getSharedPreferences("notices", Context.MODE_PRIVATE);
    }

    static void start(Context context, String key) {
        if (!key.matches("[0-9a-f]{64}")) return;
        saved(context).edit().putString("key", key).apply();
        // 15 minutes is the shortest wait Android allows for work that survives closing the app and restarting the phone.
        PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(Check.class, 15, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, work);
    }

    static void stop(Context context) {
        saved(context).edit().remove("key").apply();
        WorkManager.getInstance(context).cancelUniqueWork(WORK);
        NotificationManagerCompat.from(context).cancelAll();
    }

    static boolean allowed(Context context) {
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    /** False means: try again later. One at a time, so a notice never shows twice. */
    static synchronized boolean check(Context context) {
        String key = saved(context).getString("key", null);
        // Notices are handed out once, so none are taken while the phone would hide them.
        if (key == null || !allowed(context)) return true;
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(BuildConfig.BASE_URL + "/api/v1/device/notices").openConnection();
            http.setRequestProperty("X-Device-Key", key);
            http.setConnectTimeout(15000);
            http.setReadTimeout(15000);
            if (http.getResponseCode() != 200) return false;
            JSONObject answer = new JSONObject(read(http.getInputStream()));
            // The account may have changed while the answer was on its way.
            if (!key.equals(saved(context).getString("key", null))) return true;
            if (!answer.getBoolean("known")) {
                stop(context);
                return true;
            }
            JSONArray items = answer.getJSONArray("items");
            for (int i = 0; i < items.length(); i++) show(context, items.getJSONObject(i));
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (http != null) http.disconnect();
        }
    }

    private static String read(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[4096];
        for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    @SuppressLint("MissingPermission")
    private static void show(Context context, JSONObject item) throws org.json.JSONException {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Bookings, exams and reminders", NotificationManager.IMPORTANCE_HIGH));
        int id = item.getString("id").hashCode();
        Intent open = new Intent(context, MainActivity.class)
            .putExtra(EXTRA_PATH, item.getString("path"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        String body = item.getString("body");
        NotificationManagerCompat.from(context).notify(id, new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notice)
            .setColor(0xFF47F55A)
            .setContentTitle(item.getString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .setAutoCancel(true)
            .build());
    }

    public static class Check extends Worker {
        public Check(@NonNull Context context, @NonNull WorkerParameters params) {
            super(context, params);
        }

        @NonNull
        @Override
        public Result doWork() {
            return check(getApplicationContext()) ? Result.success() : Result.retry();
        }
    }
}
