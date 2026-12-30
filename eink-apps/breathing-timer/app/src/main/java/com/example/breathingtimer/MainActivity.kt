package com.example.breathingtimer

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
 * Atem – ein minimalistischer Atem-Timer im Stil der Mudita Mindful Design.
 *
 * Festes Muster (Box Breathing): Einatmen 4s · Halten 4s · Ausatmen 4s · Halten 4s,
 * wiederholt sich bis zur gewählten Gesamtdauer (1 oder 5 Minuten).
 * Der Ring dehnt sich beim Einatmen, bleibt beim Halten, schrumpft beim Ausatmen –
 * in ruhigen Sekundenschritten (E-Ink-schonend). Aufbau/Design wie der Fokus-Timer.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ThemeMMD {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    BreathingScreen()
                }
            }
        }
    }
}

/** Sekunden je Phase (Box Breathing). Zugleich die Anzahl der Atem-Ringe. */
private const val PHASE_SECONDS = 5
private const val CYCLE_SECONDS = PHASE_SECONDS * 4 // 20

/** Die vier Box-Breathing-Phasen. */
private enum class Breath(val label: String) {
    INHALE("Einatmen"),
    HOLD1("Halten"),
    EXHALE("Ausatmen"),
    HOLD2("Halten"),
}
private val BREATH_ORDER = listOf(Breath.INHALE, Breath.HOLD1, Breath.EXHALE, Breath.HOLD2)

/** Wählbare Gesamtdauern: bewusst nur zwei – kurz und lang. */
private data class Duration(val label: String, val minutes: Int)
private val DURATIONS = listOf(
    Duration("Kurz", 1),
    Duration("Lang", 5),
)

@Composable
private fun BreathingScreen() {
    val context = LocalContext.current
    var duration by remember { mutableStateOf(loadLastDuration(context)) }
    var running by remember { mutableStateOf(false) }
    var finished by remember { mutableStateOf(false) }
    // Ob seit dem letzten Start schon einmal angehalten wurde (steuert "Zurücksetzen").
    var pausedOnce by remember { mutableStateOf(false) }

    // Verstrichene Sekunden innerhalb der Sitzung (0 .. duration.minutes*60).
    var elapsedSec by remember { mutableIntStateOf(0) }
    // Zeitstempel, zu dem die Sitzung endet (bei Lauf), und Startoffset.
    var sessionEndAt by remember { mutableStateOf(0L) }

    val totalSec = duration.minutes * 60

    // Aktuelle Phase + Sekunde innerhalb der Phase aus elapsedSec ableiten.
    val inCycle = elapsedSec % CYCLE_SECONDS
    val phaseIndex = inCycle / PHASE_SECONDS
    val phase = BREATH_ORDER[phaseIndex.coerceIn(0, 3)]
    val secIntoPhase = inCycle % PHASE_SECONDS          // 0..4
    val secLeftInPhase = PHASE_SECONDS - secIntoPhase   // 5..1

    // Gefüllte Ringe (0..PHASE_SECONDS): Einatmen füllt von innen nach außen,
    // Halten bleibt voll, Ausatmen leert von außen nach innen, Halten leer.
    // Vor dem Start (nicht laufend, noch nichts verstrichen) ruhig: 0 Ringe.
    val filledRings: Int = if (!running && elapsedSec == 0) {
        0
    } else when (phase) {
        Breath.INHALE -> secIntoPhase + 1                 // 1..5
        Breath.HOLD1 -> PHASE_SECONDS                     // 5
        Breath.EXHALE -> PHASE_SECONDS - secIntoPhase - 1 // 4..0
        Breath.HOLD2 -> 0                                  // 0
    }

    LaunchedEffect(running) {
        if (!running) return@LaunchedEffect
        // Ton beim Start der aktuellen Phase gleich mitnehmen (z. B. erstes Einatmen).
        var lastPhaseIdx = -1
        while (true) {
            val now = SystemClock.elapsedRealtime()
            val remainingMs = sessionEndAt - now
            if (remainingMs <= 0L) {
                elapsedSec = totalSec
                running = false
                finished = true
                recordSession(context)
                SoftChime.playFinish()
                return@LaunchedEffect
            }
            val newElapsed = totalSec - ((remainingMs + 999L) / 1000L).toInt()
            val e = newElapsed.coerceIn(0, totalSec)
            if (e != elapsedSec) elapsedSec = e

            // Phasenindex direkt aus der (ggf. frischen) Sekunde ableiten und den
            // Ton genau am Phasenbeginn von Einatmen/Ausatmen auslösen.
            val idx = (e % CYCLE_SECONDS) / PHASE_SECONDS
            if (idx != lastPhaseIdx) {
                val p = BREATH_ORDER[idx]
                if (p == Breath.INHALE || p == Breath.EXHALE) SoftChime.play()
                lastPhaseIdx = idx
            }
            kotlinx.coroutines.delay(100L)
        }
    }

    KeepScreenOn(active = running)

    fun selectDuration(d: Duration) {
        duration = d
        saveLastDuration(context, d)
        running = false
        finished = false
        pausedOnce = false
        elapsedSec = 0
    }

    fun toggle() {
        if (!running) {
            val startOffsetMs = elapsedSec * 1000L
            sessionEndAt = SystemClock.elapsedRealtime() + (totalSec * 1000L - startOffsetMs)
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
        elapsedSec = 0
    }

    // Vom Abschluss-Screen: dieselbe Dauer sofort erneut starten.
    fun restart() {
        finished = false
        pausedOnce = false
        elapsedSec = 0
        sessionEndAt = SystemClock.elapsedRealtime() + totalSec * 1000L
        running = true
    }

    if (finished) {
        CompletionScreen(onDone = { reset() }, onRepeat = { restart() })
        return
    }

    val sessionLeft = (totalSec - elapsedSec).coerceAtLeast(0)

    Box(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            // Konzentrische Atem-Ringe mit Phasenwort und Sekunden-Countdown.
            BreathRings(filled = filledRings, total = PHASE_SECONDS, word = phase.label, secLeft = secLeftInPhase)

            Spacer(Modifier.height(16.dp))

            // Restliche Sitzungsdauer, dezent.
            TextMMD(text = "noch ${formatTime(sessionLeft)}", fontSize = 18.sp, fontWeight = FontWeight.Medium)

            Spacer(Modifier.height(28.dp))

            // Dauer-Auswahl nur vor dem Start zeigen – während des Laufs fokussierter.
            if (!running) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                ) {
                    DURATIONS.forEach { d ->
                        DurationButton(label = d.label, selected = d == duration, onClick = { selectDuration(d) })
                    }
                }
                Spacer(Modifier.height(28.dp))
            }

            ButtonMMD(onClick = { toggle() }, modifier = Modifier.fillMaxWidth().height(72.dp)) {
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

/**
 * Konzentrische Atem-Ringe: `total` Ringe von innen nach außen. Die inneren
 * `filled` Ringe sind voll (gefüllte Scheibe/dicker Ring), die äußeren nur
 * dünne Umrisse. So wächst der Atem beim Einatmen nach außen und zieht sich
 * beim Ausatmen wieder zusammen. In der Mitte Phasenwort + Sekunden.
 */
@Composable
private fun BreathRings(filled: Int, total: Int, word: String, secLeft: Int) {
    val fg = MaterialTheme.colorScheme.onBackground
    Box(modifier = Modifier.size(280.dp), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val maxR = size.minDimension / 2f
            // Großzügiger innerer Freiraum: Abstand zwischen Text/Timer und erstem Ring.
            val innerHole = maxR * 0.52f
            val span = maxR - innerHole
            val ringGap = span / total
            val thinW = 2.5f
            val thickW = ringGap * 0.7f

            // Von außen nach innen zeichnen; ein Ring r (1=innerster..total=äußerster).
            for (r in 1..total) {
                val radius = innerHole + ringGap * r - ringGap * 0.5f
                val isFilled = r <= filled
                drawCircle(
                    color = fg,
                    radius = radius,
                    style = Stroke(width = if (isFilled) thickW else thinW),
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            TextMMD(text = word, fontSize = 24.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(4.dp))
            TextMMD(text = secLeft.toString(), fontSize = 34.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun DurationButton(label: String, selected: Boolean, onClick: () -> Unit) {
    ButtonMMD(
        onClick = onClick,
        modifier = Modifier.height(56.dp),
        colors = if (selected) ButtonDefaultsMMD.buttonColors() else ButtonDefaultsMMD.outlinedButtonColors(),
    ) {
        TextMMD(text = label, fontSize = 18.sp)
    }
}

/** Abschluss-Screen mit Lotos-Umriss, ruhig. Abschließen oder wiederholen. */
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

/** Lotos – schlichter Umriss aus fünf Blütenblättern plus Wasserlinie. */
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

        val water = Path().apply {
            moveTo(cx - unit * 0.33f, baseY + strokeW)
            quadraticBezierTo(cx, baseY + unit * 0.08f, cx + unit * 0.33f, baseY + strokeW)
        }
        drawPath(water, color = fg, style = stroke)
    }
}

/** Hält den Bildschirm an, solange `active` true ist. */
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

// --- Zuletzt gewählte Dauer + schlichte Statistik (abgeschlossene Sitzungen heute) ---

private fun loadLastDuration(context: Context): Duration {
    val prefs = context.getSharedPreferences("breath_prefs", Context.MODE_PRIVATE)
    val m = prefs.getInt("last_duration_min", DURATIONS.first().minutes)
    return DURATIONS.firstOrNull { it.minutes == m } ?: DURATIONS.first()
}

private fun saveLastDuration(context: Context, d: Duration) {
    context.getSharedPreferences("breath_prefs", Context.MODE_PRIVATE)
        .edit().putInt("last_duration_min", d.minutes).apply()
}

private fun recordSession(context: Context) {
    val prefs = context.getSharedPreferences("breath_prefs", Context.MODE_PRIVATE)
    prefs.edit().putInt("sessions_total", prefs.getInt("sessions_total", 0) + 1).apply()
}

/** Sekunden -> "M:SS". */
private fun formatTime(sec: Int): String {
    val m = sec / 60
    val s = sec % 60
    return "%d:%02d".format(m, s)
}
