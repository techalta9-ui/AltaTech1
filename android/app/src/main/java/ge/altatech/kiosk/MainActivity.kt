package ge.altatech.kiosk

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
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

@SuppressLint("UnsafeOptInUsageError")
class MainActivity : AppCompatActivity() {

    private lateinit var playerView: PlayerView
    private lateinit var status: TextView
    private var player: ExoPlayer? = null
    private lateinit var updater: Updater
    private var currentFile: String? = null
    private var updateJob: Job? = null
    private var intervalMs = Updater.DEFAULT_INTERVAL_MIN * 60_000
    private var exiting = false

    // საიდუმლო გასასვლელი: ზედა-მარცხენა კუთხეში 7 სწრაფი შეხება 4 წამში
    private val secretTaps = ArrayDeque<Long>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_FULLSCREEN or
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        setContentView(R.layout.activity_main)
        playerView = findViewById(R.id.playerView)
        status = findViewById(R.id.status)
        playerView.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM // შავი ჩარჩოების გარეშე
        playerView.useController = false
        playerView.keepScreenOn = true

        updater = Updater(this)
        hideSystemUi()
        enableLockTask()
    }

    override fun onStart() {
        super.onStart()
        initPlayer()
        updater.readState()?.let { play(it.file.absolutePath) } // მომენტალური გაშვება ქეშიდან
        startUpdateLoop()
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
        player?.play()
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
                    else if (!exiting) playerView.postDelayed({ player?.play() }, 500)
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
            setMediaItem(MediaItem.fromUri(Uri.fromFile(java.io.File(path))))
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

    // ---------- ბლოკირება ----------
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
        else if (!exiting) {
            // შტორის ჩამოწევის მცდელობა → დავხუროთ სისტემური დიალოგები (ძველ Android-ებზე)
            @Suppress("DEPRECATION")
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) sendBroadcast(android.content.Intent(android.content.Intent.ACTION_CLOSE_SYSTEM_DIALOGS))
        }
    }

    private fun enableLockTask() {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val admin = ComponentName(this, KioskAdminReceiver::class.java)
        try {
            if (dpm.isDeviceOwnerApp(packageName)) {
                // Device Owner: სრული ბლოკი, დადასტურების ფანჯრის გარეშე
                dpm.setLockTaskPackages(admin, arrayOf(packageName))
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE)
                }
                dpm.setKeyguardDisabled(admin, true)
                dpm.setStatusBarDisabled(admin, true)
            }
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val locked = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M)
                am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
            else @Suppress("DEPRECATION") am.isInLockTaskMode
            // Device Owner-ის გარეშე Android აჩვენებს "ეკრანის დამაგრების" (Screen pinning) დადასტურებას
            if (!locked) startLockTask()
        } catch (e: Exception) {
            Log.w("AltaKiosk", "lock task: ${e.message}")
        }
    }

    // ყველა შეხება იბლოკება; მხოლოდ საიდუმლო კუთხის შეხებებს ვითვლით
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
            val corner = 120 * resources.displayMetrics.density
            if (ev.x < corner && ev.y < corner) {
                val now = SystemClock.elapsedRealtime()
                secretTaps.addLast(now)
                while (secretTaps.isNotEmpty() && now - secretTaps.first() > 4000) secretTaps.removeFirst()
                if (secretTaps.size >= 7) { secretTaps.clear(); secretExit() }
            } else secretTaps.clear()
        }
        return true
    }

    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean = true // მაუსი/სქროლი

    // ფიზიკური კლავიატურა: Ctrl+Shift+Alt+Q — გასვლა; დანარჩენი (Back, Volume, Menu...) — იბლოკება
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.keyCode == KeyEvent.KEYCODE_Q &&
            event.isCtrlPressed && event.isShiftPressed && event.isAltPressed) {
            secretExit(); return true
        }
        return true
    }

    @Deprecated("Deprecated in Java")
    @SuppressLint("MissingSuperCall")
    override fun onBackPressed() { /* იბლოკება */ }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!exiting) bringBack()
    }

    override fun onPause() {
        super.onPause()
        if (!exiting && !isFinishing) bringBack()
    }

    private fun bringBack() {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        try { am.moveTaskToFront(taskId, ActivityManager.MOVE_TASK_NO_USER_ACTION) } catch (_: Exception) {}
    }

    private fun secretExit() {
        exiting = true
        updateJob?.cancel()
        try { stopLockTask() } catch (_: Exception) {}
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        if (dpm.isDeviceOwnerApp(packageName)) {
            val admin = ComponentName(this, KioskAdminReceiver::class.java)
            try { dpm.setStatusBarDisabled(admin, false); dpm.setKeyguardDisabled(admin, false) } catch (_: Exception) {}
        }
        player?.release(); player = null
        // სისტემის პარამეტრების გახსნა, რომ ადმინისტრატორმა შეძლოს სხვა Home აპის არჩევა
        try { startActivity(android.content.Intent(android.provider.Settings.ACTION_HOME_SETTINGS)) } catch (_: Exception) {}
        finishAndRemoveTask()
    }
}
