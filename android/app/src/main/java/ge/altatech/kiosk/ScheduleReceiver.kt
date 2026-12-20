package ge.altatech.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager

/** 22:00 — დაძინება, 10:00 — გაღვიძება და რეკლამის გაშვება (თბილისის დროით). */
class ScheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!Prefs.enabled(context)) return
        Schedule.scheduleAlarms(context)
        MainActivity.current?.applySchedule()
        if (!Schedule.isNight(context)) wakeAndPlay(context)
    }

    internal fun wakeAndPlay(context: Context) {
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
