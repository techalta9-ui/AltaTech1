package ge.altatech.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** ტელეფონის ჩართვისას კიოსკის ავტომატური გაშვება. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!Prefs.enabled(context)) return   // PIN-ით გათიშულია
        Schedule.scheduleAlarms(context)
        if (Schedule.isNight(context)) return  // 22:00–10:00 — რეკლამა 10:00-ზე ჩაირთვება
        val i = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        try { context.startActivity(i) } catch (_: Exception) { /* Android 10+: გაშვებას Accessibility სერვისი უზრუნველყოფს */ }
    }
}
