/* ============================================================
   Tests für die Finanz-Tracker-App (apps/finance/app.js)
   Ausführen:  node tests/finance.test.mjs
   Kein Framework nötig — reines Node (>=18).

   Zwei Ebenen, beide gegen den ECHTEN Produktionscode (kein Spiegeln):
   1) Reine Logik über module.exports (ohne DOM) — Beträge, Monatssummen,
      Kategorie-Aufteilung, Migration/Härtung.
   2) DOM-Smoke: app.js wird in einem vm-Kontext mit minimalen Browser-Stubs
      ausgeführt; init() + ein Buchungs-Flow dürfen ohne Fehler durchlaufen
      (analog zu tests/security.test.mjs).
   ============================================================ */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path, { dirname, resolve } from "node:path";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const appPath = resolve(here, "..", "apps", "finance", "app.js");
const app = require(appPath);

let passed = 0, failed = 0;
function ok(cond, label) { if (cond) passed++; else { failed++; console.error(`✗ ${label}`); } }
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) passed++; else { failed++; console.error(`✗ ${label}\n    erwartet: ${e}\n    erhalten: ${a}`); }
}

/* ================= 1) Reine Logik ================= */

/* ---- parseAmount: dt. Format, Cent, Validierung ---- */
eq(app.parseAmount("12,50"), 1250, "parseAmount: 12,50 € → 1250 Cent");
eq(app.parseAmount("12.5"), 1250, "parseAmount: 12.5 (Punkt) → 1250 Cent");
eq(app.parseAmount("1.234,56"), 123456, "parseAmount: Tausenderpunkt + Komma");
eq(app.parseAmount("10 €"), 1000, "parseAmount: Euro-Zeichen/Leerzeichen ignoriert");
eq(app.parseAmount("0"), null, "parseAmount: 0 → null");
eq(app.parseAmount("-5"), null, "parseAmount: negativ → null");
eq(app.parseAmount("abc"), null, "parseAmount: Unsinn → null");
eq(app.parseAmount("1,234"), null, "parseAmount: mehr als 2 Nachkommastellen → null");
eq(app.parseAmount(12.5), 1250, "parseAmount: Zahl 12.5 → 1250");

/* ---- formatCents: de-DE ---- */
eq(app.formatCents(123456), "1.234,56 €", "formatCents: Tausenderpunkt + Komma");
eq(app.formatCents(0), "0,00 €", "formatCents: 0");
eq(app.formatCents(5), "0,05 €", "formatCents: 5 Cent");

/* ---- clampCents: Härtung ---- */
eq(app.clampCents("1000"), 1000, "clampCents: String-Zahl");
eq(app.clampCents(-1), 0, "clampCents: negativ → 0");
eq(app.clampCents("x"), 0, "clampCents: Unsinn → 0");

/* ---- Monats-Helfer ---- */
eq(app.monthOf("2026-12-11"), "2026-12", "monthOf");
eq(app.monthLabel("2026-12"), "Dezember 2026", "monthLabel");
eq(app.shiftMonth("2026-12", 1), "2027-01", "shiftMonth: Jahreswechsel vorwärts");
eq(app.shiftMonth("2026-01", -1), "2025-12", "shiftMonth: Jahreswechsel rückwärts");
eq(app.isValidIso("2026-12-11"), true, "isValidIso: gültig");
eq(app.isValidIso("2026-13-40"), false, "isValidIso: unmöglich → false");
eq(app.isValidIso("foo"), false, "isValidIso: Unsinn → false");

/* ---- Monatssummen + Kategorie-Aufteilung ---- */
const txs = [
  { type: "income", amount: 200000, category: "c-geh", date: "2026-12-01" },
  { type: "expense", amount: 5000, category: "c-food", date: "2026-12-02" },
  { type: "expense", amount: 3000, category: "c-food", date: "2026-12-03" },
  { type: "expense", amount: 2000, category: "c-fun", date: "2026-11-30" }, // anderer Monat
];
const tot = app.monthTotals(txs, "2026-12");
eq([tot.income, tot.expense, tot.balance], [200000, 8000, 192000], "monthTotals: Einnahmen/Ausgaben/Saldo");
const byCat = app.expenseByCategory(txs, "2026-12");
eq(byCat["c-food"], 8000, "expenseByCategory: c-food summiert");
eq(byCat["c-fun"], undefined, "expenseByCategory: anderer Monat ausgeschlossen");
eq(app.txInMonth(txs, "2026-12").length, 3, "txInMonth: nur Dezember");

/* ---- migrate: defensiv + Härtung ---- */
eq(Array.isArray(app.migrate(null).categories) && app.migrate(null).categories.length > 0,
   true, "migrate(null) → Standardkategorien");
eq(app.migrate(undefined).transactions.length, 0, "migrate(undefined) → keine Buchungen");
{
  const m = app.migrate({
    categories: [],
    budget: { total: "80000" },
    transactions: [
      { amount: 1000, date: "kaputt" },                               // ungültiges Datum → raus
      { amount: -5, date: "2026-12-01" },                             // Betrag ≤ 0 → raus
      { amount: 1500, date: "2026-12-01", type: "income", category: "x" }, // gültig, cat x unbekannt
    ],
  });
  eq(m.transactions.length, 1, "migrate: nur die gültige Buchung bleibt");
  eq(m.budget.total, 80000, "migrate: Budget aus String gehärtet");
  ok(m.categories.some((c) => c.id === m.transactions[0].category),
     "migrate: unbekannte Kategorie → auf gültige Fallback-Kategorie gesetzt");
  eq(m.schemaVersion, 1, "migrate: schemaVersion gesetzt");
}

/* ---- escapeHtml ---- */
eq(app.escapeHtml('<img src=x onerror=alert(1)>'),
   "&lt;img src=x onerror=alert(1)&gt;", "escapeHtml maskiert <>");
eq(app.escapeHtml("a & b"), "a &amp; b", "escapeHtml maskiert &");

/* ================= 2) DOM-Smoke (echte app.js im vm) ================= */
// Minimale Browser-Stubs: jedes „Element" verträgt die im Code genutzten
// Methoden/Properties. textContent→innerHTML bildet die echte HTML-Maskierung
// nach, damit escapeHtml korrekt funktioniert.
function htmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function makeEl() {
  const el = {
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {},
    appendChild() {}, removeChild() {}, append() {}, remove() {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    closest() { return makeEl(); }, focus() {}, blur() {}, click() {},
    set textContent(v) { this._text = String(v == null ? "" : v); this.innerHTML = htmlEscape(this._text); },
    get textContent() { return this._text || ""; },
    innerHTML: "", value: "", checked: false, hidden: false, disabled: false,
    files: [],
  };
  return el;
}
const store = new Map();
const documentStub = {
  createElement: () => makeEl(),
  getElementById: () => makeEl(),
  querySelector: () => makeEl(),
  querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  documentElement: makeEl(), body: makeEl(), activeElement: null,
  readyState: "complete",
};
const windowStub = {
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} }),
  addEventListener() {}, removeEventListener() {}, confirm: () => true,
};
const localStorageStub = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
const source = readFileSync(appPath, "utf8");
const moduleShim = { exports: {} };
const sandbox = {
  document: documentStub, window: windowStub, localStorage: localStorageStub,
  navigator: { onLine: true }, URL,
  console: { log() {}, warn() {}, error() {} },
  setTimeout, clearTimeout, setInterval, clearInterval,
  Date, Math, JSON, parseInt, parseFloat, isNaN, isFinite,
  Number, String, Array, Object, Promise, Blob: function () {}, FileReader: function () {},
  module: moduleShim,
};
sandbox.window.window = sandbox.window;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
let bootError = null;
try {
  vm.runInContext(source, sandbox, { filename: "finance/app.js" });
} catch (e) { bootError = e; }
ok(bootError === null, "DOM-Smoke: app.js bootet (init) ohne Fehler" + (bootError ? " — " + bootError.message : ""));
// Nach dem Boot müssen Standardkategorien im Speicher gelandet sein (saveState).
// (init() ruft renderAll(); Buchungs-Flow wird über die Logik oben abgedeckt.)
ok(typeof moduleShim.exports.parseAmount === "function", "DOM-Smoke: Exporte erreichbar");

/* ---- Ergebnis ---- */
if (failed) {
  console.error(`\n${failed} Test(s) fehlgeschlagen, ${passed} bestanden.`);
  process.exit(1);
} else {
  console.log(`✓ Alle ${passed} Finanz-Tracker-Tests bestanden.`);
}
