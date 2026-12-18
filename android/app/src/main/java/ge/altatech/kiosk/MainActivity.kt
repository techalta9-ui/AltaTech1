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
    }

    private lateinit var playerView: PlayerView
    private lateinit var status: TextView
    private lateinit var setup: View
    private var player: ExoPlayer? = null
    private lateinit var updater: Updater
    private var currentFile: String? = null
    private var updateJob: Job? = null
    private var intervalMs = Updater.DEFAULT_INTERVAL_MIN * 60_000
    private var pinDialog: AlertDialog? = null

    private val secretTaps = ArrayDeque<Long>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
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
    }

    override fun onResume() {
        super.onResume()
        visible = true
        KioskAccessibilityService.instance?.stopTimer()
        hideSystemUi()
        // სერვისი ჩართული არ არის → ვაჩვენებთ ჩართვის ინსტრუქციას
        setup.visibility = if (KioskAccessibilityService.isEnabled(this)) View.GONE else View.VISIBLE
        player?.play()
    }

    override fun onPause() {
        super.onPause()
        visible = false
        KioskAccessibilityService.instance?.onUserActivity() // 30 წამის ათვლა იწყება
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
                val wait = try {
                    val r = updater.checkOnce()
                    if (r.changed || currentFile == null) play(r.state.file.absolutePath)
                    r.remote.intervalMin?.let { intervalMs = it * 60_000 }
                    intervalMs
                } catch (e: Exception) {
                    Log.w("AltaKiosk", "update failed: ${e.message}")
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
