# To Do – E-Ink Aufgaben-/Einkaufsliste (Mudita Kompakt)

Eine schlichte Liste im Stil der Mudita Mindful Design (MMD). Einträge hinzufügen, abhaken — sind alle abgehakt, erscheint der einheitliche „Geschafft"-Abschluss.

## Funktion

- Einträge hinzufügen (Textfeld + „+"), abhaken, einzeln entfernen (X rechts)
- **Max. 7 Einträge**, **einzeilig** – bewusst knapp, damit Aufgaben kurz und erledigbar bleiben; passt ohne Scrollen auf einen Bildschirm
- Abgehakte Einträge werden durchgestrichen
- Sind **alle** Einträge abgehakt → Abschluss-Screen („Geschafft")
  - **Abschließen**: Liste wird geleert
  - **Wiederholen**: alle Einträge wieder offen
- **Benannte Listen**: Laden über das Symbol oben rechts; **Speichern** im „Geschafft"-Screen (zweiter Button). Eine geladene Vorlage startet ohne Haken; Abhaken ändert die gespeicherte Vorlage nicht. Der Listenname steht über den Punkten.
- Arbeitsliste bleibt über Neustarts erhalten (lokal gespeichert)
- Abschlusston wie bei den Timer-Apps

## Technik

- Jetpack Compose + Material 3, Kotlin 2.0.20
- Gemeinsames `:core`-Modul (Ton, Lotos, Abschluss-Screen) + `com.mudita:MMD:1.0.2`
- minSdk 26, compile/targetSdk 35; Package `com.example.todo`

## Build

Aus dem Dach-Projekt `eink-apps/`:

```bash
./gradlew :todo:assembleDebug
```

Ergebnis: `app/build/outputs/apk/debug/todo-debug.apk` (auch beigelegt als `todo-debug.apk`).

## Installieren / Testen

- **Emulator / adb:** `adb install todo-debug.apk`
- **Mudita Kompakt (Mudita Center):** verbinden → *Manage Files* → *App installers* → `.apk` hinzufügen → bestätigen.
