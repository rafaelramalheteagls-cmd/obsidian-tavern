package dev.obsidiantavern.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Keeps the app running while a provider reply streams, with an ongoing notification. */
public class GenerationService extends Service {
    private static final String CHANNEL = "generation";

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        boolean portuguese = getResources().getConfiguration().getLocales().get(0).getLanguage().equals("pt");
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, portuguese ? "Geração" : "Generation", NotificationManager.IMPORTANCE_LOW));
        Notification notification = new Notification.Builder(this, CHANNEL)
            .setContentTitle("Obsidian Tavern")
            .setContentText(portuguese ? "Gerando resposta…" : "Generating reply…")
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(1, notification);
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
