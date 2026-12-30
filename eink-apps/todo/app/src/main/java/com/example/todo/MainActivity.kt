package com.example.todo

import android.os.Bundle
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.KeyboardOptions
import com.example.einkcore.CompletionScreen
import com.example.einkcore.SoftChime
import com.mudita.mmd.ThemeMMD
import com.mudita.mmd.components.buttons.ButtonDefaultsMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.checkbox.CheckboxMMD
import com.mudita.mmd.components.text.TextMMD
import com.mudita.mmd.components.text_field.TextFieldMMD

/** Max. Einträge – bewusst knapp, damit Aufgaben kurz und erledigbar bleiben. */
private const val MAX_ITEMS = 7

/**
 * To Do – eine schlichte Aufgaben-/Einkaufsliste im Stil der Mudita Mindful Design.
 * Einträge kurz halten (max. 7, einzeilig). Alle abgehakt → "Geschafft".
 * Listen lassen sich benannt speichern und als Vorlage wieder laden.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ThemeMMD {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    TodoScreen()
                }
            }
        }
    }
}

private enum class Overlay { NONE, SAVE, LOAD }

@Composable
private fun TodoScreen() {
    val context = LocalContext.current
    val store = remember { TodoStore(context) }
    val items = remember { mutableStateListOf<Item>().apply { addAll(store.loadWorking()) } }
    var input by remember { mutableStateOf("") }
    var listName by remember { mutableStateOf(store.loadWorkingName()) }
    var overlay by remember { mutableStateOf(Overlay.NONE) }
    // Namen gespeicherter Listen (für das Lade-Overlay).
    val savedNames = remember { mutableStateListOf<String>().apply { addAll(store.savedNames()) } }

    fun persistWorking() = store.saveWorking(items.toList(), listName)

    fun addItem() {
        val t = input.trim().replace("\n", " ")
        if (t.isEmpty() || items.size >= MAX_ITEMS) return
        items.add(Item(t, false))
        input = ""
        persistWorking()
    }

    fun toggle(index: Int) {
        if (index !in items.indices) return
        items[index] = items[index].copy(done = !items[index].done)
        persistWorking()
    }

    fun removeItem(index: Int) {
        if (index in items.indices) { items.removeAt(index); persistWorking() }
    }

    // Abschluss, wenn mindestens ein Eintrag existiert und alle abgehakt sind.
    val allDone = items.isNotEmpty() && items.all { it.done }
    if (allDone) {
        remember { SoftChime.playFinish(); true }
        CompletionScreen(
            onDone = { items.clear(); persistWorking() },         // leeren
            onRepeat = {                                           // alle wieder offen
                for (i in items.indices) items[i] = items[i].copy(done = false)
                persistWorking()
            },
        )
        return
    }

    // Overlays (Speichern / Laden) über den Hauptbildschirm.
    when (overlay) {
        Overlay.SAVE -> {
            SaveOverlay(
                defaultName = listName,
                onCancel = { overlay = Overlay.NONE },
                onSave = { name ->
                    store.saveNamedList(name, items.toList())
                    savedNames.clear(); savedNames.addAll(store.savedNames())
                    listName = name
                    persistWorking()
                    overlay = Overlay.NONE
                },
            )
            return
        }
        Overlay.LOAD -> {
            LoadOverlay(
                names = savedNames,
                onCancel = { overlay = Overlay.NONE },
                onPick = { name ->
                    // Vorlage laden: alle Punkte offen (Haken werden NICHT übernommen).
                    val loaded = store.loadNamedList(name).map { it.copy(done = false) }
                    items.clear(); items.addAll(loaded)
                    listName = name
                    persistWorking()
                    overlay = Overlay.NONE
                },
                onDelete = { name ->
                    store.deleteNamedList(name)
                    savedNames.clear(); savedNames.addAll(store.savedNames())
                },
            )
            return
        }
        Overlay.NONE -> { /* Hauptbildschirm unten */ }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        // Oben rechts: Speichern- und Laden-Symbol.
        Row(modifier = Modifier.align(Alignment.TopEnd).padding(10.dp)) {
            IconSquare(onClick = { overlay = Overlay.SAVE }) { SaveIcon() }
            Spacer(Modifier.width(8.dp))
            IconSquare(onClick = {
                savedNames.clear(); savedNames.addAll(store.savedNames())
                overlay = Overlay.LOAD
            }) { LoadIcon() }
        }

        Column(
            modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(4.dp))
            // Titel: Name der geladenen/gespeicherten Liste, sonst "To Do".
            TextMMD(
                text = if (listName.isNotBlank()) listName else "To Do",
                fontSize = 28.sp,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(12.dp))

            // Eingabe (einzeilig) + Hinzufügen; bei 7 Einträgen gesperrt.
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextFieldMMD(
                    value = input,
                    onValueChange = { input = it.replace("\n", "") }, // keine Zeilenumbrüche
                    modifier = Modifier.weight(1f),
                    enabled = items.size < MAX_ITEMS,
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    placeholder = {
                        TextMMD(
                            if (items.size < MAX_ITEMS) "Neuer Eintrag …" else "Liste voll (max. 7)",
                            fontSize = 18.sp,
                        )
                    },
                )
                Spacer(Modifier.width(10.dp))
                ButtonMMD(
                    onClick = { addItem() },
                    enabled = items.size < MAX_ITEMS,
                    modifier = Modifier.height(56.dp),
                ) {
                    TextMMD(text = "+", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                }
            }

            Spacer(Modifier.height(10.dp))

            if (items.isEmpty()) {
                Spacer(Modifier.height(32.dp))
                TextMMD(text = "Noch nichts auf der Liste.", fontSize = 18.sp)
            } else {
                // Enge Abstände, damit 7 Einträge ohne Scrollen passen.
                Column(modifier = Modifier.fillMaxWidth()) {
                    items.forEachIndexed { index, item ->
                        ItemRow(
                            item = item,
                            onToggle = { toggle(index) },
                            onRemove = { removeItem(index) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ItemRow(item: Item, onToggle: () -> Unit, onRemove: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CheckboxMMD(checked = item.done, onCheckedChange = { onToggle() })
        Spacer(Modifier.width(10.dp))
        TextMMD(
            text = item.text,
            fontSize = 19.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
            textDecoration = if (item.done) TextDecoration.LineThrough else TextDecoration.None,
        )
        Spacer(Modifier.width(8.dp))
        // Entfernen (X) ganz rechts.
        IconSquare(onClick = onRemove, size = 40) { RemoveIcon() }
    }
}

/* ---------- Overlays ---------- */

@Composable
private fun SaveOverlay(defaultName: String, onCancel: () -> Unit, onSave: (String) -> Unit) {
    var name by remember { mutableStateOf(defaultName) }
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        TextMMD(text = "Liste speichern", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(20.dp))
        TextFieldMMD(
            value = name,
            onValueChange = { name = it.replace("\n", "") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = { TextMMD("Name der Liste", fontSize = 18.sp) },
        )
        Spacer(Modifier.height(24.dp))
        ButtonMMD(
            onClick = { if (name.trim().isNotEmpty()) onSave(name.trim()) },
            enabled = name.trim().isNotEmpty(),
            modifier = Modifier.fillMaxWidth().height(64.dp),
        ) { TextMMD("Speichern", fontSize = 22.sp, fontWeight = FontWeight.Bold) }
        Spacer(Modifier.height(12.dp))
        ButtonMMD(
            onClick = onCancel,
            modifier = Modifier.fillMaxWidth().height(56.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) { TextMMD("Abbrechen", fontSize = 20.sp) }
    }
}

@Composable
private fun LoadOverlay(
    names: List<String>,
    onCancel: () -> Unit,
    onPick: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(8.dp))
        TextMMD(text = "Gespeicherte Listen", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(16.dp))
        if (names.isEmpty()) {
            Spacer(Modifier.height(24.dp))
            TextMMD(text = "Noch keine Liste gespeichert.", fontSize = 18.sp)
        } else {
            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                items(names) { n ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ButtonMMD(
                            onClick = { onPick(n) },
                            modifier = Modifier.weight(1f).height(56.dp),
                            colors = ButtonDefaultsMMD.outlinedButtonColors(),
                        ) { TextMMD(n, fontSize = 20.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                        Spacer(Modifier.width(8.dp))
                        IconSquare(onClick = { onDelete(n) }, size = 44) { RemoveIcon() }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        ButtonMMD(
            onClick = onCancel,
            modifier = Modifier.fillMaxWidth().height(56.dp),
            colors = ButtonDefaultsMMD.outlinedButtonColors(),
        ) { TextMMD("Zurück", fontSize = 20.sp) }
    }
}

/* ---------- Kleine gezeichnete Icons ---------- */

@Composable
private fun IconSquare(onClick: () -> Unit, size: Int = 48, content: @Composable () -> Unit) {
    ButtonMMD(
        onClick = onClick,
        modifier = Modifier.size(size.dp),
        colors = ButtonDefaultsMMD.outlinedButtonColors(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) { content() }
}

@Composable private fun SaveIcon() {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = Modifier.size(22.dp)) {
        // Diskette: Umriss + kleiner "Schreibschutz"-Riegel.
        drawRect(color = fg, topLeft = Offset(size.width * 0.12f, size.height * 0.12f),
            size = Size(size.width * 0.76f, size.height * 0.76f), style = Stroke(width = 3f))
        drawRect(color = fg, topLeft = Offset(size.width * 0.32f, size.height * 0.12f),
            size = Size(size.width * 0.36f, size.height * 0.22f))
    }
}

@Composable private fun LoadIcon() {
    val fg = MaterialTheme.colorScheme.onBackground
    Canvas(modifier = Modifier.size(22.dp)) {
        // Ordner-Umriss.
        drawRect(color = fg, topLeft = Offset(size.width * 0.12f, size.height * 0.30f),
            size = Size(size.width * 0.76f, size.height * 0.5f), style = Stroke(width = 3f))
        drawRect(color = fg, topLeft = Offset(size.width * 0.12f, size.height * 0.22f),
            size = Size(size.width * 0.34f, size.height * 0.12f))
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
