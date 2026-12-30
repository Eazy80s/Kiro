package com.example.todo

import android.content.Context
import android.os.Bundle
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.einkcore.CompletionScreen
import com.example.einkcore.SoftChime
import com.mudita.mmd.ThemeMMD
import com.mudita.mmd.components.buttons.ButtonDefaultsMMD
import com.mudita.mmd.components.buttons.ButtonMMD
import com.mudita.mmd.components.checkbox.CheckboxMMD
import com.mudita.mmd.components.text.TextMMD
import com.mudita.mmd.components.text_field.TextFieldMMD

/**
 * Liste – eine schlichte Aufgaben-/Einkaufsliste im Stil der Mudita Mindful Design.
 * Einträge hinzufügen und abhaken. Sind alle abgehakt, erscheint der einheitliche
 * "Geschafft"-Abschluss; beim Abschließen wird die Liste geleert. Einträge bleiben
 * über Neustarts erhalten (lokal gespeichert).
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

@Composable
private fun TodoScreen() {
    val context = LocalContext.current
    val store = remember { TodoStore(context) }
    val items = remember { mutableStateListOf<Item>().apply { addAll(store.load()) } }
    var input by remember { mutableStateOf("") }

    fun persist() = store.save(items.toList())

    fun addItem() {
        val t = input.trim()
        if (t.isEmpty()) return
        items.add(Item(t, false))
        input = ""
        persist()
    }

    fun toggle(index: Int) {
        val it = items[index]
        items[index] = it.copy(done = !it.done)
        persist()
    }

    fun removeDoneAndClearAll() {
        items.clear()
        persist()
    }

    // Abschluss, wenn es mindestens einen Eintrag gibt und alle abgehakt sind.
    val allDone = items.isNotEmpty() && items.all { it.done }
    if (allDone) {
        // Einmaliger Abschlusston beim Erreichen des Abschluss-Screens.
        remember { SoftChime.playFinish(); true }
        CompletionScreen(
            onDone = { removeDoneAndClearAll() },   // "Abschließen": Liste leeren
            onRepeat = {                             // "Wiederholen": alle wieder offen
                for (i in items.indices) items[i] = items[i].copy(done = false)
                persist()
            },
        )
        return
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer(Modifier.height(8.dp))
        TextMMD(text = "Liste", fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(16.dp))

        // Eingabe + Hinzufügen.
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            TextFieldMMD(
                value = input,
                onValueChange = { input = it },
                modifier = Modifier.weight(1f),
                placeholder = { TextMMD("Neuer Eintrag …", fontSize = 18.sp) },
            )
            Spacer(Modifier.width(10.dp))
            ButtonMMD(onClick = { addItem() }, modifier = Modifier.height(56.dp)) {
                TextMMD(text = "+", fontSize = 26.sp, fontWeight = FontWeight.Bold)
            }
        }

        Spacer(Modifier.height(16.dp))

        if (items.isEmpty()) {
            Spacer(Modifier.height(40.dp))
            TextMMD(text = "Noch nichts auf der Liste.", fontSize = 18.sp)
        } else {
            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                items(items) { item ->
                    val index = items.indexOf(item)
                    ItemRow(item = item, onToggle = { if (index >= 0) toggle(index) })
                }
            }
        }
    }
}

@Composable
private fun ItemRow(item: Item, onToggle: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CheckboxMMD(checked = item.done, onCheckedChange = { onToggle() })
        Spacer(Modifier.width(12.dp))
        TextMMD(
            text = item.text,
            fontSize = 20.sp,
            fontWeight = FontWeight.Medium,
            textDecoration = if (item.done) TextDecoration.LineThrough else TextDecoration.None,
        )
    }
}
