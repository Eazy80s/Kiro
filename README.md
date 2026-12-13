# 🎓 Studien-Tracker

Eine schlanke Studienverwaltung, die komplett im Browser läuft – keine Installation, kein Server, kein Konto nötig. Deine Daten werden lokal im Browser gespeichert.

## Funktionen

- **📅 Kalender** – **Monatsansicht** und **Wochenansicht als Stundenraster** (Zeitfenster & Standard-Blockdauer einstellbar): Posten mit Von–Bis-Uhrzeit erscheinen als Blöcke, Posten ohne feste Zeit in einer Leiste darüber. Auf schmalen Handy-Screens zeigt die Wochenansicht automatisch **einen Tag** (Navigation per ‹ ›) statt sieben enger Spalten. **Überschneidungs-Warnung** (sich zeitlich überlappende Blöcke stehen nebeneinander, markiert mit ⚠), **„Jetzt"-Linie**, **Suche**, **ICS-Import/-Export**, **Feiertage** und **Drag & Drop** (Tag und Uhrzeit). Druckbarer **Wochenplan**.
- **➕ Ein Hinzufügen-Formular** – zwei Arten: **Aufgabe** (einem Modul zugeordnet, mit Von–Bis-Zeit, Link und **optionaler Wiederholung**) oder **Prüfung** (Kalendertermin mit Wiederholung/Farbe). Aufgaben erscheinen zugleich in der Modul-Checkliste, im Kalender und in „Fokus heute".
- **📚 Module** – pro Kurs ein Modul, gruppiert in **In Bearbeitung / Demnächst / Abgeschlossen**, ein-/ausklappbar, mit **Suche**.
- **✅ Checklisten & Teilaufgaben** – mit Fortschrittsanrechnung; Aufgaben können ein Datum und eine **Wiederholung** (täglich/wöchentlich/alle 2 Wochen/monatlich, optional mit Serienende) bekommen. Wiederkehrende Aufgaben werden **je Vorkommen** abgehakt (Montag erledigt, Dienstag offen); der Modulfortschritt richtet sich nach dem jeweils nächsten fälligen Vorkommen.
- **🎥 Lernplan (Fernstudium)** – jede Aufgabe kann eine **Von–Bis-Uhrzeit** und einen eigenen **Link** zur Plattform/Aufzeichnung tragen (anklickbar, sichere http(s)-URL). Zeitlich variable Vorlesungen erfasst du so einfach als terminierte Aufgabe mit Uhrzeit und Link — sie erscheinen als Block im Wochen-Stundenraster.
- **📊 Fortschritt** – Gesamtfortschritt (aus abgeschlossenen Modulen, ECTS-gewichtet) und Fortschritt je Modul. Optionales **ECTS-Studienziel** (z. B. 180) mit Fortschrittsanzeige „erreicht / Ziel".
- **⚠️ Aufmerksamkeit** – überfällige Aufgaben **und** überfällige Prüfungen/Abgaben gebündelt im Dashboard.
- **🗄️ Modul-Archiv** – die Modul-Abschnitte (In Bearbeitung / Demnächst / Abgeschlossen) sind einklappbar; „Abgeschlossen" startet eingeklappt.
- **🎌 Feiertage** – bundesweite gesetzliche Feiertage werden im Kalender markiert (inkl. beweglicher wie Ostern/Pfingsten).
- **🎓 Noten** – deutsche Skala 1,0–5,0 (bestanden bis 4,0), **Wunschnote** je Modul, ECTS-gewichteter Durchschnitt.
- **⏱️ Pomodoro** – Fokus-Timer mit eigenen Zeiten, läuft auch im Hintergrund-Tab genau; **Lernzeit** täglich/wöchentlich/monatlich/jährlich, **je Modul** und optional **je Aufgabe**, mit einstellbaren **Zielen**; optionaler **Fokus-Radio-Player** (Internet-Stream per URL). **Jahres-Heatmap** der Lernzeit.
- **🎯 Fokus heute** – zeigt die für heute geplanten Aufgaben inkl. Teilaufgaben, mit **Schnelleingabe** zum direkten Hinzufügen einer Aufgabe für heute.
- **🗓️ Heute planen** – gib ein Zeitbudget an (z. B. 180 Min.); die App sortiert offene Aufgaben nach **Prüfungsnähe → Fälligkeit → Rückstand** und verteilt sie auf **Pomodoro-Fokusblöcke mit Pausen** (realistischer Tagesplan). Obendrauf eine **„Was jetzt?"-Karte** mit Begründung („Fang mit … an — Prüfung in 5 Tagen, Aufwand noch 90 Min."). Jeder Block hat einen **„▶ Fokus starten"**-Knopf, der den vorhandenen Pomodoro-Timer mit Modul/Aufgabe belegt (kein zweiter Timer). Jede Aufgabe kann einen **geschätzten Aufwand** (Min.) bekommen; ohne Angabe plant die App mit 45 Min. Prüfungen können einem **Modul** zugeordnet werden, damit die Prüfungsnähe je Aufgabe stimmt (sonst gilt die global nächste Prüfung).
- **📊 Noten je Semester** – Verlauf des ECTS-gewichteten Schnitts pro Semester mit Trend gegenüber dem Vorsemester (im Dashboard, ab zwei benoteten Semestern).
- **🔗 Modul-Weblinks im Dashboard** – bei einem angehefteten Modul werden eingetragene Weblinks als anklickbare Chips auch unter „Aktuell in Bearbeitung" angezeigt.
- **⏳ Prüfungs-Countdown** und **Demnächst**-Liste.
- **🌓 Theme** – hell / dunkel / automatisch; Übersicht wahlweise **ein- oder zweispaltig** (umschaltbar, bei genug Breite inkl. iPhone-Querformat).
- **🔔 Erinnerungen** – Browser-Benachrichtigung für heute anstehende Prüfungen/Abgaben, zusätzlich ein **In-App-Fälligkeits-Hinweis** oben in der Übersicht beim Öffnen (bündelt überfällige + heute/morgen fällige Prüfungen, Abgaben und Aufgaben; pro Tag ausblendbar).
- **🎓 Teilnoten** – Endnote je Modul aus gewichteten Komponenten (z. B. Klausur 70 % + Übung 30 %).
- **📈 Noten-Prognose** – benötigter Schnitt für ein Ziel + bester/schlechtester möglicher Endschnitt.
- **🗂️ Drag & Drop** – Module und Aufgaben per Ziehen umsortieren.
- **🎨 Eigene Terminfarben**, **🖨️ Druck-/PDF-Semesterübersicht**, **🔥 Lern-Serie (Streak)**.
- **☁️ Geräte-Sync** (Supabase) mit Login per **E-Mail + Passwort** oder **Anmeldelink**, **Konflikt-Warnung**, lokaler Sicherung und **Online/Offline-Anzeige**.
- **💾 Daten** – Export/Import als `.json`, `.ics`-Kalenderexport, Zurücksetzen; **Löschen mit „Rückgängig“**; **Fehlerprotokoll**.
- **📱 Installierbar** (PWA) – auf dem iPhone „Zum Home-Bildschirm“, funktioniert offline (benötigt HTTPS-Hosting, siehe unten).

## Aufbau (Multi-App-Hub)

Das Repo ist ein kleiner **App-Hub**: Die Wurzel-`index.html` ist ein Launcher
(Startmenü), die einzelnen Apps liegen in eigenen Ordnern unter `apps/`.

- **Launcher:** `index.html` (Wurzel) → zeigt die verfügbaren Apps als Kacheln
  und bietet eine **zentrale Anmeldung** (Konto): einmal anmelden, alle Apps
  übernehmen die Session automatisch. Die Studien-Tracker-Kachel zeigt zudem
  **Mini-Stats** aus den lokal gespeicherten Daten (z. B. „3 Module aktiv ·
  nächste Prüfung in 5 Tagen"; nur lesend, ohne Daten bleibt die Kachel schlicht).
  Die Krafttraining-Kachel zeigt analog „zuletzt vor 2 Tagen · 8 Trainings".
- **App #1 – Studien-Tracker:** `apps/study/` (eigenständige PWA mit eigenem
  `app.js`, `styles.css`, `manifest.webmanifest`, `sw.js`, Icons). Oben links
  führt **„← Apps"** zurück zum Launcher.
- **App #2 – Krafttraining:** `apps/strength/` (eigenständige PWA). Krafttraining
  protokollieren: **große vorbefüllte Übungsbibliothek** (~70 Übungen nach
  Muskelgruppe **und** Equipment Langhantel/Kurzhantel/Maschine/Kabel/Körpergewicht,
  filterbar; „Bibliothek auffüllen“ ergänzt fehlende Standardübungen), **Training** mit Sätzen
  (Gewicht × Wiederholungen, abhaken; **Satztypen** Arbeit/Aufwärmen/Drop — Aufwärm-
  sätze zählen nicht ins Volumen; optionales **RPE** je Satz; **„Letztes Mal“**-Anzeige
  der vorigen Werte), **Satzpausen-Timer** mit Signalton (eigener
  Ton beim Pausenstart und -ende, Countdown-Ticks in den letzten Sekunden),
  **Scheibenrechner** (welche Hantelscheiben pro Seite, Stangengewicht einstellbar),
  **Verlauf** und **Statistik** (Gesamtvolumen,
  persönliche Rekorde, geschätztes 1RM nach Epley, Balken-Charts, **Jahres-Heatmap**
  der Trainingstage, **Volumen je Muskelgruppe** mit Zeitraum Woche/Monat/Gesamt,
  **schematische Körper-Heatmap** (Vorder-/Rückansicht, Regionen nach Trainingsvolumen eingefärbt),
  **Regenerations-Ansicht** (trainierte Muskelgruppen bleiben 3 Tage markiert: Tag 1–2 kräftig,
  Tag 3 leichter; erneutes Training setzt zurück)). Übungen zusätzlich nach **Muskelgruppe**
  filterbar. Nach dem letzten Satz zeigt der Abschluss-Screen die trainierten Muskeln am Körper.
  Körpergrafik als erkennbare Figur mit **Teilbereichen** (z. B. Quadrizeps/Hamstring/Gesäß/Waden,
  Lat/oberer/unterer Rücken, Bizeps/Trizeps): Übungen können optionale Teilbereiche tragen
  (vorbefüllt), sodass die Abschluss-Grafik gezielt zeigt, welche Teile eines Trainings
  ausgelassen wurden.
  **Geräte-Sync** (Supabase, optional) mit demselben Konto wie der Launcher —
  eigene Tabelle `strength_state`, „zuletzt gespeichert gewinnt“, lokale Sicherung
  und Online/Offline-Anzeige (siehe `supabase-setup-strength.sql`). **Trainings-
  Vorlagen** (z. B. „Push Day“) mit Ziel-Sätzen/-Wiederholungen/-Gewicht, die beim
  Start vorausgefüllt werden. Bildschirmfüllender **Fokus-Modus**: zeigt immer genau
  einen Zustand groß (aktiver Satz bzw. Satzpause), springt nach der Pause automatisch
  zum nächsten Satz und hält per Wake-Lock den Bildschirm wach. Der Satzpausen-Timer
  ist **modusübergreifend** — beim Wechsel Liste ⇄ Fokus läuft er weiter. Beim Beenden
  **Konfetti + kurze Melodie**. Einheit **kg/lb** umschaltbar. **Rein lokal**
  (localStorage); Geräte-Sync ist als spätere Ausbaustufe vorgesehen.
- **App #3 – Finanz-Tracker:** `apps/finance/` (eigenständige PWA). Einnahmen und
  Ausgaben erfassen, aufgeteilt auf **mehrere Konten** (z. B. Girokonto, Kreditkarte,
  Sparkonto) mit eigenem **Startsaldo** (darf negativ sein) und frei wählbarem
  Symbol/Farbe. Die **Übersicht** zeigt alle Konten mit Saldo, „Alle Buchungen" und
  eine **Gesamtsumme**; ein Konto antippen öffnet die **Detailansicht** (Monats­
  navigation, Einnahmen/Ausgaben/Saldo, Ausgaben je Kategorie, Buchungsliste).
  **Wiederkehrende Buchungen** (Daueraufträge) im Turnus **monatlich/vierteljährlich/
  halbjährlich/jährlich** werden beim Öffnen automatisch zum gewünschten Tag erzeugt
  (auch rückwirkend; Tag 31 wird in kurzen Monaten auf das Monatsende geklemmt).
  **Gehalts-Zyklus:** der Zeitraum für Saldo und Budget läuft **von Gehalt zu Gehalt**
  statt nach Kalendermonat. Der Gehaltstag ist ein Richtwert — kommt das Gehalt
  (Einnahme in der gewählten Gehalts-Kategorie) bis zu 5 Tage früher, startet der
  Zyklus an diesem Tag. **Zukünftige Buchungen** im laufenden Zyklus (manuell datiert
  oder als Dauerauftrags-Vorschau, als „📅 geplant" markiert) werden angezeigt und in
  Saldo/Budget eingerechnet.
  **Verfügbar-Saldo** (Reservierungs-Modell, über frei wählbare Konten): Das Gehalt
  gilt als verfügbares Geld, von dem alle geplanten Ausgaben abgehen. Jedes
  **Kategorie-Budget wird sofort voll reserviert** (vom Saldo abgezogen); Ausgaben
  zehren zuerst ihren Topf, nur der **Überhang** verringert zusätzlich den Saldo.
  Ausgaben in Kategorien ohne Budget gehen direkt ab. So überschreitet man das Gehalt
  nicht und der Kontostand wächst. Das **Gesamtvermögen** (Summe aller Konten) wird
  separat als reine Anzeige geführt.
  **Kontoauszug-Import** (Einstellungen): Umsatz-Export der Bank als **CSV**
  (flexible Spaltenerkennung, diverse Datums-/Betragsformate) oder **CAMT.053 (.xml)**
  einlesen. Vorschau mit Zielkonto-Wahl, automatischer Kategorie-Zuordnung per
  Stichwort (überschreibbar) und **Dubletten-Schutz** (Datum + Betrag + Text) — läuft
  lokal, keine Bankanbindung/kein Drittanbieter.
  Navigation **Übersicht · Buchungen (inkl. Daueraufträge) · Budget · Einstellungen**
  (Konten-Verwaltung in den Einstellungen). Eigenes **Teal/Smaragd-Farbschema** zur
  Abgrenzung von den anderen Apps. Dazu Suche, Bearbeiten/Löschen mit **Rückgängig**,
  Export/Import als `.json`. **Rein lokal** (localStorage); Salden sind selbst gepflegt
  (keine Bankanbindung). Geräte-Sync und Verschlüsselung sind als spätere Ausbaustufe
  vorgesehen.
- **Geteilt:** `apps/shared/supabase-config.js` — eine Supabase-Konfiguration für
  Launcher und Apps. Die Anmelde-Session liegt origin-weit im Browser, deshalb
  genügt ein Login im Launcher; die Apps synchronisieren dann ihre eigenen Daten.

Weitere Apps kommen später als eigene Ordner unter `apps/` dazu.

## Starten (lokal)

1. Repository herunterladen oder klonen.
2. **`index.html`** (Wurzel) doppelklicken → Launcher öffnet sich, von dort eine
   App starten. Oder direkt **`apps/study/index.html`** bzw.
   **`apps/strength/index.html`** öffnen.

Kein Build, keine Abhängigkeiten.

## Auf dem iPhone installieren (HTTPS-Hosting)

Zum Installieren als App braucht es eine **HTTPS-Adresse** (lokale Dateien reichen dafür nicht). Zwei einfache Wege:

- **Netlify Drop (kostenlos, ohne Konto):** Gehe auf <https://app.netlify.com/drop> und ziehe den **gesamten Projektordner** (Launcher + `apps/`) in das Fenster. Du erhältst sofort eine HTTPS-URL. Den Studien-Tracker findest du dann unter `…/apps/study/`. In Safari öffnen → **Teilen → Zum Home-Bildschirm**.
- **GitHub Pages:** nur möglich, wenn das Repo **öffentlich** ist (oder mit bezahltem Plan für private Repos). Dann: Repo → Settings → Pages → Branch `main`, Ordner `/`.

## Geräte-Sync mit Supabase (optional)

Standardmäßig liegen die Daten nur lokal im Browser. Mit einem kostenlosen
Supabase-Projekt synchronisiert die App automatisch zwischen Mac und iPhone.
**Ohne Anmeldung** läuft alles wie bisher rein lokal weiter.

**Einmalige Einrichtung (~10 Min):**

1. Konto auf <https://supabase.com> anlegen → **New project** erstellen.
2. **SQL Editor** öffnen → Inhalt von [`supabase-setup.sql`](supabase-setup.sql) einfügen → **Run**.
   (Legt die Tabelle `app_state` an und schützt sie per Row-Level-Security.)
   Für den **Krafttraining**-Sync zusätzlich [`supabase-setup-strength.sql`](supabase-setup-strength.sql)
   ausführen (eigene Tabelle `strength_state`, dasselbe Konto).
3. **Project Settings → API** öffnen und zwei Werte kopieren:
   - **Project URL**
   - **anon public** Key
4. Diese beiden Werte in [`apps/shared/supabase-config.js`](apps/shared/supabase-config.js) eintragen
   (die Platzhalter `DEINE_…` ersetzen) und die Änderung pushen/neu deployen.
   *(Der anon-Key ist für den Browser gedacht und darf öffentlich stehen — der
   Schutz kommt über Login + Row-Level-Security.)*

**Benutzung:** In der App **Einstellungen → Synchronisierung** → E-Mail eingeben →
Anmeldelink anfordern → Link **auf demselben Gerät** öffnen. Danach synct die App
automatisch; auf einem zweiten Gerät meldest du dich mit derselben E-Mail an.

- Konfliktstrategie: **zuletzt gespeichert gewinnt** (das zuletzt aktive Gerät setzt den Stand).
- Abgleich erfolgt beim Anmelden, beim Zurückkehren in den Tab und nach jeder Änderung.

## Daten (lokal)

Ohne Sync liegt alles im **localStorage** des jeweiligen Browsers:

- Tab schließen und später öffnen → Daten sind noch da.
- Gebunden an *diesen Browser auf diesem Gerät*. Für Übertragung ohne Sync: **Export/Import** nutzen.

## Tests

```bash
npm test              # Rechenlogik (gespiegelt) + Sicherheit/Migration (echte app.js)
npm run test:browser  # echter Headless-Chrome-Smoke-Test (überspringt, wenn kein Browser da ist)
npm run test:all      # alles
```

- `tests/logic.test.js` – Rechenlogik (Fortschritt, GPA, Teilnoten, Wiederholungen, Streak …).
- `tests/security.test.mjs` – lädt **die echte `app.js`** (per `node:vm` mit DOM-Stubs) und prüft `escapeHtml`, `sanitizeUrl`, `sanitizeHexColor` und `migrate` direkt am Produktionscode (kein Spiegeln → kein Drift).
- `tests/strength.test.mjs` – lädt **die echte `apps/strength/app.js`** und prüft Gesamtvolumen, 1RM-Schätzung (Epley), persönliche Rekorde, Satzpausen-Timer und `migrate` direkt am Produktionscode (`npm run test:strength`).

Bei jedem Push laufen beide Tests automatisch über GitHub Actions.

## Projektstruktur

| Datei | Zweck |
|------|---------|
| `index.html` | **Launcher** (Startmenü des App-Hubs) |
| `apps/study/index.html` | Studien-Tracker: Struktur & Layout |
| `apps/study/styles.css` | Styling (hell/dunkel über CSS-Variablen) |
| `apps/study/app.js` | Gesamte Logik (gekapselt in einem IIFE, in klar benannte Abschnitte gegliedert) |
| `apps/study/manifest.webmanifest`, `apps/study/sw.js`, `apps/study/icon*` | PWA (installierbar/offline) |
| `apps/strength/index.html` | Krafttraining: Struktur & Layout |
| `apps/strength/styles.css` | Styling (hell/dunkel, gemeinsamer Theme-Schlüssel) |
| `apps/strength/app.js` | Gesamte Logik der Krafttraining-App (IIFE; Volumen, 1RM, PRs, Satzpausen-Timer) |
| `apps/strength/manifest.webmanifest`, `apps/strength/sw.js`, `apps/strength/icon*` | PWA (installierbar/offline) |
| `apps/shared/supabase-config.js` | Supabase-Zugangsdaten, von Launcher **und** Apps gemeinsam genutzt (Platzhalter — selbst ausfüllen) |
| `supabase-setup.sql` | Einmaliges SQL-Setup (Studien-Tracker, Tabelle `app_state`) |
| `supabase-setup-strength.sql` | Einmaliges SQL-Setup (Krafttraining, Tabelle `strength_state`) |
| `tests/logic.test.js` | Automatisierte Tests der Rechenlogik |
| `tests/security.test.mjs` | Sicherheits-/Migrationstests gegen die echte `app.js` |
| `tests/strength.test.mjs` | Logik-/Migrationstests der Krafttraining-App (Volumen, 1RM, PRs, Timer) gegen die echte `app.js` |

## Lizenz

MIT – nutze es, wie du magst.
