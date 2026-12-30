package com.example.todo

import android.content.Context

/**
 * Lokale Persistenz (SharedPreferences, offline).
 *
 * - Arbeitsliste: die aktuell sichtbaren Einträge + ihr Name (über Neustarts erhalten).
 * - Benannte Listen: gespeicherte Vorlagen. Beim Laden werden sie OHNE Haken
 *   übernommen (der Haken-Zustand einer Vorlage wird nicht mitgespeichert).
 *
 * Eintragsformat je Zeile: "1|Text" (erledigt) bzw. "0|Text" (offen).
 * Namensliste: Namen durch Zeilenumbruch getrennt unter "names".
 */
class TodoStore(context: Context) {

    private val prefs = context.getSharedPreferences("todo_store", Context.MODE_PRIVATE)

    // --- Arbeitsliste ---

    fun loadWorking(): List<Item> = decode(prefs.getString("working_items", "") ?: "")
    fun loadWorkingName(): String = prefs.getString("working_name", "") ?: ""

    fun saveWorking(items: List<Item>, name: String) {
        prefs.edit()
            .putString("working_items", encode(items))
            .putString("working_name", name)
            .apply()
    }

    // --- Benannte Listen ---

    fun savedNames(): List<String> {
        val raw = prefs.getString("names", "") ?: ""
        return if (raw.isEmpty()) emptyList() else raw.split("\n").filter { it.isNotEmpty() }
    }

    fun loadNamedList(name: String): List<Item> = decode(prefs.getString(listKey(name), "") ?: "")

    fun saveNamedList(name: String, items: List<Item>) {
        val names = savedNames().toMutableList()
        if (!names.contains(name)) names.add(name)
        prefs.edit()
            .putString("names", names.joinToString("\n"))
            // Vorlage immer OHNE Haken speichern.
            .putString(listKey(name), encode(items.map { it.copy(done = false) }))
            .apply()
    }

    fun deleteNamedList(name: String) {
        val names = savedNames().toMutableList().apply { remove(name) }
        prefs.edit()
            .putString("names", names.joinToString("\n"))
            .remove(listKey(name))
            .apply()
    }

    // --- Helfer ---

    private fun listKey(name: String) = "list_" + name.hashCode()

    private fun encode(items: List<Item>): String =
        items.joinToString("\n") { (if (it.done) "1" else "0") + "|" + it.text.replace("\n", " ") }

    private fun decode(raw: String): List<Item> {
        if (raw.isEmpty()) return emptyList()
        return raw.split("\n").mapNotNull { line ->
            if (line.isEmpty()) return@mapNotNull null
            val sep = line.indexOf('|')
            if (sep < 0) return@mapNotNull null
            Item(line.substring(sep + 1), line.substring(0, sep) == "1")
        }
    }
}
