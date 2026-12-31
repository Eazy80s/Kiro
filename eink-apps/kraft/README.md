# Kraft – E-Ink Trainings-Logger (Mudita Kompakt)

Ein schlichter Logger fürs Krafttraining im Stil der Mudita Mindful Design (MMD). Man trainiert immer aus einem gespeicherten Training heraus: Satz für Satz im Vollbild, dazwischen eine feste Pause. Bewusst nur Protokollieren – keine Statistik, kein Verlauf, keine Analyse (das bleibt der Web-App vorbehalten).

## Funktion

- **Startbildschirm:** Liste der gespeicherten Trainings, antippbar → startet. Oben rechts **„+“** legt ein neues Training an. **X** rechts löscht ein Training.
- **Training anlegen:** Name, dann je Übung **Name**, **Gewicht** (0,5-kg-Schritte), **Sätze**, **Wiederholungen** – alle Zahlen über **−/+** (kein Tippen nötig). **„+ Übung“** ergänzt weitere Übungen. Kein nachträgliches Bearbeiten: für Struktur-Änderungen ein neues Training anlegen.
- **Ausführen (Vollbild, ein Satz groß):** aktuelle Übung + „Satz X von Y“, Gewicht und Wdh über **−/+** anpassbar, dezent **„Letztes Mal“** (= gespeicherter Vorlagenwert). **„Weiter“** hakt den Satz ab und führt zur Pause.
- **Pause:** fest **90 Sekunden**, ablaufender Ring mit Start-/Endton (wie die Timer-Apps), **„Überspringen“** möglich. Nach dem letzten Satz keine Pause.
- **Alle Sätze geschafft → „Geschafft“** (einheitlicher Abschluss-Screen):
  - **Abschließen:** zurück zum Start, Änderungen verworfen.
  - **Speichern:** überschreibt das Training mit den heute gemachten Gewichten/Wdh (so wächst das Ziel mit).
- Einheit fix **kg**. Rein lokal gespeichert (SharedPreferences), offline.

## Einheitliches Verhalten

- Vollbild-Fokus: immer genau ein Zustand (Satz bzw. Pause) groß.
- Zeitstempelbasierte Pause (läuft nach Bildschirm-Aus korrekt weiter), Bildschirm bleibt während des Laufs an.

## Technik

- Jetpack Compose + Material 3, Kotlin 2.0.20
- Gemeinsames `:core`-Modul (DepletingRing, SoftChime, CompletionScreen, IconButtonMMD, KeepScreenOn) + `com.mudita:MMD:1.0.2`
- minSdk 26, compile/targetSdk 35; Package `com.example.kraft`

## Build

Aus dem Dach-Projekt `eink-apps/`:

```bash
./gradlew :kraft:assembleDebug
```

Ergebnis: `app/build/outputs/apk/debug/kraft-debug.apk` (auch beigelegt als `kraft-debug.apk`).

## Installieren / Testen

- **Emulator / adb:** `adb install kraft-debug.apk`
- **Mudita Kompakt (Mudita Center):** verbinden → *Manage Files* → *App installers* → `.apk` hinzufügen → bestätigen.
