package ge.altatech.kiosk

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.text.InputType
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File

/**
 * Interactive Screensaver Mode:
 *  - სრულეკრანიანი რეკლამა (Immersive Sticky), loop, muted;
 *  - ეკრანზე შეხება → რეკლამა იმალება და კლიენტი ტელეფონს იყენებს;
 *  - KioskAccessibilityService 30 წამის უმოქმედობის შემდეგ რეკლამას აბრუნებს;
 *  - ზედა-მარცხენა კუთხეში 5 სწრაფი შეხება → PIN (1705) → კიოსკი ითიშება.
 */
@SuppressLint("UnsafeOptInUsageError")
class MainActivity : AppCompatActivity() {

    companion object {
        @Volatile var visible = false
            private set
        /** განახლების ინსტალაციის / ნებართვის ეკრანი ღიაა — რეკლამა ამ დრომდე არ ბრუნდება */
        @Volatile var pauseReturnUntil = 0L
        /** წინა პლანზე მყოფი Activity (22:00-ის მაღვიძარასთვის) */
        @Volatile var current: MainActivity? = null
            private set
    }

    private lateinit var nightView: View
    private var night = false

    private lateinit var playerView: PlayerView
    private lateinit var status: TextView
    private lateinit var setup: View
    private var player: ExoPlayer? = null
    private lateinit var updater: Updater
    private var currentFile: String? = null
    private var updateJob: Job? = null
    private var intervalMs = Updater.DEFAULT_INTERVAL_MIN * 60_000
    private var pinDialog: AlertDialog? = null

    // აპის განახლება
    private lateinit var updateBar: View
    private lateinit var updateText: TextView
    private var pendingUpdate: AppUpdate.Info? = null
    private var downloading = false
    private var touchToBar = false
    private var heartbeatJob: Job? = null

    private val secretTaps = ArrayDeque<Long>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // ავტომატური ამოტრიალება 4-ვე მიმართულებით (180°-იც), სისტემის Auto-rotate-ისგან დამოუკიდებლად
        requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_FULLSCREEN or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true); setTurnScreenOn(true)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        setContentView(R.layout.activity_main)
        playerView = findViewById(R.id.playerView)
        status = findViewById(R.id.status)
        setup = findViewById(R.id.setup)
        findViewById<Button>(R.id.setupButton).setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        nightView = findViewById(R.id.nightView)
        updateBar = findViewById(R.id.updateBar)
        updateText = findViewById(R.id.updateText)
        findViewById<Button>(R.id.updateButton).setOnClickListener { onUpdateClicked() }
        playerView.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM // შავი ჩარჩოების გარეშე
        playerView.useController = false
        playerView.keepScreenOn = true

        updater = Updater(this)
        handleLaunch(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLaunch(intent)
    }

    /** აპის ხატულით ხელით გახსნა = კიოსკის ხელახლა ჩართვა (PIN-ით გათიშვის შემდეგ) */
    private fun handleLaunch(i: Intent?) {
        if (i?.action == Intent.ACTION_MAIN && i.hasCategory(Intent.CATEGORY_LAUNCHER)) Prefs.setEnabled(this, true)
    }

    override fun onStart() {
        super.onStart()
        initPlayer()
        updater.readState()?.let { play(it.file.absolutePath) } // მომენტალური გაშვება ქეშიდან
        startUpdateLoop()
        Schedule.scheduleAlarms(this)
    }

    override fun onResume() {
        super.onResume()
        visible = true
        current = this
        KioskAccessibilityService.instance?.stopTimer()
        hideSystemUi()
        // სერვისი ჩართული არ არის → ვაჩვენებთ ჩართვის ინსტრუქციას
        setup.visibility = if (KioskAccessibilityService.isEnabled(this)) View.GONE else View.VISIBLE
        player?.play()
        applySchedule()
        Heartbeat.send(this)
        startHeartbeatLoop()
    }

    override fun onPause() {
        super.onPause()
        visible = false
        current = null
        KioskAccessibilityService.instance?.onUserActivity() // 30 წამის ათვლა იწყება
        heartbeatJob?.cancel()
        Heartbeat.send(this)
    }

    /** სერვისი ჩართული არ არის → სტატუსს Activity გზავნის (ჩართულისას — სერვისი). */
    private fun startHeartbeatLoop() {
        heartbeatJob?.cancel()
        heartbeatJob = lifecycleScope.launch {
            var ticks = 0
            while (true) {
                delay(30_000)
                applySchedule()                         // 22:00 / 10:00 — სარეზერვო შემოწმება
                if (++ticks % 3 == 0 && KioskAccessibilityService.instance == null) Heartbeat.send(this@MainActivity)
            }
        }
    }

    // ---------- სამუშაო გრაფიკი (თბილისის დროით) ----------
    /** 22:00–10:00: ვიდეო ჩერდება, ეკრანი შავია და სიკაშკაშე 0 — სისტემა ეკრანს თავისით აძინებს. */
    fun applySchedule() {
        val n = Schedule.isNight(this) && Prefs.enabled(this)
        if (n == night && n == (nightView.visibility == View.VISIBLE)) return
        night = n
        val lp = window.attributes
        if (n) {
            nightView.visibility = View.VISIBLE
            player?.pause()
            lp.screenBrightness = 0f
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            playerView.keepScreenOn = false
        } else {
            nightView.visibility = View.GONE
            lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            playerView.keepScreenOn = true
            player?.play()
        }
        window.attributes = lp
    }

    override fun onStop() {
        super.onStop()
        updateJob?.cancel()
        player?.release()
        player = null
        currentFile = null
    }

    // ---------- ფლეერი ----------
    private fun initPlayer() {
        if (player != null) return
        player = ExoPlayer.Builder(this).build().apply {
            volume = 0f                                  // ყოველთვის Muted
            repeatMode = Player.REPEAT_MODE_ALL          // Loop
            videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING
            playWhenReady = true
            addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) {
                    Log.e("AltaKiosk", "player error", error)
                    status.visibility = View.VISIBLE
                    playerView.postDelayed({ currentFile?.let { f -> currentFile = null; play(f) } }, 3000)
                }
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (isPlaying) status.visibility = View.GONE
                }
                override fun onVolumeChanged(volume: Float) { if (volume != 0f) player?.volume = 0f }
            })
        }
        playerView.player = player
    }

    private fun play(path: String) {
        if (path == currentFile) return
        currentFile = path
        player?.apply {
            setMediaItem(MediaItem.fromUri(Uri.fromFile(File(path))))
            prepare()
            play()
        }
    }

    private fun startUpdateLoop() {
        updateJob?.cancel()
        updateJob = lifecycleScope.launch {
            while (true) {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { Schedule.syncTime(this@MainActivity) }
                applySchedule()
                val wait = try {
                    val r = updater.checkOnce()
                    if (r.changed || currentFile == null) play(r.state.file.absolutePath)
                    r.remote.intervalMin?.let { intervalMs = it * 60_000 }
                    checkAppUpdate()
                    intervalMs
                } catch (e: Exception) {
                    Log.w("AltaKiosk", "update failed: ${e.message}")
                    checkAppUpdate()
                    if (currentFile == null) 30_000L else intervalMs
                }
                delay(wait)
            }
        }
    }

    // ---------- Immersive Sticky ----------
    private fun hideSystemUi() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }

    // ---------- შეხება ----------
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        // ჩართვის ინსტრუქცია ჩანს → ღილაკი ჩვეულებრივ უნდა მუშაობდეს
        if (setup.visibility == View.VISIBLE) return super.dispatchTouchEvent(ev)
        // განახლების ზოლზე შეხება — ღილაკი ჩვეულებრივ მუშაობს, რეკლამა არ იკეცება
        if (ev.actionMasked == MotionEvent.ACTION_DOWN) touchToBar = updateBar.visibility == View.VISIBLE && isInside(updateBar, ev)
        if (touchToBar) {
            val r = super.dispatchTouchEvent(ev)
            if (ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL) touchToBar = false
            return r
        }
        if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
            val corner = 90 * resources.displayMetrics.density
            if (ev.x < corner && ev.y < corner) {
                // საიდუმლო კუთხე: 5 სწრაფი შეხება 3 წამში
                val now = SystemClock.elapsedRealtime()
                secretTaps.addLast(now)
                while (secretTaps.isNotEmpty() && now - secretTaps.first() > 3000) secretTaps.removeFirst()
                if (secretTaps.size >= 5) { secretTaps.clear(); showPinDialog() }
            } else {
                secretTaps.clear()
                hideAd()
            }
        }
        return true
    }

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean = true

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.keyCode == KeyEvent.KEYCODE_Q &&
            event.isCtrlPressed && event.isShiftPressed && event.isAltPressed) {
            showPinDialog(); return true
        }
        // Back / Home-ის მსგავსი ღილაკები — რეკლამის დამალვა (კლიენტს ტელეფონი სჭირდება)
        if (event.action == KeyEvent.ACTION_UP && event.keyCode == KeyEvent.KEYCODE_BACK) { hideAd(); return true }
        return super.dispatchKeyEvent(event)
    }

    /** რეკლამის ჩაკეცვა: ტელეფონი კლიენტს რჩება, 30 წამის უმოქმედობის შემდეგ რეკლამა ბრუნდება. */
    private fun hideAd() {
        if (!KioskAccessibilityService.isEnabled(this)) return
        moveTaskToBack(true)
    }

    // ---------- აპის განახლება ----------
    private fun isInside(v: View, ev: MotionEvent): Boolean {
        val loc = IntArray(2); v.getLocationOnScreen(loc)
        return ev.rawX >= loc[0] && ev.rawX <= loc[0] + v.width && ev.rawY >= loc[1] && ev.rawY <= loc[1] + v.height
    }

    private suspend fun checkAppUpdate() {
        if (downloading) return
        val info = AppUpdate.check() ?: return
        pendingUpdate = info
        updateText.text = "ხელმისაწვდომია განახლება (v${info.versionName})"
        updateBar.visibility = View.VISIBLE
    }

    private fun onUpdateClicked() {
        val info = pendingUpdate ?: return
        if (downloading) return
        if (!AppUpdate.canInstall(this)) {
            updateText.text = "ჩართეთ „ინსტალაციის ნებართვა“ და ისევ დააჭირეთ"
            pauseReturnUntil = SystemClock.elapsedRealtime() + 3 * 60_000
            AppUpdate.openInstallPermission(this)
            return
        }
        downloading = true
        updateText.text = "იტვირთება…"
        lifecycleScope.launch {
            try {
                val apk = AppUpdate.download(this@MainActivity, info) { p ->
                    updateText.text = "იტვირთება… ${(p * 100).toInt()}%"
                }
                updateText.text = "ხელმისაწვდომია განახლება (v${info.versionName})"
                pauseReturnUntil = SystemClock.elapsedRealtime() + 3 * 60_000
                AppUpdate.install(this@MainActivity, apk)   // დასრულების შემდეგ აპი თავად გაიხსნება
            } catch (e: Exception) {
                updateText.text = "ჩამოტვირთვა ვერ მოხერხდა — სცადეთ ისევ"
            } finally {
                downloading = false
            }
        }
    }

    // ---------- PIN ----------
    private fun showPinDialog() {
        if (pinDialog?.isShowing == true) return
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            gravity = Gravity.CENTER
            hint = "PIN"
        }
        pinDialog = AlertDialog.Builder(this)
            .setTitle("კიოსკის გათიშვა")
            .setMessage("შეიყვანეთ PIN-კოდი")
            .setView(input)
            .setPositiveButton("გათიშვა") { _, _ ->
                if (input.text.toString() == Prefs.EXIT_PIN) disableKiosk()
                else Toast.makeText(this, "არასწორი PIN", Toast.LENGTH_SHORT).show()
            }
            .setNegativeButton("გაუქმება", null)
            .create()
        pinDialog?.show()
        input.requestFocus()
    }

    private fun disableKiosk() {
        Prefs.setEnabled(this, false)
        KioskAccessibilityService.instance?.let { svc ->
            svc.stopTimer()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) svc.disableSelf() // ფონური სერვისის გამორთვა
        }
        updateJob?.cancel()
        Toast.makeText(this, "კიოსკი გაითიშა. ჩასართავად გახსენით AltaKiosk.", Toast.LENGTH_LONG).show()
        finishAndRemoveTask()
    }
}
