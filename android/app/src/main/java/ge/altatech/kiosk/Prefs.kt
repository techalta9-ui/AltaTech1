package ge.altatech.kiosk

import android.content.Context

object Prefs {
    /** PIN საიდუმლო გასასვლელისთვის */
    const val EXIT_PIN = "1705"

    private fun p(c: Context) = c.getSharedPreferences("kiosk", Context.MODE_PRIVATE)

    /** false — კიოსკი PIN-ით გაითიშა; ჩაირთვება აპის ხელით გახსნისას */
    fun enabled(c: Context) = p(c).getBoolean("enabled", true)
    fun setEnabled(c: Context, v: Boolean) = p(c).edit().putBoolean("enabled", v).apply()
}
