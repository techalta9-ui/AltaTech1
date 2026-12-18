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
        // მთავარი წყარო: GitHub API — ბოლო Release-ის video.mp4 (ან ნებისმიერი .mp4)
        const val RELEASES_API_URL = "https://api.github.com/repos/techalta9-ui/AltaTech1/releases/latest"
        // სარეზერვო: ბოლო Release-ის video.mp4 — ახალი ვიდეოსთვის საკმარისია მისი ატვირთვა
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

    private data class Found(val url: String, val key: String)

    /**
     * GitHub API: ბოლო Release-ის video.mp4 ან ყველაზე ბოლოს ატვირთული .mp4.
     * ETag-ით: 304 პასუხი 60/სთ ლიმიტში არ ითვლება. null — Release/ვიდეო არ არის; exception — API მიუწვდომელია.
     */
    private fun latestFromApi(): Found? {
        val c = (URL(RELEASES_API_URL).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000; readTimeout = 30_000; useCaches = false
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "AltaKiosk")
            val etag = prefs.getString("apiEtag", null)
            if (etag != null && prefs.getString("apiUrl", null) != null) setRequestProperty("If-None-Match", etag)
        }
        var url: String
        var id: String
        try {
            when (c.responseCode) {
                304 -> {
                    url = prefs.getString("apiUrl", null) ?: return null
                    id = prefs.getString("apiId", null) ?: return null
                }
                404 -> return null
                200 -> {
                    val assets = JSONObject(c.inputStream.bufferedReader().readText()).optJSONArray("assets")
                        ?: return null
                    val mp4 = (0 until assets.length()).map { assets.getJSONObject(it) }
                        .filter { it.optString("name").lowercase().endsWith(".mp4") }
                    val a = mp4.firstOrNull { it.optString("name").equals("video.mp4", ignoreCase = true) }
                        ?: mp4.maxByOrNull { it.optString("updated_at") }
                        ?: run { prefs.edit().remove("apiEtag").remove("apiUrl").remove("apiId").apply(); return null }
                    url = a.getString("browser_download_url")
                    id = "${a.getLong("id")}:${a.optString("updated_at")}"
                    prefs.edit().putString("apiEtag", c.getHeaderField("ETag")).putString("apiUrl", url)
                        .putString("apiId", id).apply()
                }
                else -> throw IllegalStateException("GitHub API HTTP ${c.responseCode}")
            }
        } finally { c.disconnect() }

        // ფაილის უნიკალური გასაღები — ერთხელ ვადგენთ თითოეულ ასეტზე
        if (prefs.getString("apiKeyFor", null) != id) {
            val key = resolveAssetKey(url) ?: "api:$id"
            prefs.edit().putString("apiKeyFor", id).putString("apiKey", key).apply()
        }
        return Found(url, prefs.getString("apiKey", null)!!)
    }

    /**
     * რიგი: version.json-ის videoUrl → GitHub API → (API მიუწვდომელია და ვიდეო არ გვაქვს)
     * releases/latest/download/video.mp4 → v1 ვიდეო
     */
    suspend fun checkOnce(): Result = withContext(Dispatchers.IO) {
        val local = readState()
        val remote = try { fetchRemote() } catch (_: Exception) { Remote(null, null) }

        var found: Found? = remote.videoUrl?.let { u -> resolveAssetKey(u)?.let { Found(u, it) } }
        if (found == null) {
            try {
                found = latestFromApi()
            } catch (e: Exception) {
                if (local != null) return@withContext Result(local, remote, false) // ლიმიტი — ამ ციკლს ვტოვებთ
            }
        }
        if (found == null) {
            for (u in listOf(LATEST_VIDEO_URL, DEFAULT_VIDEO_URL)) {
                val k = resolveAssetKey(u)
                if (k != null) { found = Found(u, k); break }
            }
        }
        val f = found ?: throw IllegalStateException("video not found on GitHub")
        if (local != null && local.version == f.key) return@withContext Result(local, remote, false)
        val file = download(f.url, f.key)
        val state = State(f.key, f.url, file)
        saveState(state)
        dir.listFiles()?.forEach { if (it.name.startsWith("video-") && it != file) it.delete() }
        Result(state, remote, true)
    }
}
