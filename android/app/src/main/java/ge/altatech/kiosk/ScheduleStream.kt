package ge.altatech.kiosk

import android.content.Context
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

object ScheduleStream {
    private val started = AtomicBoolean()
    private val clock = Regex("([01][0-9]|2[0-3]):[0-5][0-9]")
    private fun minutes(value: String) = value.take(2).toInt() * 60 + value.takeLast(2).toInt()

    fun start(context: Context) {
        if (!started.compareAndSet(false, true)) return
        val c = context.applicationContext
        Thread {
            val url = URL("${Heartbeat.FIREBASE_URL}/schedules/${Heartbeat.deviceId(c)}.json")
            while (true) {
                try {
                    val conn = url.openConnection() as HttpURLConnection
                    try {
                        conn.connectTimeout = 10000
                        conn.readTimeout = 90000
                        conn.setRequestProperty("Accept", "text/event-stream")
                        conn.inputStream.bufferedReader().useLines { lines ->
                            lines.filter { it.startsWith("data:") }.forEach { line ->
                                val raw = line.substringAfter(':').trim()
                                if (raw.startsWith("{")) receive(c, JSONObject(raw))
                            }
                        }
                    } finally { conn.disconnect() }
                } catch (e: Exception) { android.util.Log.w("AltaSchedule", e.toString()) }
                Thread.sleep(30000)
            }
        }.start()
    }

    private fun receive(c: Context, msg: JSONObject) {
        if (!Prefs.enabled(c) || msg.optString("path") != "/" || !msg.has("data")) return
        val data = msg.optJSONObject("data")
        if (data == null && !msg.isNull("data")) return
        val wake = data?.optString("wake") ?: "10:00"
        val sleep = data?.optString("sleep") ?: "22:00"
        if (!clock.matches(wake) || !clock.matches(sleep) || wake == sleep) return
        Handler(Looper.getMainLooper()).post {
            if (!Prefs.enabled(c)) return@post
            val wasNight = Schedule.isNight(c)
            c.getSharedPreferences("kiosk", Context.MODE_PRIVATE).edit()
                .putInt("wake", minutes(wake)).putInt("sleep", minutes(sleep)).apply()
            Schedule.scheduleAlarms(c)
            MainActivity.current?.applySchedule()
            if (wasNight && !Schedule.isNight(c)) ScheduleReceiver().wakeAndPlay(c)
        }
    }
}
