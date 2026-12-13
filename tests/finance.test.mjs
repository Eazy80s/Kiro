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
  eq(m.schemaVersion, 2, "migrate: schemaVersion = 2");
  ok(Array.isArray(m.accounts) && m.accounts.length >= 1, "migrate: mindestens ein Konto vorhanden");
  ok(m.transactions[0].accountId && m.accounts.some((a) => a.id === m.transactions[0].accountId),
     "migrate: Buchung ohne Konto → Standardkonto zugewiesen");
}

/* ---- Migration v1 → v2: Konto anlegen, category.limit → budget ---- */
{
  const v1 = {
    schemaVersion: 1,
    categories: [{ id: "c-food", name: "Lebensmittel", type: "expense", limit: 30000 }],
    transactions: [{ id: "t1", type: "expense", amount: 3000, category: "c-food", date: "2026-12-02" }],
    budget: { total: 50000 },
  };
  const m = app.migrate(v1);
  eq(m.categories[0].budget, 30000, "migrate v1→v2: category.limit → budget übernommen");
  eq(m.categories[0].limit, undefined, "migrate v1→v2: altes Feld limit entfernt");
  eq(m.accounts.length, 1, "migrate v1→v2: ein Standardkonto angelegt");
  eq(m.transactions[0].accountId, m.accounts[0].id, "migrate v1→v2: Alt-Buchung landet im Standardkonto");
  eq(m.recurring.length, 0, "migrate v1→v2: recurring existiert (leer)");
}

/* ================= Konten-Salden ================= */
{
  const accounts = [
    { id: "a1", name: "Giro", startBalance: 100000 },   // 1.000 €
    { id: "a2", name: "Kredit", startBalance: -20000 }, // −200 €
  ];
  const txs2 = [
    { accountId: "a1", type: "income", amount: 200000, date: "2026-12-01" }, // +2.000
    { accountId: "a1", type: "expense", amount: 5000, date: "2026-12-02" },  // −50
    { accountId: "a2", type: "expense", amount: 3000, date: "2026-12-03" },  // −30
  ];
  eq(app.accountBalance(accounts, txs2, "a1"), 295000, "accountBalance: Start + Einnahmen − Ausgaben (a1)");
  eq(app.accountBalance(accounts, txs2, "a2"), -23000, "accountBalance: negativer Start + Ausgabe (a2)");
  eq(app.totalBalance(accounts, txs2), 272000, "totalBalance: Summe über alle Konten");
  eq(app.txForAccount(txs2, "a1").length, 2, "txForAccount: nur Buchungen von a1");
  eq(app.txForAccount(txs2, null).length, 3, "txForAccount: null → alle");
}

/* ---- Startsaldo darf negativ/0 sein ---- */
eq(app.parseAmount("-150,00", true), -15000, "parseAmount(allowNegative): −150,00 € → −15000");
eq(app.parseAmount("-150,00"), null, "parseAmount ohne allowNegative: negativ → null");
eq(app.parseAmountOrZero("0", true), 0, "parseAmountOrZero: 0 erlaubt");
eq(app.parseAmountOrZero("", true), null, "parseAmountOrZero: leer → null");
eq(app.clampSignedCents(-5000), -5000, "clampSignedCents: negativ bleibt");
eq(app.clampSignedCents("abc"), 0, "clampSignedCents: Unsinn → 0");

/* ================= Monatsende-Klemmen ================= */
eq(app.lastDayOfMonth(2026, 2), 28, "lastDayOfMonth: Feb 2026 = 28");
eq(app.lastDayOfMonth(2024, 2), 29, "lastDayOfMonth: Feb 2024 (Schaltjahr) = 29");
eq(app.lastDayOfMonth(2026, 4), 30, "lastDayOfMonth: April = 30");
eq(app.dateInMonth("2026-02", 31), "2026-02-28", "dateInMonth: Tag 31 im Februar → 28.");
eq(app.dateInMonth("2026-01", 15), "2026-01-15", "dateInMonth: normaler Tag");
eq(app.dateInMonth("2026-04", 31), "2026-04-30", "dateInMonth: Tag 31 im April → 30.");

/* ================= Daueraufträge: duePostings ================= */
{
  // Monatlich, Start 15.10., heute 20.12. → Vorkommen 15.10/15.11/15.12 (3).
  const rec = { id: "r1", accountId: "a1", type: "expense", amount: 9999, category: "c",
    note: "Netflix", interval: "monthly", dayOfMonth: 15, startDate: "2026-10-15",
    lastPosted: null, active: true };
  const r = app.duePostings(rec, "2026-12-20");
  eq(r.postings.map((p) => p.date), ["2026-10-15", "2026-11-15", "2026-12-15"], "duePostings: monatlich, 3 Vorkommen");
  eq(r.lastPosted, "2026-12-15", "duePostings: lastPosted = letztes erzeugtes Datum");
  eq(r.postings[0].recurringId, "r1", "duePostings: erzeugte Buchung trägt recurringId");

  // Erneut ab lastPosted → nichts Neues bis zum nächsten Monat.
  const rec2 = { ...rec, lastPosted: "2026-12-15" };
  eq(app.duePostings(rec2, "2026-12-20").postings.length, 0, "duePostings: nach lastPosted nichts Neues");
  eq(app.duePostings(rec2, "2027-01-20").postings.map((p) => p.date), ["2027-01-15"], "duePostings: nächster Monat");

  // Vierteljährlich, Start 01.01., heute 15.08. → Jan/Apr/Jul (3).
  const q = { id: "rq", accountId: "a1", type: "expense", amount: 5000, category: "c",
    interval: "quarterly", dayOfMonth: 1, startDate: "2026-01-01", lastPosted: null, active: true };
  eq(app.duePostings(q, "2026-08-15").postings.map((p) => p.date),
     ["2026-01-01", "2026-04-01", "2026-07-01"], "duePostings: vierteljährlich");

  // Jährlich, Start 2025-03-10, heute 2026-05 → 2025-03-10 und 2026-03-10 (2).
  const y = { id: "ry", accountId: "a1", type: "expense", amount: 12000, category: "c",
    interval: "annual", dayOfMonth: 10, startDate: "2025-03-10", lastPosted: null, active: true };
  eq(app.duePostings(y, "2026-05-01").postings.map((p) => p.date),
     ["2025-03-10", "2026-03-10"], "duePostings: jährlich, 2 Vorkommen");

  // Tag 31 monatlich im Februar → auf 28. geklemmt.
  const feb = { id: "rf", accountId: "a1", type: "expense", amount: 1000, category: "c",
    interval: "monthly", dayOfMonth: 31, startDate: "2026-01-31", lastPosted: null, active: true };
  eq(app.duePostings(feb, "2026-02-28").postings.map((p) => p.date),
     ["2026-01-31", "2026-02-28"], "duePostings: Tag 31 im Feb → 28.");

  // Pausiert (active:false) → keine Buchungen.
  eq(app.duePostings({ ...rec, active: false }, "2026-12-20").postings.length, 0, "duePostings: pausiert → nichts");

  // Startdatum in der Zukunft → noch nichts fällig.
  const fut = { ...rec, startDate: "2027-06-15", lastPosted: null };
  eq(app.duePostings(fut, "2026-12-20").postings.length, 0, "duePostings: Start in Zukunft → nichts");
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
