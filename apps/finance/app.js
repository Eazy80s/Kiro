/*
   Finanz-Tracker — Daten im localStorage (rein lokal, kein Sync).

   Datenmodell (state), Schema v2:
     accounts: [ { id, name, emoji, color, startBalance (Cent, kann negativ),
                   createdAt } ]
     categories: [ { id, name, type ("expense"|"income"|"both"), budget (Cent) } ]
                 budget = monatlicher Budget-Topf in Cent (0 = keiner). Wird als
                 Restbetrag angezeigt (Topf, von dem Ausgaben abgezogen werden),
                 setzt sich je Kalendermonat zurück. Nur für Ausgaben relevant.
     transactions: [ { id, accountId, type ("expense"|"income"), amount (Cent, >0),
                       category (id), note, date ("YYYY-MM-DD"), createdAt,
                       recurringId (optional: Herkunft aus Dauerauftrag) } ]
     recurring: [ { id, accountId, type, amount, category, note,
                    interval ("monthly"|"quarterly"|"semiannual"|"annual"),
                    dayOfMonth (1..31, auf Monatsende geklemmt),
                    startDate ("YYYY-MM-DD"), lastPosted ("YYYY-MM-DD"|null),
                    active (bool) } ]
     budget: { total }   // Gesamt-Monatsbudget (Rest-Topf), Cent (0 = keiner)
     updatedAt

   Beträge werden intern als ganze Cent gespeichert (keine Float-Rundungsfehler).
   Salden sind selbst erfasst (keine Bankanbindung).

   Sicherheit: Nutzerdaten werden beim Rendern mit escapeHtml maskiert.

   Hinweis: Geräte-Sync und Verschlüsselung sind bewusst NICHT enthalten und
   als spätere Ausbaustufe vorgesehen (die App läuft vollständig lokal).
*/
(function () {
"use strict";

const STORAGE_KEY = "finance-tracker-v1";
const THEME_KEY = "study-tracker-theme"; // geteilt mit dem restlichen Hub
const SCHEMA_VERSION = 2;

const INTERVALS = {
  monthly:    { label: "Monatlich",       months: 1 },
  quarterly:  { label: "Vierteljährlich", months: 3 },
  semiannual: { label: "Halbjährlich",    months: 6 },
  annual:     { label: "Jährlich",        months: 12 },
};
const ACCOUNT_COLORS = ["#4f46e5", "#16a34a", "#dc2626", "#d97706", "#0891b2", "#7c3aed", "#db2777", "#475569"];
const ACCOUNT_EMOJIS = ["🏦", "💳", "💰", "🐷", "💵", "📈", "🎓", "🏠"];

/* ---------- Voreingestellte Daten (nur beim ersten Start) ---------- */
function defaultCategories() {
  const mk = (name, type) => ({ id: uid(), name, type, budget: 0 });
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

function defaultAccount() {
  return { id: uid(), name: "Girokonto", emoji: "🏦", color: ACCOUNT_COLORS[0], startBalance: 0, createdAt: Date.now() };
}

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    accounts: [defaultAccount()],
    categories: defaultCategories(),
    transactions: [],
    recurring: [],
    budget: { total: 0 },
    updatedAt: Date.now(),
  };
}

/* ---------- IDs & Helfer ---------- */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Betrag (Nutzereingabe wie "12,50" / "12.5") -> ganze Cent, oder null bei ungültig.
// allowNegative=true erlaubt Startsalden wie "-150,00".
function parseAmount(raw, allowNegative) {
  if (typeof raw === "number") {
    if (!isFinite(raw) || raw === 0) return null;
    if (!allowNegative && raw < 0) return null;
    return Math.round(raw * 100);
  }
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/\s|€/g, "");
  if (!s) return null;
  let neg = false;
  if (s[0] === "-") { neg = true; s = s.slice(1); }
  if (s.indexOf(",") !== -1) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  let n = Math.round(parseFloat(s) * 100);
  if (neg) n = -n;
  if (n === 0) return null;
  if (!allowNegative && n < 0) return null;
  return n;
}

// Wie parseAmount, erlaubt aber 0 (für Startsaldo / Budget: "0" ist gültig).
function parseAmountOrZero(raw, allowNegative) {
  if (typeof raw === "string" && raw.trim() === "0") return 0;
  if (typeof raw === "number" && raw === 0) return 0;
  const n = parseAmount(raw, allowNegative);
  return n;
}

// Cent -> "1.234,56 €" (de-DE).
function formatCents(cents) {
  const v = (Number(cents) || 0) / 100;
  return v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
// Cent -> "+1.234,56 €" / "−1.234,56 €" (mit Vorzeichen, für Salden).
function formatSigned(cents) {
  const n = Number(cents) || 0;
  const sign = n < 0 ? "−" : "+";
  return sign + formatCents(Math.abs(n));
}

// "YYYY-MM-DD" von einem Date.
function isoOf(d) {
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}
function todayIso() { return isoOf(new Date()); }

function isValidIso(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00").getTime());
}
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
// Letzter Tag eines Monats (1..31). y, m (1..12).
function lastDayOfMonth(y, m) { return new Date(y, m, 0).getDate(); }
// Datum im Monat ym ("YYYY-MM") am gewünschten Tag, auf Monatsende geklemmt.
function dateInMonth(ym, day) {
  const [y, m] = ym.split("-").map(Number);
  const d = Math.min(Math.max(1, day), lastDayOfMonth(y, m));
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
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

// Beliebiger Eingabewert -> nicht-negative ganze Cent (für Budget).
function clampCents(v) {
  const n = Math.round(Number(v));
  return isFinite(n) && n > 0 ? n : 0;
}
// Beliebiger Eingabewert -> ganze Cent, Vorzeichen erlaubt (für Startsaldo).
function clampSignedCents(v) {
  const n = Math.round(Number(v));
  return isFinite(n) ? n : 0;
}

// Bringt gespeicherte/importierte Daten defensiv auf die aktuelle Form.
// Additiv und idempotent. Deckt auch Schema v1 ab (ohne Konten/Daueraufträge,
// mit category.limit statt budget).
function migrate(data) {
  if (!data || typeof data !== "object") return defaultState();

  const out = {
    schemaVersion: SCHEMA_VERSION,
    accounts: [],
    categories: [],
    transactions: [],
    recurring: [],
    budget: { total: 0 },
    updatedAt: Number(data.updatedAt) || Date.now(),
  };

  // --- Konten ---
  const accs = Array.isArray(data.accounts) ? data.accounts : [];
  const seenAcc = new Set();
  accs.forEach((a, i) => {
    if (!a || typeof a !== "object") return;
    const id = typeof a.id === "string" && a.id ? a.id : uid();
    if (seenAcc.has(id)) return;
    seenAcc.add(id);
    out.accounts.push({
      id,
      name: String(a.name || "Konto").slice(0, 40),
      emoji: typeof a.emoji === "string" && a.emoji ? a.emoji.slice(0, 4) : ACCOUNT_EMOJIS[i % ACCOUNT_EMOJIS.length],
      color: sanitizeHexColor(a.color) || ACCOUNT_COLORS[i % ACCOUNT_COLORS.length],
      startBalance: clampSignedCents(a.startBalance),
      createdAt: Number(a.createdAt) || Date.now(),
    });
  });
  if (out.accounts.length === 0) out.accounts = [defaultAccount()];
  const accIds = new Set(out.accounts.map((a) => a.id));
  const fallbackAcc = out.accounts[0].id;

  // --- Kategorien (limit -> budget migrieren) ---
  const cats = Array.isArray(data.categories) ? data.categories : [];
  const seenCat = new Set();
  cats.forEach((c) => {
    if (!c || typeof c !== "object") return;
    const id = typeof c.id === "string" && c.id ? c.id : uid();
    if (seenCat.has(id)) return;
    seenCat.add(id);
    const type = (c.type === "income" || c.type === "both") ? c.type : "expense";
    // v1 nutzte `limit`, v2 nutzt `budget` (gleiche Bedeutung: Cent/Monat).
    const budget = clampCents(c.budget != null ? c.budget : c.limit);
    out.categories.push({ id, name: String(c.name || "Unbenannt").slice(0, 40), type, budget });
  });
  if (out.categories.length === 0) out.categories = defaultCategories();
  const catIds = new Set(out.categories.map((c) => c.id));
  const fallbackCat = out.categories[0].id;

  // --- Buchungen ---
  const txs = Array.isArray(data.transactions) ? data.transactions : [];
  txs.forEach((t) => {
    if (!t || typeof t !== "object") return;
    const amount = clampCents(t.amount);
    if (amount <= 0) return;
    if (!isValidIso(t.date)) return;
    const type = t.type === "income" ? "income" : "expense";
    let category = typeof t.category === "string" ? t.category : "";
    if (!catIds.has(category)) category = fallbackCat;
    let accountId = typeof t.accountId === "string" ? t.accountId : "";
    if (!accIds.has(accountId)) accountId = fallbackAcc; // v1-Buchungen -> Standardkonto
    out.transactions.push({
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      accountId, type, amount, category,
      note: String(t.note || "").slice(0, 120),
      date: t.date,
      createdAt: Number(t.createdAt) || Date.now(),
      recurringId: typeof t.recurringId === "string" ? t.recurringId : null,
    });
  });

  // --- Daueraufträge ---
  const recs = Array.isArray(data.recurring) ? data.recurring : [];
  recs.forEach((r) => {
    if (!r || typeof r !== "object") return;
    const amount = clampCents(r.amount);
    if (amount <= 0) return;
    const interval = INTERVALS[r.interval] ? r.interval : "monthly";
    const startDate = isValidIso(r.startDate) ? r.startDate : todayIso();
    let category = typeof r.category === "string" ? r.category : "";
    if (!catIds.has(category)) category = fallbackCat;
    let accountId = typeof r.accountId === "string" ? r.accountId : "";
    if (!accIds.has(accountId)) accountId = fallbackAcc;
    let day = Math.round(Number(r.dayOfMonth));
    if (!(day >= 1 && day <= 31)) day = Number(startDate.slice(8, 10)) || 1;
    out.recurring.push({
      id: typeof r.id === "string" && r.id ? r.id : uid(),
      accountId,
      type: r.type === "income" ? "income" : "expense",
      amount, category,
      note: String(r.note || "").slice(0, 120),
      interval, dayOfMonth: day, startDate,
      lastPosted: isValidIso(r.lastPosted) ? r.lastPosted : null,
      active: r.active !== false,
    });
  });

  // --- Budget (Gesamt-Topf) ---
  if (data.budget && typeof data.budget === "object") {
    out.budget.total = clampCents(data.budget.total);
  }

  return out;
}

// Nur echte #rrggbb/#rgb-Hex-Farben zulassen; sonst null.
function sanitizeHexColor(raw) {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : null;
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

/* ---------- Daueraufträge: fällige Buchungen nachtragen ---------- */
// Alle fälligen Vorkommen eines Dauerauftrags von (lastPosted|startDate) bis
// einschließlich `todayIso` erzeugen. Reine Funktion -> gut testbar.
// Gibt ein Array neuer Buchungen zurück und den neuen lastPosted-Wert.
function duePostings(rec, todayStr) {
  const out = [];
  if (!rec || rec.active === false) return { postings: out, lastPosted: rec ? rec.lastPosted : null };
  const stepMonths = INTERVALS[rec.interval].months;

  // Startmonat: der Monat von startDate.
  let ym = monthOf(rec.startDate);
  // Wenn schon mal gebucht, beim Monat NACH lastPosted fortsetzen.
  if (rec.lastPosted) {
    ym = shiftMonth(monthOf(rec.lastPosted), stepMonths);
  }

  let lastPosted = rec.lastPosted;
  let guard = 0;
  while (guard++ < 1200) {
    const dateStr = dateInMonth(ym, rec.dayOfMonth);
    if (dateStr > todayStr) break;          // Zukunft -> noch nicht fällig
    if (dateStr >= rec.startDate) {         // nicht vor dem Startdatum buchen
      out.push({
        id: uid(),
        accountId: rec.accountId,
        type: rec.type,
        amount: rec.amount,
        category: rec.category,
        note: rec.note,
        date: dateStr,
        createdAt: Date.now(),
        recurringId: rec.id,
      });
      lastPosted = dateStr;
    }
    ym = shiftMonth(ym, stepMonths);
  }
  return { postings: out, lastPosted };
}

// Alle Daueraufträge abarbeiten, neue Buchungen in den State legen.
// Gibt die Anzahl neu erzeugter Buchungen zurück.
function applyRecurring(todayStr) {
  let added = 0;
  (state.recurring || []).forEach((rec) => {
    const { postings, lastPosted } = duePostings(rec, todayStr);
    if (postings.length) {
      state.transactions.push(...postings);
      rec.lastPosted = lastPosted;
      added += postings.length;
    }
  });
  if (added) saveState();
  return added;
}

/* ---------- Abgeleitete Werte (reine Funktionen, testbar) ---------- */
function txInMonth(txs, ym) {
  return (txs || []).filter((t) => monthOf(t.date) === ym);
}
// Nach Konto filtern (accId leer/null -> alle).
function txForAccount(txs, accId) {
  if (!accId) return txs || [];
  return (txs || []).filter((t) => t.accountId === accId);
}
function monthTotals(txs, ym) {
  let income = 0, expense = 0;
  txInMonth(txs, ym).forEach((t) => {
    if (t.type === "income") income += t.amount; else expense += t.amount;
  });
  return { income, expense, balance: income - expense };
}
function expenseByCategory(txs, ym) {
  const map = Object.create(null);
  txInMonth(txs, ym).forEach((t) => {
    if (t.type !== "expense") return;
    map[t.category] = (map[t.category] || 0) + t.amount;
  });
  return map;
}
// Aktueller Saldo eines Kontos = Startsaldo + Einnahmen − Ausgaben (alle Monate).
function accountBalance(accounts, txs, accId) {
  const acc = (accounts || []).find((a) => a.id === accId);
  let bal = acc ? acc.startBalance : 0;
  (txs || []).forEach((t) => {
    if (t.accountId !== accId) return;
    bal += t.type === "income" ? t.amount : -t.amount;
  });
  return bal;
}
// Gesamtsumme über alle Konten.
function totalBalance(accounts, txs) {
  return (accounts || []).reduce((sum, a) => sum + accountBalance(accounts, txs, a.id), 0);
}

/* ====================================================================
   Ab hier: DOM / UI.
   ==================================================================== */
const hasDom = typeof document !== "undefined";

let currentMonth = todayIso().slice(0, 7);
let currentAccountId = null;   // null = Konten-Startseite; sonst Konto-Detail
let txFilter = "";
let formType = "expense";
let editingId = null;
let undo = null;

/* ---------- Utilities ---------- */
function escapeHtml(str) {
  const s = str == null ? "" : String(str);
  if (!hasDom) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}
function $(sel) { return document.querySelector(sel); }
function catName(id) { const c = state.categories.find((x) => x.id === id); return c ? c.name : "Unbekannt"; }
function accById(id) { return state.accounts.find((a) => a.id === id) || null; }
function accName(id) { const a = accById(id); return a ? a.name : "—"; }

/* ---------- Snackbar ---------- */
let snackTimer = null;
function snackbar(text, actionLabel, onAction) {
  if (!hasDom) return;
  const bar = $("#snackbar"), txt = $("#snackbar-text"), act = $("#snackbar-action");
  if (!bar) return;
  txt.textContent = text;
  if (actionLabel && typeof onAction === "function") {
    act.textContent = actionLabel; act.hidden = false;
    act.onclick = () => { hideSnack(); onAction(); };
  } else { act.hidden = true; act.onclick = null; }
  bar.hidden = false;
  clearTimeout(snackTimer);
  snackTimer = setTimeout(hideSnack, actionLabel ? 6000 : 3000);
}
function hideSnack() { const bar = $("#snackbar"); if (bar) bar.hidden = true; }

/* ---------- Theme ---------- */
function getTheme() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } }
function setTheme(mode) { try { localStorage.setItem(THEME_KEY, mode); } catch (e) {} applyTheme(); }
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

/* ====================================================================
   ÜBERSICHT: Konten-Startseite ODER Konto-Detail (je nach currentAccountId)
   ==================================================================== */
function renderDashboard() {
  if (!hasDom) return;
  if (currentAccountId && accById(currentAccountId)) renderAccountDetail();
  else renderAccountsHome();
}

/* ---------- Konten-Startseite ---------- */
function renderAccountsHome() {
  $("#accounts-home").hidden = false;
  $("#account-detail").hidden = true;

  const txs = state.transactions;
  const list = $("#accounts-list");
  list.innerHTML = state.accounts.map((a) => {
    const bal = accountBalance(state.accounts, txs, a.id);
    return '<li class="acc-row" data-open-account="' + escapeHtml(a.id) + '" role="button" tabindex="0" ' +
      'aria-label="Konto ' + escapeHtml(a.name) + ' öffnen">' +
      '<span class="acc-badge" style="background:' + escapeHtml(a.color) + '">' + escapeHtml(a.emoji) + '</span>' +
      '<span class="acc-name">' + escapeHtml(a.name) + '</span>' +
      '<span class="acc-bal ' + (bal < 0 ? "neg" : "") + '">' + escapeHtml(formatCents(bal)) + '</span>' +
      '<span class="acc-chev" aria-hidden="true">›</span>' +
      '</li>';
  }).join("");

  // „Alle Buchungen" (Summe aller Konten-Salden)
  const all = totalBalance(state.accounts, txs);
  $("#all-balance").textContent = formatCents(all);
  $("#total-balance").textContent = formatCents(all);
}

/* ---------- Konto-Detail ---------- */
function renderAccountDetail() {
  $("#accounts-home").hidden = true;
  $("#account-detail").hidden = false;

  const acc = accById(currentAccountId);
  const accTx = txForAccount(state.transactions, currentAccountId);

  $("#detail-emoji").textContent = acc.emoji;
  $("#detail-emoji").style.background = acc.color;
  $("#detail-name").textContent = acc.name;
  $("#detail-balance").textContent = formatCents(accountBalance(state.accounts, state.transactions, currentAccountId));
  $("#detail-month-label").textContent = monthLabel(currentMonth);

  const totals = monthTotals(accTx, currentMonth);
  $("#detail-income").textContent = formatCents(totals.income);
  $("#detail-expense").textContent = formatCents(totals.expense);
  const balEl = $("#detail-saldo");
  balEl.textContent = formatSigned(totals.balance);
  balEl.closest(".summary-card").classList.toggle("neg", totals.balance < 0);
  balEl.closest(".summary-card").classList.toggle("pos", totals.balance > 0);

  renderBudgetOverview(accTx);
  renderCategoryChart(accTx);
  renderDetailTx(accTx);
}

// Budget-Töpfe als RESTBETRAG (Gesamt + je Kategorie), monatlich.
function renderBudgetOverview(accTx) {
  const card = $("#budget-card");
  const rows = [];

  // Gesamt-Topf (über ALLE Konten im Monat, nicht nur dieses — Budget ist global).
  const monthAll = txInMonth(state.transactions, currentMonth);
  if (state.budget.total > 0) {
    const spent = monthAll.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    rows.push(budgetRowHtml("Gesamt", state.budget.total, spent));
  }
  // Je Kategorie mit gesetztem Budget.
  const byCat = expenseByCategory(state.transactions, currentMonth);
  state.categories.forEach((c) => {
    if (c.type === "income" || !c.budget) return;
    rows.push(budgetRowHtml(c.name, c.budget, byCat[c.id] || 0));
  });

  if (!rows.length) { card.hidden = true; card.innerHTML = ""; return; }
  card.innerHTML = '<h3>Budget (verbleibend diesen Monat)</h3>' + rows.join("");
  card.hidden = false;
}

// Ein Budget-Topf als Restbetrag: voller Balken = voll, leert sich mit Ausgaben.
function budgetRowHtml(name, budget, spent) {
  const rest = budget - spent;
  const restPct = Math.max(0, Math.min(100, Math.round((rest / budget) * 100)));
  const over = rest < 0;
  const low = !over && restPct <= 20;
  const cls = over ? "over" : (low ? "warn" : "");
  const restText = over
    ? formatCents(-rest) + " über Budget"
    : formatCents(rest) + " übrig";
  return '<div class="budget-row">' +
    '<div class="budget-line">' +
      '<span class="b-name">' + escapeHtml(name) + '</span>' +
      '<span class="b-val"><strong class="' + (over ? "neg" : "") + '">' + escapeHtml(restText) + '</strong> / ' + escapeHtml(formatCents(budget)) + '</span>' +
    '</div>' +
    '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + restPct + '%"></div></div>' +
    '</div>';
}

function renderCategoryChart(accTx) {
  const wrap = $("#category-chart");
  const map = expenseByCategory(accTx, currentMonth);
  const rows = Object.keys(map).map((id) => ({ id, amount: map[id] })).sort((a, b) => b.amount - a.amount);
  if (!rows.length) { wrap.innerHTML = '<p class="empty muted">Keine Ausgaben in diesem Monat.</p>'; return; }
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

function renderDetailTx(accTx) {
  const ul = $("#detail-tx-list");
  const empty = $("#detail-tx-empty");
  const q = txFilter.trim().toLowerCase();
  let rows = txInMonth(accTx, currentMonth).slice().sort(sortTx);
  if (q) {
    rows = rows.filter((t) => catName(t.category).toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q));
  }
  if (!rows.length) {
    ul.innerHTML = "";
    empty.hidden = false;
    empty.textContent = q ? "Keine Treffer." : "Keine Buchungen in diesem Monat.";
    return;
  }
  empty.hidden = true;
  ul.innerHTML = rows.map((t) => txItemHtml(t, true, false)).join("");
}

/* ---------- Buchungs-Item ---------- */
function sortTx(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return (b.createdAt || 0) - (a.createdAt || 0);
}
function txItemHtml(t, withActions, showAccount) {
  const isIncome = t.type === "income";
  const sign = isIncome ? "+" : "−";
  const icon = isIncome ? "↑" : "↓";
  const dateLabel = new Date(t.date + "T00:00:00").toLocaleDateString("de-DE", { day: "2-digit", month: "short" });
  const meta = [escapeHtml(dateLabel)];
  if (showAccount) meta.push(escapeHtml(accName(t.accountId)));
  if (t.note) meta.push(escapeHtml(t.note));
  if (t.recurringId) meta.push('<span class="tx-tag" title="Aus Dauerauftrag">🔁 Dauerauftrag</span>');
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

/* ====================================================================
   BUCHUNGEN (Formular + Liste aller Buchungen)
   ==================================================================== */
function renderTransactions() {
  if (!hasDom) return;
  const ul = $("#tx-list");
  const empty = $("#tx-empty");
  const q = txFilter.trim().toLowerCase();
  let rows = txInMonth(state.transactions, currentMonth).slice().sort(sortTx);
  if (q) {
    rows = rows.filter((t) =>
      catName(t.category).toLowerCase().includes(q) ||
      accName(t.accountId).toLowerCase().includes(q) ||
      (t.note || "").toLowerCase().includes(q));
  }
  if (!rows.length) {
    ul.innerHTML = "";
    empty.hidden = false;
    empty.textContent = q ? "Keine Treffer." : "Noch keine Buchungen in diesem Monat.";
    return;
  }
  empty.hidden = true;
  ul.innerHTML = rows.map((t) => txItemHtml(t, true, true)).join("");
}

function fillCategorySelect() {
  const sel = $("#tx-category");
  if (!sel) return;
  const prev = sel.value;
  const usable = state.categories.filter((c) => c.type === formType || c.type === "both");
  sel.innerHTML = usable.map((c) => '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>').join("");
  if (usable.some((c) => c.id === prev)) sel.value = prev;
}
function fillAccountSelect(sel, selectedId) {
  if (!sel) return;
  sel.innerHTML = state.accounts.map((a) =>
    '<option value="' + escapeHtml(a.id) + '">' + escapeHtml(a.emoji + " " + a.name) + '</option>').join("");
  if (selectedId && state.accounts.some((a) => a.id === selectedId)) sel.value = selectedId;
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
  // Konto vorbelegen: aktuelles Detail-Konto, sonst erstes Konto.
  fillAccountSelect($("#tx-account"), currentAccountId || (state.accounts[0] && state.accounts[0].id));
  setFormType("expense");
  $("#tx-form-title").textContent = "Neue Buchung";
  $("#tx-submit").textContent = "Hinzufügen";
  $("#tx-cancel").hidden = true;
}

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
  fillAccountSelect($("#tx-account"), t.accountId);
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
  const accountId = $("#tx-account").value;
  if (!accById(accountId)) { snackbar("Bitte ein Konto wählen."); return; }
  const note = $("#tx-note").value.trim().slice(0, 120);

  if (editingId) {
    const t = state.transactions.find((x) => x.id === editingId);
    if (t) { t.type = formType; t.amount = cents; t.date = date; t.category = category; t.note = note; t.accountId = accountId; }
    snackbar("Buchung aktualisiert.");
  } else {
    state.transactions.push({ id: uid(), accountId, type: formType, amount: cents, category, note, date, createdAt: Date.now(), recurringId: null });
    snackbar(formType === "income" ? "Einnahme gebucht." : "Ausgabe gebucht.");
  }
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
    undo = null; saveState(); renderAll();
  });
}

/* ====================================================================
   KONTEN verwalten (Hinzufügen/Bearbeiten/Löschen)
   ==================================================================== */
function renderAccountManager() {
  if (!hasDom) return;
  const ul = $("#account-manage-list");
  ul.innerHTML = state.accounts.map((a) => {
    const bal = accountBalance(state.accounts, state.transactions, a.id);
    return '<li class="manage-row">' +
      '<span class="acc-badge sm" style="background:' + escapeHtml(a.color) + '">' + escapeHtml(a.emoji) + '</span>' +
      '<span class="manage-name">' + escapeHtml(a.name) + '<span class="manage-sub">Saldo ' + escapeHtml(formatCents(bal)) + '</span></span>' +
      '<button type="button" class="icon-mini" data-acc-edit="' + escapeHtml(a.id) + '" title="Bearbeiten" aria-label="Konto bearbeiten">✎</button>' +
      '<button type="button" class="icon-mini del" data-acc-del="' + escapeHtml(a.id) + '" title="Löschen" aria-label="Konto löschen">🗑</button>' +
      '</li>';
  }).join("");
}

let editingAccountId = null;
function openAccountForm(id) {
  editingAccountId = id || null;
  const a = id ? accById(id) : null;
  $("#acc-form-title").textContent = a ? "Konto bearbeiten" : "Neues Konto";
  $("#acc-name").value = a ? a.name : "";
  $("#acc-start").value = a && a.startBalance ? (a.startBalance / 100).toFixed(2).replace(".", ",") : "";
  // Emoji- und Farb-Auswahl aufbauen
  const emojiWrap = $("#acc-emoji-choices");
  const chosenEmoji = a ? a.emoji : ACCOUNT_EMOJIS[0];
  emojiWrap.innerHTML = ACCOUNT_EMOJIS.map((em) =>
    '<button type="button" class="emoji-choice' + (em === chosenEmoji ? " active" : "") + '" data-emoji="' + escapeHtml(em) + '">' + escapeHtml(em) + '</button>').join("");
  const colorWrap = $("#acc-color-choices");
  const chosenColor = a ? a.color : ACCOUNT_COLORS[0];
  colorWrap.innerHTML = ACCOUNT_COLORS.map((col) =>
    '<button type="button" class="color-choice' + (col === chosenColor ? " active" : "") + '" data-color="' + escapeHtml(col) + '" style="background:' + escapeHtml(col) + '" aria-label="Farbe"></button>').join("");
  $("#acc-dialog").hidden = false;
  $("#acc-name").focus();
}
function closeAccountForm() { $("#acc-dialog").hidden = true; editingAccountId = null; }

function saveAccountForm(e) {
  e.preventDefault();
  const name = $("#acc-name").value.trim().slice(0, 40);
  if (!name) { snackbar("Bitte einen Kontonamen eingeben."); return; }
  const start = parseAmountOrZero($("#acc-start").value, true);
  const emoji = (document.querySelector("#acc-emoji-choices .emoji-choice.active") || {}).dataset?.emoji || ACCOUNT_EMOJIS[0];
  const color = (document.querySelector("#acc-color-choices .color-choice.active") || {}).dataset?.color || ACCOUNT_COLORS[0];
  if (editingAccountId) {
    const a = accById(editingAccountId);
    if (a) { a.name = name; a.startBalance = start == null ? 0 : start; a.emoji = emoji; a.color = color; }
    snackbar("Konto gespeichert.");
  } else {
    state.accounts.push({ id: uid(), name, emoji, color, startBalance: start == null ? 0 : start, createdAt: Date.now() });
    snackbar("Konto hinzugefügt.");
  }
  closeAccountForm();
  saveState();
  renderAll();
}

function deleteAccount(id) {
  if (state.accounts.length <= 1) { snackbar("Mindestens ein Konto muss bleiben."); return; }
  const a = accById(id);
  if (!a) return;
  const count = state.transactions.filter((t) => t.accountId === id).length;
  const doDelete = () => {
    const fallback = state.accounts.find((x) => x.id !== id).id;
    state.transactions.forEach((t) => { if (t.accountId === id) t.accountId = fallback; });
    state.recurring.forEach((r) => { if (r.accountId === id) r.accountId = fallback; });
    state.accounts = state.accounts.filter((x) => x.id !== id);
    if (currentAccountId === id) currentAccountId = null;
    saveState(); renderAll();
    snackbar("Konto gelöscht.");
  };
  if (count > 0) {
    modalConfirm(a.name + " löschen? " + count + (count === 1 ? " Buchung wird" : " Buchungen werden") +
      " auf ein anderes Konto verschoben.").then((ok) => { if (ok) doDelete(); });
  } else { doDelete(); }
}

/* ====================================================================
   DAUERAUFTRÄGE verwalten
   ==================================================================== */
function renderRecurring() {
  if (!hasDom) return;
  const ul = $("#recurring-list");
  if (!state.recurring.length) {
    ul.innerHTML = '<li class="muted empty">Noch keine Daueraufträge.</li>';
    return;
  }
  ul.innerHTML = state.recurring.slice().sort((a, b) => a.dayOfMonth - b.dayOfMonth).map((r) => {
    const sign = r.type === "income" ? "+" : "−";
    const next = nextDueDate(r);
    return '<li class="rec-item ' + (r.active ? "" : "inactive") + '">' +
      '<div class="rec-main">' +
        '<div class="rec-title">' + sign + escapeHtml(formatCents(r.amount)) + ' · ' + escapeHtml(catName(r.category)) + '</div>' +
        '<div class="rec-meta">' + escapeHtml(INTERVALS[r.interval].label) + ' · Tag ' + r.dayOfMonth +
          ' · ' + escapeHtml(accName(r.accountId)) +
          (r.note ? ' · ' + escapeHtml(r.note) : "") +
          (next ? ' · nächste: ' + escapeHtml(new Date(next + "T00:00:00").toLocaleDateString("de-DE")) : " · beendet") +
        '</div>' +
      '</div>' +
      '<button type="button" class="icon-mini" data-rec-toggle="' + escapeHtml(r.id) + '" title="' + (r.active ? "Pausieren" : "Aktivieren") + '">' + (r.active ? "⏸" : "▶") + '</button>' +
      '<button type="button" class="icon-mini" data-rec-edit="' + escapeHtml(r.id) + '" title="Bearbeiten">✎</button>' +
      '<button type="button" class="icon-mini del" data-rec-del="' + escapeHtml(r.id) + '" title="Löschen">🗑</button>' +
      '</li>';
  }).join("");
}

// Nächstes zukünftiges Fälligkeitsdatum (Anzeige). Null, wenn nichts mehr ansteht.
function nextDueDate(r) {
  const step = INTERVALS[r.interval].months;
  let ym = r.lastPosted ? shiftMonth(monthOf(r.lastPosted), step) : monthOf(r.startDate);
  for (let i = 0; i < 1200; i++) {
    const d = dateInMonth(ym, r.dayOfMonth);
    if (d >= r.startDate && d > todayIso()) return d;
    if (d >= r.startDate && !r.lastPosted && d >= todayIso()) return d;
    ym = shiftMonth(ym, step);
  }
  return null;
}

let editingRecId = null;
function openRecForm(id) {
  editingRecId = id || null;
  const r = id ? state.recurring.find((x) => x.id === id) : null;
  $("#rec-form-title").textContent = r ? "Dauerauftrag bearbeiten" : "Neuer Dauerauftrag";
  $("#rec-amount").value = r ? (r.amount / 100).toFixed(2).replace(".", ",") : "";
  $("#rec-note").value = r ? (r.note || "") : "";
  $("#rec-day").value = r ? r.dayOfMonth : (new Date().getDate());
  // Typ
  recFormType = r ? r.type : "expense";
  $("#rec-type-expense").classList.toggle("active", recFormType === "expense");
  $("#rec-type-income").classList.toggle("active", recFormType === "income");
  fillRecCategorySelect();
  if (r) $("#rec-category").value = r.category;
  fillAccountSelect($("#rec-account"), r ? r.accountId : (state.accounts[0] && state.accounts[0].id));
  $("#rec-interval").value = r ? r.interval : "monthly";
  $("#rec-start").value = r ? r.startDate : todayIso();
  $("#rec-dialog").hidden = false;
  $("#rec-amount").focus();
}
function closeRecForm() { $("#rec-dialog").hidden = true; editingRecId = null; }

let recFormType = "expense";
function setRecFormType(type) {
  recFormType = type === "income" ? "income" : "expense";
  $("#rec-type-expense").classList.toggle("active", recFormType === "expense");
  $("#rec-type-income").classList.toggle("active", recFormType === "income");
  fillRecCategorySelect();
}
function fillRecCategorySelect() {
  const sel = $("#rec-category");
  if (!sel) return;
  const prev = sel.value;
  const usable = state.categories.filter((c) => c.type === recFormType || c.type === "both");
  sel.innerHTML = usable.map((c) => '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>').join("");
  if (usable.some((c) => c.id === prev)) sel.value = prev;
}

function saveRecForm(e) {
  e.preventDefault();
  const amount = parseAmount($("#rec-amount").value);
  if (amount == null) { snackbar("Bitte einen gültigen Betrag eingeben."); return; }
  const category = $("#rec-category").value;
  if (!category) { snackbar("Bitte eine Kategorie wählen."); return; }
  const accountId = $("#rec-account").value;
  if (!accById(accountId)) { snackbar("Bitte ein Konto wählen."); return; }
  const interval = INTERVALS[$("#rec-interval").value] ? $("#rec-interval").value : "monthly";
  const startDate = isValidIso($("#rec-start").value) ? $("#rec-start").value : todayIso();
  let day = Math.round(Number($("#rec-day").value));
  if (!(day >= 1 && day <= 31)) day = Number(startDate.slice(8, 10)) || 1;
  const note = $("#rec-note").value.trim().slice(0, 120);

  if (editingRecId) {
    const r = state.recurring.find((x) => x.id === editingRecId);
    if (r) {
      // Bei geänderten Serienparametern lastPosted belassen; nur Felder updaten.
      r.type = recFormType; r.amount = amount; r.category = category; r.accountId = accountId;
      r.interval = interval; r.dayOfMonth = day; r.startDate = startDate; r.note = note;
    }
    snackbar("Dauerauftrag gespeichert.");
  } else {
    state.recurring.push({
      id: uid(), accountId, type: recFormType, amount, category, note,
      interval, dayOfMonth: day, startDate, lastPosted: null, active: true,
    });
    snackbar("Dauerauftrag angelegt.");
  }
  closeRecForm();
  // Direkt fällige Vorkommen nachtragen (z. B. Startdatum in der Vergangenheit).
  applyRecurring(todayIso());
  saveState();
  renderAll();
}

function toggleRecurring(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  r.active = !r.active;
  saveState();
  renderRecurring();
  snackbar(r.active ? "Dauerauftrag aktiviert." : "Dauerauftrag pausiert.");
}
function deleteRecurring(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  modalConfirm("Dauerauftrag löschen? Bereits erzeugte Buchungen bleiben erhalten.").then((ok) => {
    if (!ok) return;
    state.recurring = state.recurring.filter((x) => x.id !== id);
    saveState(); renderRecurring();
    snackbar("Dauerauftrag gelöscht.");
  });
}

/* ====================================================================
   BUDGET-Einstellungen (Töpfe)
   ==================================================================== */
function renderBudget() {
  if (!hasDom) return;
  const totalInput = $("#budget-total");
  if (document.activeElement !== totalInput) {
    totalInput.value = state.budget.total ? (state.budget.total / 100).toFixed(2).replace(".", ",") : "";
  }
  const ul = $("#budget-cat-list");
  ul.innerHTML = state.categories.map((c) => {
    const isExpense = c.type !== "income";
    const field = isExpense
      ? '<div class="bc-limit"><input type="text" inputmode="decimal" data-cat-budget="' + escapeHtml(c.id) + '" ' +
          'placeholder="Topf €/Monat" value="' + (c.budget ? escapeHtml((c.budget / 100).toFixed(2).replace(".", ",")) : "") + '" ' +
          'aria-label="Monatsbudget für ' + escapeHtml(c.name) + '" /></div>'
      : '<span class="muted" style="width:120px;text-align:right;font-size:0.8rem">Einnahme</span>';
    return '<li class="budget-cat-item">' +
      '<span class="bc-name">' + escapeHtml(c.name) + '</span>' +
      field +
      '<button type="button" class="bc-del" data-cat-del="' + escapeHtml(c.id) + '" title="Kategorie löschen" aria-label="Kategorie ' + escapeHtml(c.name) + ' löschen">🗑</button>' +
      '</li>';
  }).join("");
}

function addCategory(name) {
  const clean = String(name || "").trim().slice(0, 30);
  if (!clean) { snackbar("Bitte einen Namen eingeben."); return false; }
  if (state.categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) { snackbar("Diese Kategorie gibt es schon."); return false; }
  state.categories.push({ id: uid(), name: clean, type: "expense", budget: 0 });
  saveState();
  snackbar("Kategorie hinzugefügt.");
  return true;
}
function deleteCategory(id) {
  const c = state.categories.find((x) => x.id === id);
  if (!c) return;
  if (state.categories.length <= 1) { snackbar("Mindestens eine Kategorie muss bleiben."); return; }
  const used = state.transactions.filter((t) => t.category === id).length;
  const doDelete = () => {
    const fallback = state.categories.find((x) => x.id !== id && x.type !== "income") || state.categories.find((x) => x.id !== id);
    state.transactions.forEach((t) => { if (t.category === id) t.category = fallback.id; });
    state.recurring.forEach((r) => { if (r.category === id) r.category = fallback.id; });
    state.categories = state.categories.filter((x) => x.id !== id);
    saveState(); renderAll();
    snackbar("Kategorie gelöscht.");
  };
  if (used > 0) {
    modalConfirm(c.name + " löschen? " + used + (used === 1 ? " Buchung wird" : " Buchungen werden") + " auf eine andere Kategorie verschoben.").then((ok) => { if (ok) doDelete(); });
  } else { doDelete(); }
}

function modalConfirm(message) { return Promise.resolve(hasDom && window.confirm ? window.confirm(message) : true); }

/* ---------- Einstellungen: Export / Import / Reset ---------- */
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "finanz-tracker-" + todayIso() + ".json";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  snackbar("Daten exportiert.");
}
function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      state = migrate(JSON.parse(reader.result));
      applyRecurring(todayIso());
      saveState();
      currentMonth = todayIso().slice(0, 7); currentAccountId = null;
      renderAll();
      snackbar("Daten importiert.");
    } catch (e) { snackbar("Import fehlgeschlagen: ungültige Datei."); }
  };
  reader.onerror = () => snackbar("Datei konnte nicht gelesen werden.");
  reader.readAsText(file);
}
function resetData() {
  modalConfirm("Wirklich ALLE Finanzdaten in diesem Browser löschen? Das kann nicht rückgängig gemacht werden.").then((ok) => {
    if (!ok) return;
    state = defaultState(); saveState();
    currentMonth = todayIso().slice(0, 7); currentAccountId = null;
    renderAll();
    snackbar("Alle Daten zurückgesetzt.");
  });
}

/* ---------- Navigation zwischen Startseite und Detail ---------- */
function openAccount(id) {
  if (!accById(id)) return;
  currentAccountId = id;
  txFilter = "";
  const s = $("#detail-search"); if (s) s.value = "";
  renderDashboard();
  switchTab("dashboard");
}
function backToAccounts() {
  currentAccountId = null;
  txFilter = "";
  renderDashboard();
}

/* ---------- Gesamt-Render ---------- */
function renderAll() {
  renderDashboard();
  renderTransactions();
  renderRecurring();
  renderBudget();
  renderAccountManager();
  fillCategorySelect();
  fillAccountSelect($("#tx-account"), $("#tx-account") ? $("#tx-account").value : null);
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

  // Beim Start fällige Daueraufträge nachtragen.
  applyRecurring(todayIso());

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.addEventListener("click", () => {
      // Beim Wechsel auf „Übersicht" immer zur Konten-Startseite zurück? Nein:
      // der Tab zeigt den letzten Zustand (Startseite oder Detail).
      switchTab(b.dataset.tab);
    });
  });

  // Monatsnavigation (Konto-Detail)
  $("#detail-month-prev").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, -1); renderAll(); });
  $("#detail-month-next").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, 1); renderAll(); });
  $("#detail-back").addEventListener("click", backToAccounts);
  $("#detail-search").addEventListener("input", (e) => { txFilter = e.target.value; renderDashboard(); });

  // Konto-Manager
  $("#account-add-btn").addEventListener("click", () => openAccountForm(null));
  $("#acc-form").addEventListener("submit", saveAccountForm);
  $("#acc-cancel").addEventListener("click", closeAccountForm);
  $("#acc-emoji-choices").addEventListener("click", (e) => {
    const b = e.target.closest("[data-emoji]"); if (!b) return;
    document.querySelectorAll("#acc-emoji-choices .emoji-choice").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
  });
  $("#acc-color-choices").addEventListener("click", (e) => {
    const b = e.target.closest("[data-color]"); if (!b) return;
    document.querySelectorAll("#acc-color-choices .color-choice").forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
  });

  // Buchungsformular
  $("#tx-type-expense").addEventListener("click", () => setFormType("expense"));
  $("#tx-type-income").addEventListener("click", () => setFormType("income"));
  $("#tx-form").addEventListener("submit", submitTx);
  $("#tx-cancel").addEventListener("click", () => { resetTxForm(); });
  $("#tx-search").addEventListener("input", (e) => { txFilter = e.target.value; renderTransactions(); });

  // Daueraufträge
  $("#recurring-add-btn").addEventListener("click", () => openRecForm(null));
  $("#rec-form").addEventListener("submit", saveRecForm);
  $("#rec-cancel").addEventListener("click", closeRecForm);
  $("#rec-type-expense").addEventListener("click", () => setRecFormType("expense"));
  $("#rec-type-income").addEventListener("click", () => setRecFormType("income"));

  // Budget
  $("#budget-total").addEventListener("change", (e) => {
    const cents = parseAmount(e.target.value);
    state.budget.total = (!e.target.value.trim() || cents == null) ? 0 : cents;
    saveState(); renderDashboard();
  });
  $("#budget-cat-list").addEventListener("change", (e) => {
    const input = e.target.closest("[data-cat-budget]");
    if (!input) return;
    const c = state.categories.find((x) => x.id === input.getAttribute("data-cat-budget"));
    if (!c) return;
    const cents = parseAmount(input.value);
    c.budget = (!input.value.trim() || cents == null) ? 0 : cents;
    saveState();
  });
  $("#cat-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("#cat-add-name");
    if (addCategory(inp.value)) { inp.value = ""; renderBudget(); fillCategorySelect(); }
  });

  // Globale Delegation: Öffnen/Bearbeiten/Löschen
  document.body.addEventListener("click", (e) => {
    const open = e.target.closest("[data-open-account]");
    if (open) { openAccount(open.getAttribute("data-open-account")); return; }
    const edit = e.target.closest("[data-edit]");
    if (edit) { startEdit(edit.getAttribute("data-edit")); return; }
    const del = e.target.closest("[data-del]");
    if (del) { deleteTx(del.getAttribute("data-del")); return; }
    const accEdit = e.target.closest("[data-acc-edit]");
    if (accEdit) { openAccountForm(accEdit.getAttribute("data-acc-edit")); return; }
    const accDel = e.target.closest("[data-acc-del]");
    if (accDel) { deleteAccount(accDel.getAttribute("data-acc-del")); return; }
    const recEdit = e.target.closest("[data-rec-edit]");
    if (recEdit) { openRecForm(recEdit.getAttribute("data-rec-edit")); return; }
    const recDel = e.target.closest("[data-rec-del]");
    if (recDel) { deleteRecurring(recDel.getAttribute("data-rec-del")); return; }
    const recToggle = e.target.closest("[data-rec-toggle]");
    if (recToggle) { toggleRecurring(recToggle.getAttribute("data-rec-toggle")); return; }
    const catDel = e.target.closest("[data-cat-del]");
    if (catDel) { deleteCategory(catDel.getAttribute("data-cat-del")); return; }
  });
  // Konto-Zeile per Tastatur öffnen (Enter/Space)
  document.body.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const open = e.target.closest && e.target.closest("[data-open-account]");
    if (open) { e.preventDefault(); openAccount(open.getAttribute("data-open-account")); }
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
    defaultState, defaultCategories, defaultAccount, migrate,
    parseAmount, parseAmountOrZero, formatCents, formatSigned, clampCents, clampSignedCents,
    isoOf, isValidIso, monthOf, monthLabel, shiftMonth, lastDayOfMonth, dateInMonth,
    txInMonth, txForAccount, monthTotals, expenseByCategory,
    accountBalance, totalBalance,
    duePostings, sanitizeHexColor,
    escapeHtml, uid, INTERVALS,
  };
}
})();
