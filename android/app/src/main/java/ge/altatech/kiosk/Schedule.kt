package ge.altatech.kiosk

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * სამუშაო გრაფიკი საქართველოს დროით (Asia/Tbilisi = UTC+4, საზაფხულო დროის გარეშე).
 * დრო მოწყობილობის საათიდან არ აიღება: სერვერის HTTP `Date` ჰედერით ვასწორებთ.
 *   22:00 — ვიდეო ჩერდება, ეკრანი ბნელდება და იძინებს
 *   10:00 — ეკრანი იღვიძებს და რეკლამა ეშვება
 */
object Schedule {
    private fun wake(c: Context) = c.getSharedPreferences("kiosk", 0).getInt("wake", 600)
    private fun sleep(c: Context) = c.getSharedPreferences("kiosk", 0).getInt("sleep", 1320)
    private const val TBILISI_OFFSET_MS = 4 * 3_600_000L
    private const val DAY_MS = 24 * 3_600_000L

    // ---------- სერვერის დრო ----------
    // ანკერი elapsedRealtime-ზე: მოწყობილობის საათის ცვლილება/არეულობა გავლენას არ ახდენს
    @Volatile private var anchorServerMs = 0L
    @Volatile private var anchorElapsed = 0L

    /** სერვერის დროის განახლება (ფონურ ნაკადზე). */
    fun syncTime(context: Context) {
        try {
            val c = (URL("https://github.com/").openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"; instanceFollowRedirects = false
                connectTimeout = 10_000; readTimeout = 10_000; useCaches = false
            }
            val t0 = SystemClock.elapsedRealtime()
            c.responseCode
            val t1 = SystemClock.elapsedRealtime()
            val date = c.getHeaderField("Date"); c.disconnect()
            val fmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US)
            val server = fmt.parse(date ?: return)?.time ?: return
            anchorServerMs = server + (t1 - t0) / 2
            anchorElapsed = t1
            // რესტარტის შემთხვევისთვის — სხვაობა მოწყობილობის საათთან
            context.getSharedPreferences("kiosk", Context.MODE_PRIVATE).edit()
                .putLong("clockOffset", anchorServerMs - System.currentTimeMillis()).apply()
        } catch (_: Exception) { /* ინტერნეტი არ არის — ბოლო ცნობილი სხვაობა */ }
    }

    /** ზუსტი UTC დრო (ms). */
    fun nowUtc(context: Context): Long {
        if (anchorElapsed > 0) return anchorServerMs + (SystemClock.elapsedRealtime() - anchorElapsed)
        val off = context.getSharedPreferences("kiosk", Context.MODE_PRIVATE).getLong("clockOffset", 0L)
        return System.currentTimeMillis() + off
    }

    /** ms შუაღამიდან, თბილისის დროით. */
    private fun tbilisiMsOfDay(context: Context): Long {
        val t = (nowUtc(context) + TBILISI_OFFSET_MS) % DAY_MS
        return if (t < 0) t + DAY_MS else t
    }

    const val PLAY_WINDOW = 900000L
    private fun remaining(c: Context): Long {
        val stamp = c.getSharedPreferences("kiosk", 0).getLong("playRequest", 0L)
        val age = nowUtc(c) - stamp
        return if (age in -30000L until PLAY_WINDOW) PLAY_WINDOW - age else 0L
    }

    fun isNight(context: Context): Boolean {
        if (remaining(context) > 0) return false
        val t = (tbilisiMsOfDay(context) / 60000).toInt()
        val w = wake(context)
        val s = sleep(context)
        return if (w < s) t !in w until s else t in s until w
    }

    private fun msUntil(context: Context, minute: Int): Long {
        val target = minute * 60000L
        var d = target - tbilisiMsOfDay(context)
        if (d <= 0) d += DAY_MS
        return d
    }

    // ---------- AlarmManager ----------
    const val ACTION_SLEEP = "ge.altatech.kiosk.SLEEP"
    const val ACTION_WAKE = "ge.altatech.kiosk.WAKE"

    private fun pi(context: Context, action: String, code: Int): PendingIntent =
        PendingIntent.getBroadcast(
            context, code,
            Intent(context, ScheduleReceiver::class.java).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        )

    /** ორივე მაღვიძარას დაყენება. ELAPSED_REALTIME — მოწყობილობის (შესაძლოა არეული) საათისგან დამოუკიდებლად. */
    fun scheduleAlarms(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val left = remaining(context)
        if (left > 0) set(am, left, pi(context, ACTION_SLEEP, 2202))
        set(am, msUntil(context, sleep(context)), pi(context, ACTION_SLEEP, 2201))
        set(am, msUntil(context, wake(context)), pi(context, ACTION_WAKE, 1001))
    }

    private fun set(am: AlarmManager, delayMs: Long, p: PendingIntent) {
        val at = SystemClock.elapsedRealtime() + delayMs
        try {
            val exactOk = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
            when {
                exactOk && Build.VERSION.SDK_INT >= 23 ->
                    am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, p)
                exactOk -> am.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, p)
                Build.VERSION.SDK_INT >= 23 ->
                    am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, p)
                else -> am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, p)
            }
        } catch (_: SecurityException) {
            am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, p)
        }
    }
}
