# LCD-Apps – Retro-Spielereien (Dumber Mini)

Experimenteller Ableger, **getrennt von den E-Ink-Apps**. Diese Apps sind für ein Tastentelefon mit T9 (Dumber Mini) gedacht und bewusst im **Nokia-3310-LCD-Look** gehalten: blass grün-grauer STN-Grund, „Geist"-Segmente (alle Siebensegment-Teile immer schwach sichtbar), aktive Segmente kräftig dunkel. Also **kein** Schwarz/Weiß wie bei den E-Ink-Apps – hier darf es grün-grau und „billig" piepen.

Eigenes Gradle-Projekt, damit es sich leicht wieder entfernen lässt, falls die Idee verworfen wird.

## App: LCD (Stoppuhr & Timer)

| Ordner | Zweck |
|--------|-------|
| [`stopwatch`](stopwatch) | Stoppuhr und Timer im Siebensegment-LCD-Look |

- **Zwei Modi**, per `#` umschaltbar: **Stoppuhr** (hochzählend `MM:SS`) und **Timer** (runterzählend).
- **Bedienung über physische Tasten** (T9):
  - **OK / Mitte / Enter** – Start / Stopp
  - **#** – Modus wechseln (Stoppuhr ⇄ Timer)
  - **\*** oder **Löschen** – Zurücksetzen (Stoppuhr) bzw. Eingabe löschen (Timer)
  - **0–9** – im Timer-Modus die Dauer eintippen (`MMSS`, z. B. `0 5 0 0` → `05:00`)
- Im Emulator tut ein **Tipp auf die Anzeige** dasselbe wie OK (erleichtert das Testen ohne Tastenfeld).
- Timer-Ende: kurzer, schriller Nokia-artiger Alarm (im Code erzeugt).
- Deko-Statuszeile oben (Signalbalken + Akku) rein optisch.

> **Offene Unsicherheit:** Die Softkey-/Sondertasten-KeyCodes echter Geräte können
> abweichen. Die Belegung ist auf die Standard-Android-KeyCodes gesetzt
> (`KEYCODE_DPAD_CENTER`, `KEYCODE_POUND`, `KEYCODE_STAR`, `KEYCODE_SOFT_LEFT/RIGHT`,
> `KEYCODE_0..9`). Nach dem ersten Test auf dem Dumber Mini lässt sie sich in
> `MainActivity.kt` leicht anpassen.

## Technik

- Jetpack Compose + Material 3, Kotlin 2.0.20, AGP 8.7.3, Gradle 8.9
- minSdk 26, compile/targetSdk 35; Package `com.example.lcd`
- Siebensegment-Ziffern selbst gezeichnet (Canvas); LCD-Farben fest im Code
  (bewusst außerhalb jedes S/W-Themes).

## Build

Aus diesem Ordner (`lcd-apps/`):

```bash
./gradlew :stopwatch:assembleDebug
```

Ergebnis: `stopwatch/app/build/outputs/apk/debug/stopwatch-debug.apk` (auch beigelegt als `stopwatch/stopwatch-debug.apk`).

## Installieren / Testen

- **Emulator / adb:** `adb install stopwatch/stopwatch-debug.apk`
- Tasten im Emulator: Zahlenreihe der PC-Tastatur = 0–9, **Enter** = OK, **#**/**\*** direkt.
