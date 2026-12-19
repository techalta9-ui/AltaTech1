package ge.altatech.kiosk

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent

/**
 * ფონური უმოქმედობის ტაიმერი.
 * როცა რეკლამა დამალულია და კლიენტი ტელეფონს იყენებს, ყოველი შეხება/კლიკი/სქროლი ტაიმერს თავიდან იწყებს.
 * 30 წამი შეხების გარეშე → MainActivity ისევ წინა პლანზე ამოდის და რეკლამა ეშვება.
 */
class KioskAccessibilityService : AccessibilityService() {

    companion object {
        const val IDLE_MS = 30_000L
        @Volatile var instance: KioskAccessibilityService? = null
            private set

        fun isEnabled(context: Context): Boolean {
            if (instance != null) return true
            val enabled = android.provider.Settings.Secure.getString(
                context.contentResolver, android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            return enabled.split(':').any {
                it.equals("${context.packageName}/${KioskAccessibilityService::class.java.name}", true) ||
                it.equals("${context.packageName}/.KioskAccessibilityService", true)
            }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var touchWatcher: View? = null

    // სტატუსი Firebase-ში — 90 წამში ერთხელ, ფონურად (რეკლამა ჩაკეცილი იყოს თუ არა)
    private val heartbeat = object : Runnable {
        override fun run() {
            Heartbeat.send(this@KioskAccessibilityService)
            handler.postDelayed(this, Heartbeat.INTERVAL_MS)
        }
    }

    private val returnToAd = Runnable {
        if (!Prefs.enabled(this)) return@Runnable
        if (MainActivity.visible) return@Runnable
        if (Schedule.isNight(this)) return@Runnable          // 22:00–10:00 — რეკლამა არ ბრუნდება (10:00-ზე მაღვიძარა)
        if (inCall()) { restartTimer(); return@Runnable }   // ზარის დროს არ ვაწყვეტინებთ
        if (android.os.SystemClock.elapsedRealtime() < MainActivity.pauseReturnUntil) { restartTimer(); return@Runnable }
        launchAd()
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        addTouchWatcher()
        handler.post(heartbeat)
        Thread { Schedule.syncTime(this); Schedule.scheduleAlarms(this) }.start()
        // სერვისი ტელეფონის ჩართვისასაც უკავშირდება — რეკლამას ეგრევე ვუშვებთ (ღამით — არა)
        handler.postDelayed({
            if (Prefs.enabled(this) && !MainActivity.visible && !Schedule.isNight(this)) launchAd()
        }, 3_000)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val e = event ?: return
        if (e.packageName == packageName) return
        when (e.eventType) {
            AccessibilityEvent.TYPE_VIEW_CLICKED,
            AccessibilityEvent.TYPE_VIEW_LONG_CLICKED,
            AccessibilityEvent.TYPE_VIEW_SCROLLED,
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED,
            AccessibilityEvent.TYPE_VIEW_SELECTED,
            AccessibilityEvent.TYPE_TOUCH_INTERACTION_START,
            AccessibilityEvent.TYPE_GESTURE_DETECTION_START -> onUserActivity()
        }
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        removeTouchWatcher()
        instance = null
        super.onDestroy()
    }

    /** ნებისმიერი შეხება (რეკლამის გარეთ) — ტაიმერის თავიდან დაწყება. */
    fun onUserActivity() {
        if (!Prefs.enabled(this) || MainActivity.visible) { handler.removeCallbacks(returnToAd); return }
        restartTimer()
    }

    fun stopTimer() = handler.removeCallbacks(returnToAd)

    private fun restartTimer() {
        handler.removeCallbacks(returnToAd)
        handler.postDelayed(returnToAd, IDLE_MS)
    }

    private fun launchAd() {
        try {
            startActivity(
                Intent(this, MainActivity::class.java).addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP
                )
            )
        } catch (e: Exception) {
            Log.w("AltaKiosk", "launch failed: ${e.message}")
        }
    }

    private fun inCall(): Boolean {
        val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_IN_COMMUNICATION ||
            am.mode == AudioManager.MODE_RINGTONE
    }

    /**
     * 1×1 პიქსელიანი უხილავი ფანჯარა FLAG_WATCH_OUTSIDE_TOUCH-ით: ეკრანზე ყოველ შეხებაზე
     * ვიღებთ ACTION_OUTSIDE-ს (შეხების ადგილი არ გვჭირდება და არც ვიცით) — ტაიმერისთვის.
     */
    private fun addTouchWatcher() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP_MR1) return
        try {
            val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val v = View(this).apply {
                setOnTouchListener { _, ev ->
                    if (ev.actionMasked == MotionEvent.ACTION_OUTSIDE) onUserActivity()
                    false
                }
            }
            val lp = WindowManager.LayoutParams(
                1, 1,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                    WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
            ).apply { gravity = Gravity.TOP or Gravity.END }
            wm.addView(v, lp)
            touchWatcher = v
        } catch (e: Exception) {
            Log.w("AltaKiosk", "touch watcher: ${e.message}")
        }
    }

    private fun removeTouchWatcher() {
        touchWatcher?.let {
            try { (getSystemService(Context.WINDOW_SERVICE) as WindowManager).removeView(it) } catch (_: Exception) {}
        }
        touchWatcher = null
    }
}
