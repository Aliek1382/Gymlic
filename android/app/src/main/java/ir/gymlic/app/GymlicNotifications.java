package ir.gymlic.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import java.util.UUID;

final class GymlicNotifications {
    private static final String CHANNEL = "gymlic_updates";
    private static final long SYNC_INTERVAL = 24 * 60 * 60 * 1000L;

    private GymlicNotifications() {}

    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("gymlic_android_push", Context.MODE_PRIVATE);
    }

    static boolean configured(Context context) {
        int id = context.getResources().getIdentifier("google_app_id", "string", context.getPackageName());
        return id != 0 && !context.getString(id).isEmpty();
    }

    static boolean allowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static synchronized String deviceId(Context context) {
        SharedPreferences prefs = settings(context);
        String id = prefs.getString("deviceId", null);
        if (id == null) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString("deviceId", id).commit();
        }
        return id;
    }

    static synchronized String bindingId(Context context) {
        SharedPreferences prefs = settings(context);
        String id = prefs.getString("bindingId", null);
        if (id == null) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString("bindingId", id).commit();
        }
        return id;
    }

    static boolean enabled(Context context) {
        return settings(context).getBoolean("enabled", false);
    }

    static boolean needsSync(Context context) {
        return enabled(context) && System.currentTimeMillis() - settings(context).getLong("lastSync", 0) >= SYNC_INTERVAL;
    }

    static synchronized boolean activate(Context context, String binding) {
        SharedPreferences prefs = settings(context);
        return binding != null && binding.equals(prefs.getString("bindingId", null)) && prefs.edit()
            .putBoolean("enabled", true).putLong("lastSync", System.currentTimeMillis()).commit();
    }

    static synchronized void tokenChanged(Context context) {
        settings(context).edit().remove("lastSync").apply();
    }

    static synchronized void clear(Context context) {
        settings(context).edit().remove("bindingId").remove("enabled").remove("lastSync").commit();
        context.getSystemService(NotificationManager.class).cancelAll();
    }

    static synchronized void showRemote(Context context, String binding, String path, boolean test, int id) {
        if (!enabled(context) || binding == null || !binding.equals(settings(context).getString("bindingId", null))) return;
        show(context, path, test ? "اعلان آزمایشی از سرور رسید." : "برای دیدن اعلان تازه، جیم‌لیک را باز کنید.", id);
    }

    @SuppressWarnings("deprecation")
    static boolean show(Context context, String path, String message, int id) {
        if (!allowed(context)) return false;
        if (path == null || !path.matches("/[A-Za-z0-9_][A-Za-z0-9_/?=&.%+\\-]{0,1023}")) path = "/notifications";
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://gymlic-panel.ir" + path), context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent target = PendingIntent.getActivity(context, id, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "اعلان‌های جیم‌لیک", NotificationManager.IMPORTANCE_DEFAULT));
            builder = new Notification.Builder(context, CHANNEL);
        } else {
            builder = new Notification.Builder(context).setPriority(Notification.PRIORITY_DEFAULT);
        }
        manager.notify(id, builder.setSmallIcon(R.drawable.ic_gymlic_notification)
            .setContentTitle("جیم‌لیک").setContentText(message).setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(target).build());
        return true;
    }
}
