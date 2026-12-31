package com.example.kraft

import android.os.Bundle
import android.os.SystemClock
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardOptions
import com.example.einkcore.CompletionScreen
import com.example.einkcore.DepletingRing
import com.example.einkcore.IconButtonMMD
import com.example.einkcore.KeepScreenOn
import com.example.einkcore.SoftChime
import com.mudita.mmd.ThemeMMD
import com.mudita.mmd.components.buttons.ButtonDefaultsMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.text.TextMMD
import com.mudita.mmd.components.text_field.TextFieldMMD

/** Feste Satzpause in Sekunden – bewusst nicht einstellbar. */
private const val REST_SECONDS = 90

/** Gewichtsschritt (kg) und Wiederholungsschritt für die +/−-Knöpfe. */
private const val WEIGHT_STEP = 0.5
private const val REP_STEP = 1

/**
 * Kraft – ein minimalistischer Trainings-Logger im Stil der Mudita Mindful Design.
 *
 * Man trainiert immer aus einem gespeicherten Training heraus (kein freies
 * Training). Beim Ausführen erscheint je ein Satz groß im Vollbild; "Weiter"
 * führt zur 90-s-Pause, danach zum nächsten Satz. Alle Sätze abgehakt → Geschafft.
 * "Speichern" überschreibt das Training mit den heute gemachten Werten.
 * Rein lokal, Einheit fix kg.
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

/** Welcher Bildschirm gerade sichtbar ist. */
private sealed interface Screen {
    data object Home : Screen
    data object Create : Screen
    data class Run(val workout: Workout) : Screen
}

@Composable
private fun AppRoot() {
    val context = LocalContext.current
    val store = remember { WorkoutStore(context) }
    val workouts = remember { mutableStateListOf<Workout>().apply { addAll(store.loadAll()) } }
    var screen by remember { mutableStateOf<Screen>(Screen.Home) }

    fun refresh() { workouts.clear(); workouts.addAll(store.loadAll()) }

    when (val s = screen) {
        is Screen.Home -> HomeScreen(
            workouts = workouts,
            onStart = { screen = Screen.Run(it) },
            onCreate = { screen = Screen.Create },
            onDelete = { store.delete(it.name); refresh() },
        )
        is Screen.Create -> CreateScreen(
            onCancel = { screen = Screen.Home },
            onSave = { workout ->
                store.save(workout)
                refresh()
                screen = Screen.Home
            },
            nameTaken = { store.exists(it) },
        )
        is Screen.Run -> RunScreen(
            workout = s.workout,
            onExit = { screen = Screen.Home },
            onSaveTemplate = { updated ->
                store.save(updated)   // überschreibt das Training mit heutigen Werten
                refresh()
                screen = Screen.Home
            },
        )
    }
}

/* ============================================================
   STARTBILDSCHIRM – Liste der Trainings, + zum Anlegen.
   ============================================================ */

@Composable
private fun HomeScreen(
    workouts: List<Workout>,
    onStart: (Workout) -> Unit,
    onCreate: () -> Unit,
    onDelete: (Workout) -> Unit,
) {
    Box(modifier = Modifier.fillMaxSize()) {
        // Oben rechts: neues Training anlegen (wie in allen Apps ein Ecken-Knopf).
        IconButtonMMD(
            onClick = onCreate,
            modifier = Modifier.align(Alignment.TopEnd).padding(10.dp),
        ) { PlusIcon() }

        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(4.dp))
            TextMMD(text = "Kraft", fontSize = 28.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(16.dp))

            if (workouts.isEmpty()) {
                Spacer(Modifier.height(32.dp))
                TextMMD(text = "Noch kein Training.", fontSize = 18.sp)
                Spacer(Modifier.height(8.dp))
                TextMMD(text = "Oben rechts mit + anlegen.", fontSize = 16.sp)
            } else {
                LazyColumn(modifier = Modifier.fillMaxWidth()) {
                    items(workouts) { w ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ButtonMMD(
                                onClick = { onStart(w) },
                                modifier = Modifier.weight(1f).height(60.dp),
                            ) {
                                TextMMD(
                                    text = w.name,
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            IconButtonMMD(onClick = { onDelete(w) }, size = 44.dp) { RemoveIcon() }
                        }
                    }
                }
            }
        }
    }
}

/* ============================================================
   TRAINING ANLEGEN – Name + Übungen (Name, Gewicht, Sätze, Wdh).
   ============================================================ */

/** Veränderliche Übung während des Anlegens. */
private class DraftExercise(
    name: String = "",
    weight: Double = 20.0,
    sets: Int = 3,
    reps: Int = 10,
) {
    var name by mutableStateOf(name)
    var weight by mutableStateOf(weight)
    var sets by mutableIntStateOf(sets)
    var reps by mutableIntStateOf(reps)

    fun toExercise() = Exercise(name.trim(), weight, sets, reps)
    fun isValid() = name.trim().isNotEmpty()
}

@Composable
private fun CreateScreen(
    onCancel: () -> Unit,
    onSave: (Workout) -> Unit,
    nameTaken: (String) -> Boolean,
) {
    var workoutName by remember { mutableStateOf("") }
    val drafts = remember { mutableStateListOf(DraftExercise()) }
    var error by remember { mutableStateOf("") }

    val trimmedName = workoutName.trim()
    val canSave = trimmedName.isNotEmpty() && drafts.any { it.isValid() }

    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        TextMMD(text = "Neues Training", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp))

        TextFieldMMD(
            value = workoutName,
            onValueChange = { workoutName = it.replace("\n", ""); error = "" },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            placeholder = { TextMMD("Name des Trainings", fontSize = 18.sp) },
        )
        Spacer(Modifier.height(12.dp))

        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
            items(drafts) { d ->
                ExerciseEditor(
                    draft = d,
                    onRemove = { if (drafts.size > 1) drafts.remove(d) },
                    canRemove = drafts.size > 1,
                )
            }
            item {
                Spacer(Modifier.height(8.dp))
                ButtonMMD(
                    onClick = { drafts.add(DraftExercise()) },
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                    colors = ButtonDefaultsMMD.outlinedButtonColors(),
                ) { TextMMD("+ Übung", fontSize = 18.sp) }
            }
        }

        if (error.isNotEmpty()) {
            TextMMD(text = error, fontSize = 15.sp)
            Spacer(Modifier.height(6.dp))
        }

        ButtonMMD(
            onClick = {
                when {
                    trimmedName.isEmpty() -> error = "Bitte einen Namen eingeben."
                    nameTaken(trimmedName) -> error = "Name schon vergeben."
                    else -> onSave(Workout(trimmedName, drafts.filter { it.isValid() }.map { it.toExercise() }))
                }
            },
            enabled = canSave,
            modifier = Modifier.fillMaxWidth().height(60.dp),
        ) { TextMMD("Speichern", fontSize = 22.sp, fontWeight = FontWeight.Bold) }
        Spacer(Modifier.height(10.dp))
        ButtonMMD(
            onClick = onCancel,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) { TextMMD("Abbrechen", fontSize = 18.sp) }
    }
}

/** Editor-Block für eine Übung beim Anlegen: Name + drei Stepper. */
@Composable
private fun ExerciseEditor(draft: DraftExercise, onRemove: () -> Unit, canRemove: Boolean) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextFieldMMD(
                value = draft.name,
                onValueChange = { draft.name = it.replace("\n", "") },
                modifier = Modifier.weight(1f),
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                placeholder = { TextMMD("Übung", fontSize = 17.sp) },
            )
            if (canRemove) {
                Spacer(Modifier.width(8.dp))
                IconButtonMMD(onClick = onRemove, size = 40.dp) { RemoveIcon() }
            }
        }
        Spacer(Modifier.height(8.dp))
        Stepper(
            label = "Gewicht",
            value = formatWeight(draft.weight) + " kg",
            onMinus = { draft.weight = (draft.weight - WEIGHT_STEP).coerceAtLeast(0.0) },
            onPlus = { draft.weight += WEIGHT_STEP },
        )
        Spacer(Modifier.height(6.dp))
        Stepper(
            label = "Sätze",
            value = draft.sets.toString(),
            onMinus = { draft.sets = (draft.sets - 1).coerceAtLeast(1) },
            onPlus = { draft.sets += 1 },
        )
        Spacer(Modifier.height(6.dp))
        Stepper(
            label = "Wdh",
            value = draft.reps.toString(),
            onMinus = { draft.reps = (draft.reps - REP_STEP).coerceAtLeast(1) },
            onPlus = { draft.reps += REP_STEP },
        )
    }
}

/** Zeile mit Label links, −  Wert  + rechts. */
@Composable
private fun Stepper(label: String, value: String, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        TextMMD(text = label, fontSize = 16.sp, modifier = Modifier.weight(1f))
        StepButton("−", onMinus)
        TextMMD(
            text = value,
            fontSize = 18.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center,
            modifier = Modifier.width(96.dp),
        )
        StepButton("+", onPlus)
    }
}

@Composable
private fun StepButton(symbol: String, onClick: () -> Unit) {
    ButtonMMD(
        onClick = onClick,
        modifier = Modifier.size(52.dp),
        colors = ButtonDefaultsMMD.outlinedButtonColors(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) { TextMMD(text = symbol, fontSize = 26.sp, fontWeight = FontWeight.Bold) }
}

/* ============================================================
   TRAINING AUSFÜHREN – je ein Satz groß, dann 90-s-Pause.
   ============================================================ */

/** Ein konkreter, auszuführender Satz (abgeleitet aus den Übungen). */
private class LiveSet(
    val exerciseIndex: Int,
    val exerciseName: String,
    val setNumber: Int,      // 1-basiert innerhalb der Übung
    val setsTotal: Int,
    val templateWeight: Double,
    val templateReps: Int,
) {
    var weight by mutableStateOf(templateWeight)
    var reps by mutableIntStateOf(templateReps)
}

/** Phase innerhalb des Laufs. */
private enum class RunPhase { SET, REST, DONE }

@Composable
private fun RunScreen(
    workout: Workout,
    onExit: () -> Unit,
    onSaveTemplate: (Workout) -> Unit,
) {
    val context = LocalContext.current

    // Alle Sätze flach ausrollen, in Reihenfolge der Übungen.
    val sets = remember(workout) {
        buildList {
            workout.exercises.forEachIndexed { ei, e ->
                for (s in 1..e.sets) {
                    add(LiveSet(ei, e.name, s, e.sets, e.weight, e.reps))
                }
            }
        }
    }

    var index by remember { mutableIntStateOf(0) }
    var phase by remember { mutableStateOf(if (sets.isEmpty()) RunPhase.DONE else RunPhase.SET) }

    KeepScreenOn(active = phase != RunPhase.DONE)

    // Abgeschlossen: Werte je Übung aus dem jeweils letzten gemachten Satz ziehen
    // und als überschriebene Vorlage anbieten.
    if (phase == RunPhase.DONE) {
        val updatedExercises = workout.exercises.mapIndexed { ei, e ->
            val last = sets.lastOrNull { it.exerciseIndex == ei }
            if (last != null) e.copy(weight = last.weight, reps = last.reps) else e
        }
        LaunchedEffect(Unit) { SoftChime.playFinish() }
        CompletionScreen(
            onDone = onExit,                                   // verwerfen, zurück
            onSecondary = { onSaveTemplate(Workout(workout.name, updatedExercises)) }, // Vorlage überschreiben
            secondaryLabel = "Speichern",
        )
        return
    }

    fun advance() {
        if (index >= sets.lastIndex) {
            phase = RunPhase.DONE          // letzter Satz: keine Pause mehr
        } else {
            phase = RunPhase.REST
        }
    }

    when (phase) {
        RunPhase.SET -> {
            val set = sets[index]
            SetScreen(
                set = set,
                overallIndex = index,
                overallTotal = sets.size,
                onWeightMinus = { set.weight = (set.weight - WEIGHT_STEP).coerceAtLeast(0.0) },
                onWeightPlus = { set.weight += WEIGHT_STEP },
                onRepsMinus = { set.reps = (set.reps - REP_STEP).coerceAtLeast(0) },
                onRepsPlus = { set.reps += REP_STEP },
                onNext = { advance() },
                onQuit = onExit,
            )
        }
        RunPhase.REST -> {
            RestScreen(
                onFinished = { index += 1; phase = RunPhase.SET },
                onSkip = { index += 1; phase = RunPhase.SET },
            )
        }
        RunPhase.DONE -> { /* oben behandelt */ }
    }
}

@Composable
private fun SetScreen(
    set: LiveSet,
    overallIndex: Int,
    overallTotal: Int,
    onWeightMinus: () -> Unit,
    onWeightPlus: () -> Unit,
    onRepsMinus: () -> Unit,
    onRepsPlus: () -> Unit,
    onNext: () -> Unit,
    onQuit: () -> Unit,
) {
    Box(modifier = Modifier.fillMaxSize()) {
        // Oben rechts: Training abbrechen (verwerfen).
        IconButtonMMD(
            onClick = onQuit,
            modifier = Modifier.align(Alignment.TopEnd).padding(10.dp),
        ) { RemoveIcon() }

        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            // Fortschritt dezent.
            TextMMD(text = "Satz ${overallIndex + 1} von $overallTotal", fontSize = 16.sp)
            Spacer(Modifier.height(8.dp))

            TextMMD(
                text = set.exerciseName,
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            TextMMD(text = "Satz ${set.setNumber} / ${set.setsTotal}", fontSize = 18.sp)
            Spacer(Modifier.height(6.dp))
            // "Letztes Mal" = der gespeicherte Vorlagenwert (womit du gestartet bist).
            TextMMD(
                text = "Letztes Mal: ${formatWeight(set.templateWeight)} kg × ${set.templateReps}",
                fontSize = 15.sp,
            )

            Spacer(Modifier.height(28.dp))

            Stepper(
                label = "Gewicht",
                value = formatWeight(set.weight) + " kg",
                onMinus = onWeightMinus,
                onPlus = onWeightPlus,
            )
            Spacer(Modifier.height(10.dp))
            Stepper(
                label = "Wdh",
                value = set.reps.toString(),
                onMinus = onRepsMinus,
                onPlus = onRepsPlus,
            )

            Spacer(Modifier.height(36.dp))

            val last = overallIndex >= overallTotal - 1
            ButtonMMD(onClick = onNext, modifier = Modifier.fillMaxWidth().height(72.dp)) {
                TextMMD(
                    text = if (last) "Fertig" else "Weiter",
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

@Composable
private fun RestScreen(onFinished: () -> Unit, onSkip: () -> Unit) {
    var remaining by remember { mutableIntStateOf(REST_SECONDS) }
    var endAt by remember { mutableStateOf(0L) }

    // Zeitstempel-basiert: läuft auch bei Bildschirm-aus korrekt weiter.
    LaunchedEffect(Unit) {
        SoftChime.play()                                 // Pausenbeginn
        endAt = SystemClock.elapsedRealtime() + REST_SECONDS * 1000L
        while (true) {
            val leftMs = endAt - SystemClock.elapsedRealtime()
            if (leftMs <= 0L) {
                remaining = 0
                SoftChime.playFinish()                   // Pausenende
                onFinished()
                return@LaunchedEffect
            }
            remaining = ((leftMs + 999L) / 1000L).toInt()
            val into = leftMs % 1000L
            kotlinx.coroutines.delay(if (into == 0L) 1000L else into)
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TextMMD(text = "Pause", fontSize = 22.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(16.dp))
        DepletingRing(fractionLeft = remaining.toFloat() / REST_SECONDS, diameter = 240.dp) {
            TextMMD(text = formatTime(remaining), fontSize = 52.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(32.dp))
        ButtonMMD(
            onClick = onSkip,
            modifier = Modifier.fillMaxWidth().height(60.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) { TextMMD("Überspringen", fontSize = 20.sp) }
    }
}

/* ---------- gezeichnete Icons ---------- */

@Composable private fun PlusIcon() {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = Modifier.size(22.dp)) {
        val p = size.width * 0.18f
        val cx = size.width / 2f; val cy = size.height / 2f
        drawLine(color = fg, start = Offset(cx, p), end = Offset(cx, size.height - p), strokeWidth = 3.5f)
        drawLine(color = fg, start = Offset(p, cy), end = Offset(size.width - p, cy), strokeWidth = 3.5f)
    }
}

@Composable private fun RemoveIcon() {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = Modifier.size(18.dp)) {
        val p = size.width * 0.22f
        drawLine(color = fg, start = Offset(p, p), end = Offset(size.width - p, size.height - p), strokeWidth = 3f)
        drawLine(color = fg, start = Offset(size.width - p, p), end = Offset(p, size.height - p), strokeWidth = 3f)
    }
}

/* ---------- Format-Helfer ---------- */

/** "80.0" -> "80", "82.5" -> "82,5" (deutsches Komma). */
private fun formatWeight(v: Double): String {
    val s = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
    return s.replace(".", ",")
}

/** Sekunden -> "M:SS". */
private fun formatTime(sec: Int): String {
    val m = sec / 60
    val s = sec % 60
    return "%d:%02d".format(m, s)
}
