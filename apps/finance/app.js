/*
   Finanz-Tracker — Daten im localStorage (rein lokal, kein Sync).

   Datenmodell (state):
     categories: [ { id, name, type ("expense"|"income"|"both"), limit } ]
                 limit = Monatslimit in Cent (0 = keins). Für Ausgaben relevant.
     transactions: [ { id, type ("expense"|"income"), amount (Cent, >0),
                       category (id), note (string), date ("YYYY-MM-DD"), createdAt } ]
     budget: { total }   // Gesamt-Monatsbudget für Ausgaben, in Cent (0 = keins)
     updatedAt

   Beträge werden intern als ganze Cent gespeichert (keine Float-Rundungsfehler).

   Sicherheit: Nutzerdaten werden beim Rendern mit escapeHtml maskiert.

   Hinweis: Geräte-Sync und Verschlüsselung sind bewusst NICHT enthalten und
   als spätere Ausbaustufe vorgesehen (die App läuft vollständig lokal).
*/
(function () {
"use strict";

const STORAGE_KEY = "finance-tracker-v1";
const THEME_KEY = "study-tracker-theme"; // geteilt mit dem restlichen Hub
const SCHEMA_VERSION = 1;

/* ---------- Voreingestellte Kategorien (nur beim ersten Start) ---------- */
function defaultCategories() {
  const mk = (name, type) => ({ id: uid(), name, type, limit: 0 });
  return [
    mk("Lebensmittel", "expense"),
    mk("Miete", "expense"),
    mk("Transport", "expense"),
    mk("Freizeit", "expense"),
    mk("Abos", "expense"),
    mk("Sonstiges", "expense"),
    mk("Gehalt", "income"),
    mk("BAföG", "income"),
    mk("Sonstige Einnahmen", "income"),
  ];
}

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    categories: defaultCategories(),
    transactions: [],
    budget: { total: 0 },
    updatedAt: Date.now(),
  };
}

/* ---------- IDs & Helfer ---------- */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Betrag (Nutzereingabe wie "12,50" / "12.5") -> ganze Cent, oder null bei ungültig.
function parseAmount(raw) {
  if (typeof raw === "number") {
    if (!isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100);
  }
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/\s|€/g, "");
  if (!s) return null;
  // Deutsches Format zulassen: Punkt als Tausender, Komma als Dezimaltrenner.
  if (s.indexOf(",") !== -1) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  return n > 0 ? n : null;
}

// Cent -> "1.234,56 €" (de-DE).
function formatCents(cents) {
  const v = (Number(cents) || 0) / 100;
  return v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}

// "YYYY-MM-DD" von einem Date.
function isoOf(d) {
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}
function todayIso() { return isoOf(new Date()); }

// Gültiges ISO-Datum? (robust gegen Import)
function isValidIso(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00").getTime());
}

// "YYYY-MM" eines ISO-Datums.
function monthOf(iso) { return typeof iso === "string" ? iso.slice(0, 7) : ""; }

const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember"];
function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return (MONTH_NAMES[m - 1] || "?") + " " + y;
}
function shiftMonth(ym, delta) {
  let [y, m] = ym.split("-").map(Number);
  m += delta;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return y + "-" + String(m).padStart(2, "0");
}

/* ---------- Persistence & Migration ---------- */
function loadState() {
  let data = null;
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw);
    }
  } catch (e) {
    console.warn("Finanz-Tracker: gespeicherte Daten unlesbar:", e);
  }
  return migrate(data);
}

// Bringt gespeicherte/importierte Daten defensiv auf die aktuelle Form.
// Additiv und idempotent: fehlende Felder auffüllen, ungültige Werte härten.
function migrate(data) {
  if (!data || typeof data !== "object") return defaultState();

  const out = {
    schemaVersion: SCHEMA_VERSION,
    categories: [],
    transactions: [],
    budget: { total: 0 },
    updatedAt: Number(data.updatedAt) || Date.now(),
  };

  // Kategorien
  const cats = Array.isArray(data.categories) ? data.categories : [];
  const seen = new Set();
  cats.forEach((c) => {
    if (!c || typeof c !== "object") return;
    const id = typeof c.id === "string" && c.id ? c.id : uid();
    if (seen.has(id)) return;
    seen.add(id);
    const type = (c.type === "income" || c.type === "both") ? c.type : "expense";
    out.categories.push({
      id,
      name: String(c.name || "Unbenannt").slice(0, 40),
      type,
      limit: clampCents(c.limit),
    });
  });
  // Komplett leer (Erststart oder kaputt) -> Standardkategorien.
  if (out.categories.length === 0) out.categories = defaultCategories();

  const catIds = new Set(out.categories.map((c) => c.id));
  const fallbackCat = out.categories[0].id;

  // Buchungen
  const txs = Array.isArray(data.transactions) ? data.transactions : [];
  txs.forEach((t) => {
    if (!t || typeof t !== "object") return;
    const amount = clampCents(t.amount);
    if (amount <= 0) return;                 // ungültige Buchung verwerfen
    if (!isValidIso(t.date)) return;
    const type = t.type === "income" ? "income" : "expense";
    let category = typeof t.category === "string" ? t.category : "";
    if (!catIds.has(category)) category = fallbackCat;
    out.transactions.push({
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      type,
      amount,
      category,
      note: String(t.note || "").slice(0, 120),
      date: t.date,
      createdAt: Number(t.createdAt) || Date.now(),
    });
  });

  // Budget
  if (data.budget && typeof data.budget === "object") {
    out.budget.total = clampCents(data.budget.total);
  }

  return out;
}

// Beliebigen Eingabewert -> nicht-negative ganze Cent.
function clampCents(v) {
  const n = Math.round(Number(v));
  return isFinite(n) && n > 0 ? n : 0;
}

let state = loadState();

function saveState() {
  state.updatedAt = Date.now();
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    snackbar("Speichern fehlgeschlagen (Browserspeicher voll?).");
    console.warn("saveState fehlgeschlagen:", e);
  }
}

/* ---------- Abgeleitete Werte (reine Funktionen, testbar) ---------- */
// Buchungen eines Monats ("YYYY-MM").
function txInMonth(txs, ym) {
  return (txs || []).filter((t) => monthOf(t.date) === ym);
}
// Summen (Cent) eines Monats: { income, expense, balance }.
function monthTotals(txs, ym) {
  let income = 0, expense = 0;
  txInMonth(txs, ym).forEach((t) => {
    if (t.type === "income") income += t.amount; else expense += t.amount;
  });
  return { income, expense, balance: income - expense };
}
// Ausgaben je Kategorie-Id (Cent) in einem Monat, als Map.
function expenseByCategory(txs, ym) {
  const map = Object.create(null);
  txInMonth(txs, ym).forEach((t) => {
    if (t.type !== "expense") return;
    map[t.category] = (map[t.category] || 0) + t.amount;
  });
  return map;
}

/* ====================================================================
   Ab hier: DOM / UI. In Node (Tests) gibt es kein document -> übersprungen.
   ==================================================================== */
const hasDom = typeof document !== "undefined";

let currentMonth = todayIso().slice(0, 7); // aktuell betrachteter Monat
let txFilter = "";                         // Suchfilter in "Alle Buchungen"
let formType = "expense";                  // Art im Buchungsformular
let editingId = null;                      // id der gerade bearbeiteten Buchung
let undo = null;                           // { tx, index } für "Rückgängig"

/* ---------- Utilities ---------- */
function escapeHtml(str) {
  const s = str == null ? "" : String(str);
  if (!hasDom) {
    // DOM-loser Fallback (z. B. Tests): echte Maskierung statt Rohtext.
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}
function $(sel) { return document.querySelector(sel); }
function catName(id) {
  const c = state.categories.find((x) => x.id === id);
  return c ? c.name : "Unbekannt";
}

/* ---------- Snackbar (mit optionalem Rückgängig) ---------- */
let snackTimer = null;
function snackbar(text, actionLabel, onAction) {
  if (!hasDom) return;
  const bar = $("#snackbar"), txt = $("#snackbar-text"), act = $("#snackbar-action");
  if (!bar) return;
  txt.textContent = text;
  if (actionLabel && typeof onAction === "function") {
    act.textContent = actionLabel;
    act.hidden = false;
    act.onclick = () => { hideSnack(); onAction(); };
  } else {
    act.hidden = true; act.onclick = null;
  }
  bar.hidden = false;
  clearTimeout(snackTimer);
  snackTimer = setTimeout(hideSnack, actionLabel ? 6000 : 3000);
}
function hideSnack() {
  const bar = $("#snackbar");
  if (bar) bar.hidden = true;
}

/* ---------- Theme ---------- */
function getTheme() {
  try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; }
}
function setTheme(mode) {
  try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
  applyTheme();
}
function applyTheme() {
  const t = getTheme();
  const dark = t === "dark" || (t === "auto" && window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

/* ---------- Tabs ---------- */
function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    const on = p.id === name;
    p.hidden = !on;
    p.classList.toggle("active", on);
  });
}

/* ---------- Rendern: Übersicht ---------- */
function renderDashboard() {
  if (!hasDom) return;
  $("#month-label").textContent = monthLabel(currentMonth);

  const totals = monthTotals(state.transactions, currentMonth);
  $("#sum-income").textContent = formatCents(totals.income);
  $("#sum-expense").textContent = formatCents(totals.expense);
  const balEl = $("#sum-balance");
  balEl.textContent = formatCents(totals.balance);
  const balCard = balEl.closest(".summary-card");
  balCard.classList.toggle("neg", totals.balance < 0);
  balCard.classList.toggle("pos", totals.balance > 0);

  renderBudgetOverview(totals);
  renderCategoryChart();
  renderRecent();
}

function renderBudgetOverview(totals) {
  const card = $("#budget-card");
  const total = state.budget.total;
  if (!total) { card.hidden = true; card.innerHTML = ""; return; }
  const spent = totals.expense;
  const pct = Math.min(100, Math.round((spent / total) * 100));
  const over = spent > total;
  const cls = over ? "over" : (pct >= 80 ? "warn" : "");
  const rest = total - spent;
  const restText = rest >= 0
    ? "Noch " + formatCents(rest) + " übrig"
    : formatCents(-rest) + " über dem Budget";
  card.innerHTML =
    '<h3>Monatsbudget</h3>' +
    '<div class="budget-row">' +
      '<div class="budget-line"><span class="b-name">' + escapeHtml(restText) + '</span>' +
      '<span class="b-val">' + escapeHtml(formatCents(spent)) + " / " + escapeHtml(formatCents(total)) + '</span></div>' +
      '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + pct + '%"></div></div>' +
    '</div>';
  card.hidden = false;
}

function renderCategoryChart() {
  const wrap = $("#category-chart");
  const map = expenseByCategory(state.transactions, currentMonth);
  const rows = Object.keys(map)
    .map((id) => ({ id, amount: map[id] }))
    .sort((a, b) => b.amount - a.amount);
  if (!rows.length) {
    wrap.innerHTML = '<p class="empty muted">Keine Ausgaben in diesem Monat.</p>';
    return;
  }
  const max = rows[0].amount;
  wrap.innerHTML = rows.map((r) => {
    const pct = max > 0 ? Math.round((r.amount / max) * 100) : 0;
    return '<div class="cat-row">' +
      '<span class="c-name" title="' + escapeHtml(catName(r.id)) + '">' + escapeHtml(catName(r.id)) + '</span>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
      '<span class="c-amount">' + escapeHtml(formatCents(r.amount)) + '</span>' +
      '</div>';
  }).join("");
}

function renderRecent() {
  const ul = $("#recent-list");
  const rows = txInMonth(state.transactions, currentMonth)
    .slice()
    .sort(sortTx)
    .slice(0, 5);
  if (!rows.length) {
    ul.innerHTML = '<li class="muted empty">Noch keine Buchungen in diesem Monat.</li>';
    return;
  }
  ul.innerHTML = rows.map((t) => txItemHtml(t, false)).join("");
}

/* ---------- Rendern: Buchungen ---------- */
function sortTx(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1; // neueste zuerst
  return (b.createdAt || 0) - (a.createdAt || 0);
}

function txItemHtml(t, withActions) {
  const isIncome = t.type === "income";
  const sign = isIncome ? "+" : "−";
  const icon = isIncome ? "↑" : "↓";
  const dateLabel = new Date(t.date + "T00:00:00").toLocaleDateString("de-DE",
    { day: "2-digit", month: "short" });
  const meta = [escapeHtml(dateLabel)];
  if (t.note) meta.push(escapeHtml(t.note));
  const actions = withActions
    ? '<div class="tx-actions">' +
        '<button type="button" class="edit" data-edit="' + escapeHtml(t.id) + '" title="Bearbeiten" aria-label="Buchung bearbeiten">✎</button>' +
        '<button type="button" class="del" data-del="' + escapeHtml(t.id) + '" title="Löschen" aria-label="Buchung löschen">🗑</button>' +
      '</div>'
    : "";
  return '<li class="tx-item ' + (isIncome ? "income" : "expense") + '">' +
    '<span class="tx-icon" aria-hidden="true">' + icon + '</span>' +
    '<div class="tx-main">' +
      '<div class="tx-cat">' + escapeHtml(catName(t.category)) + '</div>' +
      '<div class="tx-meta">' + meta.join('<span aria-hidden="true">·</span>') + '</div>' +
    '</div>' +
    '<span class="tx-amount ' + (isIncome ? "income" : "expense") + '">' + sign + escapeHtml(formatCents(t.amount)) + '</span>' +
    actions +
    '</li>';
}

function renderTransactions() {
  if (!hasDom) return;
  const ul = $("#tx-list");
  const empty = $("#tx-empty");
  const q = txFilter.trim().toLowerCase();
  let rows = txInMonth(state.transactions, currentMonth).slice().sort(sortTx);
  if (q) {
    rows = rows.filter((t) =>
      catName(t.category).toLowerCase().includes(q) ||
      (t.note || "").toLowerCase().includes(q));
  }
  if (!rows.length) {
    ul.innerHTML = "";
    empty.hidden = false;
    empty.textContent = q ? "Keine Treffer." : "Noch keine Buchungen in diesem Monat.";
    return;
  }
  empty.hidden = true;
  ul.innerHTML = rows.map((t) => txItemHtml(t, true)).join("");
}

// Kategorie-Auswahl im Formular je nach Buchungsart füllen.
function fillCategorySelect() {
  const sel = $("#tx-category");
  if (!sel) return;
  const prev = sel.value;
  const usable = state.categories.filter((c) => c.type === formType || c.type === "both");
  sel.innerHTML = usable.map((c) =>
    '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>').join("");
  if (usable.some((c) => c.id === prev)) sel.value = prev;
}

function setFormType(type) {
  formType = type === "income" ? "income" : "expense";
  $("#tx-type-expense").classList.toggle("active", formType === "expense");
  $("#tx-type-income").classList.toggle("active", formType === "income");
  fillCategorySelect();
}

function resetTxForm() {
  editingId = null;
  $("#tx-id").value = "";
  $("#tx-amount").value = "";
  $("#tx-note").value = "";
  $("#tx-date").value = clampDateToMonth();
  setFormType("expense");
  $("#tx-form-title").textContent = "Neue Buchung";
  $("#tx-submit").textContent = "Hinzufügen";
  $("#tx-cancel").hidden = true;
}

// Default-Datum: heute, aber im betrachteten Monat bleiben (1. des Monats sonst).
function clampDateToMonth() {
  const today = todayIso();
  if (monthOf(today) === currentMonth) return today;
  return currentMonth + "-01";
}

function startEdit(id) {
  const t = state.transactions.find((x) => x.id === id);
  if (!t) return;
  switchTab("transactions");
  editingId = id;
  $("#tx-id").value = id;
  setFormType(t.type);
  $("#tx-amount").value = (t.amount / 100).toFixed(2).replace(".", ",");
  $("#tx-date").value = t.date;
  $("#tx-category").value = t.category;
  $("#tx-note").value = t.note || "";
  $("#tx-form-title").textContent = "Buchung bearbeiten";
  $("#tx-submit").textContent = "Speichern";
  $("#tx-cancel").hidden = false;
  $("#tx-amount").focus();
}

function submitTx(e) {
  e.preventDefault();
  const cents = parseAmount($("#tx-amount").value);
  if (cents == null) { snackbar("Bitte einen gültigen Betrag eingeben."); return; }
  const date = $("#tx-date").value;
  if (!isValidIso(date)) { snackbar("Bitte ein gültiges Datum wählen."); return; }
  const category = $("#tx-category").value;
  if (!category) { snackbar("Bitte eine Kategorie wählen."); return; }
  const note = $("#tx-note").value.trim().slice(0, 120);

  if (editingId) {
    const t = state.transactions.find((x) => x.id === editingId);
    if (t) {
      t.type = formType; t.amount = cents; t.date = date;
      t.category = category; t.note = note;
    }
    snackbar("Buchung aktualisiert.");
  } else {
    state.transactions.push({
      id: uid(), type: formType, amount: cents, category, note,
      date, createdAt: Date.now(),
    });
    snackbar(formType === "income" ? "Einnahme gebucht." : "Ausgabe gebucht.");
  }
  // Betrachteten Monat auf das Buchungsdatum ziehen, damit die Buchung sichtbar ist.
  currentMonth = monthOf(date);
  saveState();
  resetTxForm();
  renderAll();
}

function deleteTx(id) {
  const idx = state.transactions.findIndex((x) => x.id === id);
  if (idx === -1) return;
  const removed = state.transactions[idx];
  state.transactions.splice(idx, 1);
  undo = { tx: removed, index: idx };
  saveState();
  renderAll();
  snackbar("Buchung gelöscht.", "Rückgängig", () => {
    if (!undo) return;
    state.transactions.splice(Math.min(undo.index, state.transactions.length), 0, undo.tx);
    undo = null;
    saveState();
    renderAll();
  });
}

/* ---------- Rendern: Budget ---------- */
function renderBudget() {
  if (!hasDom) return;
  const totalInput = $("#budget-total");
  if (document.activeElement !== totalInput) {
    totalInput.value = state.budget.total ? (state.budget.total / 100).toFixed(2).replace(".", ",") : "";
  }

  const ul = $("#budget-cat-list");
  ul.innerHTML = state.categories.map((c) => {
    const isExpense = c.type !== "income";
    const limitField = isExpense
      ? '<div class="bc-limit"><input type="text" inputmode="decimal" data-cat-limit="' + escapeHtml(c.id) + '" ' +
          'placeholder="Limit €" value="' + (c.limit ? escapeHtml((c.limit / 100).toFixed(2).replace(".", ",")) : "") + '" ' +
          'aria-label="Monatslimit für ' + escapeHtml(c.name) + '" /></div>'
      : '<span class="muted" style="width:120px;text-align:right;font-size:0.8rem">Einnahme</span>';
    return '<li class="budget-cat-item">' +
      '<span class="bc-name">' + escapeHtml(c.name) + '</span>' +
      limitField +
      '<button type="button" class="bc-del" data-cat-del="' + escapeHtml(c.id) + '" title="Kategorie löschen" aria-label="Kategorie ' + escapeHtml(c.name) + ' löschen">🗑</button>' +
      '</li>';
  }).join("");
}

function addCategory(name) {
  const clean = String(name || "").trim().slice(0, 30);
  if (!clean) { snackbar("Bitte einen Namen eingeben."); return false; }
  if (state.categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
    snackbar("Diese Kategorie gibt es schon."); return false;
  }
  state.categories.push({ id: uid(), name: clean, type: "expense", limit: 0 });
  saveState();
  snackbar("Kategorie hinzugefügt.");
  return true;
}

function deleteCategory(id) {
  const c = state.categories.find((x) => x.id === id);
  if (!c) return;
  const used = state.transactions.filter((t) => t.category === id).length;
  if (state.categories.length <= 1) { snackbar("Mindestens eine Kategorie muss bleiben."); return; }
  const doDelete = () => {
    // Buchungen dieser Kategorie auf eine Fallback-Kategorie umhängen,
    // damit keine Buchung „verwaist" (Summen bleiben korrekt).
    const fallback = state.categories.find((x) => x.id !== id && x.type !== "income")
      || state.categories.find((x) => x.id !== id);
    state.transactions.forEach((t) => { if (t.category === id) t.category = fallback.id; });
    state.categories = state.categories.filter((x) => x.id !== id);
    saveState();
    renderAll();
    snackbar("Kategorie gelöscht.");
  };
  if (used > 0) {
    modalConfirm(c.name + " löschen? " + used + (used === 1 ? " Buchung wird" : " Buchungen werden") +
      " auf eine andere Kategorie verschoben.").then((ok) => { if (ok) doDelete(); });
  } else {
    doDelete();
  }
}

// Minimaler Bestätigungsdialog via confirm() (keine Abhängigkeiten).
function modalConfirm(message) {
  return Promise.resolve(hasDom && window.confirm ? window.confirm(message) : true);
}

/* ---------- Einstellungen: Export / Import / Reset ---------- */
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "finanz-tracker-" + todayIso() + ".json";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  snackbar("Daten exportiert.");
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      state = migrate(data);
      saveState();
      currentMonth = todayIso().slice(0, 7);
      renderAll();
      snackbar("Daten importiert.");
    } catch (e) {
      snackbar("Import fehlgeschlagen: ungültige Datei.");
    }
  };
  reader.onerror = () => snackbar("Datei konnte nicht gelesen werden.");
  reader.readAsText(file);
}

function resetData() {
  modalConfirm("Wirklich ALLE Finanzdaten in diesem Browser löschen? Das kann nicht rückgängig gemacht werden.")
    .then((ok) => {
      if (!ok) return;
      state = defaultState();
      saveState();
      currentMonth = todayIso().slice(0, 7);
      renderAll();
      snackbar("Alle Daten zurückgesetzt.");
    });
}

/* ---------- Gesamt-Render ---------- */
function renderAll() {
  renderDashboard();
  renderTransactions();
  renderBudget();
  fillCategorySelect();
}

/* ---------- Initialisierung / Events ---------- */
function init() {
  applyTheme();
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (getTheme() === "auto") applyTheme(); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.addEventListener("click", () => switchTab(b.dataset.tab));
  });

  // Monatsnavigation
  $("#month-prev").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, -1); renderAll(); });
  $("#month-next").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, 1); renderAll(); });

  // Buchungsformular
  $("#tx-type-expense").addEventListener("click", () => setFormType("expense"));
  $("#tx-type-income").addEventListener("click", () => setFormType("income"));
  $("#tx-form").addEventListener("submit", submitTx);
  $("#tx-cancel").addEventListener("click", () => { resetTxForm(); });

  // Suche
  $("#tx-search").addEventListener("input", (e) => { txFilter = e.target.value; renderTransactions(); });

  // Delegation: Bearbeiten/Löschen in beiden Listen
  document.body.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) { startEdit(editBtn.getAttribute("data-edit")); return; }
    const delBtn = e.target.closest("[data-del]");
    if (delBtn) { deleteTx(delBtn.getAttribute("data-del")); return; }
    const catDel = e.target.closest("[data-cat-del]");
    if (catDel) { deleteCategory(catDel.getAttribute("data-cat-del")); return; }
  });

  // Budget: Gesamtbudget
  $("#budget-total").addEventListener("change", (e) => {
    const cents = parseAmount(e.target.value);
    state.budget.total = cents == null ? 0 : cents;
    if (!e.target.value.trim()) state.budget.total = 0;
    saveState();
    renderDashboard();
  });

  // Budget: Kategorie-Limits (Delegation über change)
  $("#budget-cat-list").addEventListener("change", (e) => {
    const input = e.target.closest("[data-cat-limit]");
    if (!input) return;
    const id = input.getAttribute("data-cat-limit");
    const c = state.categories.find((x) => x.id === id);
    if (!c) return;
    const cents = parseAmount(input.value);
    c.limit = (!input.value.trim() || cents == null) ? 0 : cents;
    saveState();
  });

  // Kategorie hinzufügen
  $("#cat-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("#cat-add-name");
    if (addCategory(inp.value)) { inp.value = ""; renderBudget(); fillCategorySelect(); }
  });

  // Einstellungen
  const themeSel = $("#theme-select");
  themeSel.value = getTheme();
  themeSel.addEventListener("change", (e) => setTheme(e.target.value));

  $("#data-export").addEventListener("click", exportData);
  $("#data-import").addEventListener("click", () => $("#data-import-file").click());
  $("#data-import-file").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importData(f);
    e.target.value = "";
  });
  $("#data-reset").addEventListener("click", resetData);

  // Formular vorbereiten und alles rendern
  resetTxForm();
  renderAll();
}

if (hasDom) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}

/* ---------- Export für Tests (Node, ohne DOM) ---------- */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    defaultState, defaultCategories, migrate,
    parseAmount, formatCents, clampCents,
    isoOf, isValidIso, monthOf, monthLabel, shiftMonth,
    txInMonth, monthTotals, expenseByCategory,
    escapeHtml, uid,
  };
}
})();
