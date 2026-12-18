package ge.altatech.kiosk

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** ტელეფონის ჩართვისას კიოსკის ავტომატური გაშვება. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val i = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        try { context.startActivity(i) } catch (_: Exception) { /* Android 10+: მუშაობს, თუ აპი Home-ად ან Device Owner-ადაა */ }
    }
}
