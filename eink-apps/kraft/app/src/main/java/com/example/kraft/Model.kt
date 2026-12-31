package com.example.kraft

/**
 * Eine Übung innerhalb eines Trainings.
 *
 * - [name]   Bezeichnung (z. B. "Bankdrücken").
 * - [weight] Gewicht in kg (0,5-kg-Schritte).
 * - [sets]   Anzahl Sätze (Durchgänge).
 * - [reps]   Wiederholungen je Satz.
 *
 * Mehr Werte gibt es bewusst nicht – nur Gewicht × Sätze × Wiederholungen.
 */
data class Exercise(
    val name: String,
    val weight: Double,
    val sets: Int,
    val reps: Int,
)

/**
 * Ein benanntes Training (zugleich die "Vorlage"): Name plus seine Übungen in
 * Reihenfolge. Es gibt kein freies Training – man trainiert immer aus einem
 * gespeicherten Training heraus. Beim Abschließen überschreibt "Speichern" die
 * Gewichte/Sätze/Wiederholungen dieses Trainings mit den heute gemachten Werten.
 */
data class Workout(
    val name: String,
    val exercises: List<Exercise>,
)
