package com.example.focustimer

import android.content.Context
import android.os.Bundle
import android.os.SystemClock
import android.view.WindowManager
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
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

/** Eine Intervall-Vorlage: Fokus- und Pausenlänge in Minuten, mit kurzer Bezeichnung. */
private data class Preset(val label: String, val focusMin: Int, val breakMin: Int) {
    fun focusMs() = focusMin * 60_000L
    fun breakMs() = breakMin * 60_000L
    fun phaseSeconds(isFocus: Boolean): Int = if (isFocus) focusMin * 60 else breakMin * 60
}

private val PRESETS = listOf(
    Preset(label = "Kurz", focusMin = 25, breakMin = 5),
    Preset(label = "Lang", focusMin = 45, breakMin = 15),
)

/** Die vier Phasen eines Intervalls, in Reihenfolge. true = Fokus, false = Pause. */
private val PHASE_IS_FOCUS = listOf(true, false, true, false)

@Composable
private fun FocusTimerScreen(stats: FocusStats, onOpenStats: () -> Unit) {
    val context = LocalContext.current
    // Zuletzt gewählte Länge merken.
    var preset by remember { mutableStateOf(loadLastPreset(context)) }
    var phase by remember { mutableIntStateOf(0) }          // 0..3
    var remainingMs by remember { mutableStateOf(preset.focusMs()) }
    var running by remember { mutableStateOf(false) }
    var finished by remember { mutableStateOf(false) }      // Abschluss-Screen nach Phase 4
    var pausedOnce by remember { mutableStateOf(false) }    // steuert "Zurücksetzen"
    // Ziel-Zeitpunkt (elapsedRealtime), an dem die laufende Phase endet.
    var phaseEndAt by remember { mutableStateOf(0L) }

    fun phaseDurationMs(p: Preset, idx: Int): Long =
        if (PHASE_IS_FOCUS[idx]) p.focusMs() else p.breakMs()

    // Zeitstempel-basierte Uhr: läuft auch nach Bildschirm-Aus / Hintergrund
    // korrekt weiter, weil die Restzeit aus der echten Uhr berechnet wird.
    // Behandelt auch mehrere in einer Pause übersprungene Phasen sauber.
    LaunchedEffect(running) {
        if (!running) return@LaunchedEffect
        while (true) {
            val now = SystemClock.elapsedRealtime()
            var left = phaseEndAt - now
            if (left > 0L) {
                remainingMs = left
                // E-Ink-schonend: nur im Sekundentakt aktualisieren, synchron
                // zur Zeitanzeige. Auf die nächste volle Sekunde ausrichten.
                val msIntoSecond = left % 1000L
                val wait = if (msIntoSecond == 0L) 1000L else msIntoSecond
                kotlinx.coroutines.delay(wait)
                continue
            }
            // Phase ist (ggf. während des Schlafs) abgelaufen.
            val wasFocus = PHASE_IS_FOCUS[phase]
            stats.addPhaseSeconds(preset.phaseSeconds(wasFocus))
            if (wasFocus) stats.markFocusPhaseDone()
            SoftChime.play()

            if (phase < PHASE_IS_FOCUS.lastIndex) {
                val nextPhase = phase + 1
                phase = nextPhase
                // Neue Phase relativ zum bisherigen Ende ansetzen (kein Drift,
                // auch wenn mehrere Phasen im Hintergrund vergingen).
                phaseEndAt += phaseDurationMs(preset, nextPhase)
                remainingMs = (phaseEndAt - SystemClock.elapsedRealtime()).coerceAtLeast(0L)
            } else {
                stats.addCompletedInterval()
                running = false
                finished = true
                SoftChime.playFinish() // eigener Abschlusston (anders als Übergang)
                return@LaunchedEffect
            }
        }
    }

    // Bildschirm während eines Laufs anlassen (kein Einschlafen mitten im Fokus).
    KeepScreenOn(active = running)

    fun selectPreset(p: Preset) {
        preset = p
        saveLastPreset(context, p)
        running = false
        finished = false
        pausedOnce = false
        phase = 0
        remainingMs = phaseDurationMs(p, 0)
    }

    fun toggleRunning() {
        if (remainingMs <= 0L) remainingMs = phaseDurationMs(preset, phase)
        if (!running) {
            // Start/Fortsetzen: Endzeitpunkt aus der aktuellen Restzeit ableiten.
            phaseEndAt = SystemClock.elapsedRealtime() + remainingMs
        } else {
            // Angehalten -> ab jetzt "Zurücksetzen" zeigen.
            pausedOnce = true
        }
        running = !running
    }

    fun reset() {
        running = false
        finished = false
        pausedOnce = false
        phase = 0
        remainingMs = phaseDurationMs(preset, 0)
    }

    // Vom Abschluss-Screen: dasselbe Intervall sofort erneut starten.
    fun restart() {
        finished = false
        pausedOnce = false
        phase = 0
        remainingMs = phaseDurationMs(preset, 0)
        phaseEndAt = SystemClock.elapsedRealtime() + remainingMs
        running = true
    }

    if (finished) {
        CompletionScreen(onDone = { reset() }, onRepeat = { restart() })
        return
    }

    val isBreak = !PHASE_IS_FOCUS[phase]
    // In ganzen Sekunden rechnen, damit der Ring in Sekundenschritten springt
    // (synchron zur Anzeige, E-Ink-schonend – keine flüssige Animation).
    val totalSec = (phaseDurationMs(preset, phase) / 1000L).coerceAtLeast(1L)
    val leftSec = ((remainingMs + 999L) / 1000L).coerceIn(0L, totalSec)
    val fractionLeft = leftSec.toFloat() / totalSec.toFloat()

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

            // Längen-Auswahl nur vor dem Start zeigen – während des Laufs fokussierter.
            if (!running) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                ) {
                    PRESETS.forEach { p ->
                        PresetButton(label = p.label, selected = p == preset, onClick = { selectPreset(p) })
                    }
                }
                Spacer(Modifier.height(32.dp))
            }

            ButtonMMD(
                onClick = { toggleRunning() },
                modifier = Modifier.fillMaxWidth().height(72.dp),
            ) {
                TextMMD(text = if (running) "Anhalten" else "Start", fontSize = 26.sp, fontWeight = FontWeight.Bold)
            }

            // "Zurücksetzen" erst zeigen, nachdem einmal angehalten wurde.
            if (pausedOnce && !running) {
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
private fun CompletionScreen(onDone: () -> Unit, onRepeat: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        LotusSymbol(modifier = Modifier.size(150.dp))
        Spacer(Modifier.height(32.dp))
        TextMMD(text = "Geschafft", fontSize = 44.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(40.dp))
        ButtonMMD(onClick = onDone, modifier = Modifier.fillMaxWidth().height(72.dp)) {
            TextMMD(text = "Abschließen", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(16.dp))
        ButtonMMD(
            onClick = onRepeat,
            modifier = Modifier.fillMaxWidth().height(64.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) {
            TextMMD(text = "Wiederholen", fontSize = 22.sp)
        }
    }
}

/**
 * Lotos – schlichter Umriss aus fünf Blütenblättern plus Wasserlinie.
 * Ruhiges Achtsamkeits-Symbol, als klare Kontur (nicht gefüllt).
 */
@Composable
private fun LotusSymbol(modifier: Modifier = Modifier) {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cx = w / 2f
        val baseY = h * 0.82f
        val strokeW = size.minDimension * 0.045f
        val stroke = Stroke(width = strokeW, cap = StrokeCap.Round, join = StrokeJoin.Round)

        // Ein Blütenblatt: von der Basis zur Spitze und zurück (zwei Bögen).
        fun petal(angleDeg: Float, length: Float, width: Float) {
            val a = Math.toRadians(angleDeg.toDouble())
            val bx = cx; val by = baseY
            val tx = cx + (Math.sin(a) * length).toFloat()
            val ty = baseY - (Math.cos(a) * length).toFloat()
            val perp = a + Math.PI / 2
            val mx = (bx + tx) / 2f; val my = (by + ty) / 2f
            val ox = (Math.sin(perp) * width).toFloat()
            val oy = (-Math.cos(perp) * width).toFloat()
            val path = Path().apply {
                moveTo(bx, by)
                quadraticBezierTo(mx + ox, my + oy, tx, ty)
                quadraticBezierTo(mx - ox, my - oy, bx, by)
            }
            drawPath(path, color = fg, style = stroke)
        }

        val unit = size.minDimension
        petal(0f, unit * 0.52f, unit * 0.15f)
        petal(-32f, unit * 0.49f, unit * 0.14f)
        petal(32f, unit * 0.49f, unit * 0.14f)
        petal(-60f, unit * 0.40f, unit * 0.125f)
        petal(60f, unit * 0.40f, unit * 0.125f)

        // Wasserlinie unter der Blüte.
        val water = Path().apply {
            moveTo(cx - unit * 0.33f, baseY + strokeW)
            quadraticBezierTo(cx, baseY + unit * 0.08f, cx + unit * 0.33f, baseY + strokeW)
        }
        drawPath(water, color = fg, style = stroke)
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

        StatRow("Heute", s.todaySec)
        StatRow("Diese Woche", s.weekSec)
        StatRow("Dieser Monat", s.monthSec)

        Spacer(Modifier.height(20.dp))
        TextMMD(text = "Serie: ${s.streak} ${if (s.streak == 1) "Tag" else "Tage"}", fontSize = 22.sp, fontWeight = FontWeight.Bold)

        Spacer(Modifier.height(36.dp))
        ButtonMMD(onClick = onBack, modifier = Modifier.fillMaxWidth().height(64.dp)) {
            TextMMD(text = "Zurück", fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StatRow(label: String, seconds: Long) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        TextMMD(text = label, fontSize = 16.sp, fontWeight = FontWeight.Medium)
        TextMMD(text = formatDuration(seconds), fontSize = 20.sp, fontWeight = FontWeight.Bold)
    }
}

/** Hält den Bildschirm an, solange `active` true ist (für laufende Timer). */
@Composable
private fun KeepScreenOn(active: Boolean) {
    val view = LocalView.current
    DisposableEffect(active) {
        val window = (view.context as? ComponentActivity)?.window
        if (active) window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

// --- Zuletzt gewählte Länge merken (SharedPreferences) ---

private fun loadLastPreset(context: Context): Preset {
    val prefs = context.getSharedPreferences("focus_prefs", Context.MODE_PRIVATE)
    val focus = prefs.getInt("last_focus_min", PRESETS.first().focusMin)
    return PRESETS.firstOrNull { it.focusMin == focus } ?: PRESETS.first()
}

private fun saveLastPreset(context: Context, p: Preset) {
    context.getSharedPreferences("focus_prefs", Context.MODE_PRIVATE)
        .edit().putInt("last_focus_min", p.focusMin).apply()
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
