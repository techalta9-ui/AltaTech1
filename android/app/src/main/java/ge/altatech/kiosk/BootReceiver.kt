package ge.altatech.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** ტელეფონის ჩართვისას კიოსკის ავტომატური გაშვება. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!Prefs.enabled(context)) return   // PIN-ით გათიშულია
        if (intent.action == Intent.ACTION_TIME_CHANGED) {
            context.getSharedPreferences("kiosk", 0).edit().remove("clockOffset").apply()
        }
        ScheduleStream.start(context)
        Schedule.scheduleAlarms(context)
        MainActivity.current?.applySchedule()
        if (intent.action == Intent.ACTION_TIME_CHANGED || intent.action == "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED") return
        if (Schedule.isNight(context)) return  // 22:00–10:00 — რეკლამა 10:00-ზე ჩაირთვება
        val i = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        try { context.startActivity(i) } catch (_: Exception) { /* Android 10+: გაშვებას Accessibility სერვისი უზრუნველყოფს */ }
    }
}
