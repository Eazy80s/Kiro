package com.example.focustimer

import android.os.Bundle
import android.os.CountDownTimer
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mudita.mmd.ThemeMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.text.TextMMD

/**
 * Fokus – ein minimalistischer Fokus-Timer im Stil der Mudita Mindful Design.
 * Eine Aufgabe, ein Bildschirm: Zeit wählen, starten, fertig.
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

/** Die wählbaren Fokus-Längen in Minuten. Bewusst wenige, klare Optionen. */
private val PRESETS_MIN = listOf(25, 15, 45)

@Composable
private fun FocusTimerScreen() {
    // Gewählte Länge (ms) und Restzeit (ms).
    var selectedMin by remember { mutableIntStateOf(PRESETS_MIN.first()) }
    var remainingMs by remember { mutableStateOf(PRESETS_MIN.first() * 60_000L) }
    var running by remember { mutableStateOf(false) }

    // Timer-Tick: zählt sekündlich herunter. Wird beim Verlassen sauber beendet.
    DisposableEffect(running, selectedMin) {
        var timer: CountDownTimer? = null
        if (running) {
            timer = object : CountDownTimer(remainingMs, 1_000L) {
                override fun onTick(msLeft: Long) { remainingMs = msLeft }
                override fun onFinish() { remainingMs = 0L; running = false }
            }.start()
        }
        onDispose { timer?.cancel() }
    }

    fun selectPreset(min: Int) {
        selectedMin = min
        running = false
        remainingMs = min * 60_000L
    }

    fun toggleRunning() {
        if (remainingMs <= 0L) remainingMs = selectedMin * 60_000L
        running = !running
    }

    fun reset() {
        running = false
        remainingMs = selectedMin * 60_000L
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // Große Zeitanzeige MM:SS.
        TextMMD(
            text = formatTime(remainingMs),
            fontSize = 88.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(32.dp))

        // Preset-Auswahl: wenige, klare Optionen nebeneinander.
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
        ) {
            PRESETS_MIN.forEach { min ->
                PresetButton(
                    label = "$min min",
                    selected = min == selectedMin,
                    onClick = { selectPreset(min) },
                )
            }
        }

        Spacer(Modifier.height(32.dp))

        // Hauptaktion: Start/Pause.
        ButtonMMD(
            onClick = { toggleRunning() },
            modifier = Modifier
                .fillMaxWidth()
                .height(72.dp),
        ) {
            TextMMD(text = if (running) "Pause" else "Start", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        }

        Spacer(Modifier.height(16.dp))

        // Zurücksetzen.
        ButtonMMD(
            onClick = { reset() },
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp),
        ) {
            TextMMD(text = "Zurücksetzen", fontSize = 22.sp)
        }
    }
}

/** Preset-Knopf: schlicht, der gewählte ist deutlich markiert. */
@Composable
private fun PresetButton(label: String, selected: Boolean, onClick: () -> Unit) {
    // Der aktive Preset wird invertiert (gefüllt) gezeigt; MMD kümmert sich um Schwarz/Weiß.
    ButtonMMD(
        onClick = onClick,
        enabled = true,
        modifier = Modifier.height(56.dp),
        colors = if (selected) {
            com.mudita.mmd.components.buttons.ButtonDefaultsMMD.buttonColors()
        } else {
            com.mudita.mmd.components.buttons.ButtonDefaultsMMD.outlinedButtonColors()
        },
    ) {
        TextMMD(text = label, fontSize = 18.sp)
    }
}

/** ms -> "MM:SS". */
private fun formatTime(ms: Long): String {
    val totalSec = (ms + 999) / 1000 // aufrunden, damit 25:00 statt 24:59 beim Start
    val m = totalSec / 60
    val s = totalSec % 60
    return "%02d:%02d".format(m, s)
}
