package ge.altatech.kiosk

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * აპის განახლება GitHub Release "app-latest"-იდან (prerelease — ვიდეოს Latest Release-ს არ ეხება).
 * android-version.json: { "versionCode": 12, "versionName": "1.0.12", "apk": "smartclickhub.apk" }
 */
object AppUpdate {
    private const val BASE = "https://github.com/techalta9-ui/AltaTech1/releases/download/app-latest"

    data class Info(val versionCode: Int, val versionName: String, val apkUrl: String, val digest: String)

    private fun open(url: String): HttpURLConnection {
        var cur = URL(url)
        repeat(6) {
            val c = (cur.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000; readTimeout = 30_000
                instanceFollowRedirects = false; useCaches = false
            }
            if (c.responseCode in 300..399) {
                cur = URL(cur, c.getHeaderField("Location")); c.disconnect(); require(cur.protocol == "https")
            } else return c
        }
        throw IllegalStateException("too many redirects")
    }

    /** null — განახლება არ არის, ან ინტერნეტი არ არის. */
    suspend fun check(): Info? = withContext(Dispatchers.IO) {
        try {
            val c = open("$BASE/android-version.json?t=${System.currentTimeMillis()}")
            try {
                if (c.responseCode != 200) return@withContext null
                val j = JSONObject(c.inputStream.bufferedReader().readText())
                val code = j.optInt("versionCode", 0)
                if (code <= BuildConfig.VERSION_CODE) return@withContext null
                val digest = j.optString("sha256")
                if (!Regex("[a-f0-9]{64}").matches(digest)) return@withContext null
                val apk = if (BuildConfig.BUILD_TYPE == "lite") "smartclickhub-Lite.apk" else "smartclickhub.apk"
                Info(code, j.optString("versionName", code.toString()), "$BASE/$apk", digest)
            } finally { c.disconnect() }
        } catch (_: Exception) { null }
    }

    /** APK-ის ჩამოტვირთვა (პროგრესით 0..1). */
    suspend fun download(context: Context, info: Info, onProgress: (Float) -> Unit): File = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }

        val target = File(dir, "smartclickhub-${info.versionCode}.apk")
        fun verified(): Boolean {
            if (!target.isFile) return false
            val hash = java.security.MessageDigest.getInstance("SHA-256")
            target.inputStream().use { stream ->
                val buf = ByteArray(65536)
                while (true) {
                    val n = stream.read(buf)
                    if (n < 0) break
                    hash.update(buf, 0, n)
                }
            }
            return hash.digest().joinToString("") { "%02x".format(it) } == info.digest
        }
        if (verified()) return@withContext target
        dir.listFiles()?.forEach { it.delete() }
        val c = open(info.apkUrl)
        try {
            if (c.responseCode != 200) throw IllegalStateException("HTTP ${c.responseCode}")
            val total = c.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            var done = 0L
            var lastPct = -1
            c.inputStream.use { input ->
                target.outputStream().use { out ->
                    val buf = ByteArray(128 * 1024)
                    while (true) {
                        val n = input.read(buf); if (n < 0) break
                        out.write(buf, 0, n); done += n
                        val pct = if (total > 0) (done * 100 / total).toInt() else -1
                        if (pct != lastPct) { lastPct = pct; withContext(Dispatchers.Main) { onProgress(pct / 100f) } }
                    }
                }
            }
            if (total > 0 && target.length() != total) throw IllegalStateException("incomplete download")
        } finally { c.disconnect() }
        if (!verified()) { target.delete(); error("APK checksum mismatch") }
        target
    }

    /** Android 8+: „უცნობი წყაროებიდან ინსტალაციის“ ნებართვა smartclickhub-ისთვის. */
    fun canInstall(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    fun openInstallPermission(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    /** სტანდარტული ინსტალაციის ფანჯარა. დასრულების შემდეგ MY_PACKAGE_REPLACED → აპი თავად იხსნება. */
    fun install(context: Context, apk: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", apk)
        @Suppress("DEPRECATION")
        val i = Intent(Intent.ACTION_INSTALL_PACKAGE).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true)
        }
        context.startActivity(i)
    }
}
