package ge.altatech.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager

/** 22:00 — დაძინება, 10:00 — გაღვიძება და რეკლამის გაშვება (თბილისის დროით). */
class ScheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        Thread {
            try {
                Schedule.syncTime(context)
                when (intent.action) {
                    Schedule.ACTION_WAKE -> if (Prefs.enabled(context) && !Schedule.isNight(context)) wakeAndPlay(context)
                    Schedule.ACTION_SLEEP -> MainActivity.current?.let { a -> a.runOnUiThread { a.applySchedule() } }
                }
                Schedule.scheduleAlarms(context)   // მომდევნო დღისთვის
            } finally {
                pending.finish()
            }
        }.start()
    }

    private fun wakeAndPlay(context: Context) {
        // ეკრანის გაღვიძება
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        @Suppress("DEPRECATION")
        val wl = pm.newWakeLock(
            PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP or PowerManager.ON_AFTER_RELEASE,
            "AltaKiosk:wake"
        )
        wl.acquire(15_000)
        try {
            context.startActivity(
                Intent(context, MainActivity::class.java).addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
            )
        } catch (_: Exception) {}
    }
}
