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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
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
 * Vier Kreise über der Zeit zeigen den Fortschritt; bei Pausenphasen steht
 * zusätzlich "Durchatmen". Bei jedem Phasenwechsel ein sanfter Ton.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ThemeMMD {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    FocusTimerScreen()
                }
            }
        }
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
private fun FocusTimerScreen() {
    var preset by remember { mutableStateOf(PRESETS.first()) }
    var phase by remember { mutableIntStateOf(0) }          // 0..3
    var remainingMs by remember { mutableStateOf(PRESETS.first().focusMs()) }
    var running by remember { mutableStateOf(false) }
    var finished by remember { mutableStateOf(false) }      // Abschluss-Screen nach Phase 4

    fun phaseDurationMs(p: Preset, idx: Int): Long {
        return if (PHASE_IS_FOCUS[idx]) p.focusMs() else p.breakMs()
    }

    // Ein Timer-Lauf pro (laufend + Phase). Beim Ablauf: Ton, nächste Phase
    // automatisch starten – oder nach Phase 4 das Intervall beenden.
    DisposableEffect(running, phase, preset) {
        var timer: CountDownTimer? = null
        if (running) {
            timer = object : CountDownTimer(remainingMs, 1_000L) {
                override fun onTick(msLeft: Long) { remainingMs = msLeft }
                override fun onFinish() {
                    SoftChime.play() // sanfter Übergangston
                    if (phase < PHASE_IS_FOCUS.lastIndex) {
                        phase += 1
                        remainingMs = phaseDurationMs(preset, phase)
                        // running bleibt true -> nächste Phase läuft automatisch weiter
                    } else {
                        // Intervall fertig: Abschluss-Screen zeigen.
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

    // Abschluss-Screen nach dem vierten Phasenende.
    if (finished) {
        CompletionScreen(onDone = { reset() })
        return
    }

    val isBreak = !PHASE_IS_FOCUS[phase]

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // Vier Phasen-Kreise: aktuelle + erledigte gefüllt, kommende leer.
        PhaseDots(current = phase, total = PHASE_IS_FOCUS.size)

        Spacer(Modifier.height(20.dp))

        // "Durchatmen" nur in Pausenphasen; sonst Platzhalterhöhe halten.
        TextMMD(
            text = if (isBreak) "Durchatmen" else "",
            fontSize = 22.sp,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(8.dp))

        // Große Zeitanzeige MM:SS.
        TextMMD(
            text = formatTime(remainingMs),
            fontSize = 88.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(32.dp))

        // Zwei Intervall-Optionen.
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
        ) {
            PRESETS.forEach { p ->
                PresetButton(
                    label = p.label,
                    selected = p == preset,
                    onClick = { selectPreset(p) },
                )
            }
        }

        Spacer(Modifier.height(32.dp))

        ButtonMMD(
            onClick = { toggleRunning() },
            modifier = Modifier
                .fillMaxWidth()
                .height(72.dp),
        ) {
            TextMMD(text = if (running) "Anhalten" else "Start", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }

        Spacer(Modifier.height(16.dp))

        ButtonMMD(
            onClick = { reset() },
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) {
            TextMMD(text = "Zurücksetzen", fontSize = 22.sp)
        }
    }
}

/** Vier Kreise: Index < current oder == current gefüllt, sonst nur Umriss. */
@Composable
private fun PhaseDots(current: Int, total: Int) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        val fg = MaterialTheme.colorScheme.onBackground
        for (i in 0 until total) {
            val filled = i <= current
            Canvas(modifier = Modifier.size(20.dp)) {
                val r = size.minDimension / 2f
                if (filled) {
                    drawCircle(color = fg, radius = r)
                } else {
                    drawCircle(color = fg, radius = r - 1.5f, style = Stroke(width = 3f))
                }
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

/** Abschluss-Screen nach einem vollständigen Intervall. Ruhig, kein Jubel. */
@Composable
private fun CompletionScreen(onDone: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TextMMD(
            text = "Geschafft",
            fontSize = 44.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(48.dp))
        ButtonMMD(
            onClick = onDone,
            modifier = Modifier
                .fillMaxWidth()
                .height(72.dp),
        ) {
            TextMMD(text = "Beenden", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/** ms -> "MM:SS" (aufgerundet, damit die volle Minute beim Start erscheint). */
private fun formatTime(ms: Long): String {
    val totalSec = (ms + 999) / 1000
    val m = totalSec / 60
    val s = totalSec % 60
    return "%02d:%02d".format(m, s)
}
