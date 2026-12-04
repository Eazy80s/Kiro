/* ============================================================
   Tests für die Krafttraining-App (apps/strength/app.js)
   Ausführen:  node tests/strength.test.mjs
   Kein Framework nötig — reines Node (>=18).

   Lädt die ECHTE app.js (über module.exports, ohne UI) und prüft die reine
   Logik direkt am Produktionscode — kein Spiegeln, kein Drift.
   ============================================================ */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const app = require(path.join(here, "..", "apps", "strength", "app.js"));

let passed = 0, failed = 0;
function ok(cond, label) { if (cond) passed++; else { failed++; console.error(`✗ ${label}`); } }
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) passed++; else { failed++; console.error(`✗ ${label}\n    erwartet: ${e}\n    erhalten: ${a}`); }
}

/* ---- escapeHtml ---- */
eq(app.escapeHtml('<b>"x" & \'y\'</b>'),
  "&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;", "escapeHtml maskiert Sonderzeichen");

/* ---- clampInt / toNum ---- */
eq(app.clampInt(9999, 0, 900, 90), 900, "clampInt begrenzt nach oben");
eq(app.clampInt(-5, 0, 900, 90), 0, "clampInt begrenzt nach unten");
eq(app.clampInt("abc", 0, 900, 90), 90, "clampInt Fallback bei Unsinn");
eq(app.toNum(-3, 0), 0, "toNum: negative Werte -> fallback");
eq(app.toNum("42.5", 0), 42.5, "toNum: parst Kommazahl");

/* ---- formatClock ---- */
eq(app.formatClock(0), "00:00", "formatClock 0");
eq(app.formatClock(90), "01:30", "formatClock 90s");
eq(app.formatClock(3599), "59:59", "formatClock 59:59");
eq(app.formatClock(-5), "00:00", "formatClock negativ -> 00:00");

/* ---- estimate1RM (Epley) ---- */
eq(app.estimate1RM(100, 1), 100, "1RM bei 1 Wdh. = Gewicht");
eq(app.estimate1RM(100, 10), 133.3, "1RM Epley 100kg x10 = 133.3");
eq(app.estimate1RM(0, 5), 0, "1RM: Gewicht 0 -> 0");
eq(app.estimate1RM(80, 0), 0, "1RM: 0 Wdh. -> 0");
ok(app.estimate1RM(100, 5) > app.estimate1RM(100, 3), "1RM: mehr Wdh. -> höheres geschätztes 1RM");

/* ---- workoutVolume (nur erledigte Sätze) ---- */
const w1 = {
  entries: [
    { exerciseId: "e1", sets: [
      { weight: 100, reps: 5, done: true },   // 500
      { weight: 100, reps: 5, done: true },   // 500
      { weight: 100, reps: 5, done: false },  // zählt nicht
    ] },
    { exerciseId: "e2", sets: [
      { weight: 50, reps: 10, done: true },    // 500
    ] },
  ],
};
eq(app.workoutVolume(w1), 1500, "workoutVolume summiert nur erledigte Sätze (500+500+500)");
eq(app.workoutVolume({ entries: [] }), 0, "workoutVolume leeres Workout = 0");
eq(app.workoutVolume(null), 0, "workoutVolume null = 0");

/* ---- exercisePRs ---- */
const workouts = [
  { date: "2026-01-01", entries: [
    { exerciseId: "e1", sets: [
      { weight: 80, reps: 5, done: true },     // 1RM ~93.3, vol 400
      { weight: 90, reps: 3, done: true },     // 1RM ~99.0, vol 270
    ] },
  ] },
  { date: "2026-01-08", entries: [
    { exerciseId: "e1", sets: [
      { weight: 100, reps: 1, done: true },    // 1RM 100, vol 100
      { weight: 85, reps: 5, done: false },    // nicht erledigt
    ] },
    { exerciseId: "e2", sets: [ { weight: 60, reps: 10, done: true } ] },
  ] },
];
const pr = app.exercisePRs(workouts, "e1");
eq(pr.maxWeight, 100, "PR: schwerstes Gewicht = 100");
eq(pr.best1RM, 100, "PR: bestes 1RM = 100 (1x100)");
eq(pr.maxVolumeSession, 670, "PR: bestes Einzeltraining-Volumen e1 = 400+270");
const prEmpty = app.exercisePRs(workouts, "unknown");
eq(prEmpty, { maxWeight: 0, best1RM: 0, maxVolumeSession: 0 }, "PR: unbekannte Übung -> Nullen");

/* ---- est1RMSeries ---- */
const series = app.est1RMSeries(workouts, "e1");
eq(series.length, 2, "est1RMSeries: zwei Einheiten mit e1-Daten");
eq(series[0].date, "2026-01-01", "est1RMSeries: chronologisch, erste Einheit");
ok(series[1].value === 100, "est1RMSeries: zweite Einheit bestes 1RM = 100");
eq(app.est1RMSeries(workouts, "e2").length, 1, "est1RMSeries: e2 nur in einer Einheit");

/* ---- restRemaining (Ziel-Timestamp) ---- */
const now = 1_000_000;
eq(app.restRemaining(now + 90_000, now), 90, "restRemaining: 90s übrig");
eq(app.restRemaining(now - 5_000, now), 0, "restRemaining: abgelaufen -> 0");
eq(app.restRemaining(now + 1_500, now), 2, "restRemaining: rundet auf (ceil)");

/* ---- migrate: Robustheit & Seeding ---- */
const seeded = app.migrate(null);
ok(seeded.exercises.length >= 6, "migrate(null): Standardübungen vorbefüllt");
eq(seeded.workouts, [], "migrate(null): keine Workouts");
eq(seeded.settings.unit, "kg", "migrate(null): Default-Einheit kg");
eq(seeded.settings.defaultRest, 90, "migrate(null): Default-Pause 90s");

// Bewusst leere Bibliothek bleibt leer (Nutzer hat alles gelöscht).
const emptyLib = app.migrate({ exercises: [] });
eq(emptyLib.exercises.length, 0, "migrate: leere exercises bleibt leer (kein Re-Seeding)");

// Kaputte Settings werden geklemmt / korrigiert.
const m2 = app.migrate({ exercises: [], settings: { unit: "stone", defaultRest: 99999, sound: false } });
eq(m2.settings.unit, "kg", "migrate: unbekannte Einheit -> kg");
eq(m2.settings.defaultRest, 900, "migrate: defaultRest geklemmt");
eq(m2.settings.sound, false, "migrate: sound=false bleibt erhalten");

// Workout mit unbekannter exerciseId wird verworfen; leeres Workout fällt raus.
const m3 = app.migrate({
  exercises: [{ id: "e1", name: "Bankdrücken", muscle: "Brust" }],
  workouts: [
    { id: "w1", date: "2026-01-01", entries: [
      { exerciseId: "e1", sets: [{ weight: 100, reps: 5, done: true }] },
      { exerciseId: "GHOST", sets: [{ weight: 50, reps: 5, done: true }] },
    ] },
    { id: "w2", date: "2026-01-02", entries: [ { exerciseId: "GHOST", sets: [] } ] },
  ],
});
eq(m3.workouts.length, 1, "migrate: leeres Workout (nur Geister-Übung) verworfen");
eq(m3.workouts[0].entries.length, 1, "migrate: Geister-Eintrag entfernt, gültiger bleibt");

// Negative/Unsinnswerte in Sätzen werden normalisiert.
const m4 = app.migrate({
  exercises: [{ id: "e1", name: "X", muscle: "Brust" }],
  workouts: [{ id: "w", date: "2026-01-01", entries: [
    { exerciseId: "e1", sets: [{ weight: -20, reps: -3, done: "yes" }] },
  ] }],
});
eq(m4.workouts[0].entries[0].sets[0], { weight: 0, reps: 0, done: true, type: "work", rpe: 0 }, "migrate: Satz-Werte normalisiert");

/* ---- Trainings-Vorlagen (#3): normalizeTemplate ---- */
const exIds = { e1: true, e2: true };
const tOk = app.normalizeTemplate(
  { id: "t1", name: "Push Day", items: [
    { exerciseId: "e1", sets: 4, targetReps: 5, targetWeight: 80 },
    { exerciseId: "GHOST", sets: 3, targetReps: 10, targetWeight: 20 }, // unbekannt -> raus
  ] }, exIds);
eq(tOk.name, "Push Day", "Vorlage: Name übernommen");
eq(tOk.items.length, 1, "Vorlage: Item mit unbekannter Übung verworfen");
eq(tOk.items[0], { exerciseId: "e1", sets: 4, targetReps: 5, targetWeight: 80 }, "Vorlage: Zielwerte übernommen");

// Default-/Clamp-Verhalten der Zielwerte.
const tClamp = app.normalizeTemplate(
  { name: "X", items: [{ exerciseId: "e1", sets: 999, targetReps: -3, targetWeight: -10 }] }, exIds);
eq(tClamp.items[0].sets, 50, "Vorlage: Sätze nach oben geklemmt");
eq(tClamp.items[0].targetReps, 0, "Vorlage: negative Ziel-Wdh. -> 0");
eq(tClamp.items[0].targetWeight, 0, "Vorlage: negatives Ziel-Gewicht -> 0");

const tMissingSets = app.normalizeTemplate({ name: "Y", items: [{ exerciseId: "e1" }] }, exIds);
eq(tMissingSets.items[0].sets, 3, "Vorlage: fehlende Satzanzahl -> Default 3");

eq(app.normalizeTemplate(null, exIds), null, "Vorlage: null -> null");

/* ---- Häppchen A: Satztypen, RPE, Warmup-Ausschluss ---- */

// normalizeRpe: 0 oder 6–10 in 0,5-Schritten.
eq(app.normalizeRpe(0), 0, "RPE 0 bleibt 0 (keine Angabe)");
eq(app.normalizeRpe(5), 6, "RPE <6 -> 6");
eq(app.normalizeRpe(8.3), 8.5, "RPE auf 0,5 gerundet");
eq(app.normalizeRpe(12), 10, "RPE >10 -> 10");
eq(app.normalizeRpe("abc"), 0, "RPE Unsinn -> 0");

// Aufwärmsätze zählen NICHT ins Volumen; Arbeits- und Dropsätze schon.
const wTypes = {
  entries: [{ exerciseId: "e1", sets: [
    { weight: 40, reps: 10, done: true, type: "warmup" }, // zählt NICHT (400)
    { weight: 100, reps: 5, done: true, type: "work" },   // 500
    { weight: 80, reps: 8, done: true, type: "drop" },    // 640
  ] }],
};
eq(app.workoutVolume(wTypes), 1140, "Volumen: Aufwärmsatz ausgeschlossen (500+640)");

// PR ignoriert Aufwärmsätze (sonst wäre maxWeight evtl. durch Warmup gesetzt).
const wPr = [{ date: "2026-02-01", entries: [{ exerciseId: "e1", sets: [
  { weight: 140, reps: 1, done: true, type: "warmup" }, // schwer, aber Warmup -> ignorieren
  { weight: 100, reps: 5, done: true, type: "work" },
] }] }];
const prT = app.exercisePRs(wPr, "e1");
eq(prT.maxWeight, 100, "PR: Aufwärmsatz zählt nicht als bestes Gewicht");

// migrate ergänzt Default-Typ/RPE an alten Sätzen (ohne type/rpe).
const mSet = app.migrate({
  exercises: [{ id: "e1", name: "X", muscle: "Brust" }],
  workouts: [{ id: "w", date: "2026-02-01", entries: [
    { exerciseId: "e1", sets: [{ weight: 100, reps: 5, done: true }] },
  ] }],
});
eq(mSet.workouts[0].entries[0].sets[0].type, "work", "migrate: fehlender Satztyp -> work");
eq(mSet.workouts[0].entries[0].sets[0].rpe, 0, "migrate: fehlendes RPE -> 0");

// migrate normalisiert ungültigen Typ und RPE.
const mSet2 = app.migrate({
  exercises: [{ id: "e1", name: "X", muscle: "Brust" }],
  workouts: [{ id: "w", date: "2026-02-01", entries: [
    { exerciseId: "e1", sets: [{ weight: 100, reps: 5, done: true, type: "bogus", rpe: 99 }] },
  ] }],
});
eq(mSet2.workouts[0].entries[0].sets[0].type, "work", "migrate: ungültiger Typ -> work");
eq(mSet2.workouts[0].entries[0].sets[0].rpe, 10, "migrate: RPE 99 -> 10 geklemmt");

// Vorlagen überstehen migrate (abwärtskompatibel: alte Daten ohne templates).
const mTpl = app.migrate({
  exercises: [{ id: "e1", name: "Bankdrücken", muscle: "Brust" }],
  templates: [{ id: "t1", name: "Push", items: [{ exerciseId: "e1", sets: 3, targetReps: 5, targetWeight: 60 }] }],
});
eq(mTpl.templates.length, 1, "migrate: Vorlage übernommen");
eq(mTpl.templates[0].items[0].targetWeight, 60, "migrate: Ziel-Gewicht erhalten");
const mNoTpl = app.migrate({ exercises: [] });
eq(mNoTpl.templates, [], "migrate: alte Daten ohne templates -> leeres Array");

/* ---- Häppchen B: Plate Calculator ---- */
const kgPlates = app.defaultPlates("kg");

const p1 = app.platesPerSide(100, 20, kgPlates);
eq(p1.perSide, [25, 15], "Plates: 100kg/20er-Stange = 25+15 pro Seite");
eq(p1.achievable, true, "Plates: 100kg exakt erreichbar");

eq(app.platesPerSide(60, 20, kgPlates).perSide, [20], "Plates: 60kg = 20 pro Seite");

const pBar = app.platesPerSide(20, 20, kgPlates);
eq(pBar.perSide, [], "Plates: nur Stange => keine Scheiben");
eq(pBar.achievable, true, "Plates: exakt Stange ist erreichbar");

eq(app.platesPerSide(15, 20, kgPlates).achievable, false, "Plates: unter Stange nicht erreichbar");

const p101 = app.platesPerSide(101, 20, kgPlates);
eq(p101.achievable, false, "Plates: 101kg mit Standardscheiben nicht exakt");
ok(p101.remainder > 0, "Plates: Restgewicht pro Seite > 0");

eq(app.platesPerSide(140, 20, kgPlates).perSide, [25, 25, 10], "Plates: 140kg = 25+25+10 pro Seite");

ok(app.defaultPlates("lb").indexOf(45) === 0, "Plates: lb-Satz beginnt mit 45");

// migrate: Stangengewicht Default & Klemmung.
eq(app.migrate({ exercises: [] }).settings.barWeight, 20, "migrate: Default-Stange 20kg");
eq(app.migrate({ exercises: [], settings: { barWeight: 0 } }).settings.barWeight, 20, "migrate: ungueltige Stange -> 20");
eq(app.migrate({ exercises: [], settings: { barWeight: 15 } }).settings.barWeight, 15, "migrate: Stange 15kg erhalten");

/* ---- Häppchen C: Volumen je Muskelgruppe ---- */
const exLib = [
  { id: "e1", name: "Bankdrücken", muscle: "Brust" },
  { id: "e2", name: "Kniebeuge", muscle: "Beine" },
];
const wsMuscle = [
  { date: "2026-02-01", entries: [
    { exerciseId: "e1", sets: [
      { weight: 40, reps: 10, done: true, type: "warmup" }, // zählt nicht
      { weight: 100, reps: 5, done: true, type: "work" },   // 500 Brust
    ] },
    { exerciseId: "e2", sets: [{ weight: 120, reps: 5, done: true, type: "work" }] }, // 600 Beine
  ] },
  { date: "2026-02-20", entries: [
    { exerciseId: "e1", sets: [{ weight: 100, reps: 5, done: true, type: "work" }] }, // 500 Brust
  ] },
];
const allMuscle = app.volumeByMuscle(wsMuscle, exLib, "");
eq(allMuscle.Brust, 1000, "Muskel: Brust gesamt 500+500 (Warmup raus)");
eq(allMuscle.Beine, 600, "Muskel: Beine gesamt 600");

// Zeitraum-Filter ab Datum (nur das spätere Training).
const sinceMuscle = app.volumeByMuscle(wsMuscle, exLib, "2026-02-10");
eq(sinceMuscle.Brust, 500, "Muskel: ab 2026-02-10 nur zweites Training (Brust 500)");
eq(sinceMuscle.Beine, undefined, "Muskel: Beine vor dem Zeitraum -> nicht enthalten");

// Unbekannte Übung -> „Sonstige“.
const wsUnknown = [{ date: "2026-02-01", entries: [{ exerciseId: "ghost", sets: [{ weight: 50, reps: 10, done: true, type: "work" }] }] }];
eq(app.volumeByMuscle(wsUnknown, exLib, "").Sonstige, 500, "Muskel: unbekannte Übung -> Sonstige");

/* ---- Häppchen D: Sync-Entscheidungslogik ---- */

// stateHasData: Workouts/Vorlagen zählen; Seed-Übungen allein NICHT.
eq(app.stateHasData({ exercises: [{ id: "e1" }], workouts: [], templates: [] }), false,
  "Sync: nur Übungen (Seed) => keine Daten");
eq(app.stateHasData({ workouts: [{ id: "w" }] }), true, "Sync: ein Workout => Daten");
eq(app.stateHasData({ templates: [{ id: "t" }] }), true, "Sync: eine Vorlage => Daten");
eq(app.stateHasData(null), false, "Sync: null => keine Daten");

// syncDecision(localTs, remoteTs, lastSeenTs, hasRemote, localHasData, remoteHasData)
eq(app.syncDecision(100, 0, 0, false, true, false), "upload", "Sync: kein Remote => upload");
eq(app.syncDecision(100, 200, 0, true, false, true), "apply", "Sync: lokal leer, Remote hat Daten => apply");
eq(app.syncDecision(100, 200, 0, true, true, false), "upload", "Sync: Remote ohne Daten => upload");
eq(app.syncDecision(200, 100, 50, true, true, true), "upload", "Sync: lokal neuer => upload");
eq(app.syncDecision(100, 200, 50, true, true, true), "conflict", "Sync: Erstabgleich beidseits Daten => conflict");
eq(app.syncDecision(100, 200, 100, true, true, true), "apply", "Sync: Remote neuer, kein Lokal-Edit seit Sync => apply");
eq(app.syncDecision(150, 200, 100, true, true, true), "conflict", "Sync: Remote neuer, aber Lokal-Edit seit Sync => conflict");

/* ---- Übungsbibliothek mit Equipment (#2) ---- */
const seeded2 = app.migrate(null);
ok(seeded2.exercises.length >= 50, "Bibliothek: viele Standardübungen vorbefüllt (>=50)");
ok(seeded2.exercises.every(function (e) { return app.EQUIPMENT.indexOf(e.equipment) !== -1; }),
  "Bibliothek: jede Übung hat gültiges Equipment");
ok(seeded2.exercises.some(function (e) { return e.equipment === "Langhantel"; }),
  "Bibliothek: enthält Langhantel-Übungen");
ok(seeded2.exercises.some(function (e) { return e.equipment === "Kabel"; }),
  "Bibliothek: enthält Kabel-Übungen");

// migrate ergänzt/normalisiert Equipment an bestehenden Übungen.
const mEq = app.migrate({ exercises: [
  { id: "e1", name: "X", muscle: "Brust", equipment: "Langhantel" },
  { id: "e2", name: "Y", muscle: "Arme" },               // fehlt -> Sonstige
  { id: "e3", name: "Z", muscle: "Beine", equipment: "bogus" }, // ungültig -> Sonstige
] });
eq(mEq.exercises[0].equipment, "Langhantel", "Equipment: gültig bleibt");
eq(mEq.exercises[1].equipment, "Sonstige", "Equipment: fehlend -> Sonstige");
eq(mEq.exercises[2].equipment, "Sonstige", "Equipment: ungültig -> Sonstige");

// EQUIPMENT-Liste exportiert und sinnvoll.
ok(app.EQUIPMENT.indexOf("Kurzhantel") !== -1, "EQUIPMENT enthält Kurzhantel");
ok(app.EQUIPMENT.indexOf("Körpergewicht") !== -1, "EQUIPMENT enthält Körpergewicht");

/* ---- Regeneration (#3): muscleRecency ---- */
const recEx = [
  { id: "e1", name: "Bankdrücken", muscle: "Brust" },
  { id: "e2", name: "Kniebeuge", muscle: "Beine" },
  { id: "e3", name: "Burpees", muscle: "Ganzkörper" },
];
function wk(date, exId) {
  return { date: date, entries: [{ exerciseId: exId, sets: [{ weight: 100, reps: 5, done: true, type: "work" }] }] };
}
// Brust an versch. Tagen, heute = 2026-03-10.
const today = "2026-03-10";
// Tag 0 (heute): fresh
eq(app.muscleRecency([wk("2026-03-10", "e1")], recEx, today).Brust.level, "fresh", "Regen: heute -> fresh (Tag 0)");
// Tag 2: fresh
eq(app.muscleRecency([wk("2026-03-08", "e1")], recEx, today).Brust.level, "fresh", "Regen: vor 2 Tagen -> fresh");
// Tag 3: recovering
eq(app.muscleRecency([wk("2026-03-07", "e1")], recEx, today).Brust.level, "recovering", "Regen: vor 3 Tagen -> recovering");
// Tag 4: nicht mehr enthalten
eq(app.muscleRecency([wk("2026-03-06", "e1")], recEx, today).Brust, undefined, "Regen: vor 4 Tagen -> erholt (nicht enthalten)");

// Erneutes Training setzt zurück: jüngstes Datum zählt.
const resetRec = app.muscleRecency([wk("2026-03-06", "e1"), wk("2026-03-10", "e1")], recEx, today);
eq(resetRec.Brust.level, "fresh", "Regen: erneutes Training setzt Zyklus zurück (fresh)");
eq(resetRec.Brust.daysSince, 0, "Regen: daysSince nach Reset = 0");

// Ganzkörper zählt NICHT mit.
eq(app.muscleRecency([wk("2026-03-10", "e3")], recEx, today).Ganzkörper, undefined, "Regen: Ganzkörper ausgeschlossen");

// Aufwärmsätze allein lösen keinen Zyklus aus.
const warmOnly = [{ date: "2026-03-10", entries: [{ exerciseId: "e1", sets: [{ weight: 40, reps: 10, done: true, type: "warmup" }] }] }];
eq(app.muscleRecency(warmOnly, recEx, today).Brust, undefined, "Regen: nur Aufwärmsätze -> kein Zyklus");

// daysBetweenIso
eq(app.daysBetweenIso("2026-03-07", "2026-03-10"), 3, "daysBetweenIso: 3 Tage");
eq(app.daysBetweenIso("2026-03-10", "2026-03-10"), 0, "daysBetweenIso: gleicher Tag = 0");

/* ---- workoutMuscles (#2) ---- */
const wm = app.workoutMuscles(wk("2026-03-10", "e1"), recEx);
eq(wm.Brust, true, "workoutMuscles: Brust trainiert");
eq(wm.Beine, undefined, "workoutMuscles: Beine nicht trainiert");
// Nur Aufwärmsatz -> Muskel zählt nicht als trainiert.
eq(app.workoutMuscles(warmOnly[0], recEx).Brust, undefined, "workoutMuscles: nur Aufwärmen -> nicht gezählt");

/* ---- Teilbereiche (Schritt 2): normalizeSubRegions / workoutSubRegions ---- */

// subRegionsOf / SUBREGIONS
ok(app.subRegionsOf("Beine").indexOf("Waden") !== -1, "subRegionsOf: Beine enthält Waden");
eq(app.subRegionsOf("Ganzkörper"), [], "subRegionsOf: Ganzkörper hat keine Teilbereiche");

// normalizeSubRegions: nur gültige (zur Muskelgruppe passende), dedupliziert
eq(app.normalizeSubRegions(["Waden", "Quadrizeps", "Bizeps", "Waden"], "Beine"),
  ["Waden", "Quadrizeps"], "normalizeSubRegions: filtert fremde + Duplikate");
eq(app.normalizeSubRegions(["Lat"], "Beine"), [], "normalizeSubRegions: Lat gehört nicht zu Beine");
eq(app.normalizeSubRegions(null, "Brust"), [], "normalizeSubRegions: null -> leer");

// migrate übernimmt gültige subRegions, verwirft fremde
const mSub = app.migrate({ exercises: [
  { id: "e1", name: "Wadenheben", muscle: "Beine", subRegions: ["Waden", "Bizeps"] },
] });
eq(mSub.exercises[0].subRegions, ["Waden"], "migrate: subRegions normalisiert (fremde raus)");

// Seed-Bibliothek: Wadenheben hat nur Waden, Kniebeuge hat Quadrizeps+Gesäß
const seeded3 = app.migrate(null);
const waden = seeded3.exercises.find(function (e) { return e.name === "Wadenheben (stehend)"; });
eq(waden.subRegions, ["Waden"], "Seed: Wadenheben -> nur Waden");
const squat = seeded3.exercises.find(function (e) { return e.name === "Kniebeuge"; });
eq(squat.subRegions, ["Quadrizeps", "Gesäß"], "Seed: Kniebeuge -> Quadrizeps+Gesäß");

// workoutSubRegions: Übung MIT subRegions -> nur diese; OHNE -> alle der Muskelgruppe
const subEx = [
  { id: "e1", name: "Wadenheben", muscle: "Beine", subRegions: ["Waden"] },
  { id: "e2", name: "Beinpresse", muscle: "Beine", subRegions: [] }, // leer -> ganze Gruppe
];
const w1Subs = app.workoutSubRegions(wk("2026-03-10", "e1"), subEx);
eq(w1Subs, { Waden: true }, "workoutSubRegions: nur Waden bei gezielter Übung");
const w2Subs = app.workoutSubRegions(wk("2026-03-10", "e2"), subEx);
ok(w2Subs["Quadrizeps"] && w2Subs["Hamstring"] && w2Subs["Gesäß"] && w2Subs["Waden"],
  "workoutSubRegions: ohne Teilbereiche -> alle Bein-Teilbereiche");
// Nur Aufwärmsatz -> nichts
eq(app.workoutSubRegions(warmOnly[0], recEx), {}, "workoutSubRegions: nur Aufwärmen -> leer");

/* ---- Ergebnis ---- */
console.log(`\nKrafttraining-Tests: ${passed} ok, ${failed} fehlgeschlagen`);
process.exit(failed ? 1 : 0);
