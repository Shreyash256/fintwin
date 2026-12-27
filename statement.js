/*
 * statement.js - reads a bank statement into transactions.
 * Works on table rows (CSV / Excel) and on text lines (PDF).
 * Banks format statements differently, so this is best effort:
 * rows it can't understand are skipped, never guessed.
 */
(function (root) {
  "use strict";

  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pad = n => String(n).padStart(2, "0");
  const daysIn = (y, m) => new Date(y, m, 0).getDate();

  // ------------------------------------------------------------ dates and money
  const DATE_RE = /^(\d{1,2})[\/\-. ](\d{1,2}|[A-Za-z]{3,9})[\/\-., ]+(\d{2,4})$|^(\d{4})-(\d{2})-(\d{2})/;

  function toISO(v) {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    if (typeof v === "number" && v > 20000 && v < 80000) {          // Excel date number
      const d = new Date(Math.round((v - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    const s = String(v).trim().replace(/\s+/g, " ").slice(0, 20);
    const m = s.match(DATE_RE);
    if (!m) return null;
    let y, mo, d;
    if (m[4]) { y = +m[4]; mo = +m[5]; d = +m[6]; }
    else {
      d = +m[1]; y = +m[3];
      mo = /^\d+$/.test(m[2]) ? +m[2] : MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    }
    if (y < 100) y += 2000;
    if (!mo || mo > 12 || !d || d > daysIn(y, mo) || y < 2000 || y > 2100) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  function money(v) {
    if (typeof v === "number") return v;
    if (v === null || v === undefined) return NaN;
    let s = String(v).trim();
    if (!s || s === "-") return NaN;
    const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
    s = s.replace(/(rs\.?|inr|₹|cr|dr|\(|\)|-|\s)/gi, "").replace(/,/g, "");
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return neg ? -parseFloat(s) : parseFloat(s);
  }

  // ------------------------------------------------------------ cleaning bank text
  const STOP = new Set(["upi", "dr", "cr", "p2a", "p2m", "neft", "imps", "rtgs", "pos", "ref", "txn", "payment",
    "paid", "via", "to", "from", "by", "transfer", "trf", "ib", "mob", "mb", "inb", "ach", "nach", "ecs", "bil",
    "onl", "mmt", "collect", "na", "null", "india", "pvt", "ltd", "the", "and", "sent", "received", "using"]);
  const BANKISH = /^(ybl|ibl|axl|apl|okaxis|oksbi|okicici|okhdfcbank|paytm|upi|yesb|hdfc|icic|sbin|utib|kkbk|punb|barb|cnrb|ubin|idib|indb|fdrl|bkid|ioba|ucba|psib|kvbl|rbl|idfb|aubl)\w*$/i;

  function titleCase(s) {
    return s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Upi|Atm|Emi|Lic|Sbi|Hdfc|Icici|Dth|Gst)\b/g, w => w.toUpperCase());
  }

  function cleanNarration(raw) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) return "Transaction";
    if (/\batm\b.*\b(wdl|withdrawal|cash)\b|\bcash withdrawal\b/i.test(s)) return "ATM cash withdrawal";
    if (/\binterest\b/i.test(s) && /\b(cr|credit|paid)\b/i.test(s) && s.length < 40) return "Interest";
    const parts = s.split(/[\/|:]|\s-\s|-(?=\S)/).map(p => p.trim()).filter(Boolean);
    // keep real words; drop reference numbers, masked card numbers, bank codes and filler
    const words = p => p.split(/\s+/).filter(w => !STOP.has(w.toLowerCase()) && /[a-z]{2,}/i.test(w)
      && !/\d{4,}/.test(w) && !/x{3,}/i.test(w) && !BANKISH.test(w));
    const GENERIC = /^(refund|reversal|cashback|salary|rent|emi|bill|bill payment)$/i;
    let found = null;
    for (const p of parts) {
      if (p.includes("@")) continue;                       // UPI ids: use the name part instead
      const w = words(p);
      if (!w.length) continue;
      if (!found) { found = w.join(" "); if (!GENERIC.test(found)) break; }
      else { found += " " + w.join(" "); break; }        // "Refund" + "Amazon"
    }
    if (found) return titleCase(found).slice(0, 40);
    const at = s.match(/([a-z][a-z0-9._-]{2,})@[a-z]+/i);    // fall back to the UPI id's name
    if (at) return titleCase(at[1].replace(/[._-]+/g, " ")).slice(0, 40);
    return s.slice(0, 40);
  }

  const INCOME_WORDS = /\b(salary|sal|pension|interest|refund|reversal|cashback|dividend|deposit|credited|by transfer|neft cr|imps cr|upi cr|cr)\b/i;

  // ------------------------------------------------------------ tables (CSV, Excel)
  function findHeader(rows) {
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const cells = rows[i].map(c => String(c == null ? "" : c).toLowerCase().trim());
      const has = re => cells.findIndex(c => re.test(c));
      const date = has(/date/), desc = has(/narration|description|particulars|details|remarks|transaction remarks/);
      const money = has(/withdraw|debit|deposit|credit|amount|paid out|paid in/);
      if (date >= 0 && money >= 0 && (desc >= 0 || cells.filter(Boolean).length >= 3)) return { index: i, cells };
    }
    return null;
  }

  function columns(cells) {
    const find = (re, not) => cells.findIndex(c => re.test(c) && !(not && not.test(c)));
    let date = find(/^(txn|tran|transaction)\.?\s*date|^date$/);
    if (date < 0) date = find(/date/, /value/);
    if (date < 0) date = find(/date/);
    return {
      date,
      desc: find(/narration|description|particulars|details|remarks/),
      debit: find(/withdraw|debit|paid out|^dr\.?$|dr\.?\s*amount|amount\s*\(?dr/),
      credit: find(/deposit|credit|paid in|^cr\.?$|cr\.?\s*amount|amount\s*\(?cr/),
      amount: find(/amount/, /withdraw|debit|deposit|credit|balance|\(dr|\(cr|dr\.?\s*amount|cr\.?\s*amount/),
      type: find(/^type$|dr\s*\/\s*cr|cr\s*\/\s*dr|^dr\/cr$|txn type|transaction type/),
      balance: find(/balance/),
    };
  }

  function parseTable(rows) {
    rows = (rows || []).filter(r => Array.isArray(r) && r.some(c => c !== null && c !== undefined && String(c).trim() !== ""));
    const head = findHeader(rows);
    if (!head) return parseLines(rows.map(r => r.map(c => (c == null ? "" : String(c))).join("  ")));
    const col = columns(head.cells), out = [];
    let last = null;
    for (const r of rows.slice(head.index + 1)) {
      const date = toISO(r[col.date]);
      const raw = col.desc >= 0 ? String(r[col.desc] == null ? "" : r[col.desc]).trim() : "";
      if (!date) {                                     // narration continued on the next row
        if (last && raw && r.filter(c => c !== null && String(c).trim() !== "").length <= 2) {
          last.raw += " " + raw; last.description = cleanNarration(last.raw);
        }
        continue;
      }
      let amount = NaN, type = null;
      const dr = col.debit >= 0 ? money(r[col.debit]) : NaN, cr = col.credit >= 0 ? money(r[col.credit]) : NaN;
      if (dr > 0) { amount = dr; type = "expense"; }
      else if (cr > 0) { amount = cr; type = "income"; }
      else if (col.amount >= 0) {
        const a = money(r[col.amount]), t = col.type >= 0 ? String(r[col.type] || "").toLowerCase() : "";
        const cell = String(r[col.amount] || "").toLowerCase();
        if (!isNaN(a) && a !== 0) {
          amount = Math.abs(a);
          type = /cr|credit|dep/.test(t) || /cr\b/.test(cell) ? "income" : /dr|debit|wd/.test(t) || /dr\b/.test(cell) || a < 0 ? "expense" : null;
          if (!type) type = INCOME_WORDS.test(raw) ? "income" : "expense";
        }
      }
      if (!(amount > 0) || !type) continue;
      last = { date, raw, description: cleanNarration(raw), amount: Math.round(amount * 100) / 100, type };
      out.push(last);
    }
    return out;
  }

  // ------------------------------------------------------------ text lines (PDF)
  const LINE_DATE = /^(\d{1,2}[\/\-.](\d{1,2}|[A-Za-z]{3})[\/\-.]\d{2,4}|\d{1,2} [A-Za-z]{3} \d{2,4}|\d{4}-\d{2}-\d{2})\b/;
  const AMT = /(^|\s)(-?[\d,]+\.\d{2})(\s?(cr|dr))?(?=\s|$)/gi;

  function parseLines(lines) {
    const out = [];
    let prevBal = null, last = null;
    for (const line0 of lines || []) {
      const line = String(line0 || "").replace(/\s+/g, " ").trim();
      if (!line) continue;
      const amts = [...line.matchAll(AMT)].map(m => ({ v: money(m[2]), tag: (m[4] || "").toLowerCase() }));
      if (/opening balance|balance b\/?f|brought forward/i.test(line) && amts.length) { prevBal = amts[amts.length - 1].v; continue; }
      const dm = line.match(LINE_DATE);
      if (!dm) {
        if (last && !amts.length && line.length < 80 && !/page|statement|balance|total/i.test(line)) {
          last.raw += " " + line; last.description = cleanNarration(last.raw);
        }
        continue;
      }
      const date = toISO(dm[1]);
      if (!date || !amts.length) continue;
      let amount, bal = null, type = null;
      if (amts.length >= 3) {                           // withdrawal, deposit, balance
        const [w, d, b] = amts.slice(-3);
        bal = b.v;
        if (w.v > 0 && !(d.v > 0)) { amount = w.v; type = "expense"; }
        else if (d.v > 0 && !(w.v > 0)) { amount = d.v; type = "income"; }
        else { amount = Math.max(w.v, d.v); }
      } else if (amts.length === 2) {                   // amount, balance
        amount = amts[0].v; bal = amts[1].v;
        if (amts[0].tag) type = amts[0].tag === "cr" ? "income" : "expense";
      } else {
        amount = amts[0].v;
        if (amts[0].tag) type = amts[0].tag === "cr" ? "income" : "expense";
      }
      if (!type && bal !== null && prevBal !== null && Math.abs(Math.abs(bal - prevBal) - amount) < 1) type = bal < prevBal ? "expense" : "income";
      let raw = line.replace(LINE_DATE, " ").replace(AMT, " ")
        .replace(/\b\d{1,2}[\/\-.](\d{1,2}|[A-Za-z]{3})[\/\-.]\d{2,4}\b/g, " ").replace(/\s+/g, " ").trim();
      if (!type) type = INCOME_WORDS.test(raw) ? "income" : "expense";
      if (bal !== null) prevBal = bal;
      if (!(amount > 0)) continue;
      last = { date, raw, description: cleanNarration(raw), amount: Math.round(amount * 100) / 100, type };
      out.push(last);
    }
    return out;
  }

  // ------------------------------------------------------------ CSV text to rows
  function csvRows(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    const t = String(text || "").replace(/^\uFEFF/, "");
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) {
        if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === "," || ch === "\t" || ch === ";") { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch !== "\r") cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function summarize(txs) {
    const dates = txs.map(t => t.date).sort();
    const sum = type => Math.round(txs.filter(t => t.type === type).reduce((a, t) => a + t.amount, 0));
    return { count: txs.length, from: dates[0] || null, to: dates[dates.length - 1] || null, moneyIn: sum("income"), moneyOut: sum("expense") };
  }

  const Statement = { toISO, money, cleanNarration, parseTable, parseLines, csvRows, summarize };
  root.Statement = Statement;
  if (typeof module !== "undefined" && module.exports) module.exports = Statement;
})(typeof window !== "undefined" ? window : globalThis);
