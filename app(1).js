/*
 * app.js - FinTwin, the simple version: one screen.
 * Top: safe to spend today + left at month end. Below: a chatbot.
 * Buttons: upload bank statement, add payment (with a Fine / Careful / Not good verdict).
 * All money maths comes from twin.js and future.js. The AI (when available) only puts those numbers into words.
 */
{
  "use strict";
  const T = window.Twin, S = window.Statement, R = window.Reader, F = window.Future, inr = T.inr;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: "timeout" }), ms))]);
  const use = name => (window.claude && typeof window.claude.use === "function")
    ? timeout(Promise.resolve(window.claude.use(name)), 15000).catch(() => null) : Promise.resolve(null);
  const WHO = "a person in India";   // works for everyone: students, workers, self-employed, retired
  const TONE = "Chill friend";
  const SAMPLE = "salaried", SAMPLE_TODAY = "2026-12-12";

  // ---------------------------------------------------------------- settings (this browser)
  const PREFS_KEY = "fintwin.simple.v1";
  const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const old = readJSON("fintwin.prefs.v1") || {};
  const prefs = Object.assign({ mode: "mine", lang: old.lang === "Hinglish" ? "Hinglish" : "English" }, readJSON(PREFS_KEY) || {});
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ } };

  // ---------------------------------------------------------------- data
  let tx = [], upcoming = [], store = null, loading = false;
  let sampleExtra = [], sampleUp = null, chat = [], aiCtrl = null, pending = null, pendingFile = null, payKind = "expense";

  const isSample = () => prefs.mode === "sample";
  const today = () => (isSample() ? SAMPLE_TODAY : T.todayISO());
  const allTx = () => (isSample() ? (window.FINTWIN_SAMPLES[SAMPLE] || []).concat(sampleExtra) : tx);
  const allUp = () => (isSample() ? (sampleUp || (sampleUp = [{ id: "s1", payment: "Rent", amount: 15000, due: "2026-12-20" }])) : upcoming);
  const getState = () => T.buildState(allTx(), today());

  const LOCAL_KEY = "fintwin.mine.v1";   // same place as before, so people keep their data
  const deviceStore = {
    kind: "device", mem: null,
    read() { return readJSON(LOCAL_KEY) || this.mem || { tx: [], upcoming: [] }; },
    write(d) { this.mem = d; try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch (e) { /* memory only */ } },
    async load() { const d = this.read(); return { tx: d.tx || [], upcoming: d.upcoming || [] }; },
    async addTx(t) { const d = this.read(), r = { ...t, id: newId() }; (d.tx = d.tx || []).push(r); this.write(d); return r; },
    async addMany(list) { const d = this.read(), out = list.map(t => ({ ...t, id: newId() })); d.tx = (d.tx || []).concat(out); this.write(d); return out; },
    async addUp(u) { const d = this.read(), r = { ...u, id: newId() }; (d.upcoming = d.upcoming || []).push(r); this.write(d); return r; },
    async delUp(id) { const d = this.read(); d.upcoming = (d.upcoming || []).filter(r => r.id !== id); this.write(d); },
    async clear() { this.write({ tx: [], upcoming: [] }); },
  };

  function accountStore(db, uid) {
    const prof = db.doc(`data/users/${uid}/profile`), txc = prof.collection("tx"), upc = prof.collection("upcoming");
    const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
    const add = async (col, t) => { const ref = col.doc(); await ref.set(t); return { ...t, id: ref.id }; };
    return {
      kind: "account",
      async load() { const [a, b] = await Promise.all([txc.get(), upc.get()]); return { tx: rows(a), upcoming: rows(b) }; },
      addTx: t => add(txc, t),
      async addMany(list, progress) { const out = []; for (const t of list) { out.push(await add(txc, t)); if (progress) progress(out.length); } return out; },
      addUp: u => add(upc, u),
      async delUp(id) { await upc.doc(id).delete(); },
      async clear() { for (const r of tx) await txc.doc(r.id).delete(); for (const r of upcoming) await upc.doc(r.id).delete(); },
    };
  }

  async function persist(fn) {
    try { return await fn(store); } catch (e) {
      if (store && store.kind === "account") {   // account saving failed: keep going on this device
        store = deviceStore;
        deviceStore.write({ tx: tx.slice(), upcoming: upcoming.slice() });
        return await fn(store);
      }
      throw e;
    }
  }

  async function openMine() {
    loading = true; renderTop();
    let chosen = null, data = null;
    const db = await use("db");
    const user = db ? await use("user") : null;
    let uid = null;
    try { uid = user ? await user.id() : null; } catch (e) { uid = null; }
    if (db && uid) {
      const s = accountStore(db, uid);
      try { data = await timeout(s.load(), 10000); chosen = s; } catch (e) { chosen = null; }
    }
    if (!chosen) { chosen = deviceStore; data = await deviceStore.load(); }
    store = chosen; tx = data.tx; upcoming = data.upcoming; loading = false;
  }

  // ---------------------------------------------------------------- chat
  function say(text, extra) { const m = Object.assign({ who: "tw", text: text || "" }, extra || {}); chat.push(m); renderChat(); return m; }
  function me(text) { chat.push({ who: "me", text }); renderChat(); }

  function msgHTML(m, i) {
    if (m.who === "me") return `<div class="msg me">${esc(m.text)}</div>`;
    let h = esc(m.text || "…");
    if (m.can) h += `<ul class="can">${m.can.map(c => `<li>${esc(c)}</li>`).join("")}</ul>`;
    if (m.verdict) h += verdictHTML(m.verdict);
    if (m.lines) h += `<div class="mchart">${chartSVG(m.lines)}</div><div class="key">${m.lines.map(l => `<span><i class="${l.cls}"></i>${esc(l.label)} · ${esc(F.lakh(l.values[l.values.length - 1]))}</span>`).join("")}</div>`;
    if (m.summary) {
      const s = m.summary;
      h += `<div class="sum"><div><b>${s.count}</b><span>transactions</span></div><div><b>${esc(T.shortDate(s.from))} – ${esc(T.shortDate(s.to))}</b><span>dates</span></div>
        <div><b style="color:var(--green)">${inr(s.moneyIn)}</b><span>came in</span></div><div><b>${inr(s.moneyOut)}</b><span>went out</span></div></div>`;
    }
    if (m.password) h += `<form class="pw" data-pw="${i}"><input type="password" autocomplete="off" aria-label="PDF password" placeholder="PDF password"><button class="btn" type="submit">Open</button></form>`;
    if (m.buttons && m.buttons.length) h += `<div class="acts">${m.buttons.map(([label, act, alt]) => `<button type="button" class="${alt ? "alt" : ""}" data-act="${esc(act)}">${esc(label)}</button>`).join("")}</div>`;
    if (m.how) h += `<small>${esc(m.how)}</small>`;
    if (m.facts) h += `<details><summary>Numbers behind this</summary><pre>${esc(JSON.stringify(m.facts, null, 1))}</pre></details>`;
    return `<div class="msg tw">${h}</div>`;
  }

  function renderChat() {
    $("chat").innerHTML = chat.map(msgHTML).join("");
    const m = $("main"); m.scrollTop = m.scrollHeight;
  }

  function hello() {
    chat = [];
    if (loading) { say("Loading your money…"); return; }
    const s = getState();
    if (!s) {
      say("Hi! I'm FinTwin, your money friend 👋 I can:", {
        can: ["💰 Tell you how much is safe to spend today", "📅 Predict how much will be left at month end", "✅ Tell you after every payment if it was fine or not", "🔮 Show your money in 15 years"],
      });
      say("To start, upload your bank statement (PDF, Excel or CSV). Or add a payment yourself.", {
        buttons: [["📄 Upload bank statement", "upload"], ["➕ Add a payment", "pay", true], ["Try with sample data", "sample", true]],
      });
      return;
    }
    const f = T.safeToSpend(s, allUp());
    say(T.greeting(s, TONE, prefs.lang) + (f ? "\n\n" + T.safeText(f, TONE, prefs.lang) : ""),
      isSample() ? { how: "This is sample data (made up). Tap 'Use my own money' at the top to start with yours." } : null);
  }

  function renderChips() {
    const s = loading ? null : getState();
    const list = !s ? [] : [
      ["How much can I spend today?"], ["How much will be left at month end?"], ["Where is my money going?"],
      ["Should I buy a ₹15,000 phone?"], ["🔮 Talk to Future You", "Talk to future me"],
    ];
    $("chips").hidden = !list.length;
    $("chips").innerHTML = list.map(([l, q]) => `<button type="button" data-act="${esc("ask:" + (q || l))}">${esc(l)}</button>`).join("");
  }

  // ---------------------------------------------------------------- the two numbers at the top
  function renderTop() {
    const nums = $("nums"), line = $("modeLine");
    line.hidden = !isSample();
    line.innerHTML = isSample() ? `Showing sample data · <button type="button" data-act="mine">Use my own money</button>` : "";
    if (loading) { nums.innerHTML = "<p>Loading your money…</p>"; return; }
    const s = getState();
    const f = s && T.safeToSpend(s, allUp()), fc = s && s.forecast;
    if (s && (!f || !fc)) {
      nums.innerHTML = `<div class="num"><span>Usual money in</span><b>${inr(s.avgIncome)}</b><small>a month</small></div>
        <div class="num"><span>Usual savings</span><b class="${s.avgSavings < 0 ? "bad" : ""}">${inr(s.avgSavings)}</b><small>a month. Add this month's payments to see today's numbers</small></div>`;
      return;
    }
    if (!f || !fc) {
      nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b>–</b><small>Upload a statement to see</small></div>
        <div class="num"><span>Left at month end</span><b>–</b><small>FinTwin predicts this for you</small></div>`;
      return;
    }
    const short = f.free < 0;
    nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b class="${short ? "bad" : ""}">${short ? "₹0" : inr(f.perDay)}</b>
        <small>${short ? `You're ${inr(-f.free)} short this month` : `each day, for ${f.daysLeft} day${f.daysLeft === 1 ? "" : "s"}`}</small></div>
      <div class="num"><span>Left at month end</span><b class="${fc.projectedLeft < 0 ? "bad" : ""}">${inr(fc.projectedLeft)}</b>
        <small>${fc.projectedLeft < 0 ? "You'll run short if you keep going like this" : "if you keep spending like now"}</small></div>`;
  }

  function render() { renderTop(); renderChips(); }

  // ---------------------------------------------------------------- answering questions
  let sampleNS, sampleAsked = false;
  async function getSample() { if (!sampleAsked) { sampleAsked = true; sampleNS = await use("sample"); } return sampleNS; }
  const language = () => (prefs.lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English");

  const RULES = `Rules: Use ONLY the numbers in FACTS, written with ₹ and Indian digit grouping (₹1,34,953). Never calculate, estimate or invent numbers. If FACTS has a verdict or status, explain it and don't change it. For "should I buy" questions, show the trade-off and let them decide; never shame them. Never recommend loans, credit cards, investments or any financial product. If the question isn't about their money, say in one friendly line that you only help with their money. Under 70 words, plain text, no headings or lists.`;
  const futureSystem = year => `You are the future self of ${WHO}, talking to them from the year ${year}. Speak as an older, wiser, warm and funny version of them, using "we" and "us". Reply in ${language()}.
Rules: Use ONLY the numbers in FACTS, copied exactly as written (they are already in ₹ lakh or crore). Never calculate, round differently, estimate or invent numbers. Always make clear it's a range that depends on how income and prices grow, not a promise. If FACTS has a warning, mention it gently. For a decision, show both lives and let them decide; never shame them. Never recommend investments, funds, stocks, loans, insurance, credit cards or any financial product. Under 80 words, plain text, no headings or lists.`;

  async function aiWord(question, facts, draft, onText, system) {
    const ai = await getSample();
    if (!ai) return null;
    const head = system || `You are FinTwin, a warm, friendly money helper for ${WHO}. You may use an emoji. Reply in ${language()}.\n${RULES}`;
    const prompt = `${head}\nQUESTION: ${question}\nFACTS: ${JSON.stringify(facts)}\n${draft ? "A correct draft you may rephrase: " + draft : ""}`;
    try {
      if (aiCtrl) aiCtrl.abort();
      aiCtrl = new AbortController();
      const r = await ai(prompt, { onText: ({ text }) => onText(text), signal: aiCtrl.signal, cache: false });
      return r && r.text ? r.text.trim() : null;
    } catch (e) { if (e && e.code === "not_granted") sampleNS = null; return null; }
  }

  const MONTH_END = /month.?end|end of (the )?month|left (at|by) (the )?(end|month)|month (khatam|end)|bachega|bachenge|how('s| is) my month/i;
  const balanceAllTime = () => allTx().reduce((a, r) => a + (r.type === "income" ? 1 : -1) * Number(r.amount || 0), 0);

  async function ask(q) {
    q = (q || "").trim();
    if (!q) return;
    me(q);
    const s = getState();
    if (!s) {
      say("I don't have any of your money yet. Upload your bank statement first, then ask me anything 🙂", { buttons: [["📄 Upload bank statement", "upload"], ["Try with sample data", "sample", true]] });
      return;
    }
    if (F.isFuture(q)) {
      const d = /what if|what happens if|agar|two lives|2 lives/i.test(q) ? F.parseWhatIf(q) : null;
      if (d || !/what if|what happens if|agar/i.test(q)) return answerFuture(q, d);
      say("Tell me the amount too, like \"What if I buy a ₹90,000 bike on EMI?\" or \"What if I spend ₹3,000 less a month?\" 🙂");
      return;
    }
    const p = T.parseQuestion(q);
    if (MONTH_END.test(q)) p.intent = "month";
    let facts = null, draft = null;
    const missing = ["monthly_cost", "purchase", "goal"].includes(p.intent) && !p.amount;
    if (missing) draft = "Tell me the amount too, like \"Should I buy a ₹15,000 phone?\" 🙂";
    else if (p.intent === "safe") facts = T.safeToSpend(s, allUp()) || {};
    else if (p.intent === "monthly_cost") facts = T.monthlyCostCheck(s, p.amount, Math.max(balanceAllTime(), 0));
    else if (p.intent === "goal") facts = T.goalPlan(s, p.amount, p.item, 0);
    else if (p.intent === "purchase") facts = T.purchaseCheck(s, p.amount, p.item, 0, "");
    else if (p.intent === "breakdown") facts = T.moneyBreakdown(s);
    else if (p.intent === "month") facts = T.monthFacts(s);
    else if (p.intent === "unclear") draft = T.replyText("unclear", { amount: p.amount }, TONE, prefs.lang);
    if (!draft && facts) draft = T.replyText(p.intent, facts, TONE, prefs.lang);
    const msg = say("…", { facts });
    if (!missing) {
      const context = facts || { month: T.monthFacts(s), whereMoneyGoes: T.moneyBreakdown(s), safeToSpend: T.safeToSpend(s, allUp()) };
      const text = await aiWord(q, context, draft, part => { msg.text = part; renderChat(); });
      if (text) { msg.text = text; msg.how = "Words by AI · numbers by FinTwin"; renderChat(); return; }
    }
    msg.text = draft || T.replyText("other", {}, TONE, prefs.lang);
    msg.how = facts ? "Numbers by FinTwin" : "";
    renderChat();
  }

  // ---------------------------------------------------------------- Future You (in the chat)
  const series = (rows, key, label, cls) => ({ label, cls, values: [0].concat(rows.map(r => r[key])) });

  async function answerFuture(q, decision) {
    const s = getState();
    if (!s) return;
    const base = { income: s.avgIncome, spend: s.avgSpend }, year = Number(today().slice(0, 4)), g = F.defaults(SAMPLE);
    let facts, draft, lines;
    if (decision) {
      const r = F.twoLivesFacts(base, g, decision, year, s.monthsOfData);
      facts = r.facts; draft = F.twoLivesText(facts, prefs.lang);
      lines = [series(r.lives.without.rows, "likely", "Without it", "l-likely"), series(r.lives.with.rows, "likely", "With it", "l-with")];
    } else {
      const r = F.futureFacts(base, g, year, s.monthsOfData);
      facts = r.facts; draft = F.futureText(facts, prefs.lang);
      const rows = r.projection.rows;
      lines = [series(rows, "good", "Good", "l-good"), series(rows, "likely", "Likely", "l-likely"), series(rows, "careful", "Careful", "l-careful")];
    }
    const msg = say("…", { facts, lines });
    const text = await aiWord(q, facts, draft, part => { msg.text = part; renderChat(); }, futureSystem(year + F.YEARS));
    msg.text = text || draft;
    msg.how = (text ? "Words by AI · numbers by FinTwin" : "Numbers by FinTwin") + " · a range, not a promise";
    renderChat();
  }

  function chartSVG(lines) {
    const W = 600, H = 230, L = 104, Rt = 18, Tp = 14, B = 30;
    const all = lines.flatMap(l => l.values), max = Math.max(...all, 1), min = Math.min(...all, 0);
    const n = lines[0].values.length - 1, x = i => L + (W - L - Rt) * i / n, y = v => Tp + (H - Tp - B) * (max - v) / (max - min || 1);
    let h = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(lines.map(l => `${l.label}: ${F.lakh(l.values[n])} after ${n} years`).join("; "))}">`;
    [0, 1, 2, 3].map(i => min + (max - min) * i / 3).forEach(t => { h += `<line class="grid" x1="${L}" x2="${W - Rt}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${L - 8}" y="${(y(t) + 5).toFixed(1)}" text-anchor="end">${esc(F.lakh(t))}</text>`; });
    if (min < 0) h += `<line class="zero" x1="${L}" x2="${W - Rt}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>`;
    [0, 5, 10, 15].filter(i => i <= n).forEach(i => { h += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${i === 0 ? "now" : i + " yr"}</text>`; });
    lines.forEach(l => { h += `<polyline class="${l.cls}" points="${l.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/><circle class="${l.cls}" cx="${x(n).toFixed(1)}" cy="${y(l.values[n]).toFixed(1)}" r="4"/>`; });
    return h + "</svg>";
  }

  // ---------------------------------------------------------------- add a payment -> Fine / Careful / Not good
  function verdictHTML(v) {
    return `<div class="verdict ${v.cls}"><div class="big"><span aria-hidden="true">${v.icon}</span>${esc(v.word)}</div>
      <div class="what">${esc(v.what)}</div>${v.lines.map(([l, t]) => `<p><b>${esc(l)}</b>${esc(t)}</p>`).join("")}</div>`;
  }

  function judge(alert, rec, s) {
    const what = `${inr(rec.amount)} · ${rec.description} · ${rec.category}`;
    if (rec.type === "income") return { cls: "ok", icon: "✅", word: "Money in", what, lines: [["Added", "Your safe-to-spend is updated."]] };
    if (!alert) {
      return { cls: "ok", icon: "✅", word: "Saved", what, lines: [["Saved", s ? "It's not from this month, so this month's numbers don't change." : "Upload your bank statement so I can start judging your payments."]] };
    }
    const bad = alert.level === "alert" || alert.perDayAfter < 0;
    const v = bad ? { cls: "bad", icon: "❌", word: "Not good" } : alert.level === "warn" ? { cls: "warn", icon: "⚠️", word: "Careful" } : { cls: "ok", icon: "✅", word: "Fine" };
    const lines = alert.lines.slice();
    if (alert.perDayAfter >= 0 && !lines.some(([l, t]) => /safe/i.test(l + " " + t))) lines.push(["Safe to spend now", `${inr(alert.perDayAfter)} a day for the rest of the month.`]);
    return Object.assign(v, { what, lines });
  }

  async function addPayment(t) {
    const s = getState(), isExp = t.type === "expense";
    const cat = isExp ? T.guessCategory(s, t.description) : T.guessIncomeCategory(t.description);
    let alert = null;
    if (isExp && s && s.inProgress && t.date.slice(0, 7) === s.current) alert = T.transactionAlert(s, t.amount, t.description, allUp(), cat, prefs.lang);
    const rec = { date: t.date, description: t.description.slice(0, 60), amount: Math.round(t.amount * 100) / 100, type: t.type, category: cat, source: "manual", createdAt: new Date().toISOString() };
    if (isSample()) sampleExtra.push({ ...rec, id: "x" + newId() });
    else {
      if (!store) await openMine();
      try { tx.push(await persist(st => st.addTx(rec))); } catch (e) { say("Sorry, I couldn't save that payment. Please try again."); return; }
    }
    me(`${isExp ? "Paid" : "Received"} ${inr(rec.amount)} · ${rec.description}`);
    say(isExp ? "Here's what I think of this payment:" : "Got it!", { verdict: judge(alert, rec, s) });
    render();
  }

  function setPayKind(k) {
    payKind = k;
    $("kOut").setAttribute("aria-pressed", k === "expense"); $("kIn").setAttribute("aria-pressed", k === "income");
    $("pToLbl").textContent = k === "income" ? "From / for" : "Paid to / for";
    $("pTo").placeholder = k === "income" ? "Salary, pocket money, client…" : "Swiggy, rent, Raj…";
    $("pSave").textContent = k === "income" ? "Save money in" : "Save and check it";
  }

  function openPay() {
    $("payForm").reset(); setPayKind("expense");
    $("pDate").value = today(); $("pDate").max = today();
    $("payDlg").showModal(); setTimeout(() => $("pAmt").focus(), 50);
  }

  // ---------------------------------------------------------------- bank statement upload
  function pickFile() { const f = $("stmtFile"); f.value = ""; f.click(); }

  async function readStatement(file, password) {
    if (!password) me(`📄 ${file.name}`);
    const msg = say("Reading your statement…");
    let got;
    try { got = await R.readFile(file, { password }); }
    catch (e) {
      const code = e && e.code;
      if (code === "need_password" || code === "wrong_password") {
        pendingFile = file;
        msg.text = code === "wrong_password" ? "That password didn't work. Try again?" : "This PDF has a password. Banks often use your date of birth or part of your customer ID. Type it to open the file (it stays on your phone and is never saved).";
        msg.password = true; renderChat();
        setTimeout(() => { const i = document.querySelector(".pw input"); if (i) i.focus(); }, 50);
        return;
      }
      msg.text = code === "old_xls" ? "This is an old Excel format (.xls) I can't open. Please download the statement as PDF, CSV or .xlsx instead."
        : code === "too_big" ? "That file is too big. Try a shorter date range (1–6 months)."
        : "I couldn't open that file. Please try the PDF or CSV version of your statement.";
      renderChat(); return;
    }
    let rows = got.rows ? S.parseTable(got.rows) : S.parseLines(got.lines);
    if (rows.length < 3 && got.text && await getSample()) {
      msg.text = "This statement's layout is new to me. Want me to ask AI to read it? Only the statement's text is sent, to read the transactions.";
      msg.buttons = [["Let AI read it", "aiRead"], ["Cancel", "cancelImport", true]];
      pending = { aiText: got.text.slice(0, 40000) };
      renderChat(); return;
    }
    showPreview(msg, rows);
  }

  async function aiRead() {
    const ai = await getSample(), text = pending && pending.aiText;
    pending = null;
    const msg = say("Asking AI to read the statement…");
    if (!ai || !text) { msg.text = "AI isn't available here. Please try the CSV version of your statement."; renderChat(); return; }
    try {
      const list = await ai.json(`Extract every transaction from this Indian bank statement text. Return ONLY a JSON array of objects: {"date":"YYYY-MM-DD","description":"short merchant or person name","amount":number (positive),"type":"income" or "expense"}. Skip opening/closing balance lines and totals. Do not invent rows.\n\n${text}`, { modelTier: "default" });
      const rows = (Array.isArray(list) ? list : []).map(r => ({
        date: S.toISO(r && r.date), description: String((r && r.description) || "Transaction").slice(0, 60), raw: String((r && r.description) || ""),
        amount: Math.round(Math.abs(Number(r && r.amount)) * 100) / 100, type: r && r.type === "income" ? "income" : "expense",
      })).filter(r => r.date && r.amount > 0);
      showPreview(msg, rows, "Read by AI. Please check the numbers look right.");
    } catch (e) { msg.text = "AI couldn't read it either. Please try the CSV or Excel version of your statement."; renderChat(); }
  }

  function showPreview(msg, rows, note) {
    if (!rows.length) {
      msg.text = "I couldn't find any transactions in that file. Make sure it's an account statement (not a credit card bill), or try the CSV/Excel version.";
      renderChat(); return;
    }
    const s = isSample() ? null : getState();
    const key = r => `${r.date}|${Math.round(r.amount)}|${r.type}|${String(r.description).toLowerCase().slice(0, 30)}`;
    const have = new Set((isSample() ? [] : tx).map(key));
    const fresh = rows.filter(r => !have.has(key(r)));
    const list = fresh.map(r => ({
      date: r.date, description: r.description, amount: r.amount, type: r.type, source: "statement", createdAt: new Date().toISOString(),
      category: r.type === "income" ? T.guessIncomeCategory(r.raw || r.description) : T.guessCategory(s, `${r.description} ${r.raw || ""}`),
    }));
    pending = { list };
    const dup = rows.length - fresh.length;
    msg.summary = list.length ? S.summarize(list) : null;
    msg.text = list.length
      ? `I found ${list.length} transactions in your statement.` + (dup ? ` (${dup} were already here, so I skipped them.)` : "") + (note ? `\n${note}` : "")
      : "Everything in this statement is already in FinTwin. Nothing new to add.";
    msg.buttons = list.length ? [[`Add all ${list.length}`, "import"], ["Cancel", "cancelImport", true]] : [];
    renderChat();
  }

  async function doImport() {
    const list = pending && pending.list;
    pending = null;
    if (!list || !list.length) return;
    chat.forEach(m => { if (m.buttons && m.buttons.some(b => b[1] === "import")) m.buttons = []; });
    if (isSample()) { prefs.mode = "mine"; savePrefs(); sampleExtra = []; }
    if (!store) await openMine();
    const msg = say(`Saving ${list.length} transactions…`);
    try {
      const out = await persist(st => st.addMany(list, n => { msg.text = `Saving ${n} of ${list.length}…`; renderChat(); }));
      tx = tx.concat(out);
    } catch (e) { msg.text = "Something went wrong while saving. Please try again."; renderChat(); return; }
    const s = getState(), f = s && T.safeToSpend(s, allUp());
    msg.text = `Done! ✅ I added ${list.length} transactions.\n\n` + (s ? T.greeting(s, TONE, prefs.lang) : "") + (f ? "\n\n" + T.safeText(f, TONE, prefs.lang) : "");
    msg.buttons = upcoming.length ? [] : [["Add rent / EMI / fees", "menu", true]];
    if (!upcoming.length) msg.text += "\n\nTip: add important payments like rent or EMI, so I keep that money aside for you.";
    render(); renderChat();
  }

  // ---------------------------------------------------------------- menu: important payments, language, data
  function renderMenu() {
    const ups = allUp();
    $("upList").innerHTML = ups.length ? ups.map(u => `<li><span class="what">${esc(u.payment)}<small>due ${esc(T.shortDate(u.due))}</small></span><b>${inr(u.amount)}</b><button class="del" type="button" data-del="${esc(u.id)}" aria-label="Remove ${esc(u.payment)}">×</button></li>`).join("")
      : '<li class="note" style="border:0">None yet.</li>';
    $("uDue").min = today();
    $("lEn").setAttribute("aria-pressed", prefs.lang === "English"); $("lHi").setAttribute("aria-pressed", prefs.lang === "Hinglish");
    $("sampleBtn").textContent = isSample() ? "Use my own money" : "Try with sample data";
    $("dataNote").textContent = isSample() ? "You're looking at made-up sample data." : store && store.kind === "account" ? "Saved privately to your account." : "Saved on this device only.";
    $("clearBtn").hidden = isSample(); delete $("clearBtn").dataset.sure; $("clearBtn").textContent = "Delete all my data";
  }

  async function setMode(mode) {
    prefs.mode = mode; savePrefs();
    sampleExtra = []; sampleUp = null;
    if (mode === "mine" && !store) await openMine();
    render(); hello();
  }

  async function act(a) {
    if (a === "upload") return pickFile();
    if (a === "pay") return openPay();
    if (a === "menu") { renderMenu(); $("menuDlg").showModal(); return; }
    if (a === "sample") return setMode("sample");
    if (a === "mine") return setMode("mine");
    if (a === "import") return doImport();
    if (a === "aiRead") return aiRead();
    if (a === "cancelImport") { pending = null; chat.forEach(m => { if (m.buttons && m.buttons.some(b => ["import", "aiRead"].includes(b[1]))) m.buttons = []; }); say("No problem, I didn't add anything."); return; }
    if (a.startsWith("ask:")) return ask(a.slice(4));
  }

  function bind() {
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-act]");
      if (b) act(b.dataset.act);
      const c = e.target.closest("[data-close]");
      if (c) c.closest("dialog").close();
    });
    $("askForm").addEventListener("submit", e => { e.preventDefault(); const q = $("q").value; $("q").value = ""; ask(q); });
    $("upBtn").addEventListener("click", pickFile);
    $("payOpen").addEventListener("click", openPay);
    $("menuOpen").addEventListener("click", () => act("menu"));
    $("stmtFile").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (f) readStatement(f); });
    $("chat").addEventListener("submit", e => {
      const f = e.target.closest("form.pw");
      if (!f) return;
      e.preventDefault();
      const pw = f.querySelector("input").value;
      const m = chat[Number(f.dataset.pw)]; if (m) m.password = false;
      if (pendingFile && pw) readStatement(pendingFile, pw);
    });

    $("kOut").addEventListener("click", () => setPayKind("expense"));
    $("kIn").addEventListener("click", () => setPayKind("income"));
    $("payForm").addEventListener("submit", e => {
      e.preventDefault();
      const amount = parseFloat($("pAmt").value), description = $("pTo").value.trim(), date = $("pDate").value;
      if (!(amount > 0) || !description || !date) return;
      $("payDlg").close();
      addPayment({ amount, description, date, type: payKind });
    });

    $("upForm").addEventListener("submit", async e => {
      e.preventDefault();
      const u = { payment: $("uName").value.trim().slice(0, 40), amount: parseFloat($("uAmt").value), due: $("uDue").value };
      if (!u.payment || !(u.amount > 0) || !u.due) return;
      if (isSample()) allUp().push({ ...u, id: "s" + newId() });
      else { if (!store) await openMine(); upcoming.push(await persist(st => st.addUp(u))); }
      $("upForm").reset(); renderMenu(); render();
    });
    $("upList").addEventListener("click", async e => {
      const b = e.target.closest("[data-del]");
      if (!b) return;
      const id = b.dataset.del;
      if (isSample()) sampleUp = allUp().filter(u => u.id !== id);
      else { await persist(st => st.delUp(id)); upcoming = upcoming.filter(u => u.id !== id); }
      renderMenu(); render();
    });
    $("lEn").addEventListener("click", () => { prefs.lang = "English"; savePrefs(); renderMenu(); });
    $("lHi").addEventListener("click", () => { prefs.lang = "Hinglish"; savePrefs(); renderMenu(); });
    $("sampleBtn").addEventListener("click", () => { $("menuDlg").close(); setMode(isSample() ? "mine" : "sample"); });
    $("clearBtn").addEventListener("click", async () => {
      const b = $("clearBtn");
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to delete everything (can't be undone)"; return; }
      delete b.dataset.sure; b.textContent = "Delete all my data";
      await persist(st => st.clear()); tx = []; upcoming = [];
      $("menuDlg").close(); render(); hello();
    });
  }

  async function boot() {
    bind();
    if (!isSample()) await openMine();
    render(); hello();
  }
  boot();
}
