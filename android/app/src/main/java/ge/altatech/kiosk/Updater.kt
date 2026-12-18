package ge.altatech.kiosk

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** ქლაუდიდან version.json-ის წაკითხვა და ვიდეოს ლოკალურ ქეშში ჩამოტვირთვა. */
class Updater(private val context: Context) {

    companion object {
        const val VERSION_URL = "https://raw.githubusercontent.com/techalta9-ui/AltaTech1/main/version.json"
        // მთავარი წყარო: ბოლო Release-ის video.mp4 — ახალი ვიდეოსთვის საკმარისია მისი ატვირთვა
        const val LATEST_VIDEO_URL = "https://github.com/techalta9-ui/AltaTech1/releases/latest/download/video.mp4"
        // სარეზერვო, თუ video.mp4 ჯერ არ არის
        const val DEFAULT_VIDEO_URL = "https://github.com/techalta9-ui/AltaTech1/releases/download/v1/Alta.iPhone.Giveaway.mp4"
        const val DEFAULT_INTERVAL_MIN = 10L
    }

    data class Remote(val videoUrl: String?, val intervalMin: Long?)
    data class State(val version: String, val videoUrl: String, val file: File)
    data class Result(val state: State, val remote: Remote, val changed: Boolean)

    private val dir = File(context.filesDir, "media").apply { mkdirs() }
    private val prefs = context.getSharedPreferences("kiosk", Context.MODE_PRIVATE)

    fun readState(): State? {
        val path = prefs.getString("file", null) ?: return null
        val f = File(path)
        if (!f.exists() || f.length() == 0L) return null
        return State(prefs.getString("version", "")!!, prefs.getString("videoUrl", "")!!, f)
    }

    private fun saveState(s: State) {
        prefs.edit().putString("file", s.file.absolutePath).putString("version", s.version)
            .putString("videoUrl", s.videoUrl).apply()
    }

    private fun open(url: String): HttpURLConnection {
        var current = URL(url)
        repeat(6) {
            val c = (current.openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = false
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
            }
            val code = c.responseCode
            if (code in 300..399) {
                val loc = c.getHeaderField("Location") ?: throw IllegalStateException("redirect without Location")
                current = URL(current, loc)
                c.disconnect()
            } else return c
        }
        throw IllegalStateException("too many redirects")
    }

    private fun fetchRemote(): Remote {
        val c = open("$VERSION_URL?t=${System.currentTimeMillis()}")
        try {
            if (c.responseCode == 404) return Remote(null, null) // version.json არასავალდებულოა
            if (c.responseCode != 200) throw IllegalStateException("version.json HTTP ${c.responseCode}")
            val j = JSONObject(c.inputStream.bufferedReader().readText())
            val url = listOf("videoUrl", "video_url", "video", "url")
                .firstNotNullOfOrNull { j.optString(it).takeIf { s -> s.isNotBlank() } }
            val interval = j.optLong("checkIntervalMinutes", 0L).takeIf { it > 0 }
            return Remote(url, interval)
        } finally { c.disconnect() }
    }

    /**
     * ფაილის "ვინაობა" ჩამოტვირთვის გარეშე: GitHub-ის redirect-ებს მივყვებით საბოლოო საცავამდე.
     * ყოველ ატვირთულ ფაილს უნიკალური მისამართი აქვს → ახალი ატვირთვა = ახალი ვინაობა.
     * null — ფაილი არ არსებობს (404).
     */
    private fun resolveAssetKey(url: String): String? {
        var cur = URL(url)
        repeat(8) {
            val c = (cur.openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"; instanceFollowRedirects = false; useCaches = false
                connectTimeout = 15_000; readTimeout = 15_000
            }
            try {
                val code = c.responseCode
                if (code in 300..399) {
                    val next = URL(cur, c.getHeaderField("Location") ?: return null)
                    if (next.host != "github.com") return "${next.protocol}://${next.host}${next.path}"
                    cur = next
                    return@repeat
                }
                if (code == 404) return null
                if (code !in 200..299) throw IllegalStateException("HEAD HTTP $code")
                return listOf(cur.toString(), c.getHeaderField("ETag"), c.getHeaderField("Last-Modified"),
                    c.getHeaderField("Content-Length")).joinToString("|")
            } finally { c.disconnect() }
        }
        throw IllegalStateException("too many redirects")
    }

    private fun download(url: String, version: String): File {
        val safe = java.security.MessageDigest.getInstance("SHA-1").digest(version.toByteArray())
            .joinToString("") { "%02x".format(it) }.take(12)
        val target = File(dir, "video-$safe.mp4")
        val tmp = File(dir, "video-$safe.mp4.part")
        val c = open(url)
        try {
            if (c.responseCode != 200) throw IllegalStateException("video HTTP ${c.responseCode}")
            val expected = c.contentLengthLong
            c.inputStream.use { input -> tmp.outputStream().use { input.copyTo(it, 256 * 1024) } }
            if (tmp.length() == 0L || (expected > 0 && tmp.length() != expected)) {
                tmp.delete(); throw IllegalStateException("incomplete download")
            }
        } finally { c.disconnect() }
        if (target.exists()) target.delete()
        if (!tmp.renameTo(target)) throw IllegalStateException("rename failed")
        return target
    }

    suspend fun checkOnce(): Result = withContext(Dispatchers.IO) {
        val local = readState()
        val remote = fetchRemote()
        // რიგი: version.json-ის videoUrl → ბოლო Release-ის video.mp4 → თავდაპირველი ვიდეო
        var videoUrl: String? = null
        var key: String? = null
        for (u in listOfNotNull(remote.videoUrl, LATEST_VIDEO_URL, DEFAULT_VIDEO_URL)) {
            key = resolveAssetKey(u)
            if (key != null) { videoUrl = u; break }
        }
        if (key == null || videoUrl == null) throw IllegalStateException("video not found on GitHub")
        if (local != null && local.version == key) return@withContext Result(local, remote, false)
        val file = download(videoUrl, key)
        val state = State(key, videoUrl, file)
        saveState(state)
        dir.listFiles()?.forEach { if (it.name.startsWith("video-") && it != file) it.delete() }
        Result(state, remote, true)
    }
}
