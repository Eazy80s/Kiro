/*
   Finanz-Tracker — Daten im localStorage (rein lokal, kein Sync).

   Datenmodell (state), Schema v3:
     accounts: [ { id, name, emoji, color, startBalance (Cent, kann negativ), createdAt } ]
     categories: [ { id, name, type ("expense"|"income"|"both"), budget (Cent) } ]
                 budget = Budget-Topf je GEHALTS-ZYKLUS in Cent (0 = keiner).
                 Restbetrag-Darstellung; setzt sich je Zyklus zurück.
     transactions: [ { id, accountId, type, amount (Cent, >0), category (id),
                       note, date ("YYYY-MM-DD"), createdAt, recurringId|null } ]
     recurring: [ { id, accountId, type, amount, category, note,
                    interval ("monthly"|"quarterly"|"semiannual"|"annual"),
                    dayOfMonth (1..31, auf Monatsende geklemmt),
                    startDate, lastPosted|null, active } ]
     budget: { total }   // Gesamt-Topf je Zyklus (Cent, 0 = keiner)
     settings: {
       payDay (1..31)              // nominaler Gehaltstag (Richtwert)
       salaryCategoryId (id|null)  // Kategorie, die als "Gehalt" gilt
       balanceAccountIds (id[])    // Konten, die in den Übersichts-Saldo fließen
     }
     updatedAt

   Gehalts-Zyklus: läuft vom (tatsächlichen) Gehaltseingang bis zum Tag vor dem
   nächsten. Der payDay ist ein Richtwert — kommt eine Gehalts-Einnahme bis zu
   PAY_WINDOW Tage FRÜHER, beginnt der Zyklus an diesem früheren Datum.

   Beträge intern als ganze Cent. Salden selbst erfasst (keine Bankanbindung).
   Nutzerdaten werden beim Rendern mit escapeHtml maskiert.
   Geräte-Sync und Verschlüsselung: spätere Ausbaustufe (läuft vollständig lokal).
*/
(function () {
"use strict";

const STORAGE_KEY = "finance-tracker-v1";
const THEME_KEY = "study-tracker-theme"; // globaler Hell/Dunkel-Schalter (Hub)
const SCHEMA_VERSION = 3;
const PAY_WINDOW = 5; // Tage: Gehalt bis zu so viele Tage vor payDay zieht den Zyklusstart vor

const INTERVALS = {
  monthly:    { label: "Monatlich",       months: 1 },
  quarterly:  { label: "Vierteljährlich", months: 3 },
  semiannual: { label: "Halbjährlich",    months: 6 },
  annual:     { label: "Jährlich",        months: 12 },
};
const ACCOUNT_COLORS = ["#0d9488", "#10b981", "#0891b2", "#f59e0b", "#e11d48", "#8b5cf6", "#ec4899", "#475569"];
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
  const cats = defaultCategories();
  const acc = defaultAccount();
  const salary = cats.find((c) => c.name === "Gehalt");
  return {
    schemaVersion: SCHEMA_VERSION,
    accounts: [acc],
    categories: cats,
    transactions: [],
    recurring: [],
    budget: { total: 0 },
    settings: {
      payDay: 1,
      salaryCategoryId: salary ? salary.id : null,
      balanceAccountIds: [acc.id],
    },
    updatedAt: Date.now(),
  };
}

/* ---------- IDs & Helfer ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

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
function parseAmountOrZero(raw, allowNegative) {
  if (typeof raw === "string" && raw.trim() === "0") return 0;
  if (typeof raw === "number" && raw === 0) return 0;
  return parseAmount(raw, allowNegative);
}
function formatCents(cents) {
  const v = (Number(cents) || 0) / 100;
  return v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function formatSigned(cents) {
  const n = Number(cents) || 0;
  return (n < 0 ? "−" : "+") + formatCents(Math.abs(n));
}

function isoOf(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function todayIso() { return isoOf(new Date()); }
function isValidIso(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00").getTime());
}
function monthOf(iso) { return typeof iso === "string" ? iso.slice(0, 7) : ""; }

const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
function monthLabel(ym) { const [y, m] = ym.split("-").map(Number); return (MONTH_NAMES[m - 1] || "?") + " " + y; }
function shiftMonth(ym, delta) {
  let [y, m] = ym.split("-").map(Number);
  m += delta;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return y + "-" + String(m).padStart(2, "0");
}
function lastDayOfMonth(y, m) { return new Date(y, m, 0).getDate(); }
function dateInMonth(ym, day) {
  const [y, m] = ym.split("-").map(Number);
  const d = Math.min(Math.max(1, day), lastDayOfMonth(y, m));
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}
// Tage zwischen zwei ISO-Daten (b − a).
function daysBetween(aIso, bIso) {
  return Math.round((new Date(bIso + "T00:00:00") - new Date(aIso + "T00:00:00")) / 86400000);
}
function addDaysIso(iso, days) {
  const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + days); return isoOf(d);
}

/* ====================================================================
   GEHALTS-ZYKLUS (reine, testbare Funktionen)
   ==================================================================== */
// Nominaler Gehaltstag im Monat ym, auf Monatsende geklemmt.
function nominalPayDate(ym, payDay) { return dateInMonth(ym, payDay); }

// Tatsächlicher Zyklusstart für den Monat ym:
// Standard = nominaler Gehaltstag; gibt es eine Gehalts-Einnahme im Fenster
// [nominal − PAY_WINDOW, nominal], zieht der früheste solche Eingang den Start vor.
function cycleStartForMonth(ym, payDay, salaryDates) {
  const nominal = nominalPayDate(ym, payDay);
  const windowStart = addDaysIso(nominal, -PAY_WINDOW);
  let start = nominal;
  (salaryDates || []).forEach((d) => {
    if (d >= windowStart && d <= nominal && d < start) start = d;
  });
  return start;
}

// Zyklus, der das Datum `anchor` enthält: { start, end } (end = letzter Tag, inkl.).
// salaryDates = sortierte Liste aller Gehalts-Einnahme-Daten (ISO).
function cycleBounds(anchor, payDay, salaryDates) {
  const ym = monthOf(anchor);
  let start = cycleStartForMonth(ym, payDay, salaryDates);
  // Liegt anchor VOR dem Start dieses Monats, gehört es zum Zyklus des Vormonats.
  if (anchor < start) start = cycleStartForMonth(shiftMonth(ym, -1), payDay, salaryDates);
  // Nächster Zyklusstart bestimmt das Ende.
  const nextStart = cycleStartForMonth(shiftMonth(monthOf(start), 1), payDay, salaryDates);
  const end = addDaysIso(nextStart, -1);
  return { start, end };
}
// Zyklus relativ verschieben (delta Zyklen vor/zurück). Gibt {start,end} zurück.
function shiftCycle(bounds, delta, payDay, salaryDates) {
  let b = bounds;
  if (delta > 0) {
    for (let i = 0; i < delta; i++) b = cycleBounds(addDaysIso(b.end, 1), payDay, salaryDates);
  } else if (delta < 0) {
    for (let i = 0; i < -delta; i++) b = cycleBounds(addDaysIso(b.start, -1), payDay, salaryDates);
  }
  return b;
}
// Lesbares Label "28. Nov. – 27. Dez. 2026".
function cycleLabel(bounds) {
  const fmt = (iso, withYear) => {
    const d = new Date(iso + "T00:00:00");
    const opts = withYear ? { day: "2-digit", month: "short", year: "numeric" } : { day: "2-digit", month: "short" };
    return d.toLocaleDateString("de-DE", opts);
  };
  return fmt(bounds.start, false) + " – " + fmt(bounds.end, true);
}
function inCycle(iso, bounds) { return iso >= bounds.start && iso <= bounds.end; }

/* ====================================================================
   KONTOAUSZUG-IMPORT (CSV + CAMT.053) — reine, testbare Funktionen
   ==================================================================== */

// Stichwort → Kategorie-Name (für Auto-Kategorisierung). Wird gegen die
// vorhandenen Kategorien gematcht; findet sich keine, bleibt es "Sonstiges".
const CATEGORY_KEYWORDS = [
  { cat: "Lebensmittel", words: ["rewe", "edeka", "aldi", "lidl", "kaufland", "penny", "netto", "dm ", "rossmann", "supermarkt", "bakery", "bäckerei", "metro"] },
  { cat: "Miete", words: ["miete", "kaltmiete", "warmmiete", "hausverwaltung", "vermieter"] },
  { cat: "Transport", words: ["db ", "deutsche bahn", "bvg", "mvg", "hvv", "tankstelle", "aral", "shell", "esso", "uber", "flixbus", "ticket", "bahn"] },
  { cat: "Freizeit", words: ["kino", "restaurant", "mcdonald", "burger", "steam", "spotify", "netflix", "disney", "cinema", "bar ", "café", "cafe"] },
  { cat: "Abos", words: ["abo", "subscription", "netflix", "spotify", "disney", "amazon prime", "vodafone", "telekom", "o2", "1&1", "fitnessstudio", "mcfit", "gym"] },
  { cat: "Gehalt", words: ["gehalt", "lohn", "salary", "bezüge", "entgelt"] },
  { cat: "BAföG", words: ["bafög", "bafoeg", "studierendenwerk"] },
];

// Freitext → Kategorie-Id anhand vorhandener Kategorien + Stichwörter.
// Fällt zurück auf eine "Sonstiges"-Kategorie bzw. die erste Ausgaben-Kategorie.
function categorizeByKeywords(desc, categories, isIncome) {
  const text = (desc || "").toLowerCase();
  const byName = (name) => categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.words.some((w) => text.includes(w))) {
      const c = byName(rule.cat);
      if (c && (isIncome ? c.type !== "expense" : c.type !== "income")) return c.id;
    }
  }
  // Fallback: passende "Sonstiges"-Kategorie, sonst erste passende.
  const fallbackName = isIncome ? "Sonstige Einnahmen" : "Sonstiges";
  const fb = byName(fallbackName);
  if (fb) return fb.id;
  const any = categories.find((c) => isIncome ? c.type !== "expense" : c.type !== "income");
  return any ? any.id : (categories[0] && categories[0].id) || null;
}

// Flexibler Geldbetrag-Parser für Bank-Exporte.
// Akzeptiert "1.234,56", "-12,50", "12.50", "1,234.56", "12,50 S"/"H", "+/−".
// Rückgabe: ganze Cent (vorzeichenbehaftet) oder null.
function parseBankAmount(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  // Soll/Haben-Kennzeichen am Ende (manche Sparkassen-CSV): S = Soll (−), H = Haben (+)
  let shSign = 0;
  const sh = /([SH])\s*$/i.exec(s);
  if (sh) { shSign = sh[1].toUpperCase() === "S" ? -1 : 1; s = s.slice(0, sh.index).trim(); }
  s = s.replace(/[€\s]/g, "").replace(/−/g, "-"); // Minuszeichen normalisieren
  let neg = false;
  if (s[0] === "-" || s[0] === "+") { neg = s[0] === "-"; s = s.slice(1); }
  if (!s) return null;
  // Dezimaltrenner bestimmen: der letzte von , oder . ist der Dezimaltrenner.
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    // Beide vorhanden: der letzte ist der Dezimaltrenner, der andere Tausender.
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    // Nur Komma → Dezimaltrenner (deutsch).
    s = s.replace(",", ".");
  } else if (lastDot >= 0) {
    // Nur Punkt: mehrdeutig. Genau 3 Ziffern danach (und nur ein Punkt) → Tausender
    // (z. B. "1.000" = 1000). Sonst Dezimaltrenner (z. B. "12.50").
    const after = s.length - lastDot - 1;
    const singleDot = s.indexOf(".") === lastDot;
    if (singleDot && after === 3) s = s.replace(".", "");
    // sonst: Punkt bleibt Dezimaltrenner
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  let cents = Math.round(parseFloat(s) * 100);
  if (neg) cents = -cents;
  if (shSign) cents = Math.abs(cents) * shSign;
  return cents;
}

// Diverse Datumsformate aus Bank-Exporten → ISO "YYYY-MM-DD" (oder null).
function parseBankDate(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return isValidIso(m[0].slice(0, 10)) ? m[0].slice(0, 10) : null;
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(s))) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = (Number(y) > 70 ? "19" : "20") + y;
    const iso = y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    return isValidIso(iso) ? iso : null;
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) {
    const iso = m[3] + "-" + String(m[2]).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0");
    return isValidIso(iso) ? iso : null;
  }
  return null;
}

// Trennzeichen einer CSV erkennen (Kopfzeile): ; , oder Tab.
function detectDelimiter(headerLine) {
  const counts = { ";": (headerLine.match(/;/g) || []).length, ",": (headerLine.match(/,/g) || []).length, "\t": (headerLine.match(/\t/g) || []).length };
  let best = ";", bestN = -1;
  Object.keys(counts).forEach((d) => { if (counts[d] > bestN) { bestN = counts[d]; best = d; } });
  return bestN > 0 ? best : ";";
}

// Eine CSV-Zeile in Felder zerlegen (mit Anführungszeichen-Behandlung).
function splitCsvLine(line, delim) {
  const out = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === delim) { out.push(cur); cur = ""; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// Spalten-Erkennung anhand der Kopfzeile (Index oder -1).
function guessColumns(headers) {
  const h = headers.map((x) => x.toLowerCase());
  const find = (names) => h.findIndex((x) => names.some((n) => x.includes(n)));
  return {
    date: find(["buchungstag", "buchungsdatum", "valuta", "datum", "date"]),
    amount: find(["betrag", "umsatz", "amount", "wert"]),
    // Beschreibung: bevorzugt Verwendungszweck, sonst Empfänger/Name.
    description: find(["verwendungszweck", "buchungstext", "beschreibung", "description", "umsatztext"]),
    payee: find(["empfänger", "beguenstigter", "begünstigter", "auftraggeber", "zahlungspflichtiger", "name", "payee"]),
  };
}

// Komplette Bank-CSV parsen. Gibt Kopf, Daten-Zeilen, erkannte Spalten und
// fertige Buchungs-Entwürfe zurück (soweit Spalten erkannt wurden).
// cols (optional) erlaubt manuelle Überschreibung: { date, amount, description, payee }.
function parseBankCsv(text, cols) {
  const clean = String(text || "").replace(/^\uFEFF/, ""); // BOM entfernen
  const lines = clean.split(/\r\n|\n|\r/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return { headers: [], rows: [], columns: { date: -1, amount: -1, description: -1, payee: -1 }, drafts: [] };
  const delim = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delim);
  const columns = cols || guessColumns(headers);
  const rows = lines.slice(1).map((l) => splitCsvLine(l, delim));
  const drafts = [];
  rows.forEach((cells) => {
    const date = columns.date >= 0 ? parseBankDate(cells[columns.date]) : null;
    const amount = columns.amount >= 0 ? parseBankAmount(cells[columns.amount]) : null;
    if (!date || amount == null || amount === 0) return; // unbrauchbare Zeile
    let desc = columns.description >= 0 ? (cells[columns.description] || "") : "";
    if (!desc && columns.payee >= 0) desc = cells[columns.payee] || "";
    else if (columns.payee >= 0 && cells[columns.payee]) desc = (cells[columns.payee] + " " + desc).trim();
    drafts.push({ date, amount, description: desc.slice(0, 140).trim() });
  });
  return { headers, rows, columns, drafts };
}

// CAMT.053 (ISO 20022, XML) parsen → dieselben Buchungs-Entwürfe.
// Nutzt einen DOM-Parser, wenn vorhanden; sonst eine Regex-Fallback-Variante
// (damit die Funktion auch in Node-Tests ohne DOM läuft).
function parseCamt053(xmlText, domParser) {
  const text = String(xmlText || "");
  const drafts = [];
  const localName = (tag) => "(?:\\w+:)?" + tag; // Namespace-Präfix tolerieren

  // Jede <Ntry> (Buchung) isolieren.
  const ntryRe = new RegExp("<" + localName("Ntry") + "[\\s>][\\s\\S]*?</" + localName("Ntry") + ">", "g");
  const grab = (block, tag) => {
    const m = new RegExp("<" + localName(tag) + "[^>]*>([\\s\\S]*?)</" + localName(tag) + ">").exec(block);
    return m ? m[1].trim() : "";
  };
  let mm;
  while ((mm = ntryRe.exec(text))) {
    const block = mm[0];
    const amtRaw = grab(block, "Amt");
    const ind = grab(block, "CdtDbtInd"); // CRDT = Einnahme, DBIT = Ausgabe
    let dateRaw = "";
    // Datum: BookgDt/Dt oder ValDt/Dt
    const dtM = /<(?:\w+:)?(?:BookgDt|ValDt)>[\s\S]*?<(?:\w+:)?Dt>([\s\S]*?)<\/(?:\w+:)?Dt>/.exec(block);
    if (dtM) dateRaw = dtM[1].trim();
    const date = parseBankDate(dateRaw);
    let cents = parseBankAmount(amtRaw);
    if (date == null || cents == null) continue;
    cents = Math.abs(cents) * (ind.toUpperCase() === "DBIT" ? -1 : 1);
    // Beschreibung: Verwendungszweck (Ustrd) oder Gegenpartei-Name.
    let desc = "";
    const ustrd = /<(?:\w+:)?Ustrd>([\s\S]*?)<\/(?:\w+:)?Ustrd>/.exec(block);
    if (ustrd) desc = ustrd[1].trim();
    if (!desc) {
      const nm = /<(?:\w+:)?(?:RltdPties)[\s\S]*?<(?:\w+:)?Nm>([\s\S]*?)<\/(?:\w+:)?Nm>/.exec(block);
      if (nm) desc = nm[1].trim();
    }
    drafts.push({ date, amount: cents, description: desc.replace(/\s+/g, " ").slice(0, 140).trim() });
  }
  void domParser; // (reserviert; aktuell robuster Regex-Weg für Node + Browser)
  return { drafts };
}

// Dubletten-Schlüssel (Datum + Betrag + normalisierte Beschreibung).
function dedupeKey(tx) {
  return tx.date + "|" + tx.amount + "|" + String(tx.description || tx.note || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
}

/* ---------- Persistence & Migration ---------- */
function loadState() {
  let data = null;
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw);
    }
  } catch (e) { console.warn("Finanz-Tracker: gespeicherte Daten unlesbar:", e); }
  return migrate(data);
}
function clampCents(v) { const n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; }
function clampSignedCents(v) { const n = Math.round(Number(v)); return isFinite(n) ? n : 0; }
function sanitizeHexColor(raw) {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : null;
}

// Defensiv + additiv. Deckt v1 (limit, keine Konten) und v2 (keine settings) ab.
function migrate(data) {
  if (!data || typeof data !== "object") return defaultState();

  const out = {
    schemaVersion: SCHEMA_VERSION,
    accounts: [], categories: [], transactions: [], recurring: [],
    budget: { total: 0 },
    settings: { payDay: 1, salaryCategoryId: null, balanceAccountIds: [] },
    updatedAt: Number(data.updatedAt) || Date.now(),
  };

  // Konten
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

  // Kategorien (limit -> budget)
  const cats = Array.isArray(data.categories) ? data.categories : [];
  const seenCat = new Set();
  cats.forEach((c) => {
    if (!c || typeof c !== "object") return;
    const id = typeof c.id === "string" && c.id ? c.id : uid();
    if (seenCat.has(id)) return;
    seenCat.add(id);
    const type = (c.type === "income" || c.type === "both") ? c.type : "expense";
    const budget = clampCents(c.budget != null ? c.budget : c.limit);
    out.categories.push({ id, name: String(c.name || "Unbenannt").slice(0, 40), type, budget });
  });
  if (out.categories.length === 0) out.categories = defaultCategories();
  const catIds = new Set(out.categories.map((c) => c.id));
  const fallbackCat = out.categories[0].id;

  // Buchungen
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
    if (!accIds.has(accountId)) accountId = fallbackAcc;
    out.transactions.push({
      id: typeof t.id === "string" && t.id ? t.id : uid(),
      accountId, type, amount, category,
      note: String(t.note || "").slice(0, 120),
      date: t.date,
      createdAt: Number(t.createdAt) || Date.now(),
      recurringId: typeof t.recurringId === "string" ? t.recurringId : null,
    });
  });

  // Daueraufträge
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
      accountId, type: r.type === "income" ? "income" : "expense",
      amount, category, note: String(r.note || "").slice(0, 120),
      interval, dayOfMonth: day, startDate,
      lastPosted: isValidIso(r.lastPosted) ? r.lastPosted : null,
      active: r.active !== false,
    });
  });

  // Budget (Gesamt-Topf)
  if (data.budget && typeof data.budget === "object") out.budget.total = clampCents(data.budget.total);

  // Einstellungen (neu ab v3)
  const s = (data.settings && typeof data.settings === "object") ? data.settings : {};
  let payDay = Math.round(Number(s.payDay));
  if (!(payDay >= 1 && payDay <= 31)) payDay = 1;
  out.settings.payDay = payDay;
  out.settings.salaryCategoryId = (typeof s.salaryCategoryId === "string" && catIds.has(s.salaryCategoryId))
    ? s.salaryCategoryId
    : (out.categories.find((c) => c.name.toLowerCase() === "gehalt" && c.type !== "expense") || {}).id || null;
  const ba = Array.isArray(s.balanceAccountIds) ? s.balanceAccountIds.filter((x) => accIds.has(x)) : [];
  out.settings.balanceAccountIds = ba.length ? ba : out.accounts.map((a) => a.id); // Standard: alle Konten

  return out;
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

/* ---------- Gehalts-Einnahme-Daten (für Zyklusberechnung) ---------- */
function salaryDates() {
  const catId = state.settings.salaryCategoryId;
  if (!catId) return [];
  return state.transactions
    .filter((t) => t.type === "income" && t.category === catId)
    .map((t) => t.date)
    .sort();
}
// Aktuelle Zyklusgrenzen (um ein Ankerdatum herum, Standard heute).
function currentCycle(anchor) {
  return cycleBounds(anchor || todayIso(), state.settings.payDay, salaryDates());
}

/* ---------- Daueraufträge: fällige Buchungen nachtragen ---------- */
function duePostings(rec, todayStr) {
  const out = [];
  if (!rec || rec.active === false) return { postings: out, lastPosted: rec ? rec.lastPosted : null };
  const stepMonths = INTERVALS[rec.interval].months;
  let ym = monthOf(rec.startDate);
  if (rec.lastPosted) ym = shiftMonth(monthOf(rec.lastPosted), stepMonths);
  let lastPosted = rec.lastPosted;
  let guard = 0;
  while (guard++ < 1200) {
    const dateStr = dateInMonth(ym, rec.dayOfMonth);
    if (dateStr > todayStr) break;
    if (dateStr >= rec.startDate) {
      out.push({
        id: uid(), accountId: rec.accountId, type: rec.type, amount: rec.amount,
        category: rec.category, note: rec.note, date: dateStr,
        createdAt: Date.now(), recurringId: rec.id,
      });
      lastPosted = dateStr;
    }
    ym = shiftMonth(ym, stepMonths);
  }
  return { postings: out, lastPosted };
}
function applyRecurring(todayStr) {
  let added = 0;
  (state.recurring || []).forEach((rec) => {
    const { postings, lastPosted } = duePostings(rec, todayStr);
    if (postings.length) { state.transactions.push(...postings); rec.lastPosted = lastPosted; added += postings.length; }
  });
  if (added) saveState();
  return added;
}

// VORSCHAU: künftige Dauerauftrags-Vorkommen NACH `todayStr` bis einschließlich
// `untilStr` (z. B. Zyklusende). Rein rechnerisch — werden NICHT gespeichert, erst
// am echten Fälligkeitstag via applyRecurring. Markiert mit planned:true.
function projectedPostings(recurring, todayStr, untilStr) {
  const out = [];
  (recurring || []).forEach((rec) => {
    if (!rec || rec.active === false) return;
    const stepMonths = INTERVALS[rec.interval].months;
    // Ab dem Monat nach lastPosted (oder Startmonat) vorwärts bis untilStr.
    let ym = rec.lastPosted ? shiftMonth(monthOf(rec.lastPosted), stepMonths) : monthOf(rec.startDate);
    let guard = 0;
    while (guard++ < 1200) {
      const dateStr = dateInMonth(ym, rec.dayOfMonth);
      if (dateStr > untilStr) break;
      // nur echte Zukunft (nach heute) und ab Startdatum
      if (dateStr > todayStr && dateStr >= rec.startDate) {
        out.push({
          id: "proj-" + rec.id + "-" + dateStr,
          accountId: rec.accountId, type: rec.type, amount: rec.amount,
          category: rec.category, note: rec.note, date: dateStr,
          createdAt: 0, recurringId: rec.id, planned: true,
        });
      }
      ym = shiftMonth(ym, stepMonths);
    }
  });
  return out;
}

// Reale Buchungen im Zyklus + projizierte künftige Dauerauftrags-Vorkommen,
// die noch im Zyklus liegen (für Anzeige UND Berechnung).
function cycleTransactions(txs, recurring, bounds, todayStr) {
  const real = txInCycle(txs, bounds);
  const proj = projectedPostings(recurring, todayStr || todayIso(), bounds.end)
    .filter((p) => inCycle(p.date, bounds));
  return real.concat(proj);
}

/* ---------- Abgeleitete Werte (rein, testbar) ---------- */
function txInCycle(txs, bounds) { return (txs || []).filter((t) => inCycle(t.date, bounds)); }
function txForAccount(txs, accId) { return !accId ? (txs || []) : (txs || []).filter((t) => t.accountId === accId); }
function cycleTotals(txs, bounds) {
  let income = 0, expense = 0;
  txInCycle(txs, bounds).forEach((t) => { if (t.type === "income") income += t.amount; else expense += t.amount; });
  return { income, expense, balance: income - expense };
}
function expenseByCategory(txs, bounds) {
  const map = Object.create(null);
  txInCycle(txs, bounds).forEach((t) => { if (t.type === "expense") map[t.category] = (map[t.category] || 0) + t.amount; });
  return map;
}
function accountBalance(accounts, txs, accId) {
  const acc = (accounts || []).find((a) => a.id === accId);
  let bal = acc ? acc.startBalance : 0;
  (txs || []).forEach((t) => { if (t.accountId === accId) bal += t.type === "income" ? t.amount : -t.amount; });
  return bal;
}
function totalBalance(accounts, txs) {
  return (accounts || []).reduce((s, a) => s + accountBalance(accounts, txs, a.id), 0);
}
// Summe aller gesetzten Kategorie-Budgets (Reservierung).
function totalReserved(categories) {
  return (categories || []).reduce((s, c) => s + (c.type !== "income" && c.budget > 0 ? c.budget : 0), 0);
}

// NEUES Saldo-Modell ("verfügbares Geld vom Gehalt"):
//   Saldo = Einkommen − Σ Kategorie-Budgets
//                    − Σ Ausgaben in Kategorien OHNE Budget
//                    − Σ Budget-Überschreitungen (Ausgabe über Topf hinaus)
// Budgets werden voll reserviert; Ausgaben zehren erst ihren Topf, nur der
// Überhang trifft zusätzlich den Saldo. Berücksichtigt die gewählten Konten.
// `cycleTx` = reale + projizierte Buchungen im Zyklus (siehe cycleTransactions).
function cycleSaldo(cycleTx, categories, accountIds) {
  const set = new Set(accountIds || []);
  const budgetOf = Object.create(null);
  (categories || []).forEach((c) => { if (c.type !== "income" && c.budget > 0) budgetOf[c.id] = c.budget; });

  let income = 0;
  const spentByCat = Object.create(null);
  let expenseNoBudget = 0;

  (cycleTx || []).forEach((t) => {
    if (set.size && !set.has(t.accountId)) return;
    if (t.type === "income") { income += t.amount; return; }
    if (budgetOf[t.category] != null) spentByCat[t.category] = (spentByCat[t.category] || 0) + t.amount;
    else expenseNoBudget += t.amount;
  });

  // Reserviert: alle Budgets der gewählten Konten? Budgets sind global (nicht
  // konto-gebunden), daher voll reservieren, unabhängig von der Konten-Auswahl.
  const reserved = Object.keys(budgetOf).reduce((s, id) => s + budgetOf[id], 0);

  // Überschreitungen je budgetierter Kategorie.
  let overflow = 0;
  Object.keys(budgetOf).forEach((id) => {
    const over = (spentByCat[id] || 0) - budgetOf[id];
    if (over > 0) overflow += over;
  });

  return income - reserved - expenseNoBudget - overflow;
}

/* ====================================================================
   DOM / UI
   ==================================================================== */
const hasDom = typeof document !== "undefined";

let cycle = null;              // aktuelle {start,end}-Zyklusgrenzen (Übersicht/Detail)
let currentAccountId = null;   // null = Konten-Startseite; sonst Detail
let txFilter = "";
let formType = "expense";
let editingId = null;
let undo = null;
let recFormType = "expense";
let editingRecId = null;
let editingAccountId = null;

/* ---------- Utilities ---------- */
function escapeHtml(str) {
  const s = str == null ? "" : String(str);
  if (!hasDom) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}
function $(sel) { return document.querySelector(sel); }
function catName(id) { const c = state.categories.find((x) => x.id === id); return c ? c.name : "Unbekannt"; }
function accById(id) { return state.accounts.find((a) => a.id === id) || null; }
function accName(id) { const a = accById(id); return a ? a.name : "—"; }
function ensureCycle() { if (!cycle) cycle = currentCycle(); }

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

/* ---------- Theme (global) ---------- */
function getTheme() { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; } }
function setTheme(mode) { try { localStorage.setItem(THEME_KEY, mode); } catch (e) {} applyTheme(); }
function applyTheme() {
  const t = getTheme();
  const dark = t === "dark" || (t === "auto" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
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
   ÜBERSICHT
   ==================================================================== */
function renderDashboard() {
  if (!hasDom) return;
  ensureCycle();
  if (currentAccountId && accById(currentAccountId)) renderAccountDetail();
  else renderAccountsHome();
}

function renderAccountsHome() {
  $("#accounts-home").hidden = false;
  $("#account-detail").hidden = true;

  // Zyklus-Saldo (Reservierungs-Modell, inkl. projizierter künftiger Buchungen).
  const cycleTx = cycleTransactions(state.transactions, state.recurring, cycle);
  const bal = cycleSaldo(cycleTx, state.categories, state.settings.balanceAccountIds);
  const balEl = $("#cycle-balance");
  balEl.textContent = formatSigned(bal);
  balEl.classList.toggle("neg", bal < 0);
  balEl.classList.toggle("pos", bal > 0);
  $("#cycle-range").textContent = cycleLabel(cycle);

  // Reserviert durch Budgets (Erklärung des Saldos).
  const reserved = totalReserved(state.categories);
  const resEl = $("#cycle-reserved");
  if (resEl) {
    if (reserved > 0) { resEl.textContent = "davon " + formatCents(reserved) + " für Budgets reserviert"; resEl.hidden = false; }
    else resEl.hidden = true;
  }

  // Konten-Liste (minimalistisch: Name links, Saldo rechts, kein Icon)
  const list = $("#accounts-list");
  list.innerHTML = state.accounts.map((a) => {
    const b = accountBalance(state.accounts, state.transactions, a.id);
    return '<li class="acc-row" data-open-account="' + escapeHtml(a.id) + '" role="button" tabindex="0" ' +
      'aria-label="Konto ' + escapeHtml(a.name) + ' öffnen">' +
      '<span class="acc-name">' + escapeHtml(a.name) + '</span>' +
      '<span class="acc-bal ' + (b < 0 ? "neg" : "") + '">' + escapeHtml(formatCents(b)) + '</span>' +
      '</li>';
  }).join("");

  // Gesamtsumme = reines Gesamtvermögen über alle Konten (nur Anzeige).
  $("#total-balance").textContent = formatCents(totalBalance(state.accounts, state.transactions));
}

function renderAccountDetail() {
  $("#accounts-home").hidden = true;
  $("#account-detail").hidden = false;

  const acc = accById(currentAccountId);
  // Reale + projizierte Buchungen dieses Kontos im Zyklus.
  const accCycleTx = cycleTransactions(state.transactions, state.recurring, cycle)
    .filter((t) => t.accountId === currentAccountId);

  $("#detail-name").textContent = acc.name;
  $("#detail-balance").textContent = formatCents(accountBalance(state.accounts, state.transactions, currentAccountId));
  $("#detail-cycle-range").textContent = cycleLabel(cycle);

  let income = 0, expense = 0;
  accCycleTx.forEach((t) => { if (t.type === "income") income += t.amount; else expense += t.amount; });
  $("#detail-income").textContent = formatCents(income);
  $("#detail-expense").textContent = formatCents(expense);
  const sEl = $("#detail-saldo");
  const net = income - expense;
  sEl.textContent = formatSigned(net);
  sEl.closest(".summary-card").classList.toggle("neg", net < 0);
  sEl.closest(".summary-card").classList.toggle("pos", net > 0);

  renderBudgetOverview();
  renderCategoryChartList(accCycleTx);
  renderDetailTxList(accCycleTx);
}

// Budget-Töpfe je Kategorie als Restbetrag je Zyklus (inkl. projizierter Ausgaben).
function renderBudgetOverview() {
  const card = $("#budget-card");
  const rows = [];
  // Ausgaben je Kategorie: reale + projizierte künftige Buchungen im Zyklus.
  const cycleTx = cycleTransactions(state.transactions, state.recurring, cycle);
  const byCat = Object.create(null);
  cycleTx.forEach((t) => { if (t.type === "expense") byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
  state.categories.forEach((c) => {
    if (c.type === "income" || !c.budget) return;
    rows.push(budgetRowHtml(c.name, c.budget, byCat[c.id] || 0));
  });
  if (!rows.length) { card.hidden = true; card.innerHTML = ""; return; }
  card.innerHTML = '<h3>Budget (verbleibend diesen Zyklus)</h3>' + rows.join("");
  card.hidden = false;
}
function budgetRowHtml(name, budget, spent) {
  const rest = budget - spent;
  const restPct = Math.max(0, Math.min(100, Math.round((rest / budget) * 100)));
  const over = rest < 0;
  const low = !over && restPct <= 20;
  const cls = over ? "over" : (low ? "warn" : "");
  const restText = over ? formatCents(-rest) + " über Budget" : formatCents(rest) + " übrig";
  return '<div class="budget-row">' +
    '<div class="budget-line"><span class="b-name">' + escapeHtml(name) + '</span>' +
    '<span class="b-val"><strong class="' + (over ? "neg" : "") + '">' + escapeHtml(restText) + '</strong> / ' + escapeHtml(formatCents(budget)) + '</span></div>' +
    '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + restPct + '%"></div></div>' +
    '</div>';
}
// Chart aus bereits gefilterten Buchungen (reale + projizierte).
function renderCategoryChartList(cycleTx) {
  const wrap = $("#category-chart");
  const map = Object.create(null);
  (cycleTx || []).forEach((t) => { if (t.type === "expense") map[t.category] = (map[t.category] || 0) + t.amount; });
  const rows = Object.keys(map).map((id) => ({ id, amount: map[id] })).sort((a, b) => b.amount - a.amount);
  if (!rows.length) { wrap.innerHTML = '<p class="empty muted">Keine Ausgaben in diesem Zyklus.</p>'; return; }
  const max = rows[0].amount;
  wrap.innerHTML = rows.map((r) => {
    const pct = max > 0 ? Math.round((r.amount / max) * 100) : 0;
    return '<div class="cat-row"><span class="c-name" title="' + escapeHtml(catName(r.id)) + '">' + escapeHtml(catName(r.id)) + '</span>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
      '<span class="c-amount">' + escapeHtml(formatCents(r.amount)) + '</span></div>';
  }).join("");
}
function renderDetailTxList(cycleTx) {
  const ul = $("#detail-tx-list");
  const empty = $("#detail-tx-empty");
  const q = txFilter.trim().toLowerCase();
  let rows = (cycleTx || []).slice().sort(sortTx);
  if (q) rows = rows.filter((t) => catName(t.category).toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q));
  if (!rows.length) {
    ul.innerHTML = ""; empty.hidden = false;
    empty.textContent = q ? "Keine Treffer." : "Keine Buchungen in diesem Zyklus.";
    return;
  }
  empty.hidden = true;
  ul.innerHTML = rows.map((t) => txItemHtml(t, !t.planned, false)).join("");
}

/* ---------- Buchungs-Item ---------- */
function sortTx(a, b) { if (a.date !== b.date) return a.date < b.date ? 1 : -1; return (b.createdAt || 0) - (a.createdAt || 0); }
function txItemHtml(t, withActions, showAccount) {
  const isIncome = t.type === "income";
  const sign = isIncome ? "+" : "−";
  const dateLabel = new Date(t.date + "T00:00:00").toLocaleDateString("de-DE", { day: "2-digit", month: "short" });
  const meta = [escapeHtml(dateLabel)];
  if (showAccount) meta.push(escapeHtml(accName(t.accountId)));
  if (t.note) meta.push(escapeHtml(t.note));
  if (t.planned) meta.push('<span class="tx-tag" title="Geplant (Dauerauftrag, noch nicht gebucht)">📅 geplant</span>');
  else if (t.recurringId) meta.push('<span class="tx-tag" title="Aus Dauerauftrag">🔁</span>');
  // Geplante (projizierte) Buchungen sind nicht editier-/löschbar (noch nicht gebucht).
  const actions = (withActions && !t.planned)
    ? '<div class="tx-actions"><button type="button" class="edit" data-edit="' + escapeHtml(t.id) + '" title="Bearbeiten" aria-label="Buchung bearbeiten">✎</button>' +
      '<button type="button" class="del" data-del="' + escapeHtml(t.id) + '" title="Löschen" aria-label="Buchung löschen">🗑</button></div>'
    : "";
  return '<li class="tx-item ' + (isIncome ? "income" : "expense") + (t.planned ? " planned" : "") + '">' +
    '<div class="tx-main"><div class="tx-cat">' + escapeHtml(catName(t.category)) + '</div>' +
    '<div class="tx-meta">' + meta.join('<span aria-hidden="true">·</span>') + '</div></div>' +
    '<span class="tx-amount ' + (isIncome ? "income" : "expense") + '">' + sign + escapeHtml(formatCents(t.amount)) + '</span>' +
    actions + '</li>';
}

/* ====================================================================
   BUCHUNGEN (Formular + Liste + Daueraufträge)
   ==================================================================== */
function renderTransactions() {
  if (!hasDom) return;
  ensureCycle();
  const ul = $("#tx-list");
  const empty = $("#tx-empty");
  const q = txFilter.trim().toLowerCase();
  let rows = cycleTransactions(state.transactions, state.recurring, cycle).slice().sort(sortTx);
  if (q) rows = rows.filter((t) => catName(t.category).toLowerCase().includes(q) || accName(t.accountId).toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q));
  if (!rows.length) {
    ul.innerHTML = ""; empty.hidden = false;
    empty.textContent = q ? "Keine Treffer." : "Keine Buchungen in diesem Zyklus.";
  } else {
    empty.hidden = true;
    ul.innerHTML = rows.map((t) => txItemHtml(t, !t.planned, true)).join("");
  }
  $("#tx-list-range").textContent = cycleLabel(cycle);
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
  sel.innerHTML = state.accounts.map((a) => '<option value="' + escapeHtml(a.id) + '">' + escapeHtml(a.emoji + " " + a.name) + '</option>').join("");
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
  $("#tx-date").value = todayIso();
  fillAccountSelect($("#tx-account"), currentAccountId || (state.accounts[0] && state.accounts[0].id));
  setFormType("expense");
  $("#tx-form-title").textContent = "Neue Buchung";
  $("#tx-submit").textContent = "Hinzufügen";
  $("#tx-cancel").hidden = true;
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
  // Zyklus auf das Buchungsdatum ziehen (Gehalts-Einnahme kann Zyklus verschieben).
  cycle = currentCycle(date);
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
  saveState(); renderAll();
  snackbar("Buchung gelöscht.", "Rückgängig", () => {
    if (!undo) return;
    state.transactions.splice(Math.min(undo.index, state.transactions.length), 0, undo.tx);
    undo = null; saveState(); renderAll();
  });
}

/* ---------- Daueraufträge ---------- */
function renderRecurring() {
  if (!hasDom) return;
  const ul = $("#recurring-list");
  if (!state.recurring.length) { ul.innerHTML = '<li class="muted empty">Noch keine Daueraufträge.</li>'; return; }
  ul.innerHTML = state.recurring.slice().sort((a, b) => a.dayOfMonth - b.dayOfMonth).map((r) => {
    const sign = r.type === "income" ? "+" : "−";
    const next = nextDueDate(r);
    return '<li class="rec-item ' + (r.active ? "" : "inactive") + '">' +
      '<div class="rec-main"><div class="rec-title">' + sign + escapeHtml(formatCents(r.amount)) + ' · ' + escapeHtml(catName(r.category)) + '</div>' +
      '<div class="rec-meta">' + escapeHtml(INTERVALS[r.interval].label) + ' · Tag ' + r.dayOfMonth + ' · ' + escapeHtml(accName(r.accountId)) +
      (r.note ? ' · ' + escapeHtml(r.note) : "") +
      (next ? ' · nächste: ' + escapeHtml(new Date(next + "T00:00:00").toLocaleDateString("de-DE")) : " · beendet") + '</div></div>' +
      '<button type="button" class="icon-mini" data-rec-toggle="' + escapeHtml(r.id) + '" title="' + (r.active ? "Pausieren" : "Aktivieren") + '">' + (r.active ? "⏸" : "▶") + '</button>' +
      '<button type="button" class="icon-mini" data-rec-edit="' + escapeHtml(r.id) + '" title="Bearbeiten">✎</button>' +
      '<button type="button" class="icon-mini del" data-rec-del="' + escapeHtml(r.id) + '" title="Löschen">🗑</button></li>';
  }).join("");
}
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
function openRecForm(id) {
  editingRecId = id || null;
  const r = id ? state.recurring.find((x) => x.id === id) : null;
  $("#rec-form-title").textContent = r ? "Dauerauftrag bearbeiten" : "Neuer Dauerauftrag";
  $("#rec-amount").value = r ? (r.amount / 100).toFixed(2).replace(".", ",") : "";
  $("#rec-note").value = r ? (r.note || "") : "";
  $("#rec-day").value = r ? r.dayOfMonth : new Date().getDate();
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
    if (r) { r.type = recFormType; r.amount = amount; r.category = category; r.accountId = accountId; r.interval = interval; r.dayOfMonth = day; r.startDate = startDate; r.note = note; }
    snackbar("Dauerauftrag gespeichert.");
  } else {
    state.recurring.push({ id: uid(), accountId, type: recFormType, amount, category, note, interval, dayOfMonth: day, startDate, lastPosted: null, active: true });
    snackbar("Dauerauftrag angelegt.");
  }
  closeRecForm();
  applyRecurring(todayIso());
  saveState();
  renderAll();
}
function toggleRecurring(id) {
  const r = state.recurring.find((x) => x.id === id);
  if (!r) return;
  r.active = !r.active;
  saveState(); renderRecurring();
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
   KONTEN (Verwaltung in Einstellungen)
   ==================================================================== */
function renderAccountManager() {
  if (!hasDom) return;
  const ul = $("#account-manage-list");
  ul.innerHTML = state.accounts.map((a) => {
    const bal = accountBalance(state.accounts, state.transactions, a.id);
    return '<li class="manage-row"><span class="acc-badge sm" style="background:' + escapeHtml(a.color) + '">' + escapeHtml(a.emoji) + '</span>' +
      '<span class="manage-name">' + escapeHtml(a.name) + '<span class="manage-sub">Saldo ' + escapeHtml(formatCents(bal)) + '</span></span>' +
      '<button type="button" class="icon-mini" data-acc-edit="' + escapeHtml(a.id) + '" title="Bearbeiten" aria-label="Konto bearbeiten">✎</button>' +
      '<button type="button" class="icon-mini del" data-acc-del="' + escapeHtml(a.id) + '" title="Löschen" aria-label="Konto löschen">🗑</button></li>';
  }).join("");
}
function openAccountForm(id) {
  editingAccountId = id || null;
  const a = id ? accById(id) : null;
  $("#acc-form-title").textContent = a ? "Konto bearbeiten" : "Neues Konto";
  $("#acc-name").value = a ? a.name : "";
  $("#acc-start").value = a && a.startBalance ? (a.startBalance / 100).toFixed(2).replace(".", ",") : "";
  const emojiWrap = $("#acc-emoji-choices");
  const chosenEmoji = a ? a.emoji : ACCOUNT_EMOJIS[0];
  emojiWrap.innerHTML = ACCOUNT_EMOJIS.map((em) => '<button type="button" class="emoji-choice' + (em === chosenEmoji ? " active" : "") + '" data-emoji="' + escapeHtml(em) + '">' + escapeHtml(em) + '</button>').join("");
  const colorWrap = $("#acc-color-choices");
  const chosenColor = a ? a.color : ACCOUNT_COLORS[0];
  colorWrap.innerHTML = ACCOUNT_COLORS.map((col) => '<button type="button" class="color-choice' + (col === chosenColor ? " active" : "") + '" data-color="' + escapeHtml(col) + '" style="background:' + escapeHtml(col) + '" aria-label="Farbe"></button>').join("");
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
    const newId = uid();
    state.accounts.push({ id: newId, name, emoji, color, startBalance: start == null ? 0 : start, createdAt: Date.now() });
    // Neues Konto standardmäßig in den Zyklus-Saldo aufnehmen.
    state.settings.balanceAccountIds.push(newId);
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
    state.settings.balanceAccountIds = state.settings.balanceAccountIds.filter((x) => x !== id);
    if (!state.settings.balanceAccountIds.length) state.settings.balanceAccountIds = state.accounts.map((x) => x.id);
    if (currentAccountId === id) currentAccountId = null;
    saveState(); renderAll();
    snackbar("Konto gelöscht.");
  };
  if (count > 0) modalConfirm(a.name + " löschen? " + count + (count === 1 ? " Buchung wird" : " Buchungen werden") + " auf ein anderes Konto verschoben.").then((ok) => { if (ok) doDelete(); });
  else doDelete();
}

/* ====================================================================
   BUDGET
   ==================================================================== */
function renderBudget() {
  if (!hasDom) return;
  const ul = $("#budget-cat-list");
  ul.innerHTML = state.categories.map((c) => {
    const isExpense = c.type !== "income";
    const field = isExpense
      ? '<div class="bc-limit"><input type="text" inputmode="decimal" data-cat-budget="' + escapeHtml(c.id) + '" placeholder="Topf €/Zyklus" value="' + (c.budget ? escapeHtml((c.budget / 100).toFixed(2).replace(".", ",")) : "") + '" aria-label="Zyklusbudget für ' + escapeHtml(c.name) + '" /></div>'
      : '<span class="muted" style="width:120px;text-align:right;font-size:0.8rem">Einnahme</span>';
    return '<li class="budget-cat-item"><span class="bc-name">' + escapeHtml(c.name) + '</span>' + field +
      '<button type="button" class="bc-del" data-cat-del="' + escapeHtml(c.id) + '" title="Kategorie löschen" aria-label="Kategorie ' + escapeHtml(c.name) + ' löschen">🗑</button></li>';
  }).join("");
}
function addCategory(name) {
  const clean = String(name || "").trim().slice(0, 30);
  if (!clean) { snackbar("Bitte einen Namen eingeben."); return false; }
  if (state.categories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) { snackbar("Diese Kategorie gibt es schon."); return false; }
  state.categories.push({ id: uid(), name: clean, type: "expense", budget: 0 });
  saveState(); snackbar("Kategorie hinzugefügt.");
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
    if (state.settings.salaryCategoryId === id) state.settings.salaryCategoryId = null;
    state.categories = state.categories.filter((x) => x.id !== id);
    saveState(); renderAll();
    snackbar("Kategorie gelöscht.");
  };
  if (used > 0) modalConfirm(c.name + " löschen? " + used + (used === 1 ? " Buchung wird" : " Buchungen werden") + " auf eine andere Kategorie verschoben.").then((ok) => { if (ok) doDelete(); });
  else doDelete();
}
function modalConfirm(message) { return Promise.resolve(hasDom && window.confirm ? window.confirm(message) : true); }

/* ====================================================================
   EINSTELLUNGEN: Gehalts-Zyklus, Saldo-Konten, Daten
   ==================================================================== */
function renderSettings() {
  if (!hasDom) return;
  // Gehaltstag
  $("#set-payday").value = state.settings.payDay;
  // Gehalts-Kategorie (nur Einnahme-/beide-Kategorien)
  const salarySel = $("#set-salary-cat");
  const incomeCats = state.categories.filter((c) => c.type !== "expense");
  salarySel.innerHTML = '<option value="">(keine)</option>' + incomeCats.map((c) => '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>').join("");
  salarySel.value = state.settings.salaryCategoryId || "";
  // Konten für den Zyklus-Saldo (Checkboxen)
  const wrap = $("#set-balance-accounts");
  wrap.innerHTML = state.accounts.map((a) => {
    const checked = state.settings.balanceAccountIds.includes(a.id) ? "checked" : "";
    return '<label class="check-row"><input type="checkbox" data-bal-acc="' + escapeHtml(a.id) + '" ' + checked + ' /> ' + escapeHtml(a.name) + '</label>';
  }).join("");
}

/* ====================================================================
   KONTOAUSZUG-IMPORT — UI (Vorschau-Dialog)
   ==================================================================== */
let importDrafts = [];   // aktuelle Entwürfe im Vorschau-Dialog

function handleImportFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "");
    const name = (file.name || "").toLowerCase();
    let drafts = [];
    try {
      if (name.endsWith(".xml") || /<Document[\s>]/i.test(text) || /camt\.05/i.test(text)) {
        drafts = parseCamt053(text).drafts;
      } else {
        drafts = parseBankCsv(text).drafts;
      }
    } catch (e) {
      snackbar("Datei konnte nicht gelesen werden.");
      return;
    }
    if (!drafts.length) {
      snackbar("Keine Buchungen in der Datei erkannt (Format?).");
      return;
    }
    openImportPreview(drafts);
  };
  reader.onerror = () => snackbar("Datei konnte nicht gelesen werden.");
  reader.readAsText(file);
}

function openImportPreview(drafts) {
  // Dubletten gegen vorhandene Buchungen erkennen.
  const existing = new Set(state.transactions.map((t) => dedupeKey({ date: t.date, amount: t.type === "income" ? t.amount : -t.amount, description: t.note })));
  importDrafts = drafts.map((d) => {
    const isIncome = d.amount > 0;
    const dup = existing.has(dedupeKey(d));
    return {
      date: d.date,
      amount: Math.abs(d.amount),           // Cent, immer positiv (Typ separat)
      type: isIncome ? "income" : "expense",
      description: d.description,
      category: categorizeByKeywords(d.description, state.categories, isIncome),
      include: !dup,                         // Dubletten standardmäßig NICHT importieren
      duplicate: dup,
    };
  });

  // Zielkonto-Auswahl
  fillAccountSelect($("#import-account"), currentAccountId || (state.accounts[0] && state.accounts[0].id));
  renderImportRows();
  const dupCount = importDrafts.filter((d) => d.duplicate).length;
  $("#import-summary").textContent = importDrafts.length + " Buchungen erkannt" +
    (dupCount ? " · " + dupCount + " mögliche Dublette(n) vorausgewählt übersprungen" : "");
  $("#import-dialog").hidden = false;
}

function renderImportRows() {
  const tbody = $("#import-rows");
  const catOptions = (selId, isIncome) => state.categories
    .filter((c) => isIncome ? c.type !== "expense" : c.type !== "income")
    .map((c) => '<option value="' + escapeHtml(c.id) + '"' + (c.id === selId ? " selected" : "") + '>' + escapeHtml(c.name) + '</option>').join("");
  tbody.innerHTML = importDrafts.map((d, i) => {
    const dateLabel = new Date(d.date + "T00:00:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
    const sign = d.type === "income" ? "+" : "−";
    return '<tr class="' + (d.include ? "" : "skip") + (d.duplicate ? " dup" : "") + '">' +
      '<td><input type="checkbox" data-imp-include="' + i + '"' + (d.include ? " checked" : "") + ' aria-label="Zeile importieren" /></td>' +
      '<td class="imp-date">' + escapeHtml(dateLabel) + (d.duplicate ? ' <span class="tx-tag" title="Schon vorhanden">Dublette</span>' : "") + '</td>' +
      '<td class="imp-desc" title="' + escapeHtml(d.description) + '">' + escapeHtml(d.description || "—") + '</td>' +
      '<td class="imp-cat"><select data-imp-cat="' + i + '">' + catOptions(d.category, d.type === "income") + '</select></td>' +
      '<td class="imp-amount ' + d.type + '">' + sign + escapeHtml(formatCents(d.amount)) + '</td>' +
      '</tr>';
  }).join("");
}

function closeImportDialog() { $("#import-dialog").hidden = true; importDrafts = []; }

function confirmImport() {
  const accountId = $("#import-account").value;
  if (!accById(accountId)) { snackbar("Bitte ein Zielkonto wählen."); return; }
  const chosen = importDrafts.filter((d) => d.include);
  if (!chosen.length) { snackbar("Keine Buchungen ausgewählt."); return; }
  const now = Date.now();
  chosen.forEach((d, i) => {
    state.transactions.push({
      id: uid(), accountId, type: d.type, amount: d.amount,
      category: d.category, note: d.description, date: d.date,
      createdAt: now + i, recurringId: null,
    });
  });
  closeImportDialog();
  saveState();
  cycle = currentCycle();
  renderAll();
  snackbar(chosen.length + (chosen.length === 1 ? " Buchung importiert." : " Buchungen importiert."));
}

/* ---------- Export / Import / Reset ---------- */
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
      cycle = currentCycle(); currentAccountId = null;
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
    cycle = currentCycle(); currentAccountId = null;
    renderAll();
    snackbar("Alle Daten zurückgesetzt.");
  });
}

/* ---------- Navigation ---------- */
function openAccount(id) {
  if (!accById(id)) return;
  currentAccountId = id;
  txFilter = "";
  const s = $("#detail-search"); if (s) s.value = "";
  renderDashboard();
  switchTab("dashboard");
}
function backToAccounts() { currentAccountId = null; txFilter = ""; renderDashboard(); }

/* ---------- Gesamt-Render ---------- */
function renderAll() {
  ensureCycle();
  renderDashboard();
  renderTransactions();
  renderRecurring();
  renderBudget();
  renderAccountManager();
  renderSettings();
  fillCategorySelect();
}

/* ---------- Init ---------- */
function init() {
  applyTheme();
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (getTheme() === "auto") applyTheme(); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  applyRecurring(todayIso());
  cycle = currentCycle();

  document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  // Übersicht: Zyklus-Navigation (Startseite + Detail)
  $("#cycle-prev").addEventListener("click", () => { cycle = shiftCycle(cycle, -1, state.settings.payDay, salaryDates()); renderAll(); });
  $("#cycle-next").addEventListener("click", () => { cycle = shiftCycle(cycle, 1, state.settings.payDay, salaryDates()); renderAll(); });
  $("#detail-cycle-prev").addEventListener("click", () => { cycle = shiftCycle(cycle, -1, state.settings.payDay, salaryDates()); renderAll(); });
  $("#detail-cycle-next").addEventListener("click", () => { cycle = shiftCycle(cycle, 1, state.settings.payDay, salaryDates()); renderAll(); });
  $("#detail-back").addEventListener("click", backToAccounts);
  $("#detail-search").addEventListener("input", (e) => { txFilter = e.target.value; renderDashboard(); });

  // Buchungsformular
  $("#tx-type-expense").addEventListener("click", () => setFormType("expense"));
  $("#tx-type-income").addEventListener("click", () => setFormType("income"));
  $("#tx-form").addEventListener("submit", submitTx);
  $("#tx-cancel").addEventListener("click", () => resetTxForm());
  $("#tx-search").addEventListener("input", (e) => { txFilter = e.target.value; renderTransactions(); });

  // Daueraufträge
  $("#recurring-add-btn").addEventListener("click", () => openRecForm(null));
  $("#rec-form").addEventListener("submit", saveRecForm);
  $("#rec-cancel").addEventListener("click", closeRecForm);
  $("#rec-type-expense").addEventListener("click", () => setRecFormType("expense"));
  $("#rec-type-income").addEventListener("click", () => setRecFormType("income"));

  // Budget (nur noch Töpfe je Kategorie; Saldo-wirksam)
  $("#budget-cat-list").addEventListener("change", (e) => {
    const input = e.target.closest("[data-cat-budget]");
    if (!input) return;
    const c = state.categories.find((x) => x.id === input.getAttribute("data-cat-budget"));
    if (!c) return;
    const cents = parseAmount(input.value);
    c.budget = (!input.value.trim() || cents == null) ? 0 : cents;
    saveState();
    renderDashboard(); // Saldo hängt jetzt an den Budgets
  });
  $("#cat-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("#cat-add-name");
    if (addCategory(inp.value)) { inp.value = ""; renderBudget(); fillCategorySelect(); renderSettings(); }
  });

  // Konto-Manager (in Einstellungen)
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

  // Einstellungen: Gehalts-Zyklus
  $("#set-payday").addEventListener("change", (e) => {
    let d = Math.round(Number(e.target.value));
    if (!(d >= 1 && d <= 31)) d = 1;
    state.settings.payDay = d;
    e.target.value = d;
    cycle = currentCycle();
    saveState(); renderAll();
  });
  $("#set-salary-cat").addEventListener("change", (e) => {
    state.settings.salaryCategoryId = e.target.value || null;
    cycle = currentCycle();
    saveState(); renderAll();
  });
  $("#set-balance-accounts").addEventListener("change", (e) => {
    const cb = e.target.closest("[data-bal-acc]");
    if (!cb) return;
    const id = cb.getAttribute("data-bal-acc");
    let ids = state.settings.balanceAccountIds.slice();
    if (cb.checked) { if (!ids.includes(id)) ids.push(id); }
    else ids = ids.filter((x) => x !== id);
    if (!ids.length) { snackbar("Mindestens ein Konto muss gewählt sein."); cb.checked = true; return; }
    state.settings.balanceAccountIds = ids;
    saveState(); renderDashboard();
  });

  // Globale Delegation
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
  document.body.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const open = e.target.closest && e.target.closest("[data-open-account]");
    if (open) { e.preventDefault(); openAccount(open.getAttribute("data-open-account")); }
  });

  // Einstellungen: Theme + Daten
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

  // Kontoauszug-Import
  $("#statement-import-btn").addEventListener("click", () => $("#statement-import-file").click());
  $("#statement-import-file").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) handleImportFile(f);
    e.target.value = "";
  });
  $("#import-confirm").addEventListener("click", confirmImport);
  $("#import-cancel").addEventListener("click", closeImportDialog);
  // Vorschau: Häkchen + Kategorie je Zeile
  $("#import-rows").addEventListener("change", (e) => {
    const inc = e.target.closest("[data-imp-include]");
    if (inc) {
      const i = Number(inc.getAttribute("data-imp-include"));
      if (importDrafts[i]) { importDrafts[i].include = inc.checked; inc.closest("tr").classList.toggle("skip", !inc.checked); }
      return;
    }
    const cat = e.target.closest("[data-imp-cat]");
    if (cat) {
      const i = Number(cat.getAttribute("data-imp-cat"));
      if (importDrafts[i]) importDrafts[i].category = cat.value;
    }
  });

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
    isoOf, isValidIso, monthOf, monthLabel, shiftMonth, lastDayOfMonth, dateInMonth, daysBetween, addDaysIso,
    nominalPayDate, cycleStartForMonth, cycleBounds, shiftCycle, cycleLabel, inCycle,
    txInCycle, txForAccount, cycleTotals, expenseByCategory,
    accountBalance, totalBalance,
    totalReserved, cycleSaldo, projectedPostings, cycleTransactions,
    duePostings, sanitizeHexColor,
    parseBankAmount, parseBankDate, detectDelimiter, splitCsvLine, guessColumns,
    parseBankCsv, parseCamt053, categorizeByKeywords, dedupeKey,
    escapeHtml, uid, INTERVALS, PAY_WINDOW,
  };
}
})();
