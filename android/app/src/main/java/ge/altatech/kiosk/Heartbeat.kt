package ge.altatech.kiosk

import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.util.concurrent.Executors

/**
 * მოწყობილობის სტატუსი Firebase Realtime Database-ში (REST PUT).
 * ინტერნეტის არქონისას ჩუმად გამოტოვება — ფლეერზე გავლენის გარეშე.
 */
object Heartbeat {
    const val FIREBASE_URL = "https://altakiosk-8c685-default-rtdb.europe-west1.firebasedatabase.app"
    const val INTERVAL_MS = 90_000L

    private val executor = Executors.newSingleThreadExecutor()

    @SuppressLint("HardwareIds")
    fun deviceId(c: Context): String =
        "android-" + (Settings.Secure.getString(c.contentResolver, Settings.Secure.ANDROID_ID) ?: "unknown")

    private fun deviceName(c: Context): String {
        val custom = try {
            Settings.Global.getString(c.contentResolver, "device_name")
        } catch (_: Exception) { null }
        val model = "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}"
        return if (!custom.isNullOrBlank() && custom != Build.MODEL) "$custom ($model)" else model
    }

    private fun videoName(c: Context): String? {
        val url = c.getSharedPreferences("kiosk", Context.MODE_PRIVATE).getString("videoUrl", null) ?: return null
        return try { URLDecoder.decode(url.substringAfterLast('/').substringBefore('?'), "UTF-8") } catch (_: Exception) { null }
    }

    fun send(context: Context) {
        val c = context.applicationContext
        val playing = MainActivity.visible && MainActivity.videoPlaying && !Schedule.isNight(c)
        executor.execute {
            try {
                val id = deviceId(c)
                val body = JSONObject()
                    .put("id", id)
                    .put("name", deviceName(c))
                    .put("platform", if (c.packageManager.hasSystemFeature("android.software.leanback") ||
                        (c.resources.configuration.uiMode and 15) == 4) "Android TV Box" else "Android")
                    .put("online", true)
                    .put("playing", playing)
                    .put("video", videoName(c) ?: JSONObject.NULL)
                    .put("appVersion", BuildConfig.VERSION_NAME)
                    .put("kioskEnabled", Prefs.enabled(c))
                    .put("lastSeen", JSONObject().put(".sv", "timestamp"))
                val conn = (URL("$FIREBASE_URL/devices/$id.json").openConnection() as HttpURLConnection).apply {
                    requestMethod = "PUT"; doOutput = true
                    connectTimeout = 15_000; readTimeout = 15_000
                    setRequestProperty("Content-Type", "application/json")
                }
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) { /* ჩუმად */ }
        }
    }
}
