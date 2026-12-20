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
        // TV networks can silently buffer an SSE stream. Read an independent snapshot too.
        Thread {
            val url = "${Heartbeat.FIREBASE_URL}/playRequests/${Heartbeat.deviceId(c)}.json"
            while (true) {
                try {
                    val conn = URL(url).openConnection() as HttpURLConnection
                    try {
                        conn.useCaches = false
                        conn.connectTimeout = 5000
                        conn.readTimeout = 5000
                        val raw = conn.inputStream.bufferedReader().use { it.readText().trim() }
                        val stamp = if (raw.startsWith("{")) -JSONObject(raw).optLong("stop",0L) else raw.toLongOrNull() ?: 0L
                        if (stamp != 0L) {
                            if (kotlin.math.abs(Schedule.nowUtc(c)-conn.date) > 15000 && conn.date > 0) Schedule.syncTime(c)
                            Handler(Looper.getMainLooper()).post { playNow(c, stamp) }
                        }
                    } finally { conn.disconnect() }
                } catch (_: Exception) {}
                Thread.sleep(15000)
            }
        }.start()
        watch(c, "schedules") { receive(c, it) }
        watch(c, "playRequests") { msg ->
            if (msg.optString("path") == "/") {
                val stamp = msg.optJSONObject("data")?.let { -it.optLong("stop", 0L) } ?: msg.optLong("data", 0L)
                Handler(Looper.getMainLooper()).post { playNow(c, stamp) }
            }
        }
    }

    private fun playNow(c: Context, stamp: Long) {
        if (!Prefs.enabled(c)) return
        val prefs = c.getSharedPreferences("kiosk", 0)
        val age = Schedule.nowUtc(c) - kotlin.math.abs(stamp)
        if (age !in -30000L until 86400000L || kotlin.math.abs(stamp) <= kotlin.math.abs(prefs.getLong("playRequest", 0L))) return
        prefs.edit().putLong("playRequest", stamp).apply()
        Schedule.scheduleAlarms(c)
        MainActivity.current?.applySchedule()
        Heartbeat.send(c)
        if (Schedule.overrideState(c) != false) return
        ScheduleReceiver().wakeAndPlay(c)
        MainActivity.current?.resumeAd()
    }

    private fun watch(c: Context, path: String, handle: (JSONObject) -> Unit) {
        Thread {
            val url = URL("${Heartbeat.FIREBASE_URL}/$path/${Heartbeat.deviceId(c)}.json")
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
                                if (raw.startsWith("{")) {
                                    val event = JSONObject(raw)
                                    if (event.optString("path") != "/") throw java.io.IOException("Reload full snapshot")
                                    handle(event)
                                }
                            }
                        }
                    } finally { conn.disconnect() }
                } catch (e: Exception) { android.util.Log.w("AltaSchedule", e.toString()) }
                Thread.sleep(5000)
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
