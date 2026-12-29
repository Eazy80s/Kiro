package com.example.focustimer

import android.content.Context
import java.util.Calendar

/**
 * Minimale, lokale Statistik für den Fokus-Timer (SharedPreferences, offline).
 *
 * Gespeichert wird bewusst wenig und rein textbasiert auswertbar:
 *  - Fokus+Pausen-Zeit (Sekunden) und abgeschlossene Intervalle,
 *    jeweils als Tagessummen pro ISO-Datum (yyyy-MM-dd).
 *  - Streak: Tage in Folge mit mindestens einer abgelaufenen Fokus-Phase.
 *
 * Zeit wird nur pro VOLLSTÄNDIG abgelaufener Phase gutgeschrieben (kein
 * sekündliches Mitzählen), Intervalle nur bei komplettem Durchlauf,
 * Streak sobald eine Fokus-Phase ablief.
 */
class FocusStats(context: Context) {

    private val prefs = context.getSharedPreferences("focus_stats", Context.MODE_PRIVATE)

    // --- Schreiboperationen (von der Timer-Logik aufgerufen) ---

    /** Eine Phase ist vollständig abgelaufen: Zeit gutschreiben. */
    fun addPhaseSeconds(seconds: Int) {
        val key = "sec_" + todayKey()
        prefs.edit().putLong(key, prefs.getLong(key, 0L) + seconds).apply()
    }

    /** Eine Fokus-Phase ist abgelaufen: Streak heute markieren/fortführen. */
    fun markFocusPhaseDone() {
        val today = todayKey()
        val last = prefs.getString("streak_last_day", null)
        if (last == today) return // heute schon gezählt

        val yesterday = dayKeyOffset(-1)
        val current = prefs.getInt("streak_count", 0)
        val newCount = when (last) {
            yesterday -> current + 1 // gestern war dran -> fortführen
            null -> 1
            else -> 1                // Lücke -> Serie beginnt neu
        }
        prefs.edit()
            .putString("streak_last_day", today)
            .putInt("streak_count", newCount)
            .apply()
    }

    /** Ein Intervall wurde komplett (alle 4 Phasen) abgeschlossen. */
    fun addCompletedInterval() {
        val key = "iv_" + todayKey()
        prefs.edit().putInt(key, prefs.getInt(key, 0) + 1).apply()
    }

    // --- Leseoperationen (für den Statistik-Screen) ---

    data class Summary(
        val todaySec: Long, val todayIv: Int,
        val weekSec: Long, val weekIv: Int,
        val monthSec: Long, val monthIv: Int,
        val yearSec: Long, val yearIv: Int,
        val streak: Int,
    )

    fun summary(): Summary {
        val cal = Calendar.getInstance()
        var todaySec = 0L; var todayIv = 0
        var weekSec = 0L; var weekIv = 0
        var monthSec = 0L; var monthIv = 0
        var yearSec = 0L; var yearIv = 0

        val now = Calendar.getInstance()
        val curYear = now.get(Calendar.YEAR)
        val curMonth = now.get(Calendar.MONTH)
        val curWeek = now.get(Calendar.WEEK_OF_YEAR)
        val curWeekYear = now.get(Calendar.YEAR)
        val todayK = todayKey()

        for ((k, v) in prefs.all) {
            val isSec = k.startsWith("sec_")
            val isIv = k.startsWith("iv_")
            if (!isSec && !isIv) continue
            val dateStr = k.substring(4)
            val c = parseKey(dateStr) ?: continue

            val secVal = if (isSec) (v as? Long ?: 0L) else 0L
            val ivVal = if (isIv) (v as? Int ?: 0) else 0

            if (c.get(Calendar.YEAR) == curYear) { yearSec += secVal; yearIv += ivVal }
            if (c.get(Calendar.YEAR) == curYear && c.get(Calendar.MONTH) == curMonth) { monthSec += secVal; monthIv += ivVal }
            if (c.get(Calendar.WEEK_OF_YEAR) == curWeek && c.get(Calendar.YEAR) == curWeekYear) { weekSec += secVal; weekIv += ivVal }
            if (dateStr == todayK) { todaySec += secVal; todayIv += ivVal }
        }

        // Streak nur gültig, wenn die letzte gezählte Serie heute oder gestern endete.
        var streak = prefs.getInt("streak_count", 0)
        val last = prefs.getString("streak_last_day", null)
        if (last != todayKey() && last != dayKeyOffset(-1)) streak = 0

        return Summary(todaySec, todayIv, weekSec, weekIv, monthSec, monthIv, yearSec, yearIv, streak)
    }

    // --- Datums-Helfer ---

    private fun todayKey(): String = dayKeyOffset(0)

    private fun dayKeyOffset(days: Int): String {
        val c = Calendar.getInstance()
        c.add(Calendar.DAY_OF_YEAR, days)
        return keyOf(c)
    }

    private fun keyOf(c: Calendar): String {
        val y = c.get(Calendar.YEAR)
        val m = c.get(Calendar.MONTH) + 1
        val d = c.get(Calendar.DAY_OF_MONTH)
        return "%04d-%02d-%02d".format(y, m, d)
    }

    private fun parseKey(s: String): Calendar? {
        return try {
            val parts = s.split("-")
            if (parts.size != 3) return null
            val c = Calendar.getInstance()
            c.clear()
            c.set(parts[0].toInt(), parts[1].toInt() - 1, parts[2].toInt())
            c
        } catch (e: Exception) { null }
    }
}
