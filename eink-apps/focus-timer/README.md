# Fokus – E-Ink Fokus-Timer (Mudita Kompakt)

Erste native App der E-Ink-Reihe. Eine Aufgabe, ein Bildschirm: Fokus-Länge wählen, starten, fertig. Gebaut mit **Mudita Mindful Design (MMD)**, damit sie wie eine echte Mudita-App aussieht und sich anfühlt.

## Philosophie

Nach dem Mudita-Prinzip „Single Usage Device": minimalistisch, fokussiert, eine gezielte Aufgabe. Kein Dashboard, keine Ablenkung – bewusst öffnen, benutzen, weglegen.

- Reines Schwarz auf Weiß (MMD `eInkColorScheme`)
- Schriftart Lato, große Typo (MMD `eInkTypography`)
- Keine Ripple-Effekte, minimale Animationen (für E-Ink)

## Funktion

Intervall-Timer mit vier Phasen (Fokus / Durchatmen im Wechsel):

- Zwei Optionen: **45 min** (Pause 15 min) und **25 min** (Pause 5 min)
- Ablauf je Intervall: `Fokus → Durchatmen → Fokus → Durchatmen`
- Vier Kreise über der Zeit zeigen die Phase; erledigte + aktuelle sind gefüllt
- In Pausenphasen steht „Durchatmen" über der Zeit
- Phasen wechseln automatisch; beim Übergang ein sanfter, tiefer Ton (im Code erzeugt, kein Piepen)
- Große MM:SS-Zeitanzeige, Start / Anhalten, Zurücksetzen

## Technik

- Jetpack Compose + Material 3, Kotlin 2.0.20
- `com.mudita:MMD:1.0.2` (Maven Central)
- minSdk 26, compile/targetSdk 35
- Package: `com.example.focustimer`

## Build

Android SDK (Platform 35, Build-Tools 35.0.0) und JDK 17 nötig. `local.properties` mit `sdk.dir=<Pfad>` anlegen, dann:

```bash
./gradlew assembleDebug
```

Ergebnis: `app/build/outputs/apk/debug/app-debug.apk` (auch beigelegt als `focus-timer-debug.apk`).

## Installieren / Testen

- **Emulator / adb:** `adb install focus-timer-debug.apk`
- **Mudita Kompakt (Mudita Center):** verbinden → *Manage Files* → *App installers* → `.apk` hinzufügen → bestätigen.

> Debug-signiert, zum Ausprobieren. Für echte Verteilung ist eine Release-Signatur nötig.
