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
import com.example.einkcore.SoftChime
import com.example.einkcore.KeepScreenOn
import com.example.einkcore.CompletionScreen
import com.example.einkcore.DepletingRing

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
                    AppRoot()
                }
            }
        }
    }
}

/** Zwei Modi in einer App: Atmen und Stille. Oben rechts wird gewechselt. */
@Composable
private fun AppRoot() {
    var stille by remember { mutableStateOf(false) }
    if (stille) {
        StilleScreen(onSwitch = { stille = false })
    } else {
        BreathingScreen(onSwitch = { stille = true })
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
private fun BreathingScreen(onSwitch: () -> Unit) {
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
        CompletionScreen(onDone = { reset() }, onSecondary = { restart() })
        return
    }

    val sessionLeft = (totalSec - elapsedSec).coerceAtLeast(0)

    Box(modifier = Modifier.fillMaxSize()) {
        // Moduswechsel oben rechts – nur vor dem Start (sonst ablenkend).
        if (!running) {
            ModeSwitchButton(
                toStille = true,
                onClick = onSwitch,
                modifier = Modifier.align(Alignment.TopEnd).padding(12.dp),
            )
        }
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
/* ============================================================
   STILLE-MODUS (Meditation): reine Stille mit Anfang/Ende.
   Dauer 30 min (Kurz) / 60 min (Lang), ablaufender Ring,
   Startglocke + Endglocke. Erreichbar über das Symbol oben.
   ============================================================ */

private val STILLE_DURATIONS = listOf(
    Duration("Kurz", 30),
    Duration("Lang", 60),
)

@Composable
private fun StilleScreen(onSwitch: () -> Unit) {
    val context = LocalContext.current
    var duration by remember { mutableStateOf(loadLastStille(context)) }
    var running by remember { mutableStateOf(false) }
    var finished by remember { mutableStateOf(false) }
    var pausedOnce by remember { mutableStateOf(false) }
    var elapsedSec by remember { mutableIntStateOf(0) }
    var sessionEndAt by remember { mutableStateOf(0L) }

    val totalSec = duration.minutes * 60

    LaunchedEffect(running) {
        if (!running) return@LaunchedEffect
        while (true) {
            val remainingMs = sessionEndAt - SystemClock.elapsedRealtime()
            if (remainingMs <= 0L) {
                elapsedSec = totalSec
                running = false
                finished = true
                SoftChime.playFinish() // Endglocke
                return@LaunchedEffect
            }
            val e = (totalSec - ((remainingMs + 999L) / 1000L).toInt()).coerceIn(0, totalSec)
            if (e != elapsedSec) elapsedSec = e
            kotlinx.coroutines.delay(250L)
        }
    }

    KeepScreenOn(active = running)

    fun selectDuration(d: Duration) {
        duration = d; saveLastStille(context, d)
        running = false; finished = false; pausedOnce = false; elapsedSec = 0
    }
    fun toggle() {
        if (!running) {
            sessionEndAt = SystemClock.elapsedRealtime() + (totalSec - elapsedSec) * 1000L
            SoftChime.play() // Startglocke
        } else {
            pausedOnce = true
        }
        running = !running
    }
    fun reset() { running = false; finished = false; pausedOnce = false; elapsedSec = 0 }
    fun restart() {
        finished = false; pausedOnce = false; elapsedSec = 0
        sessionEndAt = SystemClock.elapsedRealtime() + totalSec * 1000L
        SoftChime.play(); running = true
    }

    if (finished) {
        CompletionScreen(onDone = { reset() }, onSecondary = { restart() })
        return
    }

    val leftSec = (totalSec - elapsedSec).coerceAtLeast(0)
    val fractionLeft = leftSec.toFloat() / totalSec.toFloat()

    Box(modifier = Modifier.fillMaxSize()) {
        if (!running) {
            ModeSwitchButton(
                toStille = false,
                onClick = onSwitch,
                modifier = Modifier.align(Alignment.TopEnd).padding(12.dp),
            )
        }
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            TextMMD(text = "Stille", fontSize = 22.sp, fontWeight = FontWeight.Medium)
            Spacer(Modifier.height(16.dp))
            DepletingRing(fractionLeft = fractionLeft, diameter = 260.dp) {
                TextMMD(text = formatTime(leftSec), fontSize = 48.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(28.dp))
            if (!running) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                ) {
                    STILLE_DURATIONS.forEach { d ->
                        DurationButton(label = d.label, selected = d == duration, onClick = { selectDuration(d) })
                    }
                }
                Spacer(Modifier.height(28.dp))
            }
            ButtonMMD(onClick = { toggle() }, modifier = Modifier.fillMaxWidth().height(72.dp)) {
                TextMMD(text = if (running) "Anhalten" else "Start", fontSize = 26.sp, fontWeight = FontWeight.Bold)
            }
            if (pausedOnce && !running) {
                Spacer(Modifier.height(16.dp))
                ButtonMMD(
                    onClick = { reset() },
                    modifier = Modifier.fillMaxWidth().height(64.dp),
                    colors = ButtonDefaultsMMD.outlinedButtonColors(),
                ) { TextMMD(text = "Zurücksetzen", fontSize = 22.sp) }
            }
        }
    }
}

/**
 * Moduswechsel-Symbol oben in der Ecke.
 * - im Atem-Modus (toStille=true): "ruhender Punkt" (Punkt im Kreis) -> Stille
 * - im Stille-Modus (toStille=false): Atem-Symbol (konzentrische Ringe) -> Atmen
 */
@Composable
private fun ModeSwitchButton(toStille: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val fg = MaterialTheme.colorScheme.onBackground
    ButtonMMD(
        onClick = onClick,
        modifier = modifier.size(48.dp),
        colors = ButtonDefaultsMMD.outlinedButtonColors(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) {
        Canvas(modifier = Modifier.size(24.dp)) {
            val r = size.minDimension / 2f
            if (toStille) {
                // Ruhender Punkt: ein umschließender Kreis + voller Punkt in der Mitte.
                drawCircle(color = fg, radius = r - 1.5f, style = Stroke(width = 2.5f))
                drawCircle(color = fg, radius = r * 0.32f)
            } else {
                // Atem-Symbol: zwei konzentrische Ringe + kleiner Mittelpunkt.
                drawCircle(color = fg, radius = r - 1.5f, style = Stroke(width = 2.5f))
                drawCircle(color = fg, radius = r * 0.55f, style = Stroke(width = 2.5f))
                drawCircle(color = fg, radius = r * 0.12f)
            }
        }
    }
}

private fun loadLastStille(context: Context): Duration {
    val prefs = context.getSharedPreferences("breath_prefs", Context.MODE_PRIVATE)
    val m = prefs.getInt("last_stille_min", STILLE_DURATIONS.first().minutes)
    return STILLE_DURATIONS.firstOrNull { it.minutes == m } ?: STILLE_DURATIONS.first()
}

private fun saveLastStille(context: Context, d: Duration) {
    context.getSharedPreferences("breath_prefs", Context.MODE_PRIVATE)
        .edit().putInt("last_stille_min", d.minutes).apply()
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
