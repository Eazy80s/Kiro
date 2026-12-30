# Atem – E-Ink Atem-Timer (Mudita Kompakt)

Geführtes Atmen nach dem **Box-Breathing**-Muster, im Stil der Mudita Mindful Design (MMD). Eine Aufgabe, ein Bildschirm: Dauer wählen, atmen, fertig. Aufbau und Design sind einheitlich zum Fokus-Timer.

## Funktion

- Festes Muster: **Einatmen 5s · Halten 5s · Ausatmen 5s · Halten 5s**, wiederholt sich
- Zwei Dauern: **Kurz** (1 min) und **Lang** (5 min); für länger im Abschluss „Wiederholen"
- Nach dem Start wird die Dauer-Auswahl ausgeblendet (fokussierter); „Zurücksetzen" erscheint erst nach dem Anhalten
- Abschluss-Screen: „Abschließen" oder „Wiederholen" (startet dieselbe Dauer erneut)

## Stille-Modus (Meditation)

Über das Symbol oben rechts wird zwischen **Atmen** und **Stille** gewechselt
(ruhender Punkt → Stille, Atem-Symbol → zurück zum Atmen).

- Reine Stille mit Anfang und Ende: **Startglocke** und **Endglocke** (sanfte Töne)
- Dauer: **Kurz** (30 min) und **Lang** (60 min)
- Ablaufender Ring mit Restzeit in der Mitte
- Gleiche Bedienung wie der Atem-Modus (Auswahl beim Lauf aus, „Zurücksetzen" nach Anhalten, Lotos-Abschluss)
- Fünf konzentrische Ringe als Atem-Anzeige: füllen sich beim Einatmen von innen nach außen, leeren sich beim Ausatmen — in ruhigen Sekundenschritten (E-Ink-schonend)
- Phasenwort groß in der Mitte (Einatmen / Halten / Ausatmen) mit Sekunden-Countdown
- Sanfter Ton zu Beginn von Ein- und Ausatmen (nicht bei jedem Wechsel)
- Nach Ablauf ein ruhiger Abschluss-Screen mit Lotos-Symbol ("Geschafft")
- Timer läuft robust nach Bildschirm-Aus weiter; Bildschirm bleibt während der Sitzung an; zuletzt gewählte Dauer wird gemerkt

## Technik

- Jetpack Compose + Material 3, Kotlin 2.0.20
- `com.mudita:MMD:1.0.2` (Maven Central)
- minSdk 26, compile/targetSdk 35
- Package: `com.example.breathingtimer`

## Build

Android SDK (Platform 35, Build-Tools 35.0.0) und JDK 17 nötig. `local.properties` mit `sdk.dir=<Pfad>` anlegen, dann:

```bash
./gradlew assembleDebug
```

Ergebnis: `app/build/outputs/apk/debug/app-debug.apk` (auch beigelegt als `breathing-timer-debug.apk`).

## Installieren / Testen

- **Emulator / adb:** `adb install breathing-timer-debug.apk`
- **Mudita Kompakt (Mudita Center):** verbinden → *Manage Files* → *App installers* → `.apk` hinzufügen → bestätigen.

> Debug-signiert, zum Ausprobieren.
