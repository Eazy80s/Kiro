package com.example.lcd

import android.os.Bundle
import android.os.SystemClock
import android.view.KeyEvent as AndroidKeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.nativeKeyCode
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.shape.RoundedCornerShape

/**
 * LCD – eine Stoppuhr/Timer-Spielerei im Nokia-3310-LCD-Look, gedacht fürs
 * Dumber Mini (Tastentelefon mit T9). Bedient über physische Tasten:
 *
 *   Zifferntasten 0–9 .... im Timer-Modus die Dauer eintippen (MM:SS)
 *   OK / Mitte / Enter .... Start / Stopp
 *   # ..................... zwischen Stoppuhr und Timer wechseln
 *   * / C / Löschen ....... Zurücksetzen (Stoppuhr) bzw. Eingabe löschen (Timer)
 *
 * Zur Bedienbarkeit im Emulator reagiert ein Tipp auf die Anzeige wie OK.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContent { LcdApp() }
    }
}

private enum class Mode { STOPWATCH, TIMER }

@Composable
private fun LcdApp() {
    var mode by remember { mutableStateOf(Mode.STOPWATCH) }

    // --- Stoppuhr ---
    var swRunning by remember { mutableStateOf(false) }
    var swBaseElapsed by remember { mutableLongStateOf(0L) }   // bereits gesammelte ms
    var swStartAt by remember { mutableLongStateOf(0L) }       // Start der laufenden Phase
    var swNow by remember { mutableLongStateOf(0L) }           // Tick-Trigger

    fun swElapsedMs(): Long =
        swBaseElapsed + if (swRunning) (SystemClock.elapsedRealtime() - swStartAt) else 0L

    LaunchedEffect(swRunning) {
        while (swRunning) {
            swNow = SystemClock.elapsedRealtime()
            kotlinx.coroutines.delay(200L)
        }
    }

    // --- Timer ---
    var timerRunning by remember { mutableStateOf(false) }
    var timerEntrySec by remember { mutableIntStateOf(0) }     // eingetippte Dauer (s)
    var timerEndAt by remember { mutableLongStateOf(0L) }
    var timerRemainMs by remember { mutableLongStateOf(0L) }
    var entryDigits by remember { mutableStateOf("") }          // bis zu 4 Ziffern MMSS

    LaunchedEffect(timerRunning) {
        while (timerRunning) {
            val left = timerEndAt - SystemClock.elapsedRealtime()
            if (left <= 0L) {
                timerRemainMs = 0L
                timerRunning = false
                Beep.alarm()
                break
            }
            timerRemainMs = left
            val into = left % 1000L
            kotlinx.coroutines.delay(if (into == 0L) 1000L else into)
        }
    }

    // Eingetippte Ziffern -> Sekunden (MMSS, letzte zwei = Sekunden).
    fun digitsToSec(d: String): Int {
        if (d.isEmpty()) return 0
        val padded = d.padStart(4, '0').takeLast(4)
        val mm = padded.substring(0, 2).toInt()
        val ss = padded.substring(2, 4).toInt()
        return mm * 60 + ss.coerceAtMost(59)
    }

    // --- Aktionen ---
    fun toggleStart() {
        when (mode) {
            Mode.STOPWATCH -> {
                if (swRunning) {
                    swBaseElapsed = swElapsedMs()
                    swRunning = false
                } else {
                    swStartAt = SystemClock.elapsedRealtime()
                    swRunning = true
                }
            }
            Mode.TIMER -> {
                if (timerRunning) {
                    timerRunning = false
                } else {
                    val sec = if (entryDigits.isNotEmpty()) digitsToSec(entryDigits) else timerEntrySec
                    if (sec > 0) {
                        timerEntrySec = sec
                        timerEndAt = SystemClock.elapsedRealtime() +
                            (if (timerRemainMs > 0 && entryDigits.isEmpty()) timerRemainMs else sec * 1000L)
                        entryDigits = ""
                        timerRunning = true
                    }
                }
            }
        }
    }

    fun resetOrClear() {
        when (mode) {
            Mode.STOPWATCH -> { swRunning = false; swBaseElapsed = 0L; swNow = 0L }
            Mode.TIMER -> {
                if (timerRunning) timerRunning = false
                entryDigits = ""; timerRemainMs = 0L; timerEntrySec = 0
            }
        }
    }

    fun switchMode() {
        mode = if (mode == Mode.STOPWATCH) Mode.TIMER else Mode.STOPWATCH
    }

    fun typeDigit(c: Char) {
        if (mode != Mode.TIMER || timerRunning) return
        if (entryDigits.length >= 4) return
        // führende Null nicht sammeln, solange nichts getippt wurde
        if (entryDigits.isEmpty() && c == '0') return
        entryDigits += c
    }

    // --- Anzeige-Text bestimmen ---
    // swNow wird im Lauf alle 200 ms aktualisiert und löst so die Neuberechnung
    // aus; der tatsächliche Wert kommt aus swElapsedMs().
    @Suppress("UNUSED_EXPRESSION") swNow
    val swMs = swElapsedMs()
    val displayText: String
    val colonOn: Boolean
    when (mode) {
        Mode.STOPWATCH -> {
            displayText = formatMMSS(swMs, roundUp = false)
            colonOn = !swRunning || (swMs / 500L) % 2L == 0L   // blinkt im Lauf
        }
        Mode.TIMER -> {
            displayText = when {
                timerRunning -> formatMMSS(timerRemainMs)
                entryDigits.isNotEmpty() -> formatEntry(entryDigits)
                timerEntrySec > 0 -> formatMMSS(timerEntrySec * 1000L)
                else -> "00:00"
            }
            colonOn = !timerRunning || (timerRemainMs / 500L) % 2L == 0L
        }
    }

    // --- Tasten abfangen ---
    val focusRequester = remember { FocusRequester() }
    LaunchedEffect(Unit) { focusRequester.requestFocus() }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(LcdBackground)
            .focusRequester(focusRequester)
            .focusable()
            .onKeyEvent { ev ->
                if (ev.type != KeyEventType.KeyDown) return@onKeyEvent false
                when (ev.key) {
                    Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> { toggleStart(); true }
                    Key.Pound -> { switchMode(); true }
                    Key.Backspace, Key.Delete, Key.Clear -> { resetOrClear(); true }
                    Key.Zero, Key.NumPad0 -> { typeDigit('0'); true }
                    Key.One, Key.NumPad1 -> { typeDigit('1'); true }
                    Key.Two, Key.NumPad2 -> { typeDigit('2'); true }
                    Key.Three, Key.NumPad3 -> { typeDigit('3'); true }
                    Key.Four, Key.NumPad4 -> { typeDigit('4'); true }
                    Key.Five, Key.NumPad5 -> { typeDigit('5'); true }
                    Key.Six, Key.NumPad6 -> { typeDigit('6'); true }
                    Key.Seven, Key.NumPad7 -> { typeDigit('7'); true }
                    Key.Eight, Key.NumPad8 -> { typeDigit('8'); true }
                    Key.Nine, Key.NumPad9 -> { typeDigit('9'); true }
                    else -> {
                        // Tasten ohne Compose-Konstante über den nativen KeyCode:
                        // * = Reset/Löschen, linker Softkey = Modus, rechter = Reset.
                        when (ev.key.nativeKeyCode) {
                            AndroidKeyEvent.KEYCODE_STAR -> { resetOrClear(); true }
                            AndroidKeyEvent.KEYCODE_SOFT_LEFT -> { switchMode(); true }
                            AndroidKeyEvent.KEYCODE_SOFT_RIGHT -> { resetOrClear(); true }
                            else -> false
                        }
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        LcdScreen(
            mode = mode,
            displayText = displayText,
            colonOn = colonOn,
            running = if (mode == Mode.STOPWATCH) swRunning else timerRunning,
            onTapDisplay = { toggleStart() },
        )
    }
}

/** Der sichtbare LCD-Inhalt: Statuszeile, großer Timer, Modus-Wort. */
@Composable
private fun LcdScreen(
    mode: Mode,
    displayText: String,
    colonOn: Boolean,
    running: Boolean,
    onTapDisplay: () -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp, vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        StatusBar()
        Spacer(Modifier.height(10.dp))

        // Eingelassenes Display mit dünnem Rahmen.
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .clip(RoundedCornerShape(10.dp))
                .background(LcdBackground),
            contentAlignment = Alignment.Center,
        ) {
            DisplayFrame()
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                // Modus-Wort oben im Display, im gleichen Retro-Ton.
                LcdLabel(if (mode == Mode.STOPWATCH) "STOPPUHR" else "TIMER")
                Spacer(Modifier.height(18.dp))
                Box(
                    modifier = Modifier.clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onTapDisplay,
                    )
                ) {
                    LcdClock(text = displayText, colonOn = colonOn)
                }
                Spacer(Modifier.height(16.dp))
                LcdLabel(if (running) "LAEUFT" else "BEREIT")
            }
        }

        Spacer(Modifier.height(10.dp))
        // Footer-Zeichen wie auf alten Displays (dezent), ohne Tastenhilfe.
        LcdLabel("- NOKIA-STYLE -", small = true)
    }
}

/** Dünner Displayrahmen als gezeichnetes Rechteck. */
@Composable
private fun DisplayFrame() {
    Canvas(modifier = Modifier.fillMaxSize()) {
        val inset = 3f
        drawRoundRect(
            color = LcdActive.copy(alpha = 0.35f),
            topLeft = Offset(inset, inset),
            size = Size(size.width - inset * 2, size.height - inset * 2),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(14f, 14f),
            style = Stroke(width = 2f),
        )
    }
}

/** Kleine Nokia-Statuszeile: Signalbalken links, Akku rechts (rein Deko). */
@Composable
private fun StatusBar() {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Signalbalken ▂▄▆█
        Canvas(modifier = Modifier.width(44.dp).height(20.dp)) {
            val barW = size.width / 6f
            val heights = listOf(0.35f, 0.55f, 0.75f, 1.0f)
            heights.forEachIndexed { i, hf ->
                val x = i * (barW * 1.2f)
                val bh = size.height * hf
                drawRect(
                    color = LcdActive,
                    topLeft = Offset(x, size.height - bh),
                    size = Size(barW, bh),
                )
            }
        }
        // Akku-Symbol
        Canvas(modifier = Modifier.width(34.dp).height(18.dp)) {
            val bodyW = size.width * 0.82f
            drawRect(color = LcdActive, topLeft = Offset(0f, 0f), size = Size(bodyW, size.height), style = Stroke(width = 2f))
            // Pluspol
            drawRect(color = LcdActive, topLeft = Offset(bodyW, size.height * 0.3f), size = Size(size.width - bodyW, size.height * 0.4f))
            // Füllstand (3 von 4 "voll")
            val pad = 3f
            val innerW = (bodyW - pad * 2) * 0.75f
            drawRect(color = LcdActive, topLeft = Offset(pad, pad), size = Size(innerW, size.height - pad * 2))
        }
    }
}

/** Retro-Label in Monospace, im dunklen LCD-Ton. */
@Composable
private fun LcdLabel(text: String, small: Boolean = false) {
    androidx.compose.material3.Text(
        text = text,
        color = LcdActive,
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Bold,
        fontSize = if (small) 13.sp else 17.sp,
        letterSpacing = 3.sp,
    )
}

/* ---------- Helfer ---------- */

/**
 * ms -> "MM:SS" (begrenzt auf 99:59).
 * [roundUp]=false (Stoppuhr, hochzählend): abrunden, Start bei 00:00.
 * [roundUp]=true (Timer, runterzählend): aufrunden, zeigt die volle Restsekunde.
 */
private fun formatMMSS(ms: Long, roundUp: Boolean = true): String {
    val totalSec = (if (roundUp) (ms + 999L) / 1000L else ms / 1000L).coerceAtLeast(0L)
    val m = (totalSec / 60).coerceAtMost(99)
    val s = totalSec % 60
    return "%02d:%02d".format(m, s)
}

/** Eingetippte Ziffern als "MM:SS" darstellen (rechtsbündig aufgefüllt). */
private fun formatEntry(digits: String): String {
    val padded = digits.padStart(4, '0').takeLast(4)
    return padded.substring(0, 2) + ":" + padded.substring(2, 4)
}
