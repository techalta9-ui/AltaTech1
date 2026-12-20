package ge.altatech.kiosk

import android.app.*
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

class PlaybackService : Service() {
    override fun onBind(intent: Intent?) = null
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel("play", "smartclickhub", NotificationManager.IMPORTANCE_LOW))
        }
        val open = PendingIntent.getActivity(this, 1, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        startForeground(10, NotificationCompat.Builder(this, "play")
            .setSmallIcon(R.drawable.ic_launcher).setContentTitle("smartclickhub")
            .setContentText("რეკლამა მიმდინარეობს").setOngoing(true).setContentIntent(open).build())
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_NOT_STICKY
}
