# Mudita Kompakt – E-Ink Demo App

Eine minimalistische Android-App im E-Ink-Stil für das **Mudita Kompakt** (Android-basiertes MuditaOS). Dient als lauffähige Vorlage: reines Schwarz auf Weiß, hoher Kontrast, keine Animationen.

## Was die App macht

Ein einfacher Zähler zum Ausprobieren der Interaktion und des Display-Redraws:

- Großer Zähler (hochzählen mit **+1**, **Zurücksetzen**)
- Flache Buttons mit dickem schwarzen Rahmen, invertieren beim Drücken (statt zu animieren)
- Alle Fenster-Animationen abgeschaltet (E-Ink flackert/ghostet sonst)

## E-Ink-Design-Entscheidungen

- `windowAnimationStyle = @null` und `stateListAnimator = @null` → keine Animationen
- Nur `#000000` auf `#FFFFFF`, keine Farbakzente, kein Schatten
- Große Typo (Zähler 120sp), Touch-Targets 72dp hoch

## Projektdaten

- Sprache: Kotlin
- `minSdk` 26, `targetSdk` / `compileSdk` 34
- Package: `com.example.muditaeink`

## Build

Benötigt ein Android SDK (Platform 34, Build-Tools 34.0.0) und JDK 17. `local.properties` mit `sdk.dir=<Pfad zum SDK>` anlegen, dann:

```bash
./gradlew assembleDebug
```

Ergebnis: `app/build/outputs/apk/debug/app-debug.apk`

## Installieren

Eine vorgebaute Debug-APK liegt bei: **`mudita-eink-demo.apk`**.

- **Emulator / adb:** `adb install mudita-eink-demo.apk`
- **Auf dem Gerät (Mudita Center):** Kompakt verbinden → *Manage Files* → *App installers* → `.apk` hinzufügen → anklicken und Installationsrisiko bestätigen.

> Hinweis: Debug-signiert, nur zum Ausprobieren. Für eine echte Verteilung ist eine Release-Signatur nötig.
