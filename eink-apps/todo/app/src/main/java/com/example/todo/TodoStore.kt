package com.example.todo

import android.content.Context

/**
 * Lokale Persistenz der Listeneinträge (SharedPreferences, offline).
 * Format pro Eintrag: "1|Text" (erledigt) bzw. "0|Text" (offen), je Zeile.
 */
class TodoStore(context: Context) {

    private val prefs = context.getSharedPreferences("todo_store", Context.MODE_PRIVATE)

    fun load(): List<Item> {
        val raw = prefs.getString("items", "") ?: ""
        if (raw.isEmpty()) return emptyList()
        return raw.split("\n").mapNotNull { line ->
            if (line.isEmpty()) return@mapNotNull null
            val sep = line.indexOf('|')
            if (sep < 0) return@mapNotNull null
            val done = line.substring(0, sep) == "1"
            val text = line.substring(sep + 1)
            Item(text, done)
        }
    }

    fun save(items: List<Item>) {
        val raw = items.joinToString("\n") { (if (it.done) "1" else "0") + "|" + it.text.replace("\n", " ") }
        prefs.edit().putString("items", raw).apply()
    }
}
