# E-Ink Apps für das Mudita Kompakt

Native Android-Apps im Stil der **Mudita Mindful Design (MMD)** – minimalistisch, fokussiert, Schwarz auf Weiß. Philosophie „Single Usage Device": jede App hat **eine** gezielte Aufgabe, bewusst öffnen, benutzen, weglegen.

> Dieser Branch (`eink-native`) enthält nur die nativen E-Ink-Apps. Die Web-Apps (Studien-Tracker, Finanz, Krafttraining) liegen auf `main`.

## Apps

| App | Ordner | Zweck |
|-----|--------|-------|
| Fokus | [`eink-apps/focus-timer`](eink-apps/focus-timer) | Fokus-Timer: Länge wählen, starten, fertig |
| Atem | [`eink-apps/breathing-timer`](eink-apps/breathing-timer) | Atem-Timer (Box Breathing): Dauer wählen, atmen |
| To Do | [`eink-apps/todo`](eink-apps/todo) | Aufgaben-/Einkaufsliste (max. 7, benannte Listen speicherbar) |
| Kraft | [`eink-apps/kraft`](eink-apps/kraft) | Krafttraining protokollieren: Trainings anlegen, Satz für Satz loggen, 90-s-Pause |

Gemeinsame Bausteine (Ton, Lotos-Symbol, Abschluss-Screen, Bildschirm-an) liegen im Modul [`eink-apps/core`](eink-apps/core); alle Apps teilen es über ein Dach-Gradle-Projekt (`eink-apps/`).

Jede App ist ein eigenständiges Android-Projekt (eigene APK) mit eigener README zum Bauen und Installieren.

## Gemeinsame Grundlagen

- Jetpack Compose + Material 3, Kotlin
- [`com.mudita:MMD`](https://github.com/mudita/MMD) – offizielle E-Ink-Komponenten (Lato, monochrom, kein Ripple)
- Installation auf dem Gerät über **Mudita Center** (*Manage Files → App installers*) oder im Emulator per `adb install`
