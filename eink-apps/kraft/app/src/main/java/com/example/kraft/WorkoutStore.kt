package com.example.kraft

import android.content.Context

/**
 * Lokale Persistenz der Trainings (SharedPreferences, offline). Kein Netz, kein
 * Konto – wie bei den übrigen Apps der Familie.
 *
 * Format (bewusst schlicht, eine Zeichenkette je Training):
 *   Übungen durch ";" getrennt, Felder je Übung durch "|":
 *   "Name|Gewicht|Sätze|Wdh"
 *   -> "Bankdrücken|80.0|4|8;Schulterdrücken|40.0|3|10"
 * Der Übungsname darf kein "|" oder ";" enthalten (wird beim Anlegen ersetzt).
 * Die Reihenfolge der Trainings steht in "order" (Namen per "\n").
 */
class WorkoutStore(context: Context) {

    private val prefs = context.getSharedPreferences("kraft_store", Context.MODE_PRIVATE)

    /** Namen aller Trainings in Anzeige-Reihenfolge. */
    fun names(): List<String> {
        val raw = prefs.getString("order", "") ?: ""
        return if (raw.isEmpty()) emptyList() else raw.split("\n").filter { it.isNotEmpty() }
    }

    /** Alle Trainings in Reihenfolge laden. */
    fun loadAll(): List<Workout> = names().mapNotNull { load(it) }

    fun load(name: String): Workout? {
        val raw = prefs.getString(key(name), null) ?: return null
        return Workout(name, decode(raw))
    }

    /**
     * Training speichern/überschreiben. Ist der Name neu, wird er hinten an die
     * Reihenfolge angehängt; sonst bleibt die Position erhalten.
     */
    fun save(workout: Workout) {
        val order = names().toMutableList()
        if (!order.contains(workout.name)) order.add(workout.name)
        prefs.edit()
            .putString("order", order.joinToString("\n"))
            .putString(key(workout.name), encode(workout.exercises))
            .apply()
    }

    fun delete(name: String) {
        val order = names().toMutableList().apply { remove(name) }
        prefs.edit()
            .putString("order", order.joinToString("\n"))
            .remove(key(name))
            .apply()
    }

    fun exists(name: String): Boolean = names().contains(name)

    // --- Helfer ---

    private fun key(name: String) = "w_" + name.hashCode()

    private fun encode(exercises: List<Exercise>): String =
        exercises.joinToString(";") { e ->
            listOf(
                e.name.replace("|", " ").replace(";", " ").replace("\n", " "),
                trimNumber(e.weight),
                e.sets.toString(),
                e.reps.toString(),
            ).joinToString("|")
        }

    private fun decode(raw: String): List<Exercise> {
        if (raw.isEmpty()) return emptyList()
        return raw.split(";").mapNotNull { part ->
            val f = part.split("|")
            if (f.size < 4) return@mapNotNull null
            val name = f[0]
            val weight = f[1].toDoubleOrNull() ?: 0.0
            val sets = f[2].toIntOrNull() ?: 1
            val reps = f[3].toIntOrNull() ?: 1
            if (name.isBlank()) null else Exercise(name, weight, sets.coerceAtLeast(1), reps.coerceAtLeast(1))
        }
    }

    /** "80.0" -> "80", "82.5" -> "82.5" (kein unnötiges .0). */
    private fun trimNumber(v: Double): String =
        if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
}
