/* ============================================================
   Krafttraining — gesamte App-Logik (gekapselt in einem IIFE).
   Rein lokal (localStorage). Kein Build, keine Abhängigkeiten.

   Abschnitte:
     1. Konstanten & State (laden/speichern/migrieren)
     2. Hilfsfunktionen (IDs, Datum, Einheiten, Escaping)
     3. Reine Rechenlogik (Volumen, 1RM, PRs, Timer) — testbar
     4. UI-Grundgerüst (Tabs, Modal, Snackbar, Theme, Ton)
     5. Training (aktiver Workout + Satzpausen-Timer)
     6. Übungen (Bibliothek)
     7. Verlauf
     8. Statistik (Charts)
     9. Einstellungen & Daten
    10. Event-Verdrahtung & Start

   Einheiten: Gewichte werden INTERN immer in kg gespeichert; lb ist reine
   Anzeige (Umrechnung bei Ein-/Ausgabe) — kein Rundungsdrift in den Daten.
   Das Datenmodell ist zukunftsoffen (z. B. für Cardio/Vorlagen/Sync später).
   ============================================================ */
(function () {
  "use strict";

  /* ================= 1. Konstanten & State ================= */

  var STORAGE_KEY = "strength-v1";
  var THEME_KEY = "study-tracker-theme"; // geteilt mit Launcher & anderen Apps
  var LB_PER_KG = 2.2046226218;

  var MUSCLES = ["Brust", "Rücken", "Beine", "Schultern", "Arme", "Bauch", "Ganzkörper", "Sonstige"];
  var EQUIPMENT = ["Langhantel", "Kurzhantel", "Maschine", "Kabel", "Körpergewicht", "Sonstige"];

  // Teilbereiche je Muskelgruppe (#Schritt 2). Eine Übung kann optional Teilbereiche
  // tragen; dann färbt die Körpergrafik nur diese. Ohne Teilbereiche gilt die ganze
  // Muskelgruppe (alle ihre Teilbereiche). Nur für die GRAFIK relevant — Statistik,
  // Volumen und Regeneration bleiben auf Muskelgruppen-Ebene.
  var SUBREGIONS = {
    "Brust": ["Obere Brust", "Untere Brust"],
    "Rücken": ["Oberer Rücken", "Lat", "Unterer Rücken"],
    "Beine": ["Quadrizeps", "Hamstring", "Gesäß", "Waden"],
    "Schultern": ["Vordere Schulter", "Seitliche Schulter", "Hintere Schulter"],
    "Arme": ["Bizeps", "Trizeps", "Unterarm"],
    "Bauch": ["Bauch"],
    "Ganzkörper": [],
    "Sonstige": [],
  };
  function subRegionsOf(muscle) { return SUBREGIONS[muscle] || []; }
  function allSubRegions() {
    var out = [];
    MUSCLES.forEach(function (m) { subRegionsOf(m).forEach(function (s) { out.push(s); }); });
    return out;
  }
  // Gültige Teilbereiche einer Übung normalisieren (nur solche, die zur Muskelgruppe
  // passen; Duplikate raus). Leer = ganze Muskelgruppe.
  function normalizeSubRegions(list, muscle) {
    var allowed = {};
    subRegionsOf(muscle).forEach(function (s) { allowed[s] = true; });
    var seen = {}, out = [];
    (Array.isArray(list) ? list : []).forEach(function (s) {
      if (allowed[s] && !seen[s]) { seen[s] = true; out.push(s); }
    });
    return out;
  }

  // Kuratierte Übungsbibliothek (Name, Muskelgruppe, Equipment). Wird beim
  // ersten Start angelegt und per „Bibliothek auffüllen“ idempotent ergänzt.
  var DEFAULT_LIBRARY = [
    // Brust  (4. Element = optionale Teilbereiche für die Körpergrafik)
    ["Bankdrücken", "Brust", "Langhantel", ["Untere Brust"]],
    ["Schrägbankdrücken", "Brust", "Langhantel", ["Obere Brust"]],
    ["Negativbankdrücken", "Brust", "Langhantel", ["Untere Brust"]],
    ["Kurzhantel-Bankdrücken", "Brust", "Kurzhantel", ["Untere Brust"]],
    ["Schrägbank-Kurzhanteldrücken", "Brust", "Kurzhantel", ["Obere Brust"]],
    ["Kurzhantel-Fliegende", "Brust", "Kurzhantel", []],
    ["Brustpresse (Maschine)", "Brust", "Maschine", []],
    ["Pec Deck / Butterfly", "Brust", "Maschine", []],
    ["Kabel-Crossover", "Brust", "Kabel", []],
    ["Liegestütze", "Brust", "Körpergewicht", []],
    ["Dips (Brust)", "Brust", "Körpergewicht", ["Untere Brust"]],
    // Rücken
    ["Kreuzheben", "Rücken", "Langhantel", ["Unterer Rücken", "Oberer Rücken"]],
    ["Langhantelrudern", "Rücken", "Langhantel", ["Oberer Rücken", "Lat"]],
    ["T-Bar-Rudern", "Rücken", "Langhantel", ["Oberer Rücken", "Lat"]],
    ["Kurzhantelrudern (einarmig)", "Rücken", "Kurzhantel", ["Lat", "Oberer Rücken"]],
    ["Klimmzug", "Rücken", "Körpergewicht", ["Lat"]],
    ["Latzug", "Rücken", "Kabel", ["Lat"]],
    ["Kabelrudern (sitzend)", "Rücken", "Kabel", ["Oberer Rücken", "Lat"]],
    ["Rudermaschine", "Rücken", "Maschine", ["Oberer Rücken", "Lat"]],
    ["Überzüge (Kabel)", "Rücken", "Kabel", ["Lat"]],
    ["Hyperextension", "Rücken", "Körpergewicht", ["Unterer Rücken"]],
    // Beine
    ["Kniebeuge", "Beine", "Langhantel", ["Quadrizeps", "Gesäß"]],
    ["Frontkniebeuge", "Beine", "Langhantel", ["Quadrizeps"]],
    ["Rumänisches Kreuzheben", "Beine", "Langhantel", ["Hamstring", "Gesäß"]],
    ["Ausfallschritte", "Beine", "Kurzhantel", ["Quadrizeps", "Gesäß"]],
    ["Bulgarische Split-Kniebeuge", "Beine", "Kurzhantel", ["Quadrizeps", "Gesäß"]],
    ["Beinpresse", "Beine", "Maschine", ["Quadrizeps", "Gesäß"]],
    ["Beinstrecker", "Beine", "Maschine", ["Quadrizeps"]],
    ["Beinbeuger (liegend)", "Beine", "Maschine", ["Hamstring"]],
    ["Wadenheben (stehend)", "Beine", "Maschine", ["Waden"]],
    ["Hip Thrust", "Beine", "Langhantel", ["Gesäß"]],
    ["Goblet-Kniebeuge", "Beine", "Kurzhantel", ["Quadrizeps", "Gesäß"]],
    // Schultern
    ["Schulterdrücken (Langhantel)", "Schultern", "Langhantel", ["Vordere Schulter", "Seitliche Schulter"]],
    ["Schulterdrücken (Kurzhantel)", "Schultern", "Kurzhantel", ["Vordere Schulter", "Seitliche Schulter"]],
    ["Arnold-Drücken", "Schultern", "Kurzhantel", ["Vordere Schulter", "Seitliche Schulter"]],
    ["Seitheben", "Schultern", "Kurzhantel", ["Seitliche Schulter"]],
    ["Frontheben", "Schultern", "Kurzhantel", ["Vordere Schulter"]],
    ["Reverse Flys", "Schultern", "Kurzhantel", ["Hintere Schulter"]],
    ["Face Pulls", "Schultern", "Kabel", ["Hintere Schulter"]],
    ["Schulterpresse (Maschine)", "Schultern", "Maschine", ["Vordere Schulter", "Seitliche Schulter"]],
    ["Aufrechtes Rudern", "Schultern", "Langhantel", ["Seitliche Schulter"]],
    ["Shrugs (Nacken)", "Schultern", "Kurzhantel", []],
    // Arme
    ["Bizeps-Curl (Langhantel)", "Arme", "Langhantel", ["Bizeps"]],
    ["Bizeps-Curl (Kurzhantel)", "Arme", "Kurzhantel", ["Bizeps"]],
    ["Hammer-Curls", "Arme", "Kurzhantel", ["Bizeps", "Unterarm"]],
    ["Konzentrationscurls", "Arme", "Kurzhantel", ["Bizeps"]],
    ["SZ-Curls", "Arme", "Langhantel", ["Bizeps"]],
    ["Kabel-Bizepscurls", "Arme", "Kabel", ["Bizeps"]],
    ["Trizepsdrücken (Kabel)", "Arme", "Kabel", ["Trizeps"]],
    ["Trizeps-Seil (Kabel)", "Arme", "Kabel", ["Trizeps"]],
    ["Französisches Drücken", "Arme", "Langhantel", ["Trizeps"]],
    ["Enges Bankdrücken", "Arme", "Langhantel", ["Trizeps"]],
    ["Dips (Trizeps)", "Arme", "Körpergewicht", ["Trizeps"]],
    ["Kickbacks", "Arme", "Kurzhantel", ["Trizeps"]],
    // Bauch
    ["Crunches", "Bauch", "Körpergewicht", []],
    ["Beinheben (hängend)", "Bauch", "Körpergewicht", []],
    ["Plank", "Bauch", "Körpergewicht", []],
    ["Russian Twists", "Bauch", "Körpergewicht", []],
    ["Bauchmaschine (Crunch)", "Bauch", "Maschine", []],
    ["Kabel-Crunch", "Bauch", "Kabel", []],
    ["Beinheben (liegend)", "Bauch", "Körpergewicht", []],
    // Ganzkörper
    ["Clean & Press", "Ganzkörper", "Langhantel", []],
    ["Kettlebell Swing", "Ganzkörper", "Sonstige", []],
    ["Thruster", "Ganzkörper", "Langhantel", []],
    ["Burpees", "Ganzkörper", "Körpergewicht", []],

    /* ---- Erweiterung: mehr Auswahl je Equipment/Muskelgruppe (für den
       automatischen Plan-Generator; jede große Gruppe soll mit jedem gängigen
       Equipment abgedeckt werden können). ---- */
    // Brust
    ["Schrägbank-Fliegende (Kurzhantel)", "Brust", "Kurzhantel", ["Obere Brust"]],
    ["Schrägbankdrücken (Maschine)", "Brust", "Maschine", ["Obere Brust"]],
    ["Kabel-Fliegende (tief, oben)", "Brust", "Kabel", ["Obere Brust"]],
    ["Kabel-Fliegende (hoch, unten)", "Brust", "Kabel", ["Untere Brust"]],
    ["Schrägliegestütze (Füße erhöht)", "Brust", "Körpergewicht", ["Obere Brust"]],
    ["Enge Liegestütze", "Brust", "Körpergewicht", []],
    // Rücken
    ["Kurzhantel-Kreuzheben", "Rücken", "Kurzhantel", ["Unterer Rücken", "Oberer Rücken"]],
    ["Kurzhantel-Überzüge", "Rücken", "Kurzhantel", ["Lat"]],
    ["Latzug (eng, Untergriff)", "Rücken", "Kabel", ["Lat"]],
    ["Face Pulls (Rücken)", "Rücken", "Kabel", ["Oberer Rücken"]],
    ["Assistierter Klimmzug (Maschine)", "Rücken", "Maschine", ["Lat"]],
    ["Reverse Snow Angels", "Rücken", "Körpergewicht", ["Oberer Rücken"]],
    ["Superman", "Rücken", "Körpergewicht", ["Unterer Rücken"]],
    ["Invertiertes Rudern", "Rücken", "Körpergewicht", ["Oberer Rücken", "Lat"]],
    // Beine
    ["Kurzhantel-Kniebeuge", "Beine", "Kurzhantel", ["Quadrizeps", "Gesäß"]],
    ["Rumänisches KH-Kreuzheben", "Beine", "Kurzhantel", ["Hamstring", "Gesäß"]],
    ["Wadenheben (sitzend, Maschine)", "Beine", "Maschine", ["Waden"]],
    ["Wadenheben (Körpergewicht)", "Beine", "Körpergewicht", ["Waden"]],
    ["Hackenschmidt-Kniebeuge (Maschine)", "Beine", "Maschine", ["Quadrizeps"]],
    ["Abduktoren-Maschine", "Beine", "Maschine", ["Gesäß"]],
    ["Kabel-Kickback (Gesäß)", "Beine", "Kabel", ["Gesäß"]],
    ["Ausfallschritte (Körpergewicht)", "Beine", "Körpergewicht", ["Quadrizeps", "Gesäß"]],
    ["Glute Bridge (Körpergewicht)", "Beine", "Körpergewicht", ["Gesäß"]],
    ["Nordic Hamstrings", "Beine", "Körpergewicht", ["Hamstring"]],
    ["Step-ups (Kurzhantel)", "Beine", "Kurzhantel", ["Quadrizeps", "Gesäß"]],
    // Schultern
    ["Schulterdrücken (Maschine)", "Schultern", "Maschine", ["Vordere Schulter", "Seitliche Schulter"]],
    ["Seitheben (Kabel)", "Schultern", "Kabel", ["Seitliche Schulter"]],
    ["Seitheben (Maschine)", "Schultern", "Maschine", ["Seitliche Schulter"]],
    ["Reverse Pec Deck", "Schultern", "Maschine", ["Hintere Schulter"]],
    ["Frontheben (Kabel)", "Schultern", "Kabel", ["Vordere Schulter"]],
    ["Pike Push-ups", "Schultern", "Körpergewicht", ["Vordere Schulter"]],
    ["Shrugs (Langhantel)", "Schultern", "Langhantel", []],
    // Arme
    ["Hammer-Curls (Kabel/Seil)", "Arme", "Kabel", ["Bizeps", "Unterarm"]],
    ["Preacher-Curls (Maschine)", "Arme", "Maschine", ["Bizeps"]],
    ["Trizeps-Overhead (Kurzhantel)", "Arme", "Kurzhantel", ["Trizeps"]],
    ["Trizeps-Dips (Maschine)", "Arme", "Maschine", ["Trizeps"]],
    ["Bizeps-Curls (Maschine)", "Arme", "Maschine", ["Bizeps"]],
    ["Handgelenk-Curls (Unterarm)", "Arme", "Kurzhantel", ["Unterarm"]],
    ["Reverse Curls (Langhantel)", "Arme", "Langhantel", ["Unterarm", "Bizeps"]],
    ["Enge Liegestütze (Trizeps)", "Arme", "Körpergewicht", ["Trizeps"]],
    ["Chin-ups (Bizeps)", "Arme", "Körpergewicht", ["Bizeps"]],
    // Bauch
    ["Sit-ups (Kurzhantel)", "Bauch", "Kurzhantel", []],
    ["Seitstütz (Side Plank)", "Bauch", "Körpergewicht", []],
    ["Mountain Climbers", "Bauch", "Körpergewicht", []],
    ["Käfer (Dead Bug)", "Bauch", "Körpergewicht", []],
    ["Beinheben an der Maschine", "Bauch", "Maschine", []],
    ["Kabel-Wood-Chop", "Bauch", "Kabel", []],
  ];

  var state = null;

  function defaultState() {
    return {
      version: 2,
      exercises: [],   // { id, name, muscle, note }
      // Trainings-Vorlagen (#3): { id, name, items:[{exerciseId, sets, targetReps, targetWeight(kg)}] }
      templates: [],
      // Geplante Trainings je Kalendertag (Kalender-Tab): { "YYYY-MM-DD": templateId }.
      // Eine Vorlage pro Tag. Dashboard-fähig gekapselt (siehe dayEntries()).
      schedule: {},
      workouts: [],    // abgeschlossen: { id, date, startedAt, endedAt, entries:[{exerciseId, sets:[{weight,reps,done}]}] }
      active: null,    // laufendes Training (gleiche Struktur wie ein workout) oder null
      settings: { unit: "kg", defaultRest: 90, sound: true, barWeight: 20 },
      ui: { lastStatsExerciseId: "", focusMode: false },
      updatedAt: 0, // #8: „zuletzt gespeichert gewinnt“ beim Geräte-Sync
    };
  }

  function seedExercises() {
    return DEFAULT_LIBRARY.map(function (e) {
      return {
        id: uid(), name: e[0], muscle: e[1], equipment: e[2], note: "",
        subRegions: normalizeSubRegions(e[3] || [], e[1]),
      };
    });
  }

  function migrate(raw) {
    var s = defaultState();
    if (!raw || typeof raw !== "object") {
      s.exercises = seedExercises();
      return s;
    }

    if (Array.isArray(raw.exercises)) {
      s.exercises = raw.exercises
        .filter(function (e) { return e && typeof e === "object" && typeof e.name === "string"; })
        .map(function (e) {
          var muscle = MUSCLES.indexOf(e.muscle) !== -1 ? e.muscle : "Sonstige";
          return {
            id: typeof e.id === "string" && e.id ? e.id : uid(),
            name: e.name.slice(0, 120),
            muscle: muscle,
            equipment: EQUIPMENT.indexOf(e.equipment) !== -1 ? e.equipment : "Sonstige",
            note: typeof e.note === "string" ? e.note.slice(0, 300) : "",
            subRegions: normalizeSubRegions(e.subRegions, muscle),
          };
        });
    }
    // Nie mit leerer Bibliothek starten (außer der Nutzer hat bewusst alles gelöscht
    // und gespeichert — dann ist exercises ein leeres Array und bleibt leer).
    if (!Array.isArray(raw.exercises)) s.exercises = seedExercises();

    var exIds = {};
    s.exercises.forEach(function (e) { exIds[e.id] = true; });

    if (Array.isArray(raw.workouts)) {
      s.workouts = raw.workouts.map(function (w) { return normalizeWorkout(w, exIds); }).filter(Boolean);
    }
    if (raw.active && typeof raw.active === "object") {
      s.active = normalizeWorkout(raw.active, exIds, true);
    }
    if (raw.settings && typeof raw.settings === "object") {
      s.settings.unit = raw.settings.unit === "lb" ? "lb" : "kg";
      s.settings.defaultRest = clampInt(raw.settings.defaultRest, 0, 900, 90);
      s.settings.sound = raw.settings.sound !== false;
      s.settings.barWeight = toNum(raw.settings.barWeight, 20); // kg; Stangengewicht
      if (s.settings.barWeight <= 0 || s.settings.barWeight > 100) s.settings.barWeight = 20;
    }
    if (Array.isArray(raw.templates)) {
      s.templates = raw.templates.map(function (t) { return normalizeTemplate(t, exIds); }).filter(Boolean);
    }
    // Kalender-Planung: nur gültige ISO-Tage auf noch existierende Vorlagen.
    s.schedule = normalizeSchedule(raw.schedule, s.templates);
    if (typeof raw.updatedAt === "number") s.updatedAt = raw.updatedAt;
    if (raw.ui && typeof raw.ui === "object") {
      if (typeof raw.ui.lastStatsExerciseId === "string") s.ui.lastStatsExerciseId = raw.ui.lastStatsExerciseId;
      s.ui.focusMode = raw.ui.focusMode === true;
    }
    return s;
  }

  // Normalisiert eine Vorlage; Items mit unbekannter Übung werden verworfen.
  function normalizeTemplate(t, exIds) {
    if (!t || typeof t !== "object") return null;
    var items = (Array.isArray(t.items) ? t.items : [])
      .filter(function (it) { return it && typeof it === "object" && exIds[it.exerciseId]; })
      .map(function (it) {
        return {
          exerciseId: it.exerciseId,
          sets: clampInt(it.sets, 1, 50, 3),
          targetReps: clampInt(it.targetReps, 0, 10000, 0), // 0 = kein Ziel
          targetWeight: toNum(it.targetWeight, 0),           // kg; 0 = kein Ziel
        };
      });
    return {
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      name: typeof t.name === "string" ? t.name.slice(0, 120) : "Vorlage",
      items: items,
    };
  }

  // Gültiger ISO-Kalendertag "YYYY-MM-DD"? (strenge Prüfung inkl. echtem Datum).
  function isValidIso(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + "T00:00:00");
    return !isNaN(d) && todayIsoOf(d) === s;
  }
  // ISO-String eines Date (lokal). (todayIso() nutzt new Date(); hier parametrierbar.)
  function todayIsoOf(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // Kalender-Planung normalisieren: nur gültige ISO-Tage, deren Vorlage noch
  // existiert; eine Vorlage pro Tag. templates = normalisierte Vorlagenliste.
  function normalizeSchedule(raw, templates) {
    var out = {};
    if (!raw || typeof raw !== "object") return out;
    var tplIds = {};
    (templates || []).forEach(function (t) { tplIds[t.id] = true; });
    Object.keys(raw).forEach(function (iso) {
      if (!isValidIso(iso)) return;
      var val = raw[iso];
      // Robust gegen Altformat (Array) — erste gültige Vorlage nehmen.
      if (Array.isArray(val)) val = val.find(function (id) { return tplIds[id]; });
      if (typeof val === "string" && tplIds[val]) out[iso] = val;
    });
    return out;
  }

  // Trainings-Streak (reine Logik, testbar). Zählt aufeinanderfolgende
  // Trainings-TAGE (Tag mit >=1 abgeschlossenem Training = 1, mehrfach/Tag zählt
  // einfach). Regel des Nutzers: EIN Ruhetag am Stück ist ok; ab ZWEI
  // untrainierten Tagen in Folge wird der Streak zurückgesetzt.
  //   - Lücke von 1 Tag zwischen zwei Trainingstagen: Serie bleibt bestehen.
  //   - Lücke von >=2 Tagen: Serie bricht.
  //   - "Aktuell": gilt nur, wenn das letzte Training <=2 Tage her ist
  //     (heute, gestern oder vorgestern); sonst 0.
  // Gibt { count, lastDate, active } zurück.
  function computeStreak(workouts, todayIso) {
    // Menge der Trainings-Tage.
    var daySet = {};
    (workouts || []).forEach(function (w) {
      if (w && typeof w.date === "string") daySet[w.date] = true;
    });
    var days = Object.keys(daySet).sort(); // aufsteigend
    if (!days.length) return { count: 0, lastDate: null, active: false };

    var last = days[days.length - 1];
    // Serie von hinten aufbauen: zwei benachbarte Tage gehören zur selben Serie,
    // solange ihr Abstand <= 2 Kalendertage ist (1 Ruhetag erlaubt).
    var count = 1;
    for (var i = days.length - 1; i > 0; i--) {
      var gap = daysBetweenIso(days[i - 1], days[i]);
      if (gap <= 2) count++; else break;
    }
    // Aktuell nur, wenn das letzte Training höchstens 2 Tage zurückliegt.
    var sinceLast = daysBetweenIso(last, todayIso);
    var active = sinceLast >= 0 && sinceLast <= 2;
    return { count: count, lastDate: last, active: active };
  }

  // Einträge EINES Kalendertags (Dashboard-fähige reine Ableitung). Für später:
  // ein App-übergreifendes Dashboard kann das pro Tag aufrufen. Gibt zurück:
  //   { date, plannedTemplateId, plannedName, done:[{id, volume, templateName}] }
  function dayEntries(iso, st) {
    st = st || state;
    var plannedId = (st.schedule && st.schedule[iso]) || null;
    var plannedName = null;
    if (plannedId) {
      var tpl = (st.templates || []).find(function (t) { return t.id === plannedId; });
      plannedName = tpl ? tpl.name : null;
    }
    var done = (st.workouts || []).filter(function (w) { return w.date === iso; }).map(function (w) {
      return { id: w.id, volume: workoutVolume(w), templateName: w.templateName || null };
    });
    return { date: iso, plannedTemplateId: plannedId, plannedName: plannedName, done: done };
  }

  function normalizeWorkout(w, exIds, isActive) {
    if (!w || typeof w !== "object") return null;
    var entries = Array.isArray(w.entries) ? w.entries : [];
    var normEntries = entries
      .filter(function (en) { return en && typeof en === "object" && exIds[en.exerciseId]; })
      .map(function (en) {
        var sets = Array.isArray(en.sets) ? en.sets : [];
        return {
          exerciseId: en.exerciseId,
          sets: sets.filter(function (st) { return st && typeof st === "object"; }).map(function (st) {
            return {
              weight: toNum(st.weight, 0),   // kg
              reps: clampInt(st.reps, 0, 10000, 0),
              done: !!st.done,
              // Satztyp: "warmup" | "work" | "drop" (Default "work").
              type: (st.type === "warmup" || st.type === "drop") ? st.type : "work",
              // RPE 6–10 (optional; 0 = keine Angabe).
              rpe: normalizeRpe(st.rpe),
            };
          }),
        };
      });
    var out = {
      id: typeof w.id === "string" && w.id ? w.id : uid(),
      date: typeof w.date === "string" ? w.date : todayIso(),
      startedAt: typeof w.startedAt === "number" ? w.startedAt : Date.now(),
      endedAt: typeof w.endedAt === "number" ? w.endedAt : (isActive ? 0 : Date.now()),
      entries: normEntries,
    };
    if (typeof w.templateName === "string") out.templateName = w.templateName.slice(0, 120);
    if (!isActive && !normEntries.length) return null; // leere abgeschlossene Workouts verwerfen
    return out;
  }

  function loadState() {
    var raw = null;
    try {
      var txt = localStorage.getItem(STORAGE_KEY);
      if (txt) raw = JSON.parse(txt);
    } catch (e) { raw = null; }
    state = migrate(raw);
  }

  function saveState() {
    state.updatedAt = Date.now();
    saveStateLocalOnly();
    scheduleSyncUpload(); // #8: nach jeder Änderung debounced hochladen (wenn angemeldet)
  }

  // Nur lokal speichern, ohne Sync-Upload (z. B. beim Einspielen von Remote-Daten).
  function saveStateLocalOnly() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { snackbar("Speichern fehlgeschlagen (Speicher voll?)."); }
  }

  /* ================= 2. Hilfsfunktionen ================= */

  function uid() { return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function toNum(v, fallback) {
    var n = Number(v);
    return isFinite(n) && n >= 0 ? n : (fallback || 0);
  }
  function clampInt(v, min, max, fallback) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }
  // RPE: erlaubt 0 (keine Angabe) oder 6–10 in 0,5er-Schritten. Sonst 0.
  function normalizeRpe(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    n = Math.round(n * 2) / 2;       // auf 0,5 runden
    if (n < 6) n = 6;
    if (n > 10) n = 10;
    return n;
  }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function formatDateLong(iso) {
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  }
  function formatClock(totalSec) {
    totalSec = Math.max(0, Math.round(totalSec));
    var m = Math.floor(totalSec / 60), s = totalSec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  // kg <-> Anzeige-Einheit
  function kgToDisplay(kg) {
    if (state.settings.unit === "lb") return Math.round(kg * LB_PER_KG * 10) / 10;
    return Math.round(kg * 10) / 10;
  }
  function displayToKg(val) {
    var n = toNum(val, 0);
    if (state.settings.unit === "lb") return n / LB_PER_KG;
    return n;
  }
  function unitLabel() { return state.settings.unit; }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ================= 3. Reine Rechenlogik (testbar) ================= */

  // Zählt ein Satz für Volumen/PR? Erledigt UND kein Aufwärmsatz.
  // (Arbeits- und Dropsätze zählen; Aufwärmsätze nicht.)
  function countsForVolume(st) {
    return !!st.done && st.type !== "warmup";
  }

  // Gesamtvolumen eines Workouts: Σ (Gewicht_kg × Wdh.) über alle wertenden Sätze.
  function workoutVolume(workout) {
    if (!workout || !Array.isArray(workout.entries)) return 0;
    var sum = 0;
    workout.entries.forEach(function (en) {
      en.sets.forEach(function (st) {
        if (countsForVolume(st)) sum += toNum(st.weight, 0) * clampInt(st.reps, 0, 100000, 0);
      });
    });
    return Math.round(sum);
  }

  // Volumen je Muskelgruppe (#7) über Workouts ab sinceIso (inklusive; "" = alles).
  // Nutzt die Muskelgruppe der jeweiligen Übung; Aufwärmsätze zählen nicht.
  // Gibt eine Map { muskel: volumen_kg } zurück.
  function volumeByMuscle(workouts, exercises, sinceIso) {
    var exMuscle = {};
    (exercises || []).forEach(function (e) { exMuscle[e.id] = e.muscle || "Sonstige"; });
    var out = {};
    (workouts || []).forEach(function (w) {
      if (sinceIso && typeof w.date === "string" && w.date < sinceIso) return;
      w.entries.forEach(function (en) {
        var m = exMuscle[en.exerciseId] || "Sonstige";
        en.sets.forEach(function (st) {
          if (!countsForVolume(st)) return;
          out[m] = (out[m] || 0) + toNum(st.weight, 0) * clampInt(st.reps, 0, 100000, 0);
        });
      });
    });
    return out;
  }

  // Regenerations-Status je Muskelgruppe (#3). Für jede gezielt trainierte
  // Muskelgruppe das jüngste Trainingsdatum (mit wertenden Sätzen) bestimmen und
  // die Kalendertage seit damit vergleichen:
  //   0–2 Tage -> "fresh" (frisch trainiert / in Erholung)
  //   3 Tage   -> "recovering" (fast erholt)
  //   >=4      -> nicht enthalten (wieder trainierbar)
  // Ganzkörper zählt bewusst NICHT mit (Option B). Reine Logik, testbar.
  function muscleRecency(workouts, exercises, todayIso) {
    var exMuscle = {};
    (exercises || []).forEach(function (e) { exMuscle[e.id] = e.muscle || "Sonstige"; });
    var skip = { "Ganzkörper": true, "Sonstige": true };
    // Jüngstes Datum je Muskelgruppe mit mind. einem wertenden Satz.
    var latest = {};
    (workouts || []).forEach(function (w) {
      if (typeof w.date !== "string") return;
      w.entries.forEach(function (en) {
        var m = exMuscle[en.exerciseId] || "Sonstige";
        if (skip[m]) return;
        var counts = en.sets.some(function (st) { return countsForVolume(st); });
        if (!counts) return;
        if (!latest[m] || w.date > latest[m]) latest[m] = w.date;
      });
    });
    var out = {};
    Object.keys(latest).forEach(function (m) {
      var days = daysBetweenIso(latest[m], todayIso);
      if (days < 0) days = 0;
      if (days <= 2) out[m] = { daysSince: days, level: "fresh", lastDate: latest[m] };
      else if (days === 3) out[m] = { daysSince: days, level: "recovering", lastDate: latest[m] };
      // >=4 -> nicht enthalten
    });
    return out;
  }

  // Ganze Kalendertage zwischen zwei ISO-Daten (b - a).
  function daysBetweenIso(aIso, bIso) {
    var a = new Date(aIso + "T00:00:00"), b = new Date(bIso + "T00:00:00");
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.round((b - a) / 86400000);
  }

  // Muskelgruppen EINES Workouts (gezielt, wertende Sätze; für #2 Abschluss-Screen).
  function workoutMuscles(workout, exercises) {
    var exMuscle = {};
    (exercises || []).forEach(function (e) { exMuscle[e.id] = e.muscle || "Sonstige"; });
    var set = {};
    if (workout && Array.isArray(workout.entries)) {
      workout.entries.forEach(function (en) {
        var counts = en.sets.some(function (st) { return countsForVolume(st); });
        if (counts) set[exMuscle[en.exerciseId] || "Sonstige"] = true;
      });
    }
    return set;
  }

  // Aktive TEILBEREICHE EINES Workouts (für die feinere Körpergrafik, #Schritt 2).
  // Für jede trainierte Übung: hat sie Teilbereiche, zählen genau diese; sonst
  // alle Teilbereiche ihrer Muskelgruppe (ganze Gruppe). Gibt ein Set
  // { teilbereich: true } zurück.
  function workoutSubRegions(workout, exercises) {
    var exById = {};
    (exercises || []).forEach(function (e) { exById[e.id] = e; });
    var set = {};
    if (workout && Array.isArray(workout.entries)) {
      workout.entries.forEach(function (en) {
        var counts = en.sets.some(function (st) { return countsForVolume(st); });
        if (!counts) return;
        var ex = exById[en.exerciseId];
        if (!ex) return;
        var subs = (ex.subRegions && ex.subRegions.length) ? ex.subRegions : subRegionsOf(ex.muscle);
        subs.forEach(function (s) { set[s] = true; });
      });
    }
    return set;
  }

  // Abgedeckte TEILBEREICHE einer Vorlage (für die Körpergrafik je Vorlagen-Karte).
  // Jede Übung in der Vorlage zählt (keine Satz-Ausführung nötig): hat sie
  // Teilbereiche, zählen genau diese; sonst alle Teilbereiche ihrer Muskelgruppe.
  // Gibt ein Set { teilbereich: true } zurück. Reine Logik, testbar.
  function templateSubRegions(tpl, exercises) {
    var exById = {};
    (exercises || []).forEach(function (e) { exById[e.id] = e; });
    var set = {};
    if (tpl && Array.isArray(tpl.items)) {
      tpl.items.forEach(function (it) {
        var ex = exById[it.exerciseId];
        if (!ex) return;
        var subs = (ex.subRegions && ex.subRegions.length) ? ex.subRegions : subRegionsOf(ex.muscle);
        subs.forEach(function (s) { set[s] = true; });
      });
    }
    return set;
  }

  // Abgedeckte MUSKELGRUPPEN einer Vorlage (für die Textzeile „Abgedeckt: …“).
  // Reihenfolge wie in MUSCLES; „Ganzkörper“/„Sonstige“ werden eigenständig
  // gelistet (sie haben keine Teilbereiche). Reine Logik, testbar.
  function templateMuscles(tpl, exercises) {
    var exById = {};
    (exercises || []).forEach(function (e) { exById[e.id] = e; });
    var seen = {};
    if (tpl && Array.isArray(tpl.items)) {
      tpl.items.forEach(function (it) {
        var ex = exById[it.exerciseId];
        if (ex) seen[ex.muscle || "Sonstige"] = true;
      });
    }
    return MUSCLES.filter(function (m) { return seen[m]; });
  }

  /* ================= Automatischer Trainingsplan-Generator =================
     Regelbasiert (keine KI, rein lokal). Wählt aus der vorhandenen Übungs-
     bibliothek passende Übungen je Trainingstag und erzeugt daraus Vorlagen,
     sodass über die Woche alle großen Muskelgruppen abgedeckt sind.
     Reine Logik (planFromOptions) ist testbar; die UI ruft sie nur auf. */

  // Große Zielgruppen, die ein Plan abdecken soll (ohne Ganzkörper/Sonstige).
  var PLAN_MUSCLES = ["Brust", "Rücken", "Beine", "Schultern", "Arme", "Bauch"];

  // Split-Definitionen je Tagezahl. Jeder "day" listet seine Muskelgruppen
  // (Reihenfolge = grobe Übungsreihenfolge: große Gruppen zuerst).
  // focusMuscles = Gruppen, die an diesem Tag Priorität haben (mehr Übungen).
  var PLAN_SPLITS = {
    2: [
      { id: "fullbody", name: "Ganzkörper", days: [
        { label: "Ganzkörper A", muscles: ["Beine", "Brust", "Rücken", "Schultern", "Bauch"] },
        { label: "Ganzkörper B", muscles: ["Beine", "Rücken", "Brust", "Arme", "Bauch"] },
      ] },
    ],
    3: [
      { id: "fullbody", name: "Ganzkörper", days: [
        { label: "Ganzkörper A", muscles: ["Beine", "Brust", "Rücken", "Schultern", "Bauch"] },
        { label: "Ganzkörper B", muscles: ["Beine", "Rücken", "Brust", "Arme", "Bauch"] },
        { label: "Ganzkörper C", muscles: ["Beine", "Schultern", "Rücken", "Brust", "Arme"] },
      ] },
      { id: "ppl", name: "Push/Pull/Legs", days: [
        { label: "Push", muscles: ["Brust", "Schultern", "Arme"], focusMuscles: ["Brust", "Schultern"] },
        { label: "Pull", muscles: ["Rücken", "Arme"], focusMuscles: ["Rücken"] },
        { label: "Legs", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
      ] },
    ],
    4: [
      { id: "upperlower", name: "Oberkörper/Unterkörper", days: [
        { label: "Oberkörper A", muscles: ["Brust", "Rücken", "Schultern", "Arme"], focusMuscles: ["Brust", "Rücken"] },
        { label: "Unterkörper A", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
        { label: "Oberkörper B", muscles: ["Rücken", "Brust", "Schultern", "Arme"], focusMuscles: ["Rücken", "Schultern"] },
        { label: "Unterkörper B", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
      ] },
      { id: "split4", name: "4er-Split", days: [
        { label: "Brust & Trizeps", muscles: ["Brust", "Arme"], focusMuscles: ["Brust"] },
        { label: "Rücken & Bizeps", muscles: ["Rücken", "Arme"], focusMuscles: ["Rücken"] },
        { label: "Schultern & Bauch", muscles: ["Schultern", "Bauch"], focusMuscles: ["Schultern"] },
        { label: "Beine", muscles: ["Beine"], focusMuscles: ["Beine"] },
      ] },
    ],
    5: [
      { id: "ppl-ul", name: "Push/Pull/Legs + Oberkörper/Unterkörper", days: [
        { label: "Push", muscles: ["Brust", "Schultern", "Arme"], focusMuscles: ["Brust", "Schultern"] },
        { label: "Pull", muscles: ["Rücken", "Arme"], focusMuscles: ["Rücken"] },
        { label: "Legs", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
        { label: "Oberkörper", muscles: ["Brust", "Rücken", "Schultern", "Arme"] },
        { label: "Unterkörper", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
      ] },
    ],
    6: [
      { id: "ppl2", name: "Push/Pull/Legs (2×)", days: [
        { label: "Push A", muscles: ["Brust", "Schultern", "Arme"], focusMuscles: ["Brust", "Schultern"] },
        { label: "Pull A", muscles: ["Rücken", "Arme"], focusMuscles: ["Rücken"] },
        { label: "Legs A", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
        { label: "Push B", muscles: ["Brust", "Schultern", "Arme"], focusMuscles: ["Schultern", "Arme"] },
        { label: "Pull B", muscles: ["Rücken", "Arme"], focusMuscles: ["Rücken", "Arme"] },
        { label: "Legs B", muscles: ["Beine", "Bauch"], focusMuscles: ["Beine"] },
      ] },
    ],
  };

  // Verfügbare Splits für eine Tagezahl (für die UI).
  function splitsForDays(days) { return PLAN_SPLITS[days] || []; }

  // Ziel-Sätze/-Wdh. je Fokus (Kraft vs. Hypertrophie).
  var PLAN_FOCUS = {
    strength: { sets: 5, reps: 5, setsIso: 4, repsIso: 8 }, // Kraft
    hypertrophy: { sets: 4, reps: 10, setsIso: 3, repsIso: 12 }, // Hypertrophie
  };
  // Isolationsgruppen (kleinere Satz-/höhere Wdh.-Zahl, "Iso").
  var PLAN_ISO_MUSCLES = { "Arme": true, "Bauch": true, "Schultern": true };

  // Erzeugt den Plan. opts = { days, splitId, equipment:[...], focus, exercisesPerDay? }.
  // Gibt zurück: { ok, split, templates:[{name, items:[{exerciseId,sets,targetReps,targetWeight}]}],
  //   coveredMuscles:[...], missingMuscles:[...], warnings:[...] }.
  // Wählt NUR aus den übergebenen exercises (Nutzer-Bibliothek) — nichts erfunden.
  function planFromOptions(opts, exercises) {
    opts = opts || {};
    var days = clampInt(opts.days, 2, 6, 3);
    var equip = {};
    (Array.isArray(opts.equipment) ? opts.equipment : []).forEach(function (e) { equip[e] = true; });
    var focusKey = PLAN_FOCUS[opts.focus] ? opts.focus : "hypertrophy";
    var focus = PLAN_FOCUS[focusKey];
    var perDay = clampInt(opts.exercisesPerDay, 3, 8, 5);

    var splitList = splitsForDays(days);
    var split = splitList.find(function (s) { return s.id === opts.splitId; }) || splitList[0];
    if (!split) return { ok: false, templates: [], coveredMuscles: [], missingMuscles: PLAN_MUSCLES.slice(), warnings: ["Kein Split für " + days + " Tage."] };

    // Übungen nach Muskelgruppe gruppieren, gefiltert nach Equipment.
    var byMuscle = {};
    PLAN_MUSCLES.forEach(function (m) { byMuscle[m] = []; });
    (exercises || []).forEach(function (ex) {
      if (!ex || PLAN_MUSCLES.indexOf(ex.muscle) === -1) return;
      if (!equip[ex.equipment]) return;
      byMuscle[ex.muscle].push(ex);
    });

    var warnings = [];
    var covered = {};
    // Gleichmäßige Auswahl: pro Gruppe einen rotierenden Index, damit sich
    // Übungen über die Trainingstage nicht sofort wiederholen.
    var cursor = {};
    PLAN_MUSCLES.forEach(function (m) { cursor[m] = 0; });

    function pick(muscle, n) {
      var pool = byMuscle[muscle] || [];
      var out = [];
      for (var i = 0; i < n && pool.length; i++) {
        out.push(pool[cursor[muscle] % pool.length]);
        cursor[muscle]++;
      }
      return out;
    }

    var templates = split.days.map(function (day) {
      var focusSet = {};
      (day.focusMuscles || []).forEach(function (m) { focusSet[m] = true; });
      // Übungszahl je Gruppe verteilen: Fokusgruppen bekommen mehr.
      var groups = day.muscles.filter(function (m) { return (byMuscle[m] || []).length > 0; });
      var items = [];
      // Basis: je Gruppe 1 Übung; Rest (bis perDay) auf Fokusgruppen, dann der Reihe nach.
      var counts = {};
      groups.forEach(function (m) { counts[m] = 1; });
      var used = groups.length;
      var order = groups.slice().sort(function (a, b) {
        return (focusSet[b] ? 1 : 0) - (focusSet[a] ? 1 : 0);
      });
      var oi = 0;
      while (used < perDay && order.length) {
        var m = order[oi % order.length];
        counts[m]++; used++; oi++;
        if (oi > perDay * order.length) break; // Sicherung
      }
      groups.forEach(function (m) {
        var picks = pick(m, counts[m]);
        picks.forEach(function (ex) {
          var iso = PLAN_ISO_MUSCLES[m];
          items.push({
            exerciseId: ex.id,
            sets: iso ? focus.setsIso : focus.sets,
            targetReps: iso ? focus.repsIso : focus.reps,
            targetWeight: 0,
          });
          covered[m] = true;
        });
      });
      return { name: day.label, items: items };
    });

    var coveredMuscles = PLAN_MUSCLES.filter(function (m) { return covered[m]; });
    var missingMuscles = PLAN_MUSCLES.filter(function (m) { return !covered[m]; });
    missingMuscles.forEach(function (m) {
      warnings.push("Keine passende Übung für „" + m + "“ mit dem gewählten Equipment — Gruppe nicht abgedeckt.");
    });

    return {
      ok: true,
      split: { id: split.id, name: split.name },
      focus: focusKey,
      templates: templates,
      coveredMuscles: coveredMuscles,
      missingMuscles: missingMuscles,
      warnings: warnings,
    };
  }

  // ISO-Datum vor n Tagen ab heute (lokal).
  function isoDaysAgo(n, fromIso) {
    var base = fromIso ? new Date(fromIso + "T00:00:00") : new Date();
    base.setDate(base.getDate() - n);
    return base.getFullYear() + "-" + String(base.getMonth() + 1).padStart(2, "0") + "-" + String(base.getDate()).padStart(2, "0");
  }

  // Geschätztes 1RM nach Epley: w * (1 + reps/30). Bei 1 Wdh. = Gewicht selbst.
  function estimate1RM(weightKg, reps) {
    weightKg = toNum(weightKg, 0);
    reps = clampInt(reps, 0, 1000, 0);
    if (weightKg <= 0 || reps <= 0) return 0;
    if (reps === 1) return Math.round(weightKg * 10) / 10;
    return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
  }

  // Persönliche Rekorde einer Übung über die (abgeschlossenen) Workouts:
  //   maxWeight (schwerster Satz), best1RM (bestes geschätztes 1RM),
  //   maxVolumeSession (höchstes Volumen dieser Übung in einer Einheit).
  function exercisePRs(workouts, exerciseId) {
    var maxWeight = 0, best1RM = 0, maxVolSession = 0;
    (workouts || []).forEach(function (w) {
      var vol = 0;
      w.entries.forEach(function (en) {
        if (en.exerciseId !== exerciseId) return;
        en.sets.forEach(function (st) {
          if (!countsForVolume(st)) return;
          var wt = toNum(st.weight, 0), reps = clampInt(st.reps, 0, 100000, 0);
          if (wt > maxWeight) maxWeight = wt;
          var e1 = estimate1RM(wt, reps);
          if (e1 > best1RM) best1RM = e1;
          vol += wt * reps;
        });
      });
      if (vol > maxVolSession) maxVolSession = vol;
    });
    return {
      maxWeight: Math.round(maxWeight * 10) / 10,
      best1RM: Math.round(best1RM * 10) / 10,
      maxVolumeSession: Math.round(maxVolSession),
    };
  }

  // Verlauf des geschätzten 1RM je Workout (für das Übungs-Chart): bestes
  // 1RM dieser Übung pro Einheit, chronologisch; Einheiten ohne Satz übersprungen.
  function est1RMSeries(workouts, exerciseId) {
    var out = [];
    (workouts || []).forEach(function (w) {
      var best = 0;
      w.entries.forEach(function (en) {
        if (en.exerciseId !== exerciseId) return;
        en.sets.forEach(function (st) {
          if (!countsForVolume(st)) return;
          var e1 = estimate1RM(st.weight, st.reps);
          if (e1 > best) best = e1;
        });
      });
      if (best > 0) out.push({ date: w.date, value: Math.round(best * 10) / 10 });
    });
    return out;
  }

  // Verbleibende Sekunden eines Pausen-Timers aus Ziel-Timestamp (hintergrundtreu).
  function restRemaining(endsAt, now) {
    now = typeof now === "number" ? now : Date.now();
    return Math.max(0, Math.ceil((endsAt - now) / 1000));
  }

  // Plate Calculator (#5): welche Scheiben PRO SEITE ergeben das Zielgewicht?
  // Alle Werte in derselben Einheit (Anzeige-Einheit). Greedy über die
  // verfügbaren Scheiben, absteigend. Gibt zurück:
  //   { perSide: [Zahlen], achievable: boolean, remainder: Rest, perSideWeight }
  // Nicht exakt erreichbar -> achievable=false + Restgewicht, das fehlt/zu viel ist.
  function platesPerSide(target, barWeight, availablePlates) {
    target = toNum(target, 0);
    barWeight = toNum(barWeight, 0);
    var plates = (availablePlates || []).slice().filter(function (p) { return p > 0; })
      .sort(function (a, b) { return b - a; });
    if (target <= 0 || target < barWeight) {
      return { perSide: [], achievable: target === barWeight, remainder: Math.max(0, (barWeight - target)) / 2, perSideWeight: 0 };
    }
    var perSideTotal = (target - barWeight) / 2;
    var remaining = perSideTotal;
    var chosen = [];
    // Kleinste Scheibe bestimmt die Rundungstoleranz.
    var eps = plates.length ? plates[plates.length - 1] / 1000 : 0.001;
    plates.forEach(function (p) {
      while (remaining + eps >= p) { chosen.push(p); remaining -= p; }
    });
    var achievable = remaining <= eps;
    return {
      perSide: chosen,
      achievable: achievable,
      remainder: Math.round(remaining * 100) / 100,
      perSideWeight: Math.round((perSideTotal - remaining) * 100) / 100,
    };
  }

  // Standard-Scheibensatz je Einheit (pro Scheibe, eine Seite).
  function defaultPlates(unit) {
    return unit === "lb"
      ? [45, 35, 25, 10, 5, 2.5]
      : [25, 20, 15, 10, 5, 2.5, 1.25];
  }

  // Scheibenrechner-Dialog (#5): zeigt Scheiben pro Seite für ein Zielgewicht
  // (in Anzeige-Einheit), mit Eingabefeld zum Anpassen. Stange aus Einstellungen.
  function showPlateCalculator(initialDisplayWeight) {
    var ov = els.modalOverlay;
    var unit = unitLabel();
    var bar = kgToDisplay(state.settings.barWeight); // Stange in Anzeige-Einheit
    $("modal-title").textContent = "Scheibenrechner";
    $("modal-message").textContent = "Scheiben pro Seite (Stange " + bar + " " + unit + "). Gewicht anpassbar.";
    $("modal-input").hidden = true;
    var actions = $("modal-actions");
    actions.innerHTML = "";

    var box = document.createElement("div");
    box.className = "plate-calc";
    box.innerHTML =
      '<div class="plate-calc-input"><label>Zielgewicht (' + unit + ') ' +
        '<input type="number" id="pc-weight" min="0" step="0.5" value="' + (initialDisplayWeight || "") + '"></label></div>' +
      '<div id="pc-result" class="plate-calc-result"></div>';
    $("modal-message").insertAdjacentElement("afterend", box);

    function renderResult() {
      var target = toNum($("pc-weight").value, 0);
      var res = platesPerSide(target, bar, defaultPlates(unit));
      var out = "";
      if (target <= 0) {
        out = '<p class="muted">Gib ein Zielgewicht ein.</p>';
      } else if (target < bar) {
        out = '<p class="muted">Zielgewicht ist kleiner als die Stange (' + bar + " " + unit + ").</p>";
      } else if (!res.perSide.length) {
        out = '<p class="muted">Nur die Stange (' + bar + " " + unit + ") — keine Scheiben.</p>";
      } else {
        // Scheiben pro Seite gruppieren (z. B. „2× 20, 1× 5“).
        var counts = {};
        res.perSide.forEach(function (p) { counts[p] = (counts[p] || 0) + 1; });
        var chips = Object.keys(counts).map(Number).sort(function (a, b) { return b - a; })
          .map(function (p) { return '<span class="plate-chip">' + counts[p] + "× " + p + "</span>"; }).join("");
        out = '<div class="plate-chips">' + chips + "</div>" +
          '<p class="muted">pro Seite — ergibt ' + (bar + res.perSideWeight * 2) + " " + unit + " gesamt.</p>";
        if (!res.achievable) {
          out += '<p class="plate-warn">Mit dem Standard-Scheibensatz nicht exakt — es fehlen ' +
            res.remainder + " " + unit + " pro Seite.</p>";
        }
      }
      $("pc-result").innerHTML = out;
    }

    function cleanup() { if (box.parentNode) box.parentNode.removeChild(box); ov.hidden = true; }
    var close = document.createElement("button");
    close.className = "primary-btn"; close.textContent = "Schließen";
    close.addEventListener("click", cleanup);
    actions.appendChild(close);

    box.querySelector("#pc-weight").addEventListener("input", renderResult);
    ov.hidden = false;
    renderResult();
    box.querySelector("#pc-weight").focus();
  }

  /* ================= 4. UI-Grundgerüst ================= */

  var els = {};
  function $(id) { return document.getElementById(id); }

  function applyTheme(mode) {
    var dark = mode === "dark" || (mode === "auto" && window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.querySelectorAll("[data-theme-btn]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-theme-btn") === mode);
    });
  }
  function getTheme() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } }
  function setTheme(mode) { try { localStorage.setItem(THEME_KEY, mode); } catch (e) {} applyTheme(mode); }

  function switchTab(name) {
    document.querySelectorAll(".tab-btn").forEach(function (b) {
      var active = b.getAttribute("data-tab") === name;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("active", p.id === name);
    });
    if (name === "workout") renderWorkout();
    if (name === "templates") renderTemplates();
    if (name === "calendar") renderCalendar();
    if (name === "exercises") renderExercises();
    if (name === "history") renderHistory();
    if (name === "stats") renderStats();
  }

  var snackTimer = null;
  function snackbar(msg, undoFn) {
    var sb = els.snackbar;
    sb.innerHTML = "";
    var span = document.createElement("span");
    span.textContent = msg;
    sb.appendChild(span);
    if (typeof undoFn === "function") {
      var btn = document.createElement("button");
      btn.textContent = "Rückgängig";
      btn.addEventListener("click", function () { hideSnackbar(); undoFn(); });
      sb.appendChild(btn);
    }
    sb.classList.add("show");
    clearTimeout(snackTimer);
    snackTimer = setTimeout(hideSnackbar, undoFn ? 6000 : 3000);
  }
  function hideSnackbar() { els.snackbar.classList.remove("show"); }

  function modalConfirm(opts) {
    return new Promise(function (resolve) {
      var ov = els.modalOverlay;
      $("modal-title").textContent = opts.title || "";
      $("modal-message").textContent = opts.message || "";
      var input = $("modal-input");
      input.hidden = !opts.prompt;
      if (opts.prompt) input.value = opts.value || "";
      var actions = $("modal-actions");
      actions.innerHTML = "";
      function close(result) { ov.hidden = true; document.removeEventListener("keydown", onKey); resolve(result); }
      function onKey(e) {
        if (e.key === "Escape") close(opts.prompt ? null : false);
        if (e.key === "Enter" && opts.prompt) { e.preventDefault(); close(input.value); }
      }
      var cancel = document.createElement("button");
      cancel.className = "secondary-btn"; cancel.textContent = opts.cancelText || "Abbrechen";
      cancel.addEventListener("click", function () { close(opts.prompt ? null : false); });
      var ok = document.createElement("button");
      ok.className = opts.danger ? "danger-btn" : "primary-btn"; ok.textContent = opts.okText || "OK";
      ok.addEventListener("click", function () { close(opts.prompt ? input.value : true); });
      actions.appendChild(cancel); actions.appendChild(ok);
      ov.hidden = false;
      (opts.prompt ? input : ok).focus();
      document.addEventListener("keydown", onKey);
    });
  }

  // ---- Ton via Web Audio (kein Asset) ----
  // Browser (v. a. iOS Safari, Autoplay-Policy) erlauben Audio nur, wenn der
  // AudioContext durch eine Nutzergeste entsperrt wurde. Deshalb legen wir ihn
  // bei der ersten Interaktion an (unlockAudio) statt erst beim Abspielen —
  // sonst bleibt er „suspended" und es kommt kein Ton (Bug #1).
  var audioCtx = null;
  function ensureAudioCtx() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { audioCtx = null; }
    }
    return audioCtx;
  }
  function unlockAudio() {
    var ctx = ensureAudioCtx();
    if (ctx && ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} }
  }

  // Spielt eine Folge kurzer Töne. steps: [{ freq, start, dur }] (Sekunden relativ).
  // Wellenform "triangle": deutlich präsenter/besser hörbar als sine, aber nicht
  // so schrill wie square (#1). Lautstärke bleibt wie gehabt.
  function playTones(steps) {
    if (!state.settings.sound) return;
    var ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") ctx.resume();
      var t0 = ctx.currentTime;
      steps.forEach(function (s) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = s.wave || "triangle"; osc.frequency.value = s.freq;
        gain.gain.setValueAtTime(0.0001, t0 + s.start);
        gain.gain.exponentialRampToValueAtTime(0.25, t0 + s.start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + s.start + s.dur);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t0 + s.start); osc.stop(t0 + s.start + s.dur + 0.01);
      });
    } catch (e) {}
  }

  function vibrate(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {} }

  // Ton beim Start der Satzpause (#2): ein kurzer, tieferer Bestätigungs-Ton.
  function soundRestStart() {
    playTones([{ freq: 523, start: 0, dur: 0.14 }]);
    vibrate(60);
  }
  // Ton am Pausenende (#1): aufsteigendes Drei-Ton-Signal — markant, „weckt auf“.
  function soundRestEnd() {
    playTones([
      { freq: 880, start: 0, dur: 0.13 },
      { freq: 1047, start: 0.14, dur: 0.13 },
      { freq: 1319, start: 0.28, dur: 0.18 },
    ]);
    vibrate([120, 60, 120]);
  }
  // Countdown-Tick in den letzten Sekunden der Pause: kurzer, tiefer, dezenter
  // Ton („mach dich bereit“) — klar unterscheidbar vom hellen Ende-Signal.
  function soundTick() {
    playTones([{ freq: 660, start: 0, dur: 0.07 }]);
  }
  // Erfolgs-Melodie beim Training-Beenden (#3): kurzes „Tada“ (an Ton-Schalter gekoppelt).
  function soundFinish() {
    playTones([
      { freq: 523, start: 0, dur: 0.12 },     // C5
      { freq: 659, start: 0.12, dur: 0.12 },  // E5
      { freq: 784, start: 0.24, dur: 0.12 },  // G5
      { freq: 1047, start: 0.36, dur: 0.30 }, // C6
    ]);
    vibrate([80, 40, 80, 40, 160]);
  }

  // ---- #3: Erfolgs-Feedback beim Training-Beenden ----
  // Kurze Melodie (an Ton-Schalter gekoppelt) + Konfetti-Canvas-Animation.
  // Respektiert prefers-reduced-motion (dann kein Konfetti).
  function prefersReducedMotion() {
    try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  }

  // Verhindert doppeltes Feiern (z. B. Fokus-Abschluss + späterer „Beenden“-Klick).
  var celebratedForActiveId = null;

  function celebrateFinish() {
    // Pro Training nur einmal feiern.
    var id = state.active ? state.active.id : null;
    if (id && celebratedForActiveId === id) return;
    celebratedForActiveId = id;
    soundFinish();                 // Melodie
    if (!prefersReducedMotion()) runConfetti(); // Konfetti gleichzeitig
  }

  function runConfetti() {
    try {
      var canvas = document.createElement("canvas");
      canvas.className = "confetti-canvas";
      canvas.setAttribute("aria-hidden", "true");
      // Immer an body hängen (position:fixed, z-index über allem). So liegt es
      // auch über dem Fokus-Overlay-Abschluss-Screen.
      document.body.appendChild(canvas);
      var ctx = canvas.getContext("2d");
      if (!ctx) { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); return; }
      var dpr = window.devicePixelRatio || 1;
      function resize() {
        canvas.width = window.innerWidth * dpr;
        canvas.height = window.innerHeight * dpr;
        canvas.style.width = window.innerWidth + "px";
        canvas.style.height = window.innerHeight + "px";
      }
      resize();
      var colors = ["#ea580c", "#f59e0b", "#16a34a", "#0ea5e9", "#a855f7", "#ef4444"];
      var W = window.innerWidth, H = window.innerHeight;
      var N = Math.min(160, Math.round(W / 6));
      var parts = [];
      for (var i = 0; i < N; i++) {
        parts.push({
          x: W * (0.2 + Math.random() * 0.6),
          y: H * 0.35 + Math.random() * 40,
          vx: (Math.random() - 0.5) * 10,
          vy: -(6 + Math.random() * 8),
          g: 0.28 + Math.random() * 0.12,
          size: 6 + Math.random() * 7,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          color: colors[(Math.random() * colors.length) | 0],
        });
      }
      var start = performance.now();
      var DURATION = 1900;
      function frame(now) {
        var t = now - start;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.scale(dpr, dpr);
        var fade = t > DURATION - 400 ? Math.max(0, (DURATION - t) / 400) : 1;
        parts.forEach(function (p) {
          p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.vx *= 0.99;
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        });
        ctx.restore();
        if (t < DURATION) {
          requestAnimationFrame(frame);
        } else {
          if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        }
      }
      requestAnimationFrame(frame);
    } catch (e) {}
  }

  function exerciseById(id) { return state.exercises.find(function (e) { return e.id === id; }) || null; }
  function exerciseName(id) { var e = exerciseById(id); return e ? e.name : "(gelöschte Übung)"; }

  // Satztyp (#2): Kürzel + Durchschalten Arbeit -> Aufwärmen -> Drop -> Arbeit.
  function setTypeShort(type) {
    return type === "warmup" ? "W" : type === "drop" ? "D" : "A";
  }
  function cycleSetType(entryIdx, setIdx) {
    var set = state.active.entries[entryIdx].sets[setIdx];
    set.type = set.type === "work" ? "warmup" : set.type === "warmup" ? "drop" : "work";
    saveState();
    renderActiveExercises();
    updateWorkoutHeader(); // Aufwärmsätze zählen nicht ins Volumen
  }
  function newSet(fromSet) {
    return {
      weight: fromSet ? fromSet.weight : 0,
      reps: fromSet ? fromSet.reps : 0,
      done: false,
      type: fromSet ? fromSet.type : "work",
      rpe: 0,
    };
  }

  // „Letztes Mal“ (#1): kompakte Zusammenfassung der wertenden Sätze dieser Übung
  // aus dem jüngsten abgeschlossenen Training davor. Gibt "" zurück, wenn keine.
  function lastSessionSummary(exerciseId) {
    var sorted = state.workouts.slice().sort(function (a, b) { return b.startedAt - a.startedAt; });
    for (var i = 0; i < sorted.length; i++) {
      var w = sorted[i];
      var en = w.entries.find(function (e) { return e.exerciseId === exerciseId; });
      if (!en) continue;
      var sets = en.sets.filter(function (s) { return s.type !== "warmup"; });
      if (!sets.length) sets = en.sets;
      if (!sets.length) continue;
      var txt = sets.map(function (s) { return kgToDisplay(s.weight) + "×" + s.reps; }).join(", ");
      return txt + " " + unitLabel();
    }
    return "";
  }

  /* ================= 5. Training ================= */

  var workoutTickTimer = null;
  // Gemeinsamer Satzpausen-Timer für Listen- UND Fokus-Modus. Ein Timestamp,
  // ein Intervall; beim Wechsel zwischen den Ansichten läuft er weiter (erlischt
  // nicht). Die jeweils sichtbare Ansicht zeigt denselben Zustand an.
  var restActive = false;
  var restEndsAt = 0;
  var restTickTimer = null;
  var restBeeped = false;
  // Nächster Satz-Index, zu dem der Fokus-Modus nach der Pause springt (-1 = keiner).
  var restNextIndex = -1;
  // Letzte Sekunde, in der ein Countdown-Tick gespielt wurde (verhindert
  // Mehrfach-Ticks, da tickRest 4×/Sek. läuft). -1 = noch keiner.
  var lastTickSecond = -1;

  function renderWorkout() {
    var active = state.active;
    els.workoutIdle.hidden = !!active;
    els.workoutActive.hidden = !active;
    if (!active) {
      renderLastWorkoutNote();
      renderIdleTemplates();
      stopWorkoutTick();
      els.focusOverlay.hidden = true;
      document.body.style.overflow = "";
      return;
    }
    els.workoutTitle.textContent = active.templateName ? active.templateName : "Training läuft";
    fillExerciseSelect(els.addExerciseSelect);
    renderActiveExercises();
    startWorkoutTick();
    // Falls Fokus-Modus aktiv war (z. B. nach Reload), wieder betreten.
    if (state.ui.focusMode) enterFocusMode();
  }

  function renderLastWorkoutNote() {
    var last = state.workouts[state.workouts.length - 1];
    if (!last) { els.lastWorkoutNote.textContent = "Noch kein Training aufgezeichnet. Leg los!"; return; }
    var days = Math.round((new Date(todayIso() + "T00:00:00") - new Date(last.date + "T00:00:00")) / 86400000);
    var when = days <= 0 ? "heute" : days === 1 ? "gestern" : "vor " + days + " Tagen";
    els.lastWorkoutNote.textContent = "Letztes Training " + when + " · " +
      kgToDisplay(workoutVolume(last)) + " " + unitLabel() + " Volumen.";
  }

  function startWorkout() {
    state.active = { id: uid(), date: todayIso(), startedAt: Date.now(), endedAt: 0, entries: [] };
    celebratedForActiveId = null;
    saveState();
    renderWorkout();
  }

  // Training aus einer Vorlage starten (#3): Übungen + Sätze mit Zielwerten
  // vorausgefüllt (Ziel-Gewicht/Wdh. als Startwert; 0 = leer lassen).
  function startWorkoutFromTemplate(templateId) {
    var tpl = state.templates.find(function (t) { return t.id === templateId; });
    if (!tpl) return;
    var entries = tpl.items
      .filter(function (it) { return exerciseById(it.exerciseId); })
      .map(function (it) {
        var sets = [];
        var n = clampInt(it.sets, 1, 50, 3);
        for (var i = 0; i < n; i++) {
          sets.push({ weight: toNum(it.targetWeight, 0), reps: clampInt(it.targetReps, 0, 10000, 0), done: false, type: "work", rpe: 0 });
        }
        return { exerciseId: it.exerciseId, sets: sets };
      });
    state.active = {
      id: uid(), date: todayIso(), startedAt: Date.now(), endedAt: 0,
      entries: entries, templateName: tpl.name,
    };
    celebratedForActiveId = null;
    saveState();
    renderWorkout();
  }

  function startWorkoutTick() {
    stopWorkoutTick();
    updateWorkoutHeader();
    workoutTickTimer = setInterval(updateWorkoutHeader, 1000);
  }
  function stopWorkoutTick() { if (workoutTickTimer) { clearInterval(workoutTickTimer); workoutTickTimer = null; } }

  function updateWorkoutHeader() {
    if (!state.active) return;
    var sec = (Date.now() - state.active.startedAt) / 1000;
    els.workoutTimer.textContent = formatClock(sec);
    els.workoutVolume.textContent = kgToDisplay(workoutVolume(state.active)) + " " + unitLabel() + " Volumen";
    if (!els.focusOverlay.hidden) updateFocusFoot();
  }

  function renderActiveExercises() {
    var wrap = els.workoutExercises;
    wrap.innerHTML = "";
    if (!state.active.entries.length) {
      wrap.innerHTML = '<p class="muted">Noch keine Übung. Unten eine Übung auswählen und „+ Übung“ tippen.</p>';
      return;
    }
    state.active.entries.forEach(function (en, entryIdx) {
      var card = document.createElement("div");
      card.className = "we-card";
      var ex = exerciseById(en.exerciseId);
      var rows = en.sets.map(function (st, i) {
        return '<tr' + (st.type === "warmup" ? ' class="row-warmup"' : (st.type === "drop" ? ' class="row-drop"' : '')) + '>' +
          '<td><button class="set-type-btn type-' + st.type + '" data-set="' + i + '" data-act="type" title="Satztyp (Arbeit/Aufwärmen/Drop)" aria-label="Satztyp Satz ' + (i + 1) + '">' + setTypeShort(st.type) + '</button></td>' +
          '<td class="set-weight-cell"><input class="set-weight" type="number" inputmode="decimal" min="0" step="0.5" value="' +
            (st.weight ? kgToDisplay(st.weight) : "") + '" data-set="' + i + '" data-field="weight" aria-label="Gewicht Satz ' + (i + 1) + '" />' +
            '<button class="plate-btn" data-set="' + i + '" data-act="plates" title="Scheibenrechner" aria-label="Scheibenrechner Satz ' + (i + 1) + '">🔩</button></td>' +
          '<td><input class="set-reps" type="number" inputmode="numeric" min="0" step="1" value="' +
            (st.reps || "") + '" data-set="' + i + '" data-field="reps" aria-label="Wiederholungen Satz ' + (i + 1) + '" /></td>' +
          '<td><input class="set-rpe" type="number" inputmode="decimal" min="6" max="10" step="0.5" placeholder="–" value="' +
            (st.rpe ? st.rpe : "") + '" data-set="' + i + '" data-field="rpe" aria-label="RPE Satz ' + (i + 1) + '" /></td>' +
          '<td><button class="set-done-btn' + (st.done ? " done" : "") + '" data-set="' + i + '" title="Satz abhaken" aria-label="Satz ' + (i + 1) + ' erledigt">✓</button></td>' +
          '<td><button class="set-del-btn" data-set="' + i + '" title="Satz löschen" aria-label="Satz ' + (i + 1) + ' löschen">✕</button></td>' +
        '</tr>';
      }).join("");
      var lastTime = lastSessionSummary(en.exerciseId);
      card.innerHTML =
        '<div class="we-head">' +
          '<div><div class="we-name">' + escapeHtml(ex ? ex.name : "(gelöscht)") + '</div>' +
          '<div class="we-muscle">' + escapeHtml(ex ? ex.muscle : "") + '</div></div>' +
          '<button class="we-remove" title="Übung aus Training entfernen" aria-label="Übung entfernen">🗑</button>' +
        '</div>' +
        (lastTime ? '<div class="we-lasttime">Letztes Mal: ' + escapeHtml(lastTime) + '</div>' : '') +
        '<table class="set-table"><thead><tr>' +
          '<th>Typ</th><th>Gewicht (' + unitLabel() + ')</th><th>Wdh.</th><th>RPE</th><th></th><th></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table>' +
        '<button class="secondary-btn add-set-btn">+ Satz</button>';

      // Events
      card.querySelector(".we-remove").addEventListener("click", function () { removeEntry(entryIdx); });
      card.querySelector(".add-set-btn").addEventListener("click", function () { addSet(entryIdx); });
      card.querySelectorAll("input[data-field]").forEach(function (inp) {
        inp.addEventListener("change", function () {
          var si = Number(inp.getAttribute("data-set"));
          var field = inp.getAttribute("data-field");
          var set = state.active.entries[entryIdx].sets[si];
          if (field === "weight") set.weight = displayToKg(inp.value);
          else if (field === "reps") set.reps = clampInt(inp.value, 0, 10000, 0);
          else if (field === "rpe") set.rpe = normalizeRpe(inp.value);
          saveState();
          updateWorkoutHeader();
        });
      });
      card.querySelectorAll('[data-act="type"]').forEach(function (btn) {
        btn.addEventListener("click", function () { cycleSetType(entryIdx, Number(btn.getAttribute("data-set"))); });
      });
      card.querySelectorAll('[data-act="plates"]').forEach(function (btn) {
        btn.addEventListener("click", function () {
          var si = Number(btn.getAttribute("data-set"));
          var set = state.active.entries[entryIdx].sets[si];
          showPlateCalculator(kgToDisplay(set.weight));
        });
      });
      card.querySelectorAll(".set-done-btn").forEach(function (btn) {
        btn.addEventListener("click", function () { toggleSetDone(entryIdx, Number(btn.getAttribute("data-set"))); });
      });
      card.querySelectorAll(".set-del-btn").forEach(function (btn) {
        btn.addEventListener("click", function () { deleteSet(entryIdx, Number(btn.getAttribute("data-set"))); });
      });
      wrap.appendChild(card);
    });
  }

  function addActiveExercise() {
    var id = els.addExerciseSelect.value;
    if (!id) return;
    state.active.entries.push({ exerciseId: id, sets: [newSet(null)] });
    saveState();
    renderActiveExercises();
  }

  function removeEntry(entryIdx) {
    state.active.entries.splice(entryIdx, 1);
    saveState();
    renderActiveExercises();
    updateWorkoutHeader();
  }

  function addSet(entryIdx) {
    var sets = state.active.entries[entryIdx].sets;
    var last = sets[sets.length - 1];
    // Werte (inkl. Typ) des letzten Satzes vorausfüllen (bequemes Nachtragen).
    sets.push(newSet(last));
    saveState();
    renderActiveExercises();
  }

  function deleteSet(entryIdx, setIdx) {
    state.active.entries[entryIdx].sets.splice(setIdx, 1);
    if (!state.active.entries[entryIdx].sets.length) {
      // Letzten Satz gelöscht → wieder einen leeren anbieten.
      state.active.entries[entryIdx].sets.push(newSet(null));
    }
    saveState();
    renderActiveExercises();
    updateWorkoutHeader();
  }

  function toggleSetDone(entryIdx, setIdx) {
    var set = state.active.entries[entryIdx].sets[setIdx];
    set.done = !set.done;
    saveState();
    renderActiveExercises();
    updateWorkoutHeader();
    // Beim Abhaken: Satzpause automatisch starten (Listen-Modus: kein Auto-Weiter).
    if (set.done && state.settings.defaultRest > 0) startRest(state.settings.defaultRest, -1);
  }

  function finishWorkout() {
    if (!state.active) return;
    var done = state.active.entries.some(function (en) { return en.sets.some(function (s) { return s.done; }); });
    if (!done) {
      modalConfirm({
        title: "Kein Satz abgehakt",
        message: "In diesem Training ist kein Satz als erledigt markiert. Trotzdem beenden (wird nicht gespeichert)?",
        okText: "Beenden", danger: true,
      }).then(function (ok) { if (ok) discardWorkout(true); });
      return;
    }
    // Nur erledigte Sätze behalten; leere Übungen entfernen.
    var w = state.active;
    w.endedAt = Date.now();
    w.entries = w.entries.map(function (en) {
      return { exerciseId: en.exerciseId, sets: en.sets.filter(function (s) { return s.done; }) };
    }).filter(function (en) { return en.sets.length; });
    // #3: Erfolgs-Feedback (Konfetti + „Tada“) BEVOR der Zustand geleert wird.
    var finishedVolume = workoutVolume(w);
    celebrateFinish();

    state.workouts.push(w);
    state.active = null;
    state.ui.focusMode = false;
    teardownFocus(); // Timer/Overlay hart schließen (ohne Fokus-Navigation)
    saveState();
    renderWorkout();
    snackbar("Training gespeichert · " + kgToDisplay(finishedVolume) + " " + unitLabel() + " Volumen.");
    switchTab("history");
  }

  // Fokus-Overlay & Pausen-Timer hart schließen (ohne Navigation/renderWorkout).
  function teardownFocus() {
    cancelRest();
    els.focusOverlay.hidden = true;
    els.focusOverlay.classList.remove("rest-ending");
    els.restTimer.hidden = true;
    els.restTimer.classList.remove("ending");
    document.body.style.overflow = "";
    releaseWakeLock();
  }

  // Pausen-Timer ohne jede Navigation beenden (für Teardown-Pfade).
  function cancelRest() {
    if (restTickTimer) { clearInterval(restTickTimer); restTickTimer = null; }
    restActive = false;
    restNextIndex = -1;
  }

  function discardWorkout(silent) {
    function doIt() {
      state.active = null;
      state.ui.focusMode = false;
      teardownFocus();
      saveState();
      renderWorkout();
      if (!silent) snackbar("Training verworfen.");
    }
    if (silent) { doIt(); return; }
    modalConfirm({
      title: "Training verwerfen?",
      message: "Das laufende Training wird gelöscht und nicht gespeichert.",
      okText: "Verwerfen", danger: true,
    }).then(function (ok) { if (ok) doIt(); });
  }

  // ---- Gemeinsamer Satzpausen-Timer (Liste + Fokus) ----
  // Startet eine Pause. nextIndex: Fokus-Satz, zu dem nach Ablauf gesprungen wird
  // (-1 = kein Auto-Weiter, z. B. aus der Listenansicht heraus).
  function startRest(seconds, nextIndex) {
    restActive = true;
    restEndsAt = Date.now() + seconds * 1000;
    restBeeped = false;
    lastTickSecond = -1;
    restNextIndex = typeof nextIndex === "number" ? nextIndex : -1;
    soundRestStart(); // #2: Ton beim Wechsel Satz -> Satzpause
    if (restTickTimer) clearInterval(restTickTimer);
    restTickTimer = setInterval(tickRest, 250);
    renderRest();
    tickRest();
  }

  function adjustRest(delta) {
    if (!restActive) return;
    restEndsAt += delta * 1000;
    restBeeped = false;
    lastTickSecond = -1; // nach +/−15s Ticks neu zulassen
    renderRest();
    tickRest();
  }

  // Pause beenden (manuell „Weiter“/„Überspringen“ oder nach Auto-Weiter).
  function stopRest(goToNext) {
    if (restTickTimer) { clearInterval(restTickTimer); restTickTimer = null; }
    var next = restNextIndex;
    restActive = false;
    restNextIndex = -1;
    els.restTimer.hidden = true;
    els.restTimer.classList.remove("ending");
    els.focusOverlay.classList.remove("rest-ending");
    // Im Fokus-Modus: zum vorgemerkten nächsten Satz springen (#2 Auto-Weiter).
    if (goToNext && !els.focusOverlay.hidden) {
      if (next >= 0) showFocusSet(next); else showFocusFinish();
    } else if (!els.focusOverlay.hidden) {
      // Pause übersprungen/abgebrochen im Fokus → beim vorgemerkten Satz bleiben.
      if (next >= 0) showFocusSet(next); else showFocusFinish();
    }
  }

  // Ein Tick aktualisiert BEIDE Ansichten (je nachdem, welche sichtbar ist).
  function tickRest() {
    if (!restActive) return;
    var rem = restRemaining(restEndsAt);
    var ending = rem <= 5 && rem > 0;
    // Listen-Timer (schwebend)
    els.restRemaining.textContent = formatClock(rem);
    els.restTimer.classList.toggle("ending", ending);
    // Fokus-Pause-Screen
    els.focusCountdown.textContent = formatClock(rem);
    els.focusOverlay.classList.toggle("rest-ending", ending && !els.focusOverlay.hidden);

    // Countdown-Tick in den letzten 5 Sekunden (5/4/3/2/1), je genau einmal.
    if (ending && rem !== lastTickSecond) {
      lastTickSecond = rem;
      soundTick();
    }

    if (rem <= 0 && !restBeeped) {
      restBeeped = true;
      soundRestEnd();
      els.restRemaining.textContent = "00:00";
      els.focusCountdown.textContent = "00:00";
      // Nach dem End-Ton automatisch weiter (#2). Kurzer Puffer, damit der Ton
      // ausklingt; danach Pause schließen und ggf. zum nächsten Satz springen.
      setTimeout(function () {
        if (restActive && restRemaining(restEndsAt) <= 0) stopRest(true);
      }, 1200);
    }
  }

  // Zeigt die zum aktuellen Modus passende Pausen-Ansicht.
  function renderRest() {
    if (!restActive) return;
    if (els.focusOverlay.hidden) {
      // Listen-Modus: schwebender Timer sichtbar, Fokus-Pause egal.
      els.restTimer.hidden = false;
    } else {
      // Fokus-Modus: Pause-Screen, schwebenden Timer ausblenden.
      els.restTimer.hidden = true;
      setFocusStage("rest");
      renderFocusRestNext();
    }
  }

  // Vorschau „Als Nächstes …“ auf dem Fokus-Pause-Screen.
  function renderFocusRestNext() {
    var list = flatSetList();
    var ref = restNextIndex >= 0 ? list[restNextIndex] : null;
    if (ref && state.active) {
      var en = state.active.entries[ref.entryIdx];
      var ex = exerciseById(en.exerciseId);
      els.focusRestNext.textContent = "Als Nächstes: " + (ex ? ex.name : "(gelöscht)") +
        " · Satz " + (ref.setIdx + 1) + " / " + en.sets.length;
    } else {
      els.focusRestNext.textContent = "Letzter Satz — danach fertig.";
    }
  }

  /* ================= 6. Übungen ================= */

  var editingExerciseId = null;

  function fillMuscleSelect(sel, selected) {
    sel.innerHTML = "";
    MUSCLES.forEach(function (m) {
      var o = document.createElement("option");
      o.value = m; o.textContent = m;
      sel.appendChild(o);
    });
    if (selected) sel.value = selected;
  }

  function fillMuscleFilter(sel, selected) {
    sel.innerHTML = "";
    var all = document.createElement("option");
    all.value = ""; all.textContent = "Alle Muskelgruppen";
    sel.appendChild(all);
    MUSCLES.forEach(function (m) {
      var o = document.createElement("option");
      o.value = m; o.textContent = m;
      sel.appendChild(o);
    });
    if (selected) sel.value = selected;
  }

  function fillEquipmentSelect(sel, selected, withAll) {
    sel.innerHTML = "";
    if (withAll) {
      var all = document.createElement("option");
      all.value = ""; all.textContent = "Alle Geräte";
      sel.appendChild(all);
    }
    EQUIPMENT.forEach(function (eq) {
      var o = document.createElement("option");
      o.value = eq; o.textContent = eq;
      sel.appendChild(o);
    });
    if (selected) sel.value = selected;
  }

  function fillExerciseSelect(sel) {
    var prev = sel.value;
    sel.innerHTML = "";
    if (!state.exercises.length) {
      var o = document.createElement("option");
      o.value = ""; o.textContent = "— keine Übungen —";
      sel.appendChild(o); sel.disabled = true; return;
    }
    sel.disabled = false;
    var ph = document.createElement("option");
    ph.value = ""; ph.textContent = "Übung wählen …";
    sel.appendChild(ph);
    var byMuscle = {};
    state.exercises.forEach(function (e) { (byMuscle[e.muscle] = byMuscle[e.muscle] || []).push(e); });
    MUSCLES.forEach(function (m) {
      if (!byMuscle[m]) return;
      var grp = document.createElement("optgroup"); grp.label = m;
      byMuscle[m].sort(function (a, b) { return a.name.localeCompare(b.name, "de"); })
        .forEach(function (e) {
          var o = document.createElement("option"); o.value = e.id;
          o.textContent = e.name + (e.equipment && e.equipment !== "Sonstige" ? " · " + e.equipment : "");
          grp.appendChild(o);
        });
      sel.appendChild(grp);
    });
    if (prev) sel.value = prev;
  }

  function renderExercises() {
    fillMuscleSelect(els.exerciseMuscle, editingExerciseId ? undefined : els.exerciseMuscle.value);
    if (els.exerciseEquipment && !els.exerciseEquipment.value) fillEquipmentSelect(els.exerciseEquipment, editingExerciseId ? undefined : null, false);
    if (els.exerciseEquipFilter && !els.exerciseEquipFilter.options.length) fillEquipmentSelect(els.exerciseEquipFilter, "", true);
    var list = els.exercisesList;
    list.innerHTML = "";
    var q = els.exerciseSearch.value.trim().toLowerCase();
    var equipFilter = els.exerciseEquipFilter ? els.exerciseEquipFilter.value : "";
    var muscleFilter = els.exerciseMuscleFilter ? els.exerciseMuscleFilter.value : "";
    var items = state.exercises.filter(function (e) {
      if (equipFilter && e.equipment !== equipFilter) return false;
      if (muscleFilter && e.muscle !== muscleFilter) return false;
      if (!q) return true;
      return (e.name + " " + e.muscle + " " + (e.equipment || "") + " " + e.note).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, "de"); });

    if (!items.length) {
      list.innerHTML = '<p class="muted">' + (q || equipFilter || muscleFilter ? "Keine Treffer." : "Noch keine Übungen.") + "</p>";
      return;
    }
    items.forEach(function (e) {
      var row = document.createElement("div");
      row.className = "ex-row" + (e.id === editingExerciseId ? " editing" : "");
      var subTxt = (e.subRegions && e.subRegions.length) ? " · " + e.subRegions.join(", ") : "";
      var meta = e.muscle + subTxt + (e.equipment && e.equipment !== "Sonstige" ? " · " + e.equipment : "") + (e.note ? " · " + e.note : "");
      row.innerHTML =
        '<div class="ex-info">' +
          '<div class="ex-name">' + escapeHtml(e.name) + '</div>' +
          '<div class="ex-meta">' + escapeHtml(meta) + '</div>' +
        '</div>' +
        '<div class="ex-actions">' +
          '<button class="icon-btn" data-act="edit" title="Bearbeiten">✎</button>' +
          '<button class="icon-btn" data-act="delete" title="Löschen">🗑</button>' +
        '</div>';
      row.querySelector('[data-act="edit"]').addEventListener("click", function () { startEditExercise(e); });
      row.querySelector('[data-act="delete"]').addEventListener("click", function () { deleteExercise(e); });
      list.appendChild(row);
    });
  }

  // Teilbereich-Auswahl (Checkbox-Chips) passend zur gewählten Muskelgruppe.
  function renderSubRegionChips(muscle, selected) {
    var wrap = els.exerciseSubregions;
    if (!wrap) return;
    wrap.innerHTML = "";
    var subs = subRegionsOf(muscle).filter(function (s) { return s !== muscle; }); // Bauch: kein eigener Chip
    if (!subs.length) {
      wrap.innerHTML = '<span class="muted">Für diese Muskelgruppe gibt es keine Teilbereiche.</span>';
      return;
    }
    var sel = {}; (selected || []).forEach(function (s) { sel[s] = true; });
    subs.forEach(function (s) {
      var id = "sr-" + s.replace(/\s+/g, "-");
      var label = document.createElement("label");
      label.className = "subregion-chip";
      label.innerHTML = '<input type="checkbox" value="' + escapeHtml(s) + '"' + (sel[s] ? " checked" : "") + '> ' + escapeHtml(s);
      wrap.appendChild(label);
    });
  }
  function readSubRegionChips() {
    var wrap = els.exerciseSubregions;
    if (!wrap) return [];
    return Array.prototype.slice.call(wrap.querySelectorAll('input[type="checkbox"]:checked'))
      .map(function (c) { return c.value; });
  }

  function saveExerciseForm(e) {
    e.preventDefault();
    var name = els.exerciseName.value.trim();
    if (!name) return;
    var muscle = els.exerciseMuscle.value;
    var equipment = els.exerciseEquipment.value || "Sonstige";
    var note = els.exerciseNote.value.trim();
    var subRegions = normalizeSubRegions(readSubRegionChips(), muscle);
    if (editingExerciseId) {
      var ex = exerciseById(editingExerciseId);
      if (ex) { ex.name = name.slice(0, 120); ex.muscle = muscle; ex.equipment = equipment; ex.note = note.slice(0, 300); ex.subRegions = subRegions; }
      cancelEditExercise();
      snackbar("Übung aktualisiert.");
    } else {
      state.exercises.push({ id: uid(), name: name.slice(0, 120), muscle: muscle, equipment: equipment, note: note.slice(0, 300), subRegions: subRegions });
      snackbar("Übung hinzugefügt.");
    }
    saveState();
    els.exerciseForm.reset();
    fillMuscleSelect(els.exerciseMuscle);
    fillEquipmentSelect(els.exerciseEquipment, null, false);
    renderSubRegionChips(els.exerciseMuscle.value, []);
    renderExercises();
  }

  function startEditExercise(e) {
    editingExerciseId = e.id;
    els.exerciseName.value = e.name;
    fillMuscleSelect(els.exerciseMuscle, e.muscle);
    fillEquipmentSelect(els.exerciseEquipment, e.equipment || "Sonstige", false);
    renderSubRegionChips(e.muscle, e.subRegions || []);
    els.exerciseNote.value = e.note || "";
    els.exerciseSubmitBtn.textContent = "Änderungen speichern";
    els.exerciseCancelBtn.hidden = false;
    els.exerciseName.focus();
    renderExercises();
  }
  function cancelEditExercise() {
    editingExerciseId = null;
    els.exerciseForm.reset();
    els.exerciseSubmitBtn.textContent = "Übung hinzufügen";
    els.exerciseCancelBtn.hidden = true;
    fillMuscleSelect(els.exerciseMuscle);
    fillEquipmentSelect(els.exerciseEquipment, null, false);
    renderSubRegionChips(els.exerciseMuscle.value, []);
    renderExercises();
  }

  // „Bibliothek auffüllen“ (#2): fehlende Standardübungen (nach Name, case-insensitiv)
  // ergänzen — idempotent, nichts wird überschrieben oder gelöscht.
  function fillLibrary() {
    var have = {};
    state.exercises.forEach(function (e) { have[e.name.trim().toLowerCase()] = true; });
    var added = 0;
    DEFAULT_LIBRARY.forEach(function (d) {
      var key = d[0].trim().toLowerCase();
      if (have[key]) return;
      state.exercises.push({ id: uid(), name: d[0], muscle: d[1], equipment: d[2], note: "" });
      have[key] = true;
      added++;
    });
    saveState();
    renderExercises();
    snackbar(added > 0 ? (added + (added === 1 ? " Übung ergänzt." : " Übungen ergänzt.")) : "Bibliothek ist bereits vollständig.");
  }

  function deleteExercise(e) {
    var used = state.workouts.some(function (w) { return w.entries.some(function (en) { return en.exerciseId === e.id; }); }) ||
      (state.active && state.active.entries.some(function (en) { return en.exerciseId === e.id; }));
    var msg = used
      ? "Diese Übung kommt in gespeicherten Trainings vor. Löschen entfernt sie aus der Bibliothek; vergangene Trainings behalten die Sätze, zeigen aber „(gelöschte Übung)“."
      : "Übung „" + e.name + "“ wird gelöscht.";
    modalConfirm({ title: "Übung löschen?", message: msg, okText: "Löschen", danger: true }).then(function (ok) {
      if (!ok) return;
      var idx = state.exercises.indexOf(e);
      state.exercises = state.exercises.filter(function (x) { return x.id !== e.id; });
      if (editingExerciseId === e.id) cancelEditExercise();
      saveState();
      renderExercises();
      snackbar("Übung gelöscht.", function () {
        if (idx < 0) idx = state.exercises.length;
        state.exercises.splice(idx, 0, e);
        saveState();
        renderExercises();
      });
    });
  }

  /* ================= 6b. Vorlagen (#3) ================= */

  function renderTemplates() {
    var list = els.templatesList;
    list.innerHTML = "";
    if (!state.templates.length) {
      list.innerHTML = '<p class="muted">Noch keine Vorlagen. Lege oben eine an (z. B. „Push Day“).</p>';
      return;
    }
    state.templates.forEach(function (tpl) {
      var card = document.createElement("div");
      card.className = "tpl-card";
      var itemsHtml = tpl.items.length ? tpl.items.map(function (it, i) {
        var isFirst = i === 0, isLast = i === tpl.items.length - 1;
        return '<div class="tpl-item">' +
          '<div class="tpl-item-reorder">' +
            '<button class="icon-btn mini" data-act="move-up" data-i="' + i + '" title="Nach oben"' + (isFirst ? " disabled" : "") + ' aria-label="Übung nach oben">▲</button>' +
            '<button class="icon-btn mini" data-act="move-down" data-i="' + i + '" title="Nach unten"' + (isLast ? " disabled" : "") + ' aria-label="Übung nach unten">▼</button>' +
          '</div>' +
          '<div class="tpl-item-info"><div class="tpl-item-name">' + escapeHtml(exerciseName(it.exerciseId)) + '</div>' +
          '<div class="tpl-item-target">' + templateItemLabel(it) + '</div></div>' +
          '<div class="tpl-item-actions">' +
            '<button class="icon-btn" data-act="edit-item" data-i="' + i + '" title="Ziele bearbeiten">✎</button>' +
            '<button class="icon-btn" data-act="del-item" data-i="' + i + '" title="Übung entfernen">✕</button>' +
          '</div></div>';
      }).join("") : '<p class="tpl-empty">Noch keine Übung in dieser Vorlage.</p>';

      card.innerHTML =
        '<div class="tpl-card-head">' +
          '<div class="tpl-card-name">' + escapeHtml(tpl.name) + '</div>' +
          '<div class="tpl-card-actions">' +
            '<button class="icon-btn" data-act="rename" title="Umbenennen">✎</button>' +
            '<button class="icon-btn" data-act="delete" title="Vorlage löschen">🗑</button>' +
          '</div>' +
        '</div>' +
        '<div class="tpl-items">' + itemsHtml + '</div>' +
        templateCoverageHtml(tpl) +
        '<div class="tpl-add-row">' +
          '<select class="tpl-add-select" aria-label="Übung zur Vorlage hinzufügen"></select>' +
          '<button class="secondary-btn tpl-add-btn">+ Übung</button>' +
        '</div>';

      var sel = card.querySelector(".tpl-add-select");
      fillExerciseSelect(sel);
      card.querySelector(".tpl-add-btn").addEventListener("click", function () {
        if (!sel.value) return;
        tpl.items.push({ exerciseId: sel.value, sets: 3, targetReps: 0, targetWeight: 0 });
        saveState(); renderTemplates(); renderWorkout();
      });
      card.querySelector('[data-act="rename"]').addEventListener("click", function () { renameTemplate(tpl); });
      card.querySelector('[data-act="delete"]').addEventListener("click", function () { deleteTemplate(tpl); });
      card.querySelectorAll('[data-act="edit-item"]').forEach(function (b) {
        b.addEventListener("click", function () { editTemplateItem(tpl, Number(b.getAttribute("data-i"))); });
      });
      card.querySelectorAll('[data-act="del-item"]').forEach(function (b) {
        b.addEventListener("click", function () {
          tpl.items.splice(Number(b.getAttribute("data-i")), 1);
          saveState(); renderTemplates(); renderWorkout();
        });
      });
      card.querySelectorAll('[data-act="move-up"]').forEach(function (b) {
        b.addEventListener("click", function () { moveTemplateItem(tpl, Number(b.getAttribute("data-i")), -1); });
      });
      card.querySelectorAll('[data-act="move-down"]').forEach(function (b) {
        b.addEventListener("click", function () { moveTemplateItem(tpl, Number(b.getAttribute("data-i")), 1); });
      });
      list.appendChild(card);
    });
  }

  function templateItemLabel(it) {
    var parts = [clampInt(it.sets, 1, 50, 3) + " Sätze"];
    if (it.targetReps > 0) parts.push("Ziel " + it.targetReps + " Wdh.");
    if (it.targetWeight > 0) parts.push(kgToDisplay(it.targetWeight) + " " + unitLabel());
    return parts.join(" · ");
  }

  // Körpergrafik je Vorlagen-Karte: zeigt, welche Muskelgruppen die Vorlage
  // abdeckt. Abgedeckte Teilbereiche leuchten (binär). „Ganzkörper“ in der
  // Vorlage färbt alle Flächen. Ohne Übung: Hinweis statt Grafik.
  function templateCoverageHtml(tpl) {
    if (!tpl.items.length) return "";
    var subs = templateSubRegions(tpl, state.exercises);
    var muscles = templateMuscles(tpl, state.exercises);
    var wholeBody = muscles.indexOf("Ganzkörper") !== -1;
    // Brust wird als eine Fläche („Obere Brust“) gezeichnet; sie leuchtet,
    // sobald obere ODER untere Brust abgedeckt ist (wie im Abschluss-Screen).
    function subActive(sub) {
      if (wholeBody) return true;
      if (!sub) return false;
      if (sub === "Obere Brust") return subs["Obere Brust"] || subs["Untere Brust"];
      return subs[sub];
    }
    function cls(m, sub) { return "bm-region" + (subActive(sub) ? " on" : ""); }
    function titleOf(m, sub) {
      var label = (sub === "Obere Brust") ? "Brust" : sub;
      return label + (subActive(sub) ? ": abgedeckt" : "");
    }
    // Textzeile: abgedeckte Muskelgruppen (Reihenfolge wie MUSCLES).
    var coverLabel = muscles.length
      ? '<div class="tpl-coverage-label">Abgedeckt: ' + escapeHtml(muscles.join(", ")) + '</div>'
      : "";
    return '<div class="tpl-coverage">' +
      '<div class="body-figs">' + bodyFrontSvg(cls, titleOf) + bodyBackSvg(cls, titleOf) + '</div>' +
      coverLabel +
      '</div>';
  }

  function addTemplate(name) {
    name = name.trim();
    if (!name) return;
    state.templates.push({ id: uid(), name: name.slice(0, 120), items: [] });
    saveState();
    renderTemplates();
    renderWorkout();
  }

  // Übung in einer Vorlage um eine Position verschieben (dir = -1 hoch / +1 runter).
  function moveTemplateItem(tpl, i, dir) {
    var j = i + dir;
    if (!tpl || !Array.isArray(tpl.items) || j < 0 || j >= tpl.items.length) return;
    var tmp = tpl.items[i]; tpl.items[i] = tpl.items[j]; tpl.items[j] = tmp;
    saveState(); renderTemplates(); renderWorkout();
  }

  /* ---- Plan-Generator-UI (Button + aufklappbares Panel im Vorlagen-Tab) ----
     Die reine Auswahl-Logik steckt in planFromOptions(); hier nur Formular,
     Live-Vorschau und das Anlegen der erzeugten Vorlagen. */

  // Aktuelle Equipment-Auswahl im Plan-Panel (Default: alles außer „Sonstige“).
  var planEquipSel = null;

  function wirePlanGenerator() {
    if (!els.planGenerateBtn) return;
    els.planGenerateBtn.addEventListener("click", function () {
      var opening = els.planPanel.hidden;
      els.planPanel.hidden = !opening;
      if (opening) { initPlanPanel(); els.planPanel.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    });
    els.planCancelBtn.addEventListener("click", function () { els.planPanel.hidden = true; });
    els.planDays.addEventListener("change", function () { fillPlanSplits(); updatePlanPreview(); });
    els.planSplit.addEventListener("change", updatePlanPreview);
    els.planFocus.addEventListener("change", updatePlanPreview);
    els.planPerday.addEventListener("change", updatePlanPreview);
    els.planCreateBtn.addEventListener("click", createPlanTemplates);
  }

  function initPlanPanel() {
    // Equipment-Chips (Default: alle gängigen aktiv, „Sonstige“ aus).
    if (!planEquipSel) {
      planEquipSel = {};
      EQUIPMENT.forEach(function (eq) { planEquipSel[eq] = (eq !== "Sonstige"); });
    }
    els.planEquipment.innerHTML = "";
    EQUIPMENT.forEach(function (eq) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "plan-equip-chip" + (planEquipSel[eq] ? " on" : "");
      chip.textContent = eq;
      chip.setAttribute("aria-pressed", planEquipSel[eq] ? "true" : "false");
      chip.addEventListener("click", function () {
        planEquipSel[eq] = !planEquipSel[eq];
        chip.classList.toggle("on", planEquipSel[eq]);
        chip.setAttribute("aria-pressed", planEquipSel[eq] ? "true" : "false");
        updatePlanPreview();
      });
      els.planEquipment.appendChild(chip);
    });
    // Tage 2–6.
    els.planDays.innerHTML = "";
    [2, 3, 4, 5, 6].forEach(function (d) {
      var o = document.createElement("option"); o.value = String(d); o.textContent = d + " Tage"; els.planDays.appendChild(o);
    });
    els.planDays.value = "3";
    // Übungen pro Tag 3–8.
    els.planPerday.innerHTML = "";
    [3, 4, 5, 6, 7, 8].forEach(function (n) {
      var o = document.createElement("option"); o.value = String(n); o.textContent = String(n); els.planPerday.appendChild(o);
    });
    els.planPerday.value = "5";
    fillPlanSplits();
    updatePlanPreview();
  }

  function fillPlanSplits() {
    var days = clampInt(els.planDays.value, 2, 6, 3);
    var splits = splitsForDays(days);
    els.planSplit.innerHTML = "";
    splits.forEach(function (s) {
      var o = document.createElement("option"); o.value = s.id; o.textContent = s.name; els.planSplit.appendChild(o);
    });
  }

  function currentPlanOptions() {
    return {
      days: clampInt(els.planDays.value, 2, 6, 3),
      splitId: els.planSplit.value,
      focus: els.planFocus.value,
      exercisesPerDay: clampInt(els.planPerday.value, 3, 8, 5),
      equipment: EQUIPMENT.filter(function (eq) { return planEquipSel && planEquipSel[eq]; }),
    };
  }

  function updatePlanPreview() {
    var plan = planFromOptions(currentPlanOptions(), state.exercises);
    var html = "";
    if (plan.warnings.length) {
      html += '<div class="plan-warn">⚠️ ' + plan.warnings.map(escapeHtml).join("<br>") + '</div>';
    }
    if (plan.coveredMuscles.length) {
      html += '<div class="plan-covered">Abgedeckt: ' + escapeHtml(plan.coveredMuscles.join(", ")) + '</div>';
    }
    html += '<div class="plan-days-grid">';
    plan.templates.forEach(function (t) {
      var lines = t.items.map(function (it) {
        return '<li>' + escapeHtml(exerciseName(it.exerciseId)) +
          ' <span class="muted">· ' + it.sets + "×" + (it.targetReps || "–") + '</span></li>';
      }).join("");
      html += '<div class="plan-day-card"><div class="plan-day-name">' + escapeHtml(t.name) + '</div>' +
        '<ul class="plan-day-list">' + (lines || '<li class="muted">— keine passende Übung —</li>') + '</ul></div>';
    });
    html += '</div>';
    els.planPreview.innerHTML = html;
    // Anlegen nur sinnvoll, wenn mindestens eine Übung dabei ist.
    var hasAny = plan.templates.some(function (t) { return t.items.length > 0; });
    els.planCreateBtn.disabled = !hasAny;
  }

  function createPlanTemplates() {
    var opts = currentPlanOptions();
    var plan = planFromOptions(opts, state.exercises);
    var added = plan.templates.filter(function (t) { return t.items.length > 0; });
    if (!added.length) { snackbar("Keine Übungen — bitte mehr Equipment wählen."); return; }
    var prefix = "Plan: ";
    added.forEach(function (t) {
      state.templates.push({
        id: uid(),
        name: (prefix + t.name).slice(0, 120),
        items: t.items.map(function (it) {
          return { exerciseId: it.exerciseId, sets: it.sets, targetReps: it.targetReps, targetWeight: it.targetWeight || 0 };
        }),
      });
    });
    saveState();
    els.planPanel.hidden = true;
    renderTemplates();
    renderWorkout();
    var msg = added.length + (added.length === 1 ? " Vorlage" : " Vorlagen") + " angelegt (" + plan.split.name + ").";
    if (plan.missingMuscles.length) msg += " Nicht abgedeckt: " + plan.missingMuscles.join(", ") + ".";
    snackbar(msg);
  }

  /* ================= Kalender (Planung + Streak) =================
     Monats-/Wochenansicht umschaltbar. Eine Vorlage pro Tag (state.schedule).
     Drag-and-Drop pointer-basiert (touch-tauglich): Vorlagen-Chip -> Tag =
     planen; geplanter Chip -> anderer Tag = umplanen; auf „Entfernen“-Zone
     fallen lassen = Planung löschen. Tippen auf geplanten Tag startet das
     Training. Nur apps/strength — study/shared bleiben unberührt. */

  var WEEKDAY_LABELS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  var MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember"];
  // Kalender-UI-Zustand (nicht persistiert): Ansicht + Ankerdatum.
  var calView = "month";          // "month" | "week"
  var calAnchor = null;           // Date (Monats-/Wochenanker)

  function calEnsureAnchor() { if (!calAnchor) calAnchor = new Date(); calAnchor.setHours(0, 0, 0, 0); }

  // Montag (0) .. Sonntag (6) für ein Date.
  function mondayIndex(d) { return (d.getDay() + 6) % 7; }

  // Erzeugt die sichtbaren Tage (als Date[]) je nach Ansicht.
  function calVisibleDays() {
    calEnsureAnchor();
    var days = [];
    if (calView === "week") {
      var start = new Date(calAnchor);
      start.setDate(start.getDate() - mondayIndex(start));
      for (var i = 0; i < 7; i++) { var d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    } else {
      // Monat: erste Woche ab Montag vor dem 1., bis die letzte Woche voll ist.
      var first = new Date(calAnchor.getFullYear(), calAnchor.getMonth(), 1);
      var gridStart = new Date(first); gridStart.setDate(1 - mondayIndex(first));
      var last = new Date(calAnchor.getFullYear(), calAnchor.getMonth() + 1, 0);
      var gridEnd = new Date(last); gridEnd.setDate(last.getDate() + (6 - mondayIndex(last)));
      var cur = new Date(gridStart);
      while (cur <= gridEnd) { days.push(new Date(cur)); cur.setDate(cur.getDate() + 1); }
    }
    return days;
  }

  function calPeriodLabel() {
    calEnsureAnchor();
    if (calView === "week") {
      var start = new Date(calAnchor); start.setDate(start.getDate() - mondayIndex(start));
      var end = new Date(start); end.setDate(start.getDate() + 6);
      var sameMonth = start.getMonth() === end.getMonth();
      var fmt = function (d, withMonth) { return d.getDate() + (withMonth ? ". " + MONTH_NAMES[d.getMonth()] : "."); };
      return fmt(start, !sameMonth) + "–" + fmt(end, true) + " " + end.getFullYear();
    }
    return MONTH_NAMES[calAnchor.getMonth()] + " " + calAnchor.getFullYear();
  }

  function renderStreakBanner() {
    if (!els.streakBanner) return;
    var s = computeStreak(state.workouts, todayIso());
    if (!s.count || !s.active) {
      els.streakBanner.className = "streak-banner cold";
      els.streakBanner.innerHTML = s.count
        ? '<span class="streak-flame">💤</span> Streak pausiert — trainiere wieder, um neu zu starten.'
        : '<span class="streak-flame">🔥</span> Noch kein Streak — leg heute los!';
      return;
    }
    els.streakBanner.className = "streak-banner hot";
    var n = s.count;
    els.streakBanner.innerHTML = '<span class="streak-flame">🔥</span> ' +
      '<strong>' + n + (n === 1 ? " Trainingstag" : " Trainingstage") + ' am Stück</strong>' +
      ' <span class="muted">· 1 Ruhetag ist ok, erst nach 2 Tagen Pause beginnt er neu.</span>';
  }

  function renderCalTemplateChips() {
    if (!els.calTemplateChips) return;
    els.calTemplateChips.innerHTML = "";
    if (!state.templates.length) {
      els.calTemplateChips.innerHTML = '<span class="muted">Noch keine Vorlagen — lege unter „Vorlagen“ eine an.</span>';
      return;
    }
    state.templates.forEach(function (tpl) {
      var chip = document.createElement("div");
      chip.className = "cal-tpl-chip";
      chip.textContent = tpl.name;
      chip.setAttribute("data-tpl", tpl.id);
      chip.setAttribute("role", "button");
      chip.setAttribute("tabindex", "0");
      chip.title = "Auf einen Tag ziehen, um zu planen";
      makeDraggableSource(chip, tpl.id);
      els.calTemplateChips.appendChild(chip);
    });
  }

  function renderCalendar() {
    if (!els.calendarGrid) return;
    renderStreakBanner();
    renderCalTemplateChips();
    if (els.calPeriod) els.calPeriod.textContent = calPeriodLabel();
    // Ansicht-Buttons spiegeln.
    document.querySelectorAll(".cal-view-btn").forEach(function (b) {
      var active = b.getAttribute("data-view") === calView;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });

    var grid = els.calendarGrid;
    grid.className = "calendar-grid view-" + calView;
    grid.innerHTML = "";

    // Wochentagskopf.
    WEEKDAY_LABELS.forEach(function (lbl) {
      var h = document.createElement("div");
      h.className = "cal-weekday"; h.textContent = lbl;
      grid.appendChild(h);
    });

    var today = todayIso();
    var anchorMonth = calAnchor.getMonth();
    calVisibleDays().forEach(function (d) {
      var iso = todayIsoOf(d);
      var cell = document.createElement("div");
      cell.className = "cal-cell";
      if (iso === today) cell.classList.add("today");
      if (calView === "month" && d.getMonth() !== anchorMonth) cell.classList.add("other-month");
      cell.setAttribute("data-date", iso);

      var info = dayEntries(iso, state);
      var doneHtml = info.done.length
        ? '<div class="cal-done" title="Training absolviert">✓ ' +
            escapeHtml(info.done[0].templateName || "Training") +
            (info.done.length > 1 ? " +" + (info.done.length - 1) : "") + '</div>'
        : "";
      var planHtml = info.plannedTemplateId
        ? '<div class="cal-plan" draggable="false" data-tpl="' + info.plannedTemplateId + '" data-date="' + iso + '" role="button" tabindex="0" title="Tippen: Training starten · Ziehen: umplanen">' +
            escapeHtml(info.plannedName || "Vorlage") + '</div>'
        : "";
      cell.innerHTML = '<div class="cal-daynum">' + d.getDate() + '</div>' + doneHtml + planHtml;

      makeDropTarget(cell, iso);
      var planEl = cell.querySelector(".cal-plan");
      if (planEl) wirePlannedChip(planEl, iso, info.plannedTemplateId);
      grid.appendChild(cell);
    });
  }

  // Einen Tag planen (eine Vorlage pro Tag -> überschreibt).
  function assignTemplateToDay(iso, tplId) {
    if (!isValidIso(iso) || !state.templates.some(function (t) { return t.id === tplId; })) return;
    state.schedule[iso] = tplId;
    saveState(); renderCalendar();
  }
  function unassignDay(iso) {
    if (state.schedule[iso]) { delete state.schedule[iso]; saveState(); renderCalendar(); }
  }

  // Geplanten Chip: Tippen startet das Training, Ziehen plant um.
  function wirePlannedChip(el, iso, tplId) {
    makeDraggableSource(el, tplId, iso); // Quelle MIT Herkunftstag (Umplanen)
    el.addEventListener("click", function (ev) {
      if (el.getAttribute("data-dragging") === "1") return; // war ein Drag
      ev.stopPropagation();
      startScheduledDay(iso);
    });
    el.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); startScheduledDay(iso); }
    });
  }

  function startScheduledDay(iso) {
    var tplId = state.schedule[iso];
    if (!tplId) return;
    var tpl = state.templates.find(function (t) { return t.id === tplId; });
    if (!tpl) return;
    if (!tpl.items.length) { snackbar("Diese Vorlage hat noch keine Übung."); return; }
    if (state.active) { snackbar("Es läuft bereits ein Training."); switchTab("workout"); return; }
    startWorkoutFromTemplate(tplId);
    switchTab("workout");
  }

  /* ---- Pointer-basiertes Drag & Drop (touch-tauglich) ----
     dragState hält die laufende Operation. Quelle setzt sie beim Pointerdown,
     ein schwebendes „Geist“-Element folgt dem Finger, Drop-Ziel unter dem
     Zeiger wird hervorgehoben; beim Loslassen wird geplant/umgeplant/entfernt. */
  var dragState = null;

  function makeDraggableSource(el, tplId, fromIso) {
    el.addEventListener("pointerdown", function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      ev.preventDefault();
      beginDrag(ev, el, tplId, fromIso || null);
    });
  }

  function beginDrag(ev, srcEl, tplId, fromIso) {
    var tpl = state.templates.find(function (t) { return t.id === tplId; });
    var label = tpl ? tpl.name : "Vorlage";
    dragState = { tplId: tplId, fromIso: fromIso, srcEl: srcEl, moved: false, overEl: null };
    srcEl.setAttribute("data-dragging", "1");

    var ghost = document.createElement("div");
    ghost.className = "cal-drag-ghost";
    ghost.textContent = label;
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
    positionGhost(ev);

    function onMove(e) {
      dragState.moved = true;
      positionGhost(e);
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var cell = el && el.closest ? el.closest(".cal-cell") : null;
      if (dragState.overEl && dragState.overEl !== cell) dragState.overEl.classList.remove("drop-hover");
      dragState.overEl = cell;
      if (cell) cell.classList.add("drop-hover");
    }
    function onUp(e) {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      finishDrag(e);
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  }

  function positionGhost(ev) {
    if (!dragState || !dragState.ghost) return;
    dragState.ghost.style.left = ev.clientX + "px";
    dragState.ghost.style.top = ev.clientY + "px";
  }

  function finishDrag(ev) {
    var ds = dragState; dragState = null;
    if (!ds) return;
    if (ds.ghost && ds.ghost.parentNode) ds.ghost.parentNode.removeChild(ds.ghost);
    if (ds.overEl) ds.overEl.classList.remove("drop-hover");
    if (ds.srcEl) setTimeout(function () { ds.srcEl.removeAttribute("data-dragging"); }, 0);
    if (!ds.moved) return; // war nur ein Klick/Tippen

    var el = document.elementFromPoint(ev.clientX, ev.clientY);
    var cell = el && el.closest ? el.closest(".cal-cell") : null;
    if (cell) {
      var toIso = cell.getAttribute("data-date");
      if (ds.fromIso && ds.fromIso !== toIso) unassignDay(ds.fromIso); // umplanen
      assignTemplateToDay(toIso, ds.tplId);
      return;
    }
    // Außerhalb aller Tage fallen gelassen: wenn Quelle ein geplanter Tag war
    // -> Planung entfernen.
    if (ds.fromIso) unassignDay(ds.fromIso);
  }

  function makeDropTarget(cell) {
    // Drop-Handling läuft über document-Pointerup (elementFromPoint); hier nur
    // ein Klick auf die leere Zelle = nichts (geplanter Chip hat eigenen Click).
  }

  function wireCalendarControls() {
    if (!els.calPrev) return;
    els.calPrev.addEventListener("click", function () { calShift(-1); });
    els.calNext.addEventListener("click", function () { calShift(1); });
    els.calToday.addEventListener("click", function () { calAnchor = new Date(); calAnchor.setHours(0, 0, 0, 0); renderCalendar(); });
    document.querySelectorAll(".cal-view-btn").forEach(function (b) {
      b.addEventListener("click", function () { calView = b.getAttribute("data-view") === "week" ? "week" : "month"; renderCalendar(); });
    });
  }

  function calShift(dir) {
    calEnsureAnchor();
    if (calView === "week") calAnchor.setDate(calAnchor.getDate() + dir * 7);
    else calAnchor.setMonth(calAnchor.getMonth() + dir);
    renderCalendar();
  }

  function renameTemplate(tpl) {
    modalConfirm({ title: "Vorlage umbenennen", prompt: true, value: tpl.name, okText: "Speichern" }).then(function (val) {
      if (val == null) return;
      val = val.trim(); if (!val) return;
      tpl.name = val.slice(0, 120);
      saveState(); renderTemplates(); renderWorkout();
    });
  }

  function deleteTemplate(tpl) {
    modalConfirm({ title: "Vorlage löschen?", message: "„" + tpl.name + "“ wird gelöscht. Gespeicherte Trainings bleiben erhalten.", okText: "Löschen", danger: true }).then(function (ok) {
      if (!ok) return;
      var idx = state.templates.indexOf(tpl);
      // Geplante Kalendertage dieser Vorlage merken (für Undo) und entfernen.
      var removedDays = [];
      Object.keys(state.schedule).forEach(function (iso) {
        if (state.schedule[iso] === tpl.id) { removedDays.push(iso); delete state.schedule[iso]; }
      });
      state.templates = state.templates.filter(function (t) { return t.id !== tpl.id; });
      saveState(); renderTemplates(); renderWorkout(); renderCalendar();
      snackbar("Vorlage gelöscht.", function () {
        if (idx < 0) idx = state.templates.length;
        state.templates.splice(idx, 0, tpl);
        removedDays.forEach(function (iso) { state.schedule[iso] = tpl.id; });
        saveState(); renderTemplates(); renderWorkout(); renderCalendar();
      });
    });
  }

  // Ziel-Editor (Sätze / Ziel-Wdh. / Ziel-Gewicht) per Modal mit drei Feldern.
  function editTemplateItem(tpl, i) {
    var it = tpl.items[i];
    if (!it) return;
    var ov = els.modalOverlay;
    $("modal-title").textContent = "Ziele: " + exerciseName(it.exerciseId);
    $("modal-message").textContent = "Ziel-Gewicht und Ziel-Wdh. sind optional (0 = kein Ziel) und werden beim Training vorausgefüllt.";
    $("modal-input").hidden = true;
    var actions = $("modal-actions");
    actions.innerHTML = "";

    var fields = document.createElement("div");
    fields.className = "target-fields";
    fields.innerHTML =
      '<label>Sätze<input type="number" id="ti-sets" min="1" max="50" step="1" value="' + clampInt(it.sets, 1, 50, 3) + '"></label>' +
      '<label>Ziel-Wdh.<input type="number" id="ti-reps" min="0" max="10000" step="1" value="' + (it.targetReps || 0) + '"></label>' +
      '<label>Ziel-Gewicht (' + unitLabel() + ')<input type="number" id="ti-weight" min="0" step="0.5" value="' + (it.targetWeight ? kgToDisplay(it.targetWeight) : 0) + '"></label>';
    $("modal-message").insertAdjacentElement("afterend", fields);

    function cleanup() { if (fields.parentNode) fields.parentNode.removeChild(fields); ov.hidden = true; }
    var cancel = document.createElement("button");
    cancel.className = "secondary-btn"; cancel.textContent = "Abbrechen";
    cancel.addEventListener("click", cleanup);
    var ok = document.createElement("button");
    ok.className = "primary-btn"; ok.textContent = "Speichern";
    ok.addEventListener("click", function () {
      it.sets = clampInt($("ti-sets").value, 1, 50, 3);
      it.targetReps = clampInt($("ti-reps").value, 0, 10000, 0);
      it.targetWeight = displayToKg($("ti-weight").value);
      cleanup();
      saveState(); renderTemplates(); renderWorkout();
    });
    actions.appendChild(cancel); actions.appendChild(ok);
    ov.hidden = false;
    $("ti-sets").focus();
  }

  // Trainings-Kacheln auf dem Idle-Screen.
  function renderIdleTemplates() {
    var wrap = els.idleTemplateList;
    wrap.innerHTML = "";
    var has = state.templates.length > 0;
    els.idleTemplatesEmpty.hidden = has;
    if (!has) return;
    state.templates.forEach(function (tpl) {
      var btn = document.createElement("button");
      btn.className = "tpl-tile";
      var exCount = tpl.items.length;
      btn.innerHTML =
        '<span class="tpl-name">' + escapeHtml(tpl.name) + '</span>' +
        '<span class="tpl-meta">' + exCount + (exCount === 1 ? " Übung" : " Übungen") + '</span>' +
        '<span class="tpl-start">▶ Starten</span>';
      btn.addEventListener("click", function () {
        if (!exCount) { snackbar("Diese Vorlage hat noch keine Übung."); return; }
        startWorkoutFromTemplate(tpl.id);
      });
      wrap.appendChild(btn);
    });
  }

  /* ================= 4b. Fokus-Modus (#4) =================
     Geführter Vollbild-Ablauf über die aktiven Sätze in fester Reihenfolge.
     Zustände: "set" (aktiver Satz) -> "rest" (Pause) -> nächster Satz -> ...
     -> "finish". Nutzt dieselben Daten/Timer wie der Listen-Modus. */

  var focusWakeLock = null;

  function flatSetList() {
    // Lineare Liste aller Sätze des aktiven Trainings: [{entryIdx, setIdx}]
    var out = [];
    if (!state.active) return out;
    state.active.entries.forEach(function (en, ei) {
      en.sets.forEach(function (st, si) { out.push({ entryIdx: ei, setIdx: si }); });
    });
    return out;
  }

  function firstUndoneIndex() {
    var list = flatSetList();
    for (var i = 0; i < list.length; i++) {
      var s = state.active.entries[list[i].entryIdx].sets[list[i].setIdx];
      if (!s.done) return i;
    }
    return list.length; // alle erledigt
  }

  function enterFocusMode() {
    if (!state.active) return;
    state.ui.focusMode = true;
    saveState();
    els.focusOverlay.hidden = false;
    document.body.style.overflow = "hidden";
    requestWakeLock();
    if (restActive) {
      // Läuft gerade eine Pause (z. B. in der Liste gestartet) → Pause-Screen
      // zeigen, Timer läuft unverändert weiter.
      els.restTimer.hidden = true;
      setFocusStage("rest");
      renderFocusRestNext();
      tickRest();
    } else {
      showFocusSet(firstUndoneIndex());
    }
    updateFocusFoot();
  }

  function exitFocusMode() {
    state.ui.focusMode = false;
    saveState();
    els.focusOverlay.hidden = true;
    els.focusOverlay.classList.remove("rest-ending");
    document.body.style.overflow = "";
    releaseWakeLock();
    renderWorkout();
    // Läuft eine Pause weiter? Dann den schwebenden Listen-Timer zeigen (der
    // gemeinsame Timer erlischt NICHT beim Moduswechsel).
    if (restActive) { els.restTimer.hidden = false; tickRest(); }
    else { els.restTimer.hidden = true; }
  }

  function setFocusStage(which) {
    els.focusSet.hidden = which !== "set";
    els.focusRest.hidden = which !== "rest";
    els.focusFinish.hidden = which !== "finish";
  }

  var focusIndex = 0;
  function showFocusSet(index) {
    var list = flatSetList();
    if (!list.length || index >= list.length) { showFocusFinish(); return; }
    focusIndex = index;
    var ref = list[index];
    var entry = state.active.entries[ref.entryIdx];
    var set = entry.sets[ref.setIdx];
    var ex = exerciseById(entry.exerciseId);

    setFocusStage("set");
    els.focusExerciseName.textContent = ex ? ex.name : "(gelöscht)";
    // Satz x von y INNERHALB der Übung (+ Satztyp, wenn kein normaler Arbeitssatz)
    var withinTotal = entry.sets.length;
    var typeLabel = set.type === "warmup" ? " · Aufwärmen" : set.type === "drop" ? " · Dropsatz" : "";
    els.focusSetline.textContent = "Satz " + (ref.setIdx + 1) + " / " + withinTotal +
      "  ·  Übung " + (ref.entryIdx + 1) + " / " + state.active.entries.length + typeLabel;
    // „Letztes Mal“ (#1) in den Zielbereich, wenn keine Vorbelegung vorhanden.
    var lastTime = lastSessionSummary(entry.exerciseId);

    // Zielanzeige, falls Werte vorbelegt sind; sonst „Letztes Mal“, falls vorhanden.
    if (set.weight > 0 || set.reps > 0) {
      els.focusTarget.hidden = false;
      els.focusTarget.textContent = "Ziel: " + (set.weight > 0 ? kgToDisplay(set.weight) + " " + unitLabel() : "– ") +
        " × " + (set.reps > 0 ? set.reps : "–");
    } else if (lastTime) {
      els.focusTarget.hidden = false;
      els.focusTarget.textContent = "Letztes Mal: " + lastTime;
    } else {
      els.focusTarget.hidden = true;
    }

    els.focusWeightUnit.textContent = unitLabel();
    els.focusWeight.value = set.weight > 0 ? kgToDisplay(set.weight) : "";
    els.focusReps.value = set.reps > 0 ? set.reps : "";
    els.focusProgress.textContent = countDone() + " / " + list.length + " Sätze";
    updateFocusFoot();
  }

  function countDone() {
    var n = 0;
    if (!state.active) return 0;
    state.active.entries.forEach(function (en) { en.sets.forEach(function (s) { if (s.done) n++; }); });
    return n;
  }

  function focusDoneSet() {
    var list = flatSetList();
    var ref = list[focusIndex];
    if (!ref) return;
    var set = state.active.entries[ref.entryIdx].sets[ref.setIdx];
    // Werte aus den großen Feldern übernehmen.
    set.weight = displayToKg(els.focusWeight.value);
    set.reps = clampInt(els.focusReps.value, 0, 10000, 0);
    set.done = true;
    saveState();

    var next = firstUndoneIndex();
    var allDone = next >= flatSetList().length;
    if (allDone) {
      // Letzter Satz: keine Pause mehr, direkt Abschluss.
      showFocusFinish();
      return;
    }
    // Satzpause über den gemeinsamen Timer starten; nach Ablauf automatisch
    // zum nächsten Satz (#2). renderRest() zeigt den Pause-Screen.
    var secs = state.settings.defaultRest > 0 ? state.settings.defaultRest : 60;
    startRest(secs, next);
  }

  function focusSkipSet() {
    // Satz überspringen (nicht als erledigt markieren): zum nächsten noch
    // nicht erledigten Satz springen; wenn keiner, Abschluss.
    var list = flatSetList();
    var start = focusIndex + 1;
    for (var i = start; i < list.length; i++) {
      var s = state.active.entries[list[i].entryIdx].sets[list[i].setIdx];
      if (!s.done) { showFocusSet(i); return; }
    }
    // kein weiterer offener Satz vorwärts → ersten offenen suchen
    var fi = firstUndoneIndex();
    if (fi < list.length) showFocusSet(fi); else showFocusFinish();
  }

  // „Weiter →“ auf dem Fokus-Pause-Screen: Pause sofort beenden und weiter (#2).
  function endFocusRest() { stopRest(true); }

  function showFocusFinish() {
    if (restTickTimer) { clearInterval(restTickTimer); restTickTimer = null; }
    restActive = false; restNextIndex = -1;
    setFocusStage("finish");
    els.focusOverlay.classList.remove("rest-ending");
    var done = countDone();
    els.focusFinishSub.textContent = done + (done === 1 ? " Satz" : " Sätze") + " · " +
      kgToDisplay(workoutVolume(state.active)) + " " + unitLabel() + " Volumen";
    renderFocusBody(); // #2: Körpergrafik der in diesem Training trainierten Muskeln
    updateFocusFoot();
    // #3: Melodie + Konfetti schon HIER (nach dem letzten Satz im Fokus-Modus),
    // nicht erst beim „Training beenden“-Klick. Nur wenn wirklich etwas erledigt ist.
    if (done > 0) celebrateFinish();
  }

  function updateFocusFoot() {
    if (!state.active) return;
    els.focusWorkoutTimer.textContent = formatClock((Date.now() - state.active.startedAt) / 1000);
    els.focusWorkoutVolume.textContent = kgToDisplay(workoutVolume(state.active)) + " " + unitLabel();
  }

  // Wake Lock: Bildschirm während des Trainings wach halten (wo unterstützt).
  function requestWakeLock() {
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request("screen").then(function (lock) {
          focusWakeLock = lock;
          lock.addEventListener("release", function () { focusWakeLock = null; });
        }).catch(function () {});
      }
    } catch (e) {}
  }
  function releaseWakeLock() {
    try { if (focusWakeLock) { focusWakeLock.release(); focusWakeLock = null; } } catch (e) {}
  }

  /* ================= 7. Verlauf ================= */

  function renderHistory() {
    var list = els.historyList;
    list.innerHTML = "";
    var workouts = state.workouts.slice().sort(function (a, b) { return b.startedAt - a.startedAt; });
    var totalVol = state.workouts.reduce(function (a, w) { return a + workoutVolume(w); }, 0);
    els.historySummary.textContent = state.workouts.length
      ? state.workouts.length + (state.workouts.length === 1 ? " Training" : " Trainings") +
        " · gesamt " + kgToDisplay(totalVol) + " " + unitLabel() + " Volumen"
      : "";

    if (!workouts.length) {
      list.innerHTML = '<p class="muted">Noch keine abgeschlossenen Trainings.</p>';
      return;
    }
    workouts.forEach(function (w) {
      var det = document.createElement("details");
      det.className = "hist-card";
      var dur = w.endedAt && w.startedAt ? formatClock((w.endedAt - w.startedAt) / 1000) : "–";
      var setCount = w.entries.reduce(function (a, en) { return a + en.sets.length; }, 0);
      var body = w.entries.map(function (en) {
        var sets = en.sets.map(function (s) {
          var tag = s.type === "warmup" ? " (W)" : s.type === "drop" ? " (D)" : "";
          var rpe = s.rpe ? " @" + s.rpe : "";
          return kgToDisplay(s.weight) + "×" + s.reps + tag + rpe;
        }).join(", ");
        return '<div class="hist-ex"><div class="hist-ex-name">' + escapeHtml(exerciseName(en.exerciseId)) +
          '</div><div class="hist-sets">' + escapeHtml(sets) + " " + unitLabel() + "</div></div>";
      }).join("");
      det.innerHTML =
        '<summary class="hist-summary">' +
          '<div><div class="hist-date">' + escapeHtml(formatDateLong(w.date)) + '</div>' +
          '<div class="hist-meta">' + w.entries.length + " Übungen · " + setCount + " Sätze · " +
            kgToDisplay(workoutVolume(w)) + " " + unitLabel() + " · " + dur + "</div></div>" +
          '<div class="hist-actions"><button class="icon-btn" data-act="del" title="Training löschen">🗑</button></div>' +
        '</summary>' +
        '<div class="hist-body">' + body + '</div>';
      det.querySelector('[data-act="del"]').addEventListener("click", function (ev) {
        ev.preventDefault(); ev.stopPropagation(); deleteWorkout(w);
      });
      list.appendChild(det);
    });
  }

  function deleteWorkout(w) {
    var idx = state.workouts.indexOf(w);
    state.workouts = state.workouts.filter(function (x) { return x.id !== w.id; });
    saveState();
    renderHistory();
    snackbar("Training gelöscht.", function () {
      if (idx < 0) idx = state.workouts.length;
      state.workouts.splice(idx, 0, w);
      saveState();
      renderHistory();
    });
  }

  /* ================= 8. Statistik ================= */

  function renderStats() {
    // Chips
    var totalWorkouts = state.workouts.length;
    var totalVol = state.workouts.reduce(function (a, w) { return a + workoutVolume(w); }, 0);
    var totalSets = state.workouts.reduce(function (a, w) {
      return a + w.entries.reduce(function (b, en) { return b + en.sets.length; }, 0);
    }, 0);
    els.statsChips.innerHTML =
      statChip(totalWorkouts, "Trainings") +
      statChip(kgToDisplay(totalVol) + " " + unitLabel(), "Volumen gesamt") +
      statChip(totalSets, "Sätze gesamt");

    // Jahres-Heatmap der Trainingstage
    renderTrainingHeatmap();

    // Volumen je Muskelgruppe (Zeitraum: Woche/Monat/Gesamt) + Körper-Heatmap
    renderMuscleChart();
    // Regenerations-Körpergrafik (#3, fester 3-Tage-Zyklus, zeitraumunabhängig)
    renderRegenMap();

    // Volumen-Chart (letzte 12 Trainings, chronologisch)
    var recent = state.workouts.slice().sort(function (a, b) { return a.startedAt - b.startedAt; }).slice(-12);
    renderBarChart(els.volumeChart, recent.map(function (w) {
      return { label: shortDate(w.date), raw: workoutVolume(w), display: kgToDisplay(workoutVolume(w)) };
    }), unitLabel());

    // PR-Auswahl
    fillStatsExerciseSelect();
    renderPrDetail();
  }

  var statsRange = "month"; // "week" | "month" | "all"

  function renderMuscleChart() {
    var since = statsRange === "week" ? isoDaysAgo(7)
      : statsRange === "month" ? isoDaysAgo(30) : "";
    var map = volumeByMuscle(state.workouts, state.exercises, since);
    var items = Object.keys(map)
      .map(function (m) { return { muscle: m, vol: map[m] }; })
      .filter(function (x) { return x.vol > 0; })
      .sort(function (a, b) { return b.vol - a.vol; });
    renderBarChart(els.muscleChart, items.map(function (x) {
      return { label: x.muscle, raw: x.vol, display: kgToDisplay(x.vol) };
    }), unitLabel());
    renderBodyMap(map); // #4: Körper-Heatmap mit demselben Zeitraum
  }

  // #4: Schematische Körper-Heatmap (Vorder- + Rückansicht). Regionen werden
  // nach Trainingsvolumen eingefärbt (0–4 Stufen). "Ganzkörper" verteilt sich
  // leicht auf mehrere Regionen; "Sonstige" bleibt neutral.
  function renderBodyMap(volMap) {
    var wrap = els.bodyMap;
    if (!wrap) return;
    volMap = volMap || {};
    // Effektives Volumen je Region inkl. anteiligem Ganzkörper.
    var whole = volMap["Ganzkörper"] || 0;
    var region = {
      Brust: (volMap["Brust"] || 0) + whole * 0.4,
      Rücken: (volMap["Rücken"] || 0) + whole * 0.4,
      Beine: (volMap["Beine"] || 0) + whole * 0.5,
      Schultern: (volMap["Schultern"] || 0) + whole * 0.3,
      Arme: (volMap["Arme"] || 0) + whole * 0.3,
      Bauch: (volMap["Bauch"] || 0) + whole * 0.3,
    };
    var max = 0;
    Object.keys(region).forEach(function (k) { if (region[k] > max) max = region[k]; });
    function lvl(m) {
      if (!region[m] || max <= 0) return 0;
      var r = region[m] / max;
      return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
    }
    function cls(m) { return "bm-region level-" + lvl(m); }
    function titleOf(m, sub) { return (sub || m) + ": " + kgToDisplay(Math.round(region[m] || 0)) + " " + unitLabel(); }

    // Zwei schematische Körper: Vorderansicht (Brust/Bauch/Schultern/Arme/Beine),
    // Rückansicht (Rücken/Schultern/Arme/Beine). Bewusst schematisch (keine
    // anatomischen Details / keine Fremd-Assets).
    wrap.innerHTML =
      '<div class="body-figs">' +
        bodyFrontSvg(cls, titleOf) +
        bodyBackSvg(cls, titleOf) +
      '</div>' +
      '<div class="body-legend">' +
        '<span class="muted">wenig</span>' +
        '<span class="bm-swatch level-1"></span><span class="bm-swatch level-2"></span>' +
        '<span class="bm-swatch level-3"></span><span class="bm-swatch level-4"></span>' +
        '<span class="muted">viel</span>' +
      '</div>';
  }

  // #2: Körpergrafik auf dem Abschluss-Screen — markiert die Muskelgruppen
  // DIESES Trainings (Variante a).
  function renderFocusBody() {
    var wrap = els.focusBody;
    if (!wrap || !state.active) return;
    // Feinere Teilbereiche DIESES Trainings (Schritt 2): nur trainierte Teile leuchten.
    var subs = workoutSubRegions(state.active, state.exercises);
    // Brust wird in der Grafik als eine Fläche ("Obere Brust") gezeichnet; sie
    // soll leuchten, sobald obere ODER untere Brust trainiert wurde.
    function subActive(sub) {
      if (!sub) return false;
      if (sub === "Obere Brust") return subs["Obere Brust"] || subs["Untere Brust"];
      return subs[sub];
    }
    function cls(m, sub) { return "bm-region" + (subActive(sub) ? " regen-fresh" : ""); }
    function titleOf(m, sub) {
      var label = (sub === "Obere Brust") ? "Brust" : sub;
      return label + (subActive(sub) ? ": trainiert" : "");
    }
    var names = Object.keys(subs);
    wrap.innerHTML =
      '<div class="body-figs">' + bodyFrontSvg(cls, titleOf) + bodyBackSvg(cls, titleOf) + '</div>' +
      (names.length ? '<div class="focus-body-label">Trainiert: ' + escapeHtml(names.join(", ")) + '</div>' : '');
  }

  // #3: Regenerations-Körpergrafik — Regionen nach „fresh/recovering" eingefärbt.
  function renderRegenMap() {
    var wrap = els.regenMap;
    if (!wrap) return;
    var rec = muscleRecency(state.workouts, state.exercises, todayIso());
    // Regeneration bleibt auf Muskelgruppen-Ebene (alle Teilbereiche der Gruppe gleich).
    function cls(m) {
      var r = rec[m];
      if (!r) return "bm-region";
      return "bm-region " + (r.level === "recovering" ? "regen-recovering" : "regen-fresh");
    }
    function titleOf(m, sub) {
      var r = rec[m];
      var label = sub || m;
      if (!r) return label + ": erholt / trainierbar";
      var d = r.daysSince;
      var when = d === 0 ? "heute trainiert" : d === 1 ? "gestern trainiert" : "vor " + d + " Tagen trainiert";
      return label + ": " + when + (r.level === "recovering" ? " · fast erholt" : " · in Erholung");
    }
    var active = Object.keys(rec).length;
    wrap.innerHTML =
      '<div class="body-figs">' + bodyFrontSvg(cls, titleOf) + bodyBackSvg(cls, titleOf) + '</div>' +
      (active
        ? '<div class="body-legend"><span class="bm-swatch regen-fresh"></span><span class="muted">in Erholung (Tag 1–2)</span>' +
          '<span class="bm-swatch regen-recovering"></span><span class="muted">fast erholt (Tag 3)</span></div>'
        : '<p class="muted">Noch keine kürzlich trainierte Muskelgruppe — leg los!</p>');
  }

  // Anatomische Körpergrafik auf Basis der MuscleMap-Vektordaten (BODYMAP aus
  // bodymap.js, Quelle Jsplice/MuscleMap, MIT — siehe BODYMAP_LICENSE.md).
  // Mapping der MuscleMap-Flächen-IDs (ohne _LEFT/_RIGHT) auf unser Modell
  //   { muscle: Muskelgruppe, sub: Teilbereich }.
  // Besonderheit Brust: MuscleMap hat nur EINE Brustfläche je Seite (CHEST),
  // keine Trennung obere/untere Brust. Wir zeichnen sie als Teilbereich
  // "Obere Brust"; die Render-Funktionen färben "Brust" ohnehin als Gruppe
  // (Volumen/Regeneration), und im Abschluss-Screen leuchtet die Brust, sobald
  // obere ODER untere Brust trainiert wurde (siehe bodySvg unten).
  // ADDUCTOR/ABDUCTOR werden ignoriert (kein Eintrag -> nicht gezeichnet).
  var BM_ID_MAP = {
    CHEST: { muscle: "Brust", sub: "Obere Brust" },
    LATISSIMUS: { muscle: "Rücken", sub: "Lat" },
    TRAPEZIUS: { muscle: "Rücken", sub: "Oberer Rücken" },
    RHOMBOID: { muscle: "Rücken", sub: "Oberer Rücken" },
    LOWER_BACK: { muscle: "Rücken", sub: "Unterer Rücken" },
    SHOULDER_FRONT: { muscle: "Schultern", sub: "Vordere Schulter" },
    SHOULDER_SIDE: { muscle: "Schultern", sub: "Seitliche Schulter" },
    SHOULDER_REAR: { muscle: "Schultern", sub: "Hintere Schulter" },
    BICEPS: { muscle: "Arme", sub: "Bizeps" },
    TRICEPS: { muscle: "Arme", sub: "Trizeps" },
    FOREARM: { muscle: "Arme", sub: "Unterarm" },
    CORE: { muscle: "Bauch", sub: "Bauch" },
    OBLIQUE: { muscle: "Bauch", sub: "Bauch" },
    GLUTEUS: { muscle: "Beine", sub: "Gesäß" },
    QUADRICEPS: { muscle: "Beine", sub: "Quadrizeps" },
    HAMSTRINGS: { muscle: "Beine", sub: "Hamstring" },
    CALVES: { muscle: "Beine", sub: "Waden" },
    // ADDUCTOR / ABDUCTOR: absichtlich nicht gemappt (ignoriert).
  };

  // MuscleMap-ID (z. B. "QUADRICEPS_LEFT") -> Basisname ohne Seitensuffix.
  function bmBaseId(id) { return id.replace(/_(LEFT|RIGHT)$/, ""); }

  // Baut eine Ansicht ("front"/"back") aus den BODYMAP-Daten.
  // cls(muscle, sub) + titleOf(muscle, sub) kommen von der jeweiligen Render-Fn.
  function bodySvg(view, label, cls, titleOf) {
    var bm = (typeof BODYMAP !== "undefined") && BODYMAP[view];
    if (!bm) return ""; // Daten fehlen -> leer (kein harter Fehler).
    var parts = '<svg class="body-svg" viewBox="' + bm.viewBox +
      '" role="img" aria-label="Körper ' + label + '">' +
      '<text x="512" y="52" text-anchor="middle" class="bm-label">' + label + '</text>';
    // Neutrale Silhouette (Grundform) hinter den Muskeln.
    bm.outline.forEach(function (d) {
      parts += '<path class="bm-base" d="' + d + '"/>';
    });
    // Muskelflächen einzeln einfärbbar.
    bm.muscles.forEach(function (mu) {
      var map = BM_ID_MAP[bmBaseId(mu.id)];
      if (!map) return; // ignorierte Gruppe (z. B. Adduktoren).
      parts += '<path class="' + cls(map.muscle, map.sub) + '" d="' + mu.d + '">' +
        '<title>' + titleOf(map.muscle, map.sub) + '</title></path>';
    });
    return parts + '</svg>';
  }

  function bodyFrontSvg(cls, titleOf) { return bodySvg("front", "Vorne", cls, titleOf); }
  function bodyBackSvg(cls, titleOf) { return bodySvg("back", "Hinten", cls, titleOf); }

  // Jahres-Heatmap: letzte 52 Wochen, Zelle = Trainingsvolumen des Tages.
  function renderTrainingHeatmap() {
    var wrap = els.trainingHeatmap;
    wrap.innerHTML = "";
    // Volumen je Tag aufsummieren.
    var byDay = {};
    var maxVol = 0;
    state.workouts.forEach(function (w) {
      if (typeof w.date !== "string") return;
      var v = workoutVolume(w);
      byDay[w.date] = (byDay[w.date] || 0) + v;
      if (byDay[w.date] > maxVol) maxVol = byDay[w.date];
    });
    // Raster: 53 Wochen × 7 Tage, endend heute. Montag oben.
    var today = new Date(); today.setHours(0, 0, 0, 0);
    // Zurück bis zum Montag vor ~52 Wochen.
    var daysBack = 52 * 7 + ((today.getDay() + 6) % 7);
    var start = new Date(today); start.setDate(start.getDate() - daysBack);
    var grid = document.createElement("div");
    grid.className = "heatmap-grid";
    var d = new Date(start);
    while (d <= today) {
      var iso = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      var vol = byDay[iso] || 0;
      var level = 0;
      if (vol > 0 && maxVol > 0) {
        var r = vol / maxVol;
        level = r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
      }
      var cell = document.createElement("div");
      cell.className = "heatmap-cell level-" + level;
      cell.title = iso + (vol > 0 ? " · " + kgToDisplay(vol) + " " + unitLabel() : " · kein Training");
      grid.appendChild(cell);
      d.setDate(d.getDate() + 1);
    }
    wrap.appendChild(grid);
  }

  function statChip(num, label) {
    return '<div class="stat-chip"><div class="num">' + escapeHtml(String(num)) + '</div><div class="lbl">' + escapeHtml(label) + '</div></div>';
  }
  function shortDate(iso) {
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
  }

  function fillStatsExerciseSelect() {
    var sel = els.prExercise;
    var prev = sel.value || state.ui.lastStatsExerciseId;
    sel.innerHTML = "";
    // Nur Übungen anbieten, die in Trainings vorkommen.
    var usedIds = {};
    state.workouts.forEach(function (w) { w.entries.forEach(function (en) { usedIds[en.exerciseId] = true; }); });
    var opts = state.exercises.filter(function (e) { return usedIds[e.id]; });
    if (!opts.length) {
      var o = document.createElement("option"); o.value = ""; o.textContent = "— noch keine Daten —";
      sel.appendChild(o); sel.disabled = true; return;
    }
    sel.disabled = false;
    opts.sort(function (a, b) { return a.name.localeCompare(b.name, "de"); }).forEach(function (e) {
      var o = document.createElement("option"); o.value = e.id; o.textContent = e.name; sel.appendChild(o);
    });
    if (prev && opts.some(function (e) { return e.id === prev; })) sel.value = prev;
  }

  function renderPrDetail() {
    var id = els.prExercise.value;
    if (!id) { els.prDetail.innerHTML = ""; els.est1rmChart.innerHTML = '<p class="chart-empty">Noch keine Daten.</p>'; return; }
    state.ui.lastStatsExerciseId = id;
    var pr = exercisePRs(state.workouts, id);
    els.prDetail.innerHTML =
      statChip(kgToDisplay(pr.maxWeight) + " " + unitLabel(), "Bestes Gewicht") +
      statChip(kgToDisplay(pr.best1RM) + " " + unitLabel(), "Bestes 1RM (gesch.)") +
      statChip(kgToDisplay(pr.maxVolumeSession) + " " + unitLabel(), "Bestes Volumen (1×)");
    var series = est1RMSeries(state.workouts, id).slice(-12);
    renderBarChart(els.est1rmChart, series.map(function (p) {
      return { label: shortDate(p.date), raw: p.value, display: kgToDisplay(p.value) };
    }), unitLabel());
  }

  // Inline-SVG-freies Balkendiagramm (reine divs). items: {label, raw, display}
  function renderBarChart(container, items, unit) {
    container.innerHTML = "";
    if (!items.length) { container.innerHTML = '<p class="chart-empty">Noch keine Daten.</p>'; return; }
    var max = items.reduce(function (a, it) { return Math.max(a, it.raw); }, 0) || 1;
    items.forEach(function (it) {
      var col = document.createElement("div");
      col.className = "bar-col";
      var h = Math.max(2, Math.round((it.raw / max) * 130));
      col.innerHTML =
        '<div class="bar-val">' + escapeHtml(String(it.display)) + '</div>' +
        '<div class="bar" style="height:' + h + 'px"></div>' +
        '<div class="bar-lbl">' + escapeHtml(it.label) + '</div>';
      col.title = it.display + " " + unit + " (" + it.label + ")";
      container.appendChild(col);
    });
  }

  /* ================= 9. Einstellungen & Daten ================= */

  function fillSettings() {
    els.unitSelect.value = state.settings.unit;
    els.defaultRest.value = state.settings.defaultRest;
    els.barWeight.value = kgToDisplay(state.settings.barWeight);
    els.soundOn.checked = state.settings.sound;
  }
  function saveTrainingSettings(e) {
    e.preventDefault();
    // Einheit zuerst lesen, dann Stangengewicht in der passenden Einheit interpretieren.
    state.settings.unit = els.unitSelect.value === "lb" ? "lb" : "kg";
    state.settings.defaultRest = clampInt(els.defaultRest.value, 0, 900, 90);
    var barKg = displayToKg(els.barWeight.value);
    if (barKg > 0 && barKg <= 100) state.settings.barWeight = barKg;
    state.settings.sound = els.soundOn.checked;
    saveState();
    fillSettings();
    els.trainingSettingsStatus.textContent = "Gespeichert.";
    // Einheit beeinflusst Anzeige überall.
    renderWorkout();
    renderTemplates();
  }

  function exportJson() {
    var data = JSON.stringify(state, null, 2);
    var blob = new Blob([data], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "krafttraining-" + todayIso() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    els.dataStatus.textContent = "Exportiert.";
  }
  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        modalConfirm({
          title: "Import ersetzt deine Daten",
          message: "Übungen, Trainings und Einstellungen werden durch die Datei ersetzt. Fortfahren?",
          okText: "Importieren", danger: true,
        }).then(function (ok) {
          if (!ok) return;
          state = migrate(parsed);
          saveState();
          refreshAll();
          els.dataStatus.textContent = "Import erfolgreich: " +
            state.exercises.length + " Übungen, " + state.workouts.length + " Trainings.";
        });
      } catch (e) { els.dataStatus.textContent = "Import fehlgeschlagen: keine gültige JSON-Datei."; }
    };
    reader.readAsText(file);
  }
  function resetAll() {
    modalConfirm({
      title: "Wirklich alles löschen?",
      message: "Alle Übungen, Trainings und Einstellungen dieser App werden dauerhaft gelöscht.",
      okText: "Alles löschen", danger: true,
    }).then(function (ok) {
      if (!ok) return;
      state = defaultState();
      state.exercises = seedExercises();
      saveState();
      refreshAll();
      snackbar("Alles zurückgesetzt.");
    });
  }

  function refreshAll() {
    fillSettings();
    renderWorkout();
    renderTemplates();
    renderCalendar();
    renderExercises();
    renderHistory();
    renderStats();
  }

  /* ================= 9b. Geräte-Sync über Supabase (#8) =================
     Eigene Tabelle strength_state (getrennt vom Studien-Tracker). Ein Dokument
     pro Nutzer, JSON = kompletter Zustand. Konfliktstrategie „zuletzt
     gespeichert gewinnt“ mit Substanz-Schutz (ein frisch gebootetes Gerät mit
     nur Seed-Übungen überschreibt nie einen vollen Server-Stand). 1:1 am
     Muster des Studien-Trackers. */
  var SYNC_TABLE = "strength_state";
  var SYNC_BACKUP_KEY = "strength-sync-backup";
  var sb = null, syncUser = null, syncUploadTimer = null;
  var syncApplying = false, initialPullDone = false, syncInFlight = false;
  var lastSyncedRemoteTs = 0;

  function syncConfigured() {
    var c = window.SUPABASE_CONFIG;
    return !!(c && c.url && c.anonKey &&
      c.url.indexOf("DEINE_") !== 0 && c.anonKey.indexOf("DEIN_") !== 0 &&
      window.supabase && typeof window.supabase.createClient === "function");
  }

  function setSyncStatus(msg) { if (els.syncStatus) els.syncStatus.textContent = msg || ""; }

  function renderConnBadge() {
    var el = els.connBadge;
    if (!el) return;
    var online = navigator.onLine !== false;
    el.className = "conn-badge " + (online ? "online" : "offline");
    el.textContent = online ? (syncUser ? "● Online · Sync aktiv" : "● Online")
      : "● Offline · Änderungen werden lokal gespeichert";
  }

  function renderSyncUI() {
    var out = els.syncLoggedOut, inn = els.syncLoggedIn;
    if (!out || !inn) return;
    if (!syncConfigured()) {
      out.hidden = true; inn.hidden = true;
      setSyncStatus("Sync nicht eingerichtet. Trage deine Supabase-Daten in apps/shared/supabase-config.js ein (Anleitung im README) und führe supabase-setup-strength.sql aus.");
      return;
    }
    if (syncUser) {
      out.hidden = true; inn.hidden = false;
      if (els.syncUserEmail) els.syncUserEmail.textContent = syncUser.email || "";
    } else { out.hidden = false; inn.hidden = true; }
    renderConnBadge();
  }

  // Hat ein Zustand echten Nutzerinhalt? Workouts oder Vorlagen zählen; die
  // vorbefüllten Standard-Übungen allein gelten NICHT als Daten (sonst würde ein
  // frisches Gerät den vollen Server-Stand überschreiben).
  function stateHasData(s) {
    if (!s || typeof s !== "object") return false;
    var ws = Array.isArray(s.workouts) ? s.workouts.length : 0;
    var ts = Array.isArray(s.templates) ? s.templates.length : 0;
    return (ws + ts) > 0;
  }

  // Reine Entscheidungslogik des Abgleichs (ohne Netz/DOM) — isoliert testbar.
  function syncDecision(localTs, remoteTs, lastSeenTs, hasRemote, localHasData, remoteHasData) {
    if (!hasRemote || !remoteHasData) return "upload";
    if (!localHasData) return "apply";
    if (!(remoteTs > localTs)) return "upload";
    var localChangedSinceSync = localTs > lastSeenTs && lastSeenTs > 0;
    var firstSyncWithData = lastSeenTs === 0;
    return (localChangedSinceSync || firstSyncWithData) ? "conflict" : "apply";
  }

  function scheduleSyncUpload() {
    if (!sb || !syncUser || syncApplying || !initialPullDone) return;
    clearTimeout(syncUploadTimer);
    syncUploadTimer = setTimeout(uploadState, 1200);
  }

  function uploadState() {
    if (!sb || !syncUser) return Promise.resolve();
    setSyncStatus("Synchronisiere …");
    return sb.from(SYNC_TABLE).upsert({
      user_id: syncUser.id, data: state, updated_at: new Date().toISOString(),
    }).then(function (r) {
      if (r.error) throw r.error;
      setSyncStatus("Zuletzt synchronisiert: " + new Date().toLocaleTimeString("de-DE"));
    }).catch(function (e) { setSyncStatus("Sync-Fehler: " + (e.message || e)); });
  }

  function applyRemote(doc) {
    if (!doc || typeof doc !== "object") return;
    syncApplying = true;
    try {
      state = migrate(doc);
      saveStateLocalOnly();
      refreshAll();
    } finally { syncApplying = false; }
  }

  function backupBeforeOverwrite() {
    try { localStorage.setItem(SYNC_BACKUP_KEY, JSON.stringify({ at: Date.now(), data: state })); } catch (e) {}
  }

  function pullAndMerge() {
    if (!sb || !syncUser || syncInFlight) return Promise.resolve();
    syncInFlight = true;
    setSyncStatus("Lade Daten …");
    return sb.from(SYNC_TABLE).select("data, updated_at").eq("user_id", syncUser.id).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        var data = res.data;
        var localTs = state.updatedAt || 0;
        var hasRemote = !!(data && data.data);
        var remote = hasRemote ? data.data : null;
        var remoteTs = hasRemote ? (remote.updatedAt || new Date(data.updated_at).getTime() || 0) : 0;
        var decision = syncDecision(localTs, remoteTs, lastSyncedRemoteTs, hasRemote,
          stateHasData(state), stateHasData(remote));

        if (decision === "conflict") {
          backupBeforeOverwrite();
          var countOf = function (s) {
            var w = (s && Array.isArray(s.workouts)) ? s.workouts.length : 0;
            var t = (s && Array.isArray(s.templates)) ? s.templates.length : 0;
            return w + " Trainings, " + t + " Vorlagen";
          };
          return modalConfirm({
            title: "Sync-Konflikt",
            message: "Lokaler Stand und Server-Stand unterscheiden sich.\n\n" +
              "• Server: " + countOf(remote) + "\n• Dieses Gerät: " + countOf(state) + "\n\n" +
              "„Server übernehmen“ lädt den Server-Stand (lokaler Stand bleibt als Sicherung).\n" +
              "„Lokalen behalten“ lädt dein Gerät hoch.",
            okText: "Server übernehmen", cancelText: "Lokalen behalten",
          }).then(function (ok) {
            if (ok) { applyRemote(remote); lastSyncedRemoteTs = remoteTs; setSyncStatus("Server-Stand übernommen · lokale Sicherung erstellt."); }
            else { return uploadState().then(function () { lastSyncedRemoteTs = state.updatedAt || Date.now(); setSyncStatus("Lokalen Stand behalten und hochgeladen."); }); }
          });
        } else if (decision === "apply") {
          backupBeforeOverwrite();
          applyRemote(remote);
          lastSyncedRemoteTs = remoteTs;
          setSyncStatus("Aktualisiert vom Server (neuere Daten übernommen).");
        } else {
          return uploadState().then(function () { lastSyncedRemoteTs = state.updatedAt || Date.now(); });
        }
      })
      .then(function () { initialPullDone = true; })
      .catch(function (e) { setSyncStatus("Sync-Fehler: " + (e.message || e)); })
      .then(function () { syncInFlight = false; });
  }

  function restoreSyncBackup() {
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem(SYNC_BACKUP_KEY) || "null"); } catch (e) {}
    if (!snap || !snap.data) { setSyncStatus("Keine Sicherung vorhanden."); return; }
    modalConfirm({
      title: "Sicherung wiederherstellen",
      message: "Lokale Sicherung vom " + new Date(snap.at).toLocaleString("de-DE") + " wiederherstellen? Der aktuelle Stand wird ersetzt.",
      okText: "Wiederherstellen", danger: true,
    }).then(function (ok) {
      if (!ok) return;
      applyRemote(snap.data);
      saveState();
      setSyncStatus("Lokale Sicherung wiederhergestellt.");
    });
  }

  function initSync() {
    renderSyncUI();
    if (!syncConfigured()) return;
    try { sb = window.supabase.createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.anonKey); }
    catch (e) { setSyncStatus("Sync-Client konnte nicht gestartet werden: " + (e.message || e)); return; }

    sb.auth.getSession().then(function (res) {
      syncUser = res && res.data && res.data.session ? res.data.session.user : null;
      renderSyncUI();
      if (syncUser) pullAndMerge();
    }).catch(function () {});

    sb.auth.onAuthStateChange(function (_event, session) {
      var was = syncUser;
      syncUser = session ? session.user : null;
      renderSyncUI();
      if (syncUser && !was) { initialPullDone = false; lastSyncedRemoteTs = 0; pullAndMerge(); }
      if (!syncUser) { initialPullDone = false; }
    });

    window.addEventListener("online", function () { renderConnBadge(); if (syncUser) pullAndMerge(); });
    window.addEventListener("offline", renderConnBadge);
    // Beim Zurückkehren in den Tab abgleichen (anderes Gerät könnte geändert haben).
    document.addEventListener("visibilitychange", function () { if (!document.hidden && syncUser) pullAndMerge(); });
  }

  // Sync-UI-Events (Login/Logout/Magic-Link/Jetzt synchronisieren/Wiederherstellen).
  function wireSyncEvents() {
    if (els.syncPwForm) els.syncPwForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!sb) return;
      var email = els.syncEmail.value.trim(), password = els.syncPassword.value;
      if (!email || !password) return;
      setSyncStatus("Anmeldung läuft …");
      sb.auth.signInWithPassword({ email: email, password: password }).then(function (r) {
        if (r.error) throw r.error;
      }).catch(function (err) {
        var msg = (err && (err.message || err.error_description)) || String(err);
        if (/invalid login|invalid_credentials|credentials/i.test(msg)) setSyncStatus("E-Mail oder Passwort falsch. Noch kein Konto? Auf „Registrieren“ tippen.");
        else setSyncStatus("Anmeldung fehlgeschlagen: " + msg);
      });
    });
    if (els.syncRegisterBtn) els.syncRegisterBtn.addEventListener("click", function () {
      if (!sb) return;
      var email = els.syncEmail.value.trim(), password = els.syncPassword.value;
      if (!email || password.length < 6) { setSyncStatus("Bitte E-Mail und ein Passwort (min. 6 Zeichen) eingeben."); return; }
      setSyncStatus("Konto wird erstellt …");
      sb.auth.signUp({ email: email, password: password }).then(function (r) {
        if (r.error) throw r.error;
        if (r.data && r.data.session) setSyncStatus("Konto erstellt und angemeldet.");
        else setSyncStatus("Konto erstellt. Falls eine Bestätigungsmail kommt: einmal bestätigen, danach anmelden.");
      }).catch(function (err) {
        var msg = (err && (err.message || err.error_description)) || String(err);
        if (/already registered|already exists|user_already/i.test(msg)) setSyncStatus("Für diese E-Mail gibt es schon ein Konto — bitte „Anmelden“.");
        else setSyncStatus("Registrierung fehlgeschlagen: " + msg);
      });
    });
    if (els.syncMagicForm) els.syncMagicForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!sb) return;
      var email = els.syncMagicEmail.value.trim();
      if (!email) return;
      setSyncStatus("Anmeldelink wird gesendet …");
      sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: window.location.href } }).then(function (r) {
        if (r.error) throw r.error;
        setSyncStatus("Anmeldelink gesendet. Öffne ihn auf diesem Gerät.");
      }).catch(function (err) { setSyncStatus("Konnte Link nicht senden: " + ((err && err.message) || err)); });
    });
    if (els.syncNowBtn) els.syncNowBtn.addEventListener("click", function () { pullAndMerge(); });
    if (els.syncRestoreBtn) els.syncRestoreBtn.addEventListener("click", restoreSyncBackup);
    if (els.syncLogoutBtn) els.syncLogoutBtn.addEventListener("click", function () {
      if (sb) sb.auth.signOut().then(function () { setSyncStatus("Abgemeldet. Die App läuft weiterhin lokal."); });
    });
  }

  /* ================= 10. Event-Verdrahtung & Start ================= */

  function cacheEls() {
    [
      "snackbar", "modalOverlay:modal-overlay",
      "workoutIdle:workout-idle", "workoutActive:workout-active", "lastWorkoutNote:last-workout-note",
      "startWorkoutBtn:start-workout-btn", "finishWorkoutBtn:finish-workout-btn", "cancelWorkoutBtn:cancel-workout-btn",
      "focusToggleBtn:focus-toggle-btn",
      "workoutTitle:workout-title", "workoutTimer:workout-timer", "workoutVolume:workout-volume",
      "workoutExercises:workout-exercises", "addExerciseSelect:add-exercise-select", "addExerciseBtn:add-exercise-btn",
      "restTimer:rest-timer", "restRemaining:rest-remaining", "restMinus:rest-minus", "restPlus:rest-plus", "restSkip:rest-skip",
      "idleTemplateList:idle-template-list", "idleTemplatesEmpty:idle-templates-empty",
      "templateForm:template-form", "templateName:template-name", "templatesList:templates-list",
      "planGenerateBtn:plan-generate-btn", "planPanel:plan-panel", "planEquipment:plan-equipment",
      "planDays:plan-days", "planSplit:plan-split", "planFocus:plan-focus", "planPerday:plan-perday",
      "planPreview:plan-preview", "planCreateBtn:plan-create-btn", "planCancelBtn:plan-cancel-btn",
      "calendarGrid:calendar-grid", "calPeriod:cal-period", "calPrev:cal-prev", "calNext:cal-next",
      "calToday:cal-today", "calTemplateChips:cal-template-chips", "streakBanner:streak-banner",
      "focusOverlay:focus-overlay", "focusExitBtn:focus-exit-btn", "focusProgress:focus-progress",
      "focusSet:focus-set", "focusRest:focus-rest", "focusFinish:focus-finish",
      "focusExerciseName:focus-exercise-name", "focusSetline:focus-setline", "focusTarget:focus-target",
      "focusWeight:focus-weight", "focusWeightUnit:focus-weight-unit", "focusReps:focus-reps",
      "focusDoneBtn:focus-done-btn", "focusSkipSetBtn:focus-skip-set-btn",
      "focusCountdown:focus-countdown", "focusRestNext:focus-rest-next",
      "focusRestMinus:focus-rest-minus", "focusRestPlus:focus-rest-plus", "focusRestSkip:focus-rest-skip",
      "focusFinishSub:focus-finish-sub", "focusBody:focus-body", "focusFinishBtn:focus-finish-btn", "focusAddMore:focus-add-more",
      "focusWorkoutTimer:focus-workout-timer", "focusWorkoutVolume:focus-workout-volume",
      "exerciseForm:exercise-form", "exerciseName:exercise-name", "exerciseMuscle:exercise-muscle", "exerciseEquipment:exercise-equipment",
      "exerciseSubregions:exercise-subregions",
      "exerciseMuscleFilter:exercise-muscle-filter", "exerciseEquipFilter:exercise-equip-filter", "fillLibraryBtn:fill-library-btn",
      "exerciseNote:exercise-note", "exerciseSubmitBtn:exercise-submit-btn", "exerciseCancelBtn:exercise-cancel-btn",
      "exerciseSearch:exercise-search", "exercisesList:exercises-list",
      "historySummary:history-summary", "historyList:history-list",
      "statsChips:stats-chips", "volumeChart:volume-chart", "prExercise:pr-exercise", "prDetail:pr-detail", "est1rmChart:est1rm-chart",
      "trainingHeatmap:training-heatmap", "muscleChart:muscle-chart", "bodyMap:body-map", "regenMap:regen-map",
      "trainingSettingsForm:training-settings-form", "unitSelect:unit-select", "defaultRest:default-rest", "barWeight:bar-weight", "soundOn:sound-on",
      "trainingSettingsStatus:training-settings-status",
      "exportBtn:export-btn", "importFile:import-file", "dataStatus:data-status", "resetBtn:reset-btn",
      // Sync (#8)
      "syncLoggedOut:sync-logged-out", "syncLoggedIn:sync-logged-in", "syncUserEmail:sync-user-email",
      "syncStatus:sync-status", "connBadge:conn-badge",
      "syncPwForm:sync-pw-form", "syncEmail:sync-email", "syncPassword:sync-password", "syncRegisterBtn:sync-register-btn",
      "syncMagicForm:sync-login-form", "syncMagicEmail:sync-magic-email",
      "syncNowBtn:sync-now-btn", "syncRestoreBtn:sync-restore-btn", "syncLogoutBtn:sync-logout-btn",
    ].forEach(function (spec) {
      var parts = spec.split(":"); els[parts[0]] = $(parts[1] || parts[0]);
    });
  }

  function wireEvents() {
    document.querySelectorAll(".tab-btn").forEach(function (b) {
      b.addEventListener("click", function () { switchTab(b.getAttribute("data-tab")); });
    });
    document.querySelectorAll("[data-theme-btn]").forEach(function (b) {
      b.addEventListener("click", function () { setTheme(b.getAttribute("data-theme-btn")); });
    });
    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
        if (getTheme() === "auto") applyTheme("auto");
      });
    }

    // Training
    els.startWorkoutBtn.addEventListener("click", startWorkout);
    els.finishWorkoutBtn.addEventListener("click", finishWorkout);
    els.cancelWorkoutBtn.addEventListener("click", function () { discardWorkout(false); });
    els.addExerciseBtn.addEventListener("click", addActiveExercise);
    els.restMinus.addEventListener("click", function () { adjustRest(-15); });
    els.restPlus.addEventListener("click", function () { adjustRest(15); });
    els.restSkip.addEventListener("click", function () { stopRest(false); });
    // Wechsel in den Fokus-Modus — laufende Pause bleibt erhalten (nicht stoppen).
    els.focusToggleBtn.addEventListener("click", enterFocusMode);

    // Vorlagen (#3)
    els.templateForm.addEventListener("submit", function (e) {
      e.preventDefault();
      addTemplate(els.templateName.value);
      els.templateForm.reset();
    });

    // Plan-Generator
    wirePlanGenerator();

    // Kalender
    wireCalendarControls();

    // Fokus-Modus (#4)
    els.focusExitBtn.addEventListener("click", exitFocusMode);
    els.focusDoneBtn.addEventListener("click", focusDoneSet);
    els.focusSkipSetBtn.addEventListener("click", focusSkipSet);
    els.focusRestMinus.addEventListener("click", function () { adjustRest(-15); });
    els.focusRestPlus.addEventListener("click", function () { adjustRest(15); });
    els.focusRestSkip.addEventListener("click", endFocusRest);
    els.focusFinishBtn.addEventListener("click", finishWorkout);
    els.focusAddMore.addEventListener("click", exitFocusMode);

    // Übungen
    els.exerciseForm.addEventListener("submit", saveExerciseForm);
    els.exerciseCancelBtn.addEventListener("click", cancelEditExercise);
    els.exerciseSearch.addEventListener("input", renderExercises);
    els.exerciseEquipFilter.addEventListener("change", renderExercises);
    els.exerciseMuscleFilter.addEventListener("change", renderExercises);
    els.fillLibraryBtn.addEventListener("click", fillLibrary);
    // Teilbereich-Chips an die gewählte Muskelgruppe anpassen (Auswahl zurücksetzen).
    els.exerciseMuscle.addEventListener("change", function () {
      renderSubRegionChips(els.exerciseMuscle.value, []);
    });

    // Statistik
    els.prExercise.addEventListener("change", function () { saveState(); renderPrDetail(); });
    document.querySelectorAll("[data-range]").forEach(function (b) {
      b.addEventListener("click", function () {
        statsRange = b.getAttribute("data-range");
        document.querySelectorAll("[data-range]").forEach(function (x) {
          var active = x === b;
          x.classList.toggle("active", active);
          x.setAttribute("aria-pressed", active ? "true" : "false");
        });
        renderMuscleChart();
      });
    });

    // Einstellungen
    els.trainingSettingsForm.addEventListener("submit", saveTrainingSettings);
    els.exportBtn.addEventListener("click", exportJson);
    els.importFile.addEventListener("change", function (e) {
      if (e.target.files && e.target.files[0]) importJson(e.target.files[0]);
      e.target.value = "";
    });
    els.resetBtn.addEventListener("click", resetAll);

    // Audio bei der ERSTEN Nutzergeste entsperren (Autoplay-Policy, Bug #1).
    // Einmalig — danach kann der Ton am Pausenende zuverlässig spielen.
    var unlocked = false;
    function doUnlock() {
      if (unlocked) return;
      unlocked = true;
      unlockAudio();
      document.removeEventListener("pointerdown", doUnlock, true);
      document.removeEventListener("keydown", doUnlock, true);
    }
    document.addEventListener("pointerdown", doUnlock, true);
    document.addEventListener("keydown", doUnlock, true);

    // Beim Verlassen/Verstecken Timer ticken lassen bzw. beim Zurückkehren neu zeichnen.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        if (state.active) { updateWorkoutHeader(); }
        // Gemeinsamen Pausen-Timer nachziehen (läuft per Timestamp korrekt weiter).
        if (restActive) tickRest();
        // Wake Lock geht beim Tab-Wechsel verloren — im Fokus-Modus neu anfordern.
        if (!els.focusOverlay.hidden) requestWakeLock();
      }
    });
  }

  function init() {
    loadState();
    cacheEls();
    applyTheme(getTheme());
    fillMuscleSelect(els.exerciseMuscle);
    fillMuscleFilter(els.exerciseMuscleFilter, "");
    fillEquipmentSelect(els.exerciseEquipment, null, false);
    fillEquipmentSelect(els.exerciseEquipFilter, "", true);
    renderSubRegionChips(els.exerciseMuscle.value, []);
    wireEvents();
    wireSyncEvents();
    refreshAll();
    maybeNotifyActiveWorkout();
    initSync(); // #8: Geräte-Sync starten (no-op ohne Config/Netz)
  }

  // #4: Beim Start auf ein noch laufendes Training hinweisen (Fortsetzen/Verwerfen).
  function maybeNotifyActiveWorkout() {
    if (!state.active) return;
    // Im Fokus-Modus zeigt das Vollbild-Overlay das aktive Training bereits
    // deutlich — dann keinen (vom Overlay verdeckten) Dialog zeigen.
    if (state.ui.focusMode) return;
    // Direkt auf den Training-Tab, damit „Fortsetzen“ sichtbar ist.
    switchTab("workout");
    var setCount = 0;
    state.active.entries.forEach(function (en) { en.sets.forEach(function (s) { if (s.done) setCount++; }); });
    var name = state.active.templateName ? "„" + state.active.templateName + "“" : "Training";
    modalConfirm({
      title: "Training läuft noch",
      message: "Du hast ein nicht beendetes " + name + " (" + setCount +
        (setCount === 1 ? " erledigter Satz" : " erledigte Sätze") + "). Fortsetzen oder verwerfen?",
      okText: "Fortsetzen", cancelText: "Verwerfen",
    }).then(function (keep) {
      if (keep) {
        renderWorkout(); // zeigt aktives Training (ggf. Fokus-Modus)
      } else {
        discardWorkout(true); // still verwerfen (ohne zweite Rückfrage)
        snackbar("Training verworfen.");
      }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  // Für Tests: reine Logik exportieren, wenn in Node geladen (ohne DOM).
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      defaultState: defaultState, migrate: migrate, normalizeWorkout: normalizeWorkout,
      normalizeTemplate: normalizeTemplate,
      workoutVolume: workoutVolume, estimate1RM: estimate1RM, exercisePRs: exercisePRs,
      est1RMSeries: est1RMSeries, restRemaining: restRemaining, normalizeRpe: normalizeRpe,
      platesPerSide: platesPerSide, defaultPlates: defaultPlates,
      volumeByMuscle: volumeByMuscle,
      muscleRecency: muscleRecency, workoutMuscles: workoutMuscles, daysBetweenIso: daysBetweenIso,
      workoutSubRegions: workoutSubRegions, normalizeSubRegions: normalizeSubRegions, subRegionsOf: subRegionsOf, SUBREGIONS: SUBREGIONS,
      templateSubRegions: templateSubRegions, templateMuscles: templateMuscles,
      planFromOptions: planFromOptions, splitsForDays: splitsForDays, PLAN_MUSCLES: PLAN_MUSCLES,
      normalizeSchedule: normalizeSchedule, isValidIso: isValidIso,
      computeStreak: computeStreak, dayEntries: dayEntries,
      syncDecision: syncDecision, stateHasData: stateHasData,
      clampInt: clampInt, toNum: toNum, escapeHtml: escapeHtml, formatClock: formatClock,
      MUSCLES: MUSCLES, EQUIPMENT: EQUIPMENT,
      // Körpergrafik (MuscleMap): zum Testen der SVG-Erzeugung.
      bodyFrontSvg: bodyFrontSvg, bodyBackSvg: bodyBackSvg, BM_ID_MAP: BM_ID_MAP,
    };
  }
})();
