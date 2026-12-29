package com.example.focustimer

import android.os.Bundle
import android.os.CountDownTimer
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mudita.mmd.ThemeMMD
import com.mudita.mmd.components.buttons.ButtonDefaultsMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.text.TextMMD

/**
 * Fokus – ein minimalistischer Intervall-Timer im Stil der Mudita Mindful Design.
 *
 * Ein Intervall besteht aus vier Phasen (Fokus / Durchatmen im Wechsel):
 *   45 min: 45 → 15 → 45 → 15      25 min: 25 → 5 → 25 → 5
 * Ein Ring um die Zeit läuft mit der Phase ab; vier Kreise zeigen die Phase.
 * Bei jedem Phasenwechsel ein sanfter Ton. Oben rechts führt ein Symbol
 * zu einer schlichten, textbasierten Statistik.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ThemeMMD {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    AppRoot()
                }
            }
        }
    }
}

@Composable
private fun AppRoot() {
    val context = LocalContext.current
    val stats = remember { FocusStats(context) }
    var showStats by remember { mutableStateOf(false) }

    if (showStats) {
        StatsScreen(stats = stats, onBack = { showStats = false })
    } else {
        FocusTimerScreen(stats = stats, onOpenStats = { showStats = true })
    }
}

/**
 * Eine Intervall-Vorlage: Fokus- und Pausenlänge in Minuten.
 * Für die (temporäre) Test-Option können stattdessen Sekunden gesetzt werden.
 */
private data class Preset(
    val focusMin: Int,
    val breakMin: Int,
    val testFocusSec: Int = 0,   // TODO TEST-ENTFERNEN
    val testBreakSec: Int = 0,   // TODO TEST-ENTFERNEN
    val testLabel: String? = null, // TODO TEST-ENTFERNEN
) {
    val label get() = testLabel ?: "$focusMin min"
    fun focusMs() = if (testFocusSec > 0) testFocusSec * 1_000L else focusMin * 60_000L
    fun breakMs() = if (testBreakSec > 0) testBreakSec * 1_000L else breakMin * 60_000L
    fun phaseSeconds(isFocus: Boolean): Int =
        if (isFocus) {
            if (testFocusSec > 0) testFocusSec else focusMin * 60
        } else {
            if (testBreakSec > 0) testBreakSec else breakMin * 60
        }
}

private val PRESETS = listOf(
    Preset(focusMin = 25, breakMin = 5),
    Preset(focusMin = 45, breakMin = 15),
    // TODO TEST-ENTFERNEN: schnelle Option zum Durchspielen (10 Sek Fokus / 5 Sek Pause).
    Preset(focusMin = 0, breakMin = 0, testFocusSec = 10, testBreakSec = 5, testLabel = "Test"),
)

/** Die vier Phasen eines Intervalls, in Reihenfolge. true = Fokus, false = Pause. */
private val PHASE_IS_FOCUS = listOf(true, false, true, false)

@Composable
private fun FocusTimerScreen(stats: FocusStats, onOpenStats: () -> Unit) {
    var preset by remember { mutableStateOf(PRESETS.first()) }
    var phase by remember { mutableIntStateOf(0) }          // 0..3
    var remainingMs by remember { mutableStateOf(PRESETS.first().focusMs()) }
    var running by remember { mutableStateOf(false) }
    var finished by remember { mutableStateOf(false) }      // Abschluss-Screen nach Phase 4

    fun phaseDurationMs(p: Preset, idx: Int): Long =
        if (PHASE_IS_FOCUS[idx]) p.focusMs() else p.breakMs()

    // Ein Timer-Lauf pro (laufend + Phase). Beim Ablauf: Statistik buchen,
    // Ton, nächste Phase automatisch – oder nach Phase 4 das Intervall beenden.
    DisposableEffect(running, phase, preset) {
        var timer: CountDownTimer? = null
        if (running) {
            timer = object : CountDownTimer(remainingMs, 1_000L) {
                override fun onTick(msLeft: Long) { remainingMs = msLeft }
                override fun onFinish() {
                    val wasFocus = PHASE_IS_FOCUS[phase]
                    // Zeit nur für vollständig abgelaufene Phasen gutschreiben.
                    stats.addPhaseSeconds(preset.phaseSeconds(wasFocus))
                    if (wasFocus) stats.markFocusPhaseDone()

                    SoftChime.play() // sanfter Übergangston
                    if (phase < PHASE_IS_FOCUS.lastIndex) {
                        phase += 1
                        remainingMs = phaseDurationMs(preset, phase)
                        // running bleibt true -> nächste Phase läuft automatisch weiter
                    } else {
                        // Intervall komplett abgeschlossen.
                        stats.addCompletedInterval()
                        running = false
                        finished = true
                    }
                }
            }.start()
        }
        onDispose { timer?.cancel() }
    }

    fun selectPreset(p: Preset) {
        preset = p
        running = false
        finished = false
        phase = 0
        remainingMs = phaseDurationMs(p, 0)
    }

    fun toggleRunning() {
        if (remainingMs <= 0L) remainingMs = phaseDurationMs(preset, phase)
        running = !running
    }

    fun reset() {
        running = false
        finished = false
        phase = 0
        remainingMs = phaseDurationMs(preset, 0)
    }

    if (finished) {
        CompletionScreen(onDone = { reset() })
        return
    }

    val isBreak = !PHASE_IS_FOCUS[phase]
    val totalMs = phaseDurationMs(preset, phase).coerceAtLeast(1L)
    val fractionLeft = (remainingMs.toFloat() / totalMs.toFloat()).coerceIn(0f, 1f)

    Box(modifier = Modifier.fillMaxSize()) {
        // Statistik-Symbol oben rechts.
        StatsIconButton(
            onClick = onOpenStats,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(12.dp),
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            // Vier Phasen-Kreise.
            PhaseDots(current = phase, total = PHASE_IS_FOCUS.size)

            Spacer(Modifier.height(24.dp))

            // Ring um die Zeit, läuft mit der Phase ab (leert sich).
            TimerRing(fractionLeft = fractionLeft, isBreak = isBreak, timeText = formatTime(remainingMs))

            Spacer(Modifier.height(32.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
            ) {
                PRESETS.forEach { p ->
                    PresetButton(label = p.label, selected = p == preset, onClick = { selectPreset(p) })
                }
            }

            Spacer(Modifier.height(32.dp))

            ButtonMMD(
                onClick = { toggleRunning() },
                modifier = Modifier.fillMaxWidth().height(72.dp),
            ) {
                TextMMD(text = if (running) "Anhalten" else "Start", fontSize = 26.sp, fontWeight = FontWeight.Bold)
            }

            Spacer(Modifier.height(16.dp))

            ButtonMMD(
                onClick = { reset() },
                modifier = Modifier.fillMaxWidth().height(64.dp),
                colors = ButtonDefaultsMMD.outlinedButtonColors(),
            ) {
                TextMMD(text = "Zurücksetzen", fontSize = 22.sp)
            }
        }
    }
}

/** Ring um die Zeitanzeige: der Bogen entspricht der verbleibenden Zeit. */
@Composable
private fun TimerRing(fractionLeft: Float, isBreak: Boolean, timeText: String) {
    val fg = MaterialTheme.colorScheme.onBackground
    Box(modifier = Modifier.size(240.dp), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val stroke = 8f
            val inset = stroke / 2f
            val arcSize = Size(size.width - stroke, size.height - stroke)
            val topLeft = Offset(inset, inset)
            // Grundkreis (heller Umriss als Spur).
            drawCircle(color = fg, radius = size.minDimension / 2f - inset, style = Stroke(width = 2f))
            // Verbleibender Bogen (dicker), oben beginnend, im Uhrzeigersinn ablaufend.
            drawArc(
                color = fg,
                startAngle = -90f,
                sweepAngle = 360f * fractionLeft,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(width = stroke),
            )
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            if (isBreak) {
                TextMMD(text = "Durchatmen", fontSize = 18.sp, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(4.dp))
            }
            TextMMD(text = timeText, fontSize = 64.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/** Vier Kreise: Index <= current gefüllt, sonst nur Umriss. */
@Composable
private fun PhaseDots(current: Int, total: Int) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        val fg = MaterialTheme.colorScheme.onBackground
        for (i in 0 until total) {
            val filled = i <= current
            Canvas(modifier = Modifier.size(18.dp)) {
                val r = size.minDimension / 2f
                if (filled) drawCircle(color = fg, radius = r)
                else drawCircle(color = fg, radius = r - 1.5f, style = Stroke(width = 3f))
            }
        }
    }
}

/** Preset-Knopf: der gewählte ist gefüllt, die anderen nur umrandet. */
@Composable
private fun PresetButton(label: String, selected: Boolean, onClick: () -> Unit) {
    ButtonMMD(
        onClick = onClick,
        modifier = Modifier.height(56.dp),
        colors = if (selected) ButtonDefaultsMMD.buttonColors() else ButtonDefaultsMMD.outlinedButtonColors(),
    ) {
        TextMMD(text = label, fontSize = 18.sp)
    }
}

/** Schlichtes Statistik-Symbol (drei Balken) als antippbare Fläche. */
@Composable
private fun StatsIconButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val fg = MaterialTheme.colorScheme.onBackground
    ButtonMMD(
        onClick = onClick,
        modifier = modifier.size(48.dp),
        colors = ButtonDefaultsMMD.outlinedButtonColors(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) {
        Canvas(modifier = Modifier.size(22.dp)) {
            val w = size.width
            val h = size.height
            val barW = w / 5f
            // Drei Balken unterschiedlicher Höhe (Balkendiagramm-Symbol).
            drawRect(color = fg, topLeft = Offset(0f, h * 0.45f), size = Size(barW, h * 0.55f))
            drawRect(color = fg, topLeft = Offset(barW * 2f, h * 0.2f), size = Size(barW, h * 0.8f))
            drawRect(color = fg, topLeft = Offset(barW * 4f, h * 0.0f), size = Size(barW, h))
        }
    }
}

/** Abschluss-Screen nach einem vollständigen Intervall. Ruhig, kein Jubel. */
@Composable
private fun CompletionScreen(onDone: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TextMMD(text = "Geschafft", fontSize = 44.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(48.dp))
        ButtonMMD(onClick = onDone, modifier = Modifier.fillMaxWidth().height(72.dp)) {
            TextMMD(text = "Beenden", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/** Schlichte, rein textbasierte Statistik: Heute / Woche / Monat / Jahr + Serie. */
@Composable
private fun StatsScreen(stats: FocusStats, onBack: () -> Unit) {
    val s = remember { stats.summary() }
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TextMMD(text = "Statistik", fontSize = 32.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(28.dp))

        StatRow("Heute", s.todaySec, s.todayIv)
        StatRow("Diese Woche", s.weekSec, s.weekIv)
        StatRow("Dieser Monat", s.monthSec, s.monthIv)
        StatRow("Dieses Jahr", s.yearSec, s.yearIv)

        Spacer(Modifier.height(20.dp))
        TextMMD(text = "Serie: ${s.streak} ${if (s.streak == 1) "Tag" else "Tage"}", fontSize = 22.sp, fontWeight = FontWeight.Bold)

        Spacer(Modifier.height(36.dp))
        ButtonMMD(onClick = onBack, modifier = Modifier.fillMaxWidth().height(64.dp)) {
            TextMMD(text = "Zurück", fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StatRow(label: String, seconds: Long, intervals: Int) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        TextMMD(text = label, fontSize = 16.sp, fontWeight = FontWeight.Medium)
        TextMMD(
            text = "${formatDuration(seconds)}  ·  $intervals ${if (intervals == 1) "Intervall" else "Intervalle"}",
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
        )
    }
}

/** Sekunden -> "Xh Ym" oder "Ym", kompakt. */
private fun formatDuration(totalSec: Long): String {
    val totalMin = totalSec / 60
    val h = totalMin / 60
    val m = totalMin % 60
    return if (h > 0) "${h}h ${m}m" else "${m}m"
}

/** ms -> "MM:SS" (aufgerundet, damit die volle Minute beim Start erscheint). */
private fun formatTime(ms: Long): String {
    val totalSec = (ms + 999) / 1000
    val m = totalSec / 60
    val s = totalSec % 60
    return "%02d:%02d".format(m, s)
}
