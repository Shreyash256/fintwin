/*
 * app.js - FinTwin, the simple version: one screen.
 * Top: safe to spend today + left at month end. Below: a chatbot.
 * Buttons: upload bank statement, add payment (with a Fine / Careful / Not good verdict).
 * All money maths comes from twin.js and future.js. The AI (when available) only puts those numbers into words.
 */
{
  "use strict";
  const T = window.Twin, S = window.Statement, R = window.Reader, F = window.Future, Q = window.Quick, KB = window.KB, RM = window.Reminders, BR = window.Brain, CA = window.Calc, PL = window.Planner, inr = T.inr;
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
  let tx = [], upcoming = [], quick = null, store = null, loading = false, onb = null, incomeAsk = null, planAsk = null, lastPlan = null;
  let meta = { plan: "free", uploads: [], early: false };   // plan, statement uploads (dates), early-access sign-up
  let ctx = {};   // what the chat talked about last, for follow-ups like "what about 8000?" and "why?"
  let sampleExtra = [], sampleUp = null, chat = [], aiCtrl = null, pending = null, pendingFile = null, payKind = "expense";

  if (prefs.mode !== "mine") prefs.mode = "mine";   // no sample data, ever: only what the user tells us or uploads
  const isSample = () => false;
  const today = () => (isSample() ? SAMPLE_TODAY : T.todayISO());
  const allTx = () => (isSample() ? (window.FINTWIN_SAMPLES[SAMPLE] || []).concat(sampleExtra) : tx);
  const allUp = () => (isSample() ? (sampleUp || (sampleUp = [{ id: "s1", payment: "Rent", amount: 15000, due: "2026-12-14", monthly: true }])) : upcoming);
  const hasStatement = () => isSample() || tx.some(r => r.source === "statement");
  // "twin": full brain from transactions · "quick": from the 4 answers · "none": nothing yet
  const mode = () => (hasStatement() ? "twin" : quick ? "quick" : tx.length ? "twin" : "none");
  const getState = () => (mode() === "twin" ? T.buildState(allTx(), today()) : null);
  const quickNow = extra => Q.compute(quick, extra ? tx.concat(extra) : tx, today());

  const LOCAL_KEY = "fintwin.mine.v1";   // same place as before, so people keep their data
  const deviceStore = {
    kind: "device", mem: null,
    read() { return readJSON(LOCAL_KEY) || this.mem || { tx: [], upcoming: [], quick: null, meta: null }; },
    write(d) { this.mem = d; try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch (e) { /* memory only */ } },
    async load() { const d = this.read(); return { tx: d.tx || [], upcoming: d.upcoming || [], quick: d.quick || null, meta: d.meta || null }; },
    async setQuick(q) { const d = this.read(); d.quick = q; this.write(d); },
    async setMeta(m) { const d = this.read(); d.meta = m; this.write(d); },
    async addTx(t) { const d = this.read(), r = { ...t, id: newId() }; (d.tx = d.tx || []).push(r); this.write(d); return r; },
    async addMany(list) { const d = this.read(), out = list.map(t => ({ ...t, id: newId() })); d.tx = (d.tx || []).concat(out); this.write(d); return out; },
    async addUp(u) { const d = this.read(), r = { ...u, id: newId() }; (d.upcoming = d.upcoming || []).push(r); this.write(d); return r; },
    async delUp(id) { const d = this.read(); d.upcoming = (d.upcoming || []).filter(r => r.id !== id); this.write(d); },
    async updUp(id, u) { const d = this.read(); d.upcoming = (d.upcoming || []).map(r => (r.id === id ? { ...u, id } : r)); this.write(d); },
    async clear() { const d = this.read(); this.write({ tx: [], upcoming: [], quick: null, meta: d.meta || null }); },   // the plan and upload count stay
  };

  function accountStore(db, uid) {
    const prof = db.doc(`data/users/${uid}/profile`), txc = prof.collection("tx"), upc = prof.collection("upcoming");
    const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
    const add = async (col, t) => { const ref = col.doc(); await ref.set(t); return { ...t, id: ref.id }; };
    let saved = {};   // the profile record: {quick, meta}
    return {
      kind: "account",
      async load() {
        const [a, b] = await Promise.all([txc.get(), upc.get()]);
        let d = null;
        try { const snap = await prof.get(); d = snap && typeof snap.data === "function" ? snap.data() : null; } catch (e) { d = null; }
        saved = d || {};
        return { tx: rows(a), upcoming: rows(b), quick: saved.quick || null, meta: saved.meta || null };
      },
      async setQuick(q) { saved = { ...saved, quick: q }; await prof.set(saved); },
      async setMeta(m) { saved = { ...saved, meta: m }; await prof.set(saved); },
      addTx: t => add(txc, t),
      async addMany(list, progress) { const out = []; for (const t of list) { out.push(await add(txc, t)); if (progress) progress(out.length); } return out; },
      addUp: u => add(upc, u),
      async delUp(id) { await upc.doc(id).delete(); },
      async updUp(id, u) { const { id: _, ...data } = u; await upc.doc(id).set(data); },
      async clear() { for (const r of tx) await txc.doc(r.id).delete(); for (const r of upcoming) await upc.doc(r.id).delete(); try { saved = { ...saved, quick: null }; await prof.set(saved); } catch (e) { /* nothing saved */ } },
    };
  }

  async function persist(fn) {
    try { return await fn(store); } catch (e) {
      if (store && store.kind === "account") {   // account saving failed: keep going on this device
        store = deviceStore;
        deviceStore.write({ tx: tx.slice(), upcoming: upcoming.slice(), quick, meta });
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
    store = chosen; tx = data.tx; upcoming = data.upcoming; quick = data.quick || null; meta = Object.assign({ plan: "free", uploads: [], early: false }, data.meta || {}); loading = false;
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
    helloMain();
    if (!loading) remindDue();
  }

  function helloMain() {
    chat = [];
    if (loading) { say("Loading your money…"); return; }
    const hi = prefs.lang === "Hinglish";
    if (mode() === "quick") {
      const c = quickNow();
      if (c.stale) {
        say(hi ? `Naya mahina shuru! 🎉 ${c.month} ke liye 4 sawaal phir se answer karo, taaki main sahi prediction de sakun.` : `New month! 🎉 Answer the 4 quick questions again for ${c.month}, so my prediction stays right.`, { buttons: [[hi ? "Shuru karo" : "Start", "quick"]] });
        return;
      }
      say((hi ? "Welcome back! 👋 " : "Welcome back! 👋 ") + Q.text("month", c, prefs.lang) + "\n\n" + Q.text("safe", c, prefs.lang),
        { how: hi ? "Aapke 4 answers se. Zyada sahi prediction ke liye bank statement upload karo." : "From your 4 answers. Upload a bank statement for a more exact prediction." });
      return;
    }
    const s = getState();
    if (!s) {
      say("Hi! I'm FinTwin, your money friend 👋 Ask me anything in English or Hinglish. I can:", {
        can: ["💰 Tell you how much is safe to spend today", "📅 Predict how much will be left at month end", "✅ Tell you after every payment if it was fine or not (just type \"spent 450 on swiggy\")", "🔮 Show your money in 15 years"],
      });
      say("Pick how to start (both work):\n• 📄 Upload your bank statement for the most exact picture, or\n• 💬 Answer 4 quick questions, no statement needed.\n\nOr just ask me any money question, like \"What is a SIP?\" or \"EMI for 2 lakh at 12% for 2 years\".", {
        buttons: [["📄 Upload bank statement", "upload"], ["💬 Answer 4 quick questions", "quick"]],
      });
      return;
    }
    const f = T.safeToSpend(s, allUp());
    say(T.greeting(s, TONE, prefs.lang) + (f ? "\n\n" + T.safeText(f, TONE, prefs.lang) : ""),
      isSample() ? { how: "This is sample data (made up). Tap 'Use my own money' at the top to start with yours." } : null);
  }

  // ---- reminders: due soon or overdue, shown when the app opens
  function remindDue() {
    const hi = prefs.lang === "Hinglish", due = RM.dueSoon(allUp(), today(), 3);
    if (!due.length) return;
    const when = u => u.daysLeft < 0 ? (hi ? `${-u.daysLeft} din pehle due tha` : `was due ${-u.daysLeft} day${u.daysLeft === -1 ? "" : "s"} ago`)
      : u.daysLeft === 0 ? (hi ? "aaj due hai" : "is due today") : u.daysLeft === 1 ? (hi ? "kal due hai" : "is due tomorrow") : (hi ? `${u.daysLeft} din mein due hai` : `is due in ${u.daysLeft} days`);
    const lines = due.map(u => `• ${u.payment} ${inr(u.amount)} ${when(u)} (${T.shortDate(u.due)})`).join("\n");
    say((hi ? "🔔 Yaad dila raha hoon:\n" : "🔔 Reminder:\n") + lines + (hi ? "\n\nYe paise pehle se alag rakhe gaye hain. Bhar diya ho toh batao:" : "\n\nThis money is already kept aside. Paid it? Tell me:"),
      { buttons: due.slice(0, 3).map(u => [hi ? `✅ ${u.payment} bhar diya` : `✅ I paid ${u.payment}`, "paid:" + u.id]) });
  }

  async function markPaid(id) {
    const u = allUp().find(x => x.id === id), hi = prefs.lang === "Hinglish";
    if (!u) return;
    chat.forEach(m => { if (m.buttons) m.buttons = m.buttons.filter(b => b[1] !== "paid:" + id); });
    const next = u.monthly ? { payment: u.payment, amount: u.amount, due: RM.nextMonth(u.due), monthly: true } : null;
    if (isSample()) sampleUp = allUp().map(x => (x.id === id ? (next ? { ...next, id } : null) : x)).filter(Boolean);
    else if (next) { await persist(st => st.updUp(id, next)); upcoming = upcoming.map(x => (x.id === id ? { ...next, id } : x)); }
    else { await persist(st => st.delUp(id)); upcoming = upcoming.filter(x => x.id !== id); }
    if (mode() === "quick" && quick) {   // it was part of answer 4, so stop keeping it aside
      quick = Object.assign({}, quick, { keep: Math.max(0, quick.keep - u.amount) });
      try { await persist(st => st.setQuick(quick)); } catch (e) { /* this visit only */ }
    }
    const rec = { date: today(), description: u.payment.slice(0, 60), amount: Math.round(u.amount * 100) / 100, type: "expense", category: T.guessCategory(getState(), u.payment), source: "manual", planned: true, createdAt: new Date().toISOString() };
    if (isSample()) sampleExtra.push({ ...rec, id: "x" + newId() });
    else { if (!store) await openMine(); tx.push(await persist(st => st.addTx(rec))); }
    me(hi ? `${u.payment} bhar diya: ${inr(u.amount)}` : `Paid ${u.payment}: ${inr(u.amount)}`);
    const nextLine = next ? (hi ? `Agla reminder ${T.shortDate(next.due)} ko.` : `Next reminder on ${T.shortDate(next.due)}.`) : (hi ? "Ye ek baar ka payment tha, list se hata diya." : "It was a one-time payment, so I removed it from the list.");
    say(hi ? "Badhiya, time pe bhara! 👏" : "Nice, paid on time! 👏", { verdict: { cls: "ok", icon: "✅", word: hi ? "Time pe bhara" : "Paid on time", what: `${inr(rec.amount)} · ${rec.description}`,
      lines: [[hi ? "Safe kharch pe asar nahi" : "No change to your safe-to-spend", hi ? "Ye paise pehle se alag rakhe the." : "This money was already kept aside."], [hi ? "Reminder" : "Reminder", nextLine]] } });
    render();
  }

  function downloadICS(name, text) {
    try {
      const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { say("Couldn't save the calendar file here. Use 'Add to Google Calendar' instead."); }
  }
  const upEvent = u => ({ title: `${u.payment} ${inr(u.amount)} due (FinTwin)`, date: u.due, monthly: !!u.monthly, details: "Reminder from FinTwin. This money is kept aside in your safe-to-spend." });
  const dailyEvent = () => ({ title: "Add today's payments to FinTwin", date: T.todayISO(), time: $("dTime").value || "21:00", daily: true, details: "Open FinTwin and add today's payments so your numbers stay right." });

  function renderChips() {
    const md = loading ? "loading" : mode(), s = md === "twin" ? getState() : null;
    const list = md === "loading" ? [] : md === "none" ? [["How much will be left at month end?"], ["Month end mein kitna bachega?"], ["📄 Upload statement", null, "upload"], ["What is a SIP?"], ["EMI for 2 lakh at 12% for 2 years"], ["UPI fraud: what to do?"], ["What can you do?"]]
      : md === "quick" ? [["How much can I spend today?"], ["How much will be left at month end?"], ["Aaj kitna kharch kar sakta hoon?"], ["Can I buy a ₹5,000 phone?"], ["🔮 Talk to Future You", "Talk to future me"], ["📄 Upload statement", null, "upload"], ["Tips to save money", "How to save money?"], ["🔔 Reminders", null, "menu"], ["✏️ Update my numbers", null, "quick"]]
      : !s ? [] : [
        ["How much can I spend today?"], ["How much will be left at month end?"], ["Month end mein kitna bachega?"], ["Where is my money going?"],
        ["Should I buy a ₹15,000 phone?"], ["🔮 Talk to Future You", "Talk to future me"], ["What if I buy a ₹90,000 bike on EMI?"], ["🔔 Reminders", null, "menu"], ["📄 Upload statement", null, "upload"],
      ];
    $("chips").hidden = !list.length;
    $("chips").innerHTML = list.map(([l, q, a]) => `<button type="button" data-act="${esc(a || "ask:" + (q || l))}">${esc(l)}</button>`).join("");
  }

  // ---------------------------------------------------------------- the two numbers at the top
  function renderTop() {
    const nums = $("nums"), line = $("modeLine");
    line.hidden = !isSample();
    line.innerHTML = isSample() ? `Showing sample data · <button type="button" data-act="mine">Use my own money</button>` : "";
    if (loading) { nums.innerHTML = "<p>Loading your money…</p>"; return; }
    if (mode() === "quick") {
      const c = quickNow();
      if (c.stale) {
        nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b>–</b><small>New month: update your numbers</small></div><div class="num"><span>Left at month end</span><b>–</b><small>Tap Menu → Update my numbers</small></div>`;
        return;
      }
      nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b class="${c.short ? "bad" : ""}">${inr(c.perDay)}</b>
          <small>${c.short ? `You're ${inr(-c.free)} short this month` : `each day, for ${c.daysLeft} day${c.daysLeft === 1 ? "" : "s"}`}</small></div>
        <div class="num"><span>Left at month end</span><b class="${c.monthEnd < 0 ? "bad" : ""}">${inr(c.monthEnd)}</b>
          <small>${c.monthEnd < 0 ? "You'll run short at your normal pace" : "at your normal pace"}</small></div>`;
      return;
    }
    const s = getState();
    const f = s && T.safeToSpend(s, allUp()), fc = s && s.forecast;
    const thisMonth = allTx().some(r => String(r.date).slice(0, 7) === today().slice(0, 7));
    if (s && (!f || !fc || !thisMonth)) {   // nothing from this month yet: show the usual month instead of half-empty numbers
      nums.innerHTML = `<div class="num"><span>Usual money in</span><b>${inr(s.avgIncome)}</b><small>a month</small></div>
        <div class="num"><span>Usual savings</span><b class="${s.avgSavings < 0 ? "bad" : ""}">${inr(s.avgSavings)}</b><small>a month. Add this month's payments to see today's numbers</small></div>`;
      return;
    }
    if (!f || !fc) {
      nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b>–</b><small>Upload a statement or answer 4 questions</small></div>
        <div class="num"><span>Left at month end</span><b>–</b><small>FinTwin predicts this for you</small></div>`;
      return;
    }
    const short = f.free < 0, end = fc.projectedLeft - (f.keptAside || 0);   // important payments not paid yet count too
    nums.innerHTML = `<div class="num"><span>Safe to spend today</span><b class="${short ? "bad" : ""}">${short ? "₹0" : inr(f.perDay)}</b>
        <small>${short ? `You're ${inr(-f.free)} short this month` : `each day, for ${f.daysLeft} day${f.daysLeft === 1 ? "" : "s"}`}</small></div>
      <div class="num"><span>Left at month end</span><b class="${end < 0 ? "bad" : ""}">${inr(end)}</b>
        <small>${end < 0 ? "You'll run short if you keep going like this" : f.keptAside ? "after rent/EMI, at your normal pace" : "if you keep spending like now"}</small></div>`;
  }

  function render() { renderTop(); renderChips(); }

  // ---------------------------------------------------------------- answering questions
  let sampleNS, sampleAsked = false;
  async function getSample() { if (!sampleAsked) { sampleAsked = true; sampleNS = await use("sample"); } return sampleNS; }
  const language = () => (prefs.lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English");

  const RULES = `Rules: Use ONLY the numbers in FACTS, written with ₹ and Indian digit grouping (₹1,34,953). Never calculate, estimate or invent numbers. If FACTS has a verdict or status, explain it and don't change it. For "should I buy" questions, show the trade-off and let them decide; never shame them. Never recommend loans, credit cards, investments or any financial product. For general money questions (saving, budgeting, SIP, CIBIL, loans, insurance, scams, banking), explain simply and neutrally, without naming or recommending specific products, and add that it's general information, not financial advice. Never give tax slabs or interest rates from memory. If the question isn't about money at all, say in one friendly line that you only help with money. Under 70 words, plain text, no headings or lists.`;
  const futureSystem = year => `You are the future self of ${WHO}, talking to them from the year ${year}. Speak as an older, wiser, warm and funny version of them, using "we" and "us". Reply in ${language()}.
Rules: Use ONLY the numbers in FACTS, copied exactly as written (they are already in ₹ lakh or crore). Never calculate, round differently, estimate or invent numbers. Always make clear it's a range that depends on how income and prices grow, not a promise. If FACTS has a warning, mention it gently. For a decision, show both lives and let them decide; never shame them. Never recommend investments, funds, stocks, loans, insurance, credit cards or any financial product. Under 80 words, plain text, no headings or lists.`;

  // ---- AI on your own website: FinTwin's server at /api/chat (Netlify). Off on GitHub Pages: the ML brain answers instead.
  let aiServer = null;   // null = not tried yet, true = works, false = not available here
  const AI_DAILY = { free: 20, plus: 100 };
  function aiAllowed() {
    const day = T.todayISO(), c = meta.ai && meta.ai.day === day ? meta.ai : { day, n: 0 };
    return c.n < AI_DAILY[isPlus() ? "plus" : "free"];
  }
  function aiCount() { const day = T.todayISO(); meta.ai = meta.ai && meta.ai.day === day ? { day, n: meta.ai.n + 1 } : { day, n: 1 }; saveMeta(); }
  async function serverAI(question, facts, draft, future, open) {
    if (aiServer === false || isSample() && location.protocol === "file:") return null;
    if (!aiAllowed()) { if (!aiNoted) { aiNoted = true; say(prefs.lang === "Hinglish" ? "Aaj ke AI jawab khatam ho gaye 🙂 Kal phir milenge. Tab tak main apne built-in jawab deta rahunga." : "You've used today's AI answers 🙂 They refill tomorrow. Until then I'll keep answering with my built-in brain.", { how: isPlus() ? "" : "Plus gives 100 AI answers a day." }); } return null; }
    const history = chat.filter(m => m.text && m.text !== "…").slice(-7, -1).map(m => ({ who: m.who, text: m.text }));
    try {
      const r = await timeout(fetch("api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, facts, draft, lang: prefs.lang, future: !!future, history, open: !!open }) }), 25000);
      if (!r.ok && ![429, 502, 504].includes(r.status)) { aiServer = false; return null; }   // no AI server here (GitHub Pages, no key yet...)
      if (!r.ok) return null;   // busy or limited: try again next time
      if (!/json/.test(r.headers.get("content-type") || "")) { aiServer = false; return null; }
      const j = await r.json();
      aiServer = true;
      if (j && j.skip) return null;   // free AI: only open questions go to it
      if (j && j.text) { aiCount(); return j.text.trim(); }
      return null;
    } catch (e) { return null; }
  }
  let aiNoted = false;

  async function aiWord(question, facts, draft, onText, system, open) {
    const ai = await getSample();
    if (!ai) return serverAI(question, facts, draft, system && /future self/.test(system), open);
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

  function noteLanguage(q) {
    if (q.split(/\s+/).length < 3) return;
    const lang = Q.isHinglish(q) ? "Hinglish" : /[a-z]{3,}/i.test(q) ? "English" : prefs.lang;
    if (lang !== prefs.lang) { prefs.lang = lang; savePrefs(); }
  }

  // ---- the 4 quick questions (no bank statement needed)
  function startQuick(intro, then) {
    const hi = prefs.lang === "Hinglish";
    onb = { step: 0, answers: {}, then: then || null };
    chat.forEach(m => { if (m.buttons) m.buttons = m.buttons.filter(b => b[1] !== "quick"); });
    say((intro ? intro + "\n\n" : "") + (hi ? Q.QUESTIONS[0].hi : Q.QUESTIONS[0].en), { how: hi ? "Rukna ho toh 'skip' likho." : "Type 'skip' to stop." });
    setTimeout(() => $("q").focus(), 50);
  }

  async function onbAnswer(text) {
    const hi = prefs.lang === "Hinglish", step = Q.QUESTIONS[onb.step];
    if (/^(skip|stop|cancel|later|baad mein|rehne do|chhodo)\b/i.test(text)) {
      onb = null; say(hi ? "Theek hai, jab chaho tab Menu se shuru kar sakte ho 🙂" : "No problem. You can start again anytime from the Menu 🙂"); render(); return;
    }
    // a full question in the middle (not just an amount): answer it, then carry on
    if (text.split(/\s+/).length >= 5 && !/^(around|about|approx|roughly|lagbhag|kareeb|almost|maybe|shayad)?\s*(₹|rs\.?)?\s*[\d,.]+\s*(k|lakh|hazar|thousand)?\b/i.test(text)) {
      const saved = onb; onb = null;
      await route(text);
      if (!onb) { onb = saved; say(hi ? `Ab 4 sawaalon pe wapas:\n\n${step.hi}` : `Back to the 4 questions:\n\n${step.en}`); }
      return;
    }
    const v = Q.parseMoney(text);
    const k = v == null ? KB.match(text) : null;
    if (k && !["greet", "thanks"].includes(k.id)) {   // a real question in the middle: answer it, then carry on
      await answerKB(text, k);
      say(hi ? `Ab 4 sawaalon pe wapas:\n\n${step.hi}` : `Back to the 4 questions:\n\n${step.en}`);
      return;
    }
    if (v == null || v < 0 || (step.key === "monthly" && v === 0)) {
      say(hi ? `Bas ek number likho, jaise 25000 ya 25k 🙂\n\n${step.hi}` : `Just type a number, like 25000 or 25k 🙂\n\n${step.en}`);
      return;
    }
    onb.answers[step.key] = v;
    onb.step += 1;
    if (onb.step < Q.QUESTIONS.length) { const nx = Q.QUESTIONS[onb.step]; say(hi ? nx.hi : nx.en); return; }
    const a = onb.answers, then = onb.then;
    onb = null;
    const q = { balance: a.balance, monthly: a.monthly, incoming: a.incoming, keep: a.keep, asOf: today() };
    if (!store) await openMine();
    try { await persist(st => st.setQuick(q)); } catch (e) { /* keep it for this visit */ }
    quick = q;
    if (isSample()) { prefs.mode = "mine"; savePrefs(); }
    render();
    const c = quickNow();
    say((hi ? "Ho gaya! ✅ " : "Done! ✅ ") + Q.text("month", c, prefs.lang) + "\n\n" + Q.text("safe", c, prefs.lang) +
      (hi ? "\n\nAb har payment 'Add payment' se add karo, main bataunga sahi tha ya nahi." : "\n\nNow add each payment with 'Add payment' and I'll tell you if it was fine."),
      { how: hi ? "Aapke 4 answers se · numbers FinTwin ke" : "From your 4 answers · numbers by FinTwin" });
    if (then) { const qi = Q.intent(then); if (!["month", "safe", "other"].includes(qi.intent)) await answerQuick(then); }
  }

  async function incomeAnswer(text) {
    const hi = prefs.lang === "Hinglish", q0 = incomeAsk.q;
    if (/^(skip|stop|cancel|later|baad mein|rehne do|chhodo)\b/i.test(text)) { incomeAsk = null; say(hi ? "Theek hai 🙂" : "No problem 🙂"); return; }
    const v = Q.parseMoney(text);
    if (!(v > 0)) { say(hi ? "Bas monthly income ka number likho, jaise 30000 ya 30k 🙂" : "Just type your monthly income as a number, like 30000 or 30k 🙂"); return; }
    incomeAsk = null;
    quick = Object.assign({}, quick, { income: v });
    try { await persist(st => st.setQuick(quick)); } catch (e) { /* keep for this visit */ }
    return answerQuick(q0);
  }

  async function answerQuick(q, forced) {
    const c = quickNow(), qi = forced && forced.intent ? Object.assign(Q.intent(q), forced, { amount: forced.amount != null ? forced.amount : Q.intent(q).amount }) : Q.intent(q), hi = prefs.lang === "Hinglish";
    if (c.stale) { startQuick(hi ? "Naya mahina hai, pehle 4 sawaal phir se:" : "It's a new month, so first the 4 quick questions again:", q); return; }
    if (qi.intent === "future") {
      if (!quick.income) {
        incomeAsk = { q };
        say(hi ? "Future You ke liye ek aur sawaal 🔮 Aapki monthly income kitni hai? (salary, pocket money, pension ya business, andaaza bhi chalega)" : "One more question for Future You 🔮 What's your monthly income? (salary, pocket money, pension or business; roughly is fine)", { how: hi ? "Rukna ho toh 'skip' likho." : "Type 'skip' to stop." });
        return;
      }
      const base = { income: quick.income, spend: quick.monthly + quick.keep };
      const d = /what if|what happens if|agar|two lives|2 lives/i.test(q) ? F.parseWhatIf(q) : null;
      return answerFuture(q, d, base, 0);
    }
    let facts = c, draft;
    if (qi.intent === "buy") { facts = Object.assign({ purchase: Q.purchase(c, qi.amount) }, c); draft = Q.text("buy", c, prefs.lang, facts.purchase); }
    else draft = Q.text(["safe", "month", "where", "tips"].includes(qi.intent) ? qi.intent : "other", c, prefs.lang);
    const msg = say("…", { facts });
    if (qi.intent !== "where") {
      const text = await aiWord(q, facts, draft, part => { msg.text = part; renderChat(); });
      if (text) { msg.text = text; msg.how = "Words by AI · numbers by FinTwin, from your 4 answers"; renderChat(); return; }
    }
    msg.text = draft; msg.how = "Numbers by FinTwin, from your 4 answers";
    if (qi.intent === "other") { msg.facts = null; msg.how = ""; msg.text = hi ? "Ye main theek se samajh nahi paaya 🙂 Main in cheezon mein help kar sakta hoon:" : "I didn't quite get that 🙂 Here's what I can help with:"; msg.buttons = optionButtons(); }
    if (qi.intent === "where") msg.buttons = [["📄 Upload bank statement", "upload"]];
    renderChat();
  }

  // Options shown whenever FinTwin isn't sure what was asked: no dead ends.
  function optionButtons() {
    const md = mode(), hi = prefs.lang === "Hinglish", list = [];
    list.push([hi ? "Aaj kitna kharch kar sakta hoon?" : "How much can I spend today?", "ask:How much can I spend today?"]);
    list.push([hi ? "Month end mein kitna bachega?" : "How much will be left at month end?", "ask:How much will be left at month end?"]);
    list.push([hi ? "Kya main ₹5,000 ka phone le sakta hoon?" : "Can I buy a ₹5,000 phone?", "ask:Can I buy a ₹5,000 phone?", true]);
    if (md !== "twin") list.push([hi ? "📄 Bank statement upload karo" : "📄 Upload bank statement", "upload", true]);
    else list.push([hi ? "Paise kahan ja rahe hain?" : "Where is my money going?", "ask:Where is my money going?", true]);
    list.push([hi ? "🔮 Future You se baat karo" : "🔮 Talk to Future You", "ask:Talk to future me", true]);
    list.push([hi ? "Paise bachane ke tips" : "Tips to save money", "ask:How to save money?", true]);
    return list;
  }

  async function sayKnown(q, en, facts) {   // general answers: built-in text, re-worded by AI when it's there
    const msg = say("…", facts ? { facts } : null);
    const text = await aiWord(q, facts || { answer: en }, en, part => { msg.text = part; renderChat(); });
    msg.text = text || en;
    msg.how = text ? "Words by AI · checked info by FinTwin" : "";
    renderChat();
  }

  const SMALL = {
    who: ["I'm FinTwin, your money friend 🙂 I'm a small AI that lives on your phone: I predict your month end, tell you how much is safe to spend, judge each payment and answer money questions, in English or Hinglish.",
      "Main FinTwin hoon, aapka money dost 🙂 Ek chhota AI jo aapke phone pe chalta hai: month end predict karta hoon, aaj kitna safe kharch hai batata hoon, har payment check karta hoon aur paison ke sawaalon ka jawab deta hoon."],
    howareyou: ["I'm doing great, thanks for asking! 😊 How's your money doing? Ask me \"How much can I spend today?\" and let's check.", "Main badhiya hoon, shukriya! 😊 Aapke paise kaise chal rahe hain? Pucho \"aaj kitna kharch kar sakta hoon?\""],
    bye: ["Bye! 👋 Add your payments as you go and I'll keep an eye on your month.", "Bye! 👋 Payments add karte rehna, main aapke mahine pe nazar rakhunga."],
    joke: ["Why did the rupee go to school? To become a little more 'cents'-ible 😄 Okay, money tip instead: wait 24 hours before any non-essential buy.", "Paise ne school kyun join kiya? Thoda 'sense'-ible banne ke liye 😄 Ab ek tip: koi bhi gair-zaroori cheez lene se pehle 24 ghante ruko."],
  };
  const LABEL = {
    safe: ["How much can I spend today?", "Aaj kitna kharch kar sakta hoon?"], month: ["How much will be left at month end?", "Month end mein kitna bachega?"],
    buy: ["Can I buy something?", "Kya main kuch le sakta hoon?"], where: ["Where is my money going?", "Paise kahan ja rahe hain?"],
    tips: ["Tips to save money", "Paise bachane ke tips"], future: ["Talk to Future You", "Future You se baat karo"], whatif: ["What if I buy a ₹90,000 bike on EMI?", "What if I buy a ₹90,000 bike on EMI?"],
    emi: ["EMI calculator", "EMI calculator"], spent: ["Add a payment", "Payment add karo"], received: ["Add money I received", "Aaye paise add karo"],
    upload: ["Upload bank statement", "Bank statement upload karo"], reminder: ["Reminders", "Reminders"], update: ["Update my numbers", "Numbers update karo"],
    help: ["What can you do?", "Kya kya kar sakte ho?"],
  };
  const ACT = { spent: "pay", received: "pay", upload: "upload", reminder: "menu", update: "quick", buy: "ask:Can I buy a ₹5,000 phone?" };
  function didYouMean(top) {
    const hi = prefs.lang === "Hinglish" ? 1 : 0, seen = new Set(), btns = [];
    top.forEach(({ intent }) => {
      if (seen.has(intent) || ["greet", "thanks", "bye", "joke", "howareyou", "who", "unknown"].includes(intent)) return;
      seen.add(intent);
      if (intent.startsWith("kb:")) { const ex = BR.KB_EXAMPLES[intent.slice(3)]; if (ex) btns.push([ex[0].replace(/^\w/, c => c.toUpperCase()) + "?", "ask:" + ex[0]]); return; }
      const l = LABEL[intent]; if (l) btns.push([l[hi], ACT[intent] || "ask:" + LABEL[intent][0]]);
    });
    return btns.slice(0, 3);
  }

  async function ask(q) {
    q = (q || "").trim();
    if (!q) return;
    me(q);
    if (onb) return onbAnswer(q);
    if (incomeAsk) return incomeAnswer(q);
    // a change of dates for the plan we're making: "not 3 days, from 1st jan to 31st jan"
    if (planAsk || (lastPlan && ctx.lastIntent === "plan")) {
      const base = planAsk || lastPlan.p, np = PL.detect(q, today(), base.amount);
      if (np && (np.start !== base.start || np.end !== base.end || np.amount !== base.amount)) {
        const hi = prefs.lang === "Hinglish";
        if (lastPlan && !planAsk && lastPlan.ex.length) { planAsk = np; return planAnswer(null, lastPlan.ex); }
        planAsk = np; ctx = { lastIntent: "plan" };
        say((hi ? "Theek hai, dates badal di 👍\n\n" : "Got it, I've changed the dates 👍\n\n") + PL.askText(np, prefs.lang)); return;
      }
    }
    if (planAsk) return planAnswer(q);
    // after a plan: "friend owes me 1700" or "party is 1600" -> update the same plan
    if (lastPlan && ctx.lastIntent === "plan" && /\d/.test(q) && !PL.detect(q, today())) {
      const more = PL.parseExpenses(q, today());
      if (more.length && (lastPlan.askMore || more.some(e => e.incoming) || /\b(also|add|and|plus|aur|bhi|change|actually|instead)\b/i.test(q) || more.length === 1 && !/spent|paid|kharch kiye|diye/i.test(q))) {
        const ex = lastPlan.ex.filter(e => !more.some(m => m.name.toLowerCase().split(" ").some(w => w.length > 3 && e.name.toLowerCase().includes(w))));
        planAsk = lastPlan.p; return planAnswer(null, ex.concat(more));
      }
    }
    return route(q);
  }

  async function route(q) {
    noteLanguage(q);
    const md = mode(), hi = prefs.lang === "Hinglish";

    // 0. Clearly not about money (health, sports...): answer kindly, no AI needed
    const OFF = /\b(fever|cough|cold|headache|medicine|tablet|doctor|symptom|disease|diet|weight loss|pregnan|cricket|ipl|football|match score|movie|film|song|actor|actress|politic|election|minister|weather|recipe|cook|homework|exam answer|code|python|javascript|girlfriend|boyfriend|love|joke about|bimari|dawai|dawa|bukhar|sir dard|khana banana|gaana|picture)\b/i;
    const MONEY = /\b(₹|rs|rupee|rupaye|paise|paisa|money|cost|price|bill|fees|fee|emi|loan|insurance|bima|budget|save|saving|spend|kharch|salary|tax|invest|afford|kitne ka|kitna lagega)\b|\d/i;
    if (OFF.test(q) && !MONEY.test(q)) {
      ctx = {};
      say(hi ? "Main sirf paison ke sawaalon mein help karta hoon 🙂 Jaise: \"is mahine kitna bachega?\" ya \"hospital bill ke liye paise kaise plan karu?\"" : "I only help with money questions 🙂 Try something like \"How much will be left this month?\" or \"How do I plan for a hospital bill?\"", { buttons: optionButtons().slice(0, 3) });
      return;
    }

    // Spending planner: "I have 2k till 1st Jan, how should I spend it?" -> ask about expenses, then plan
    const pd = PL.detect(q, today());
    if (pd) {
      const given = PL.inlineExpenses(q);
      if (given.length) {   // they already told us the expenses: plan now, then ask about everyday costs
        const r = PL.planAll(pd, given);
        ctx = { lastIntent: "plan" }; lastPlan = { p: pd, ex: given, askMore: true };
        say(PL.text(pd, given, r, prefs.lang) + (hi ? "\n\n❓ Roz ke kharche bhi hain kya, jaise khana ya auto? Likho (jaise \"khana 150 roz, auto 50 roz\"), main plan update kar dunga." : "\n\n❓ Any everyday costs too, like food or travel? Tell me (like \"food 150 a day, auto 50 a day\") and I'll update the plan."),
          { facts: { money: pd.amount, from: pd.start, to: pd.end, days: pd.days, expenses: given, totalNeeded: r.need, comingIn: r.incoming, left: r.left }, how: "Plan by FinTwin" });
        return;
      }
      ctx = { lastIntent: "plan" }; planAsk = pd; say(PL.askText(pd, prefs.lang), { how: hi ? "Rukna ho toh 'skip' likho." : "Type 'skip' to stop." }); return;
    }

    // 1. EMI calculator (needs amount, rate and time in the message)
    const e = KB.emi(q);
    if (e) { ctx = { lastIntent: "emi" }; return sayKnown(q, KB.emiText(e, prefs.lang), e); }
    // money calculators: SIP, FD, savings goal, inflation, doubling, GST, %
    const cr = CA.solve(q, prefs.lang);
    if (cr) { ctx = { lastIntent: "calc" }; return sayKnown(q, cr.text, cr.facts); }
    const ch = CA.hint(q, prefs.lang);   // a calculator question with a number missing
    if (ch) { ctx = {}; say(ch); return; }

    // 2. The ML model reads the message
    const u = BR.understand(q, ctx);
    let intent = u.confidence < 0.25 ? "unknown" : u.intent;
    const kx = KB.match(q);   // exact words for a specific money topic beat an unsure model
    if (kx && KB.SPECIFIC && KB.SPECIFIC.has(kx.id) && !u.followUp && (intent === "unknown" || (u.confidence < 0.6 && !intent.startsWith("kb:") && !["spent", "received", "buy"].includes(intent)))) intent = "kb:" + kx.id;
    const remember = () => { ctx = { lastIntent: intent === "why" ? ctx.lastIntent : intent, lastItem: u.item || ctx.lastItem, lastAmount: u.amount || ctx.lastAmount }; };

    if (intent === "why") return explainLast();
    const SMALL_WORDS = { joke: /joke|funny|laugh|hasao|hansao|mazak|mazaak/, bye: /\bbye\b|tata|see you|talk later|milte|good ?night|chalta/, who: /\bwho\b|what are you|kaun|\bbot\b|human|banaya|made you|what is (this|fintwin)|fintwin kya/, howareyou: /how (are|r) (you|u)|kaise ho|haal|what'?s up|wassup|sup\b|kya chal|how is it going/ };
    if (SMALL[intent] && !SMALL_WORDS[intent].test(q.toLowerCase())) intent = "unknown";   // small talk only when it's clearly small talk
    if (SMALL[intent]) { remember(); say(SMALL[intent][hi ? 1 : 0], intent === "who" || intent === "howareyou" ? { buttons: optionButtons().slice(0, 3) } : null); return; }
    if (intent === "greet" || intent === "thanks" || intent === "help") { remember(); return answerKB(q, KB.TOPICS.find(t => t.id === (intent === "help" ? "what_can" : intent))); }
    if (intent.startsWith("kb:")) {   // the exact keyword list wins when it names a different topic ("fd" vs "sip")
      remember(); const k0 = KB.match(q);
      return answerKB(q, k0 && k0.id !== intent.slice(3) && !["greet", "thanks", "what_can"].includes(k0.id) ? k0 : KB.TOPICS.find(t => t.id === intent.slice(3)));
    }
    if (intent === "emi") { remember(); say(hi ? "EMI ke liye loan amount, interest aur time batao, jaise \"EMI for 2 lakh at 12% for 2 years\" 🙂" : "Tell me the loan amount, interest and time, like \"EMI for 2 lakh at 12% for 2 years\" 🙂"); return; }
    if (intent === "upload") { remember(); say(hi ? "Statement PDF, Excel ya CSV mein chalega, password wali PDF bhi. Neeche button dabao:" : "PDF, Excel or CSV all work, even password-protected PDFs. Tap below:", { buttons: [[hi ? "📄 Bank statement upload karo" : "📄 Upload bank statement", "upload"]] }); return; }
    if (intent === "reminder") { remember(); say(hi ? "Zaroor! Menu → Important payments mein rent, EMI ya fees add karo aur 🔔 dabao, reminder aapke phone ke calendar mein chala jayega. Roz ka reminder bhi wahin hai." : "Sure! In Menu → Important payments, add rent, EMI or fees and tap 🔔 to put a reminder in your phone's calendar. There's a daily reminder to add payments there too.", { buttons: [[hi ? "🔔 Reminders kholo" : "🔔 Open reminders", "menu"]] }); return; }
    if (intent === "update") { remember(); if (hasStatement()) { say(hi ? "Aapka data bank statement se aata hai. Naya statement upload karo." : "Your numbers come from your bank statement. Upload a newer statement to update them.", { buttons: [[hi ? "📄 Statement upload karo" : "📄 Upload statement", "upload"]] }); return; } return startQuick(); }

    if (intent === "plan") { remember(); say(hi ? "Zaroor! Kitne paise hain aur kab tak chalane hain? Jaise \"mere paas 2000 hai 1 jan tak\" ya \"I have 3000 for 5 days\"." : "Sure! How much money do you have, and till when? Like \"I have 2000 till 1st Jan\" or \"I have 3000 for 5 days\"."); return; }

    // Telling FinTwin how much they have: "I have 2k right now", "mere paas 5000 hai"
    if (intent === "balance" && u.amount != null) { remember(); return setBalance(u.amount); }

    // 3. Adding a payment just by chatting: "spent 450 on swiggy", "salary aa gayi 30000"
    if ((intent === "spent" || intent === "received") && u.amount) {
      remember();
      const desc = u.item || (intent === "received" ? "Money received" : "Payment");
      return addPayment({ amount: u.amount, description: desc, date: today(), type: intent === "received" ? "income" : "expense" }, { fromChat: true });
    }

    // 4. Questions about their own money
    const personal = ["safe", "month", "buy", "where", "tips", "future", "whatif"].includes(intent);
    if (personal) {
      remember();
      const forced = { intent: intent === "whatif" ? "future" : intent, amount: u.amount, item: u.item || ctx.lastItem };
      if (intent === "buy" && !u.amount) { say(hi ? "Kitne ka hai? Amount batao, jaise \"kya main 15000 ka phone le sakta hoon?\" 🙂" : "How much does it cost? Tell me the amount, like \"Can I buy a ₹15,000 phone?\" 🙂"); return; }
      if (md === "quick") return answerQuick(q, forced);
      if (md === "twin") return answerTwin(q, forced);
      if (intent === "where") {
        say(hi ? "Paise kahan ja rahe hain dikhane ke liye mujhe aapka bank statement chahiye (PDF, Excel ya CSV)." : "To show where your money goes, I need your bank statement (PDF, Excel or CSV).", { buttons: [[hi ? "📄 Bank statement upload karo" : "📄 Upload bank statement", "upload"]] });
        return;
      }
      if (intent === "tips") return answerKB(q, KB.TOPICS.find(t => t.id === "save"));
      startQuick(hi ? "Haan, bata sakta hoon! Bank statement ki zaroorat nahi, bas 4 chhote sawaal:" : "Yes, I can! No bank statement needed, just 4 quick questions:", q);
      return;
    }

    // 6. Not sure: search every money topic for the closest answer, or a calculator hint
    const hint = CA.hint(q, prefs.lang);
    if (hint) { say(hint); return; }
    // 7. Not sure: ask the AI first (when there is one), then the closest money topic, then "did you mean...?"
    const msg = say("…");
    const text = aiServer === false && !(await getSample()) ? null : await aiWord(q, md === "quick" ? quickNow() : md === "twin" ? { month: T.monthFacts(getState()) } : { note: "This person has not shared any money details yet." }, null, part => { msg.text = part; renderChat(); }, null, true);
    if (text) { msg.text = text; msg.how = "Answer by AI · general info, not financial advice"; renderChat(); return; }
    const found = KB.search(q);
    if (found) { chat.splice(chat.indexOf(msg), 1); renderChat(); ctx = { lastIntent: "kb:" + found.id }; return answerKB(q, found); }
    const dym = u.known && u.confidence >= 0.22 ? didYouMean(u.top) : [];
    msg.text = dym.length ? (hi ? "Main pakka nahi hoon aap kya pooch rahe ho 🤔 Kya aapka matlab ye tha?" : "I'm not sure what you mean 🤔 Did you mean one of these?")
      : MONEY.test(q) ? (hi ? "Ye main theek se samajh nahi paaya 🙂 Thoda alag tareeke se pucho, ya inme se chuno:" : "I didn't quite get that 🙂 Try asking another way, or pick one of these:")
      : (hi ? "Main sirf paison ke sawaalon mein expert hoon 🙂 In cheezon mein help kar sakta hoon:" : "I'm only good with money questions 🙂 Here's what I can help with:");
    msg.buttons = dym.length ? dym.concat([[hi ? "Aur options" : "More options", "ask:what can you do", true]]) : optionButtons();
    renderChat();
  }

  async function planAnswer(text, given) {
    const hi = prefs.lang === "Hinglish", p = planAsk;
    if (given) { planAsk = null; ctx = { lastIntent: "plan" }; lastPlan = { p, ex: given, askMore: true }; const r = PL.planAll(p, given); say((hi ? "Plan update kiya 👇\n\n" : "Updated your plan 👇\n\n") + PL.text(p, given, r, prefs.lang), { facts: { money: p.amount, days: p.days, expenses: given, totalNeeded: r.need, comingIn: r.incoming }, how: "Plan by FinTwin" }); return; }
    if (/^(skip|stop|cancel|chhodo|rehne do)\b/i.test(text.trim())) { planAsk = null; say(hi ? "Theek hai 🙂" : "No problem 🙂"); return; }
    const ex = PL.parseExpenses(text, today());
    const none = /^(none|nothing|no|nahi|nhi|kuch nahi|pata nahi|don'?t know|idk)\b/i.test(text.trim());
    if (!ex.length && !none) {
      if (text.split(/\s+/).length >= 4) { planAsk = null; return route(text); }   // they asked something else instead
      say(hi ? "Har kharche ke saath amount likho, jaise \"khana 150 roz, recharge 199\". Ya \"nahi\" likho." : "Add an amount to each expense, like \"food 150 a day, recharge 199\". Or type \"none\".");
      return;
    }
    planAsk = null;
    const r = ex.length ? PL.planAll(p, ex) : null;
    lastPlan = { p, ex };
    ctx = { lastIntent: "plan" };
    const draft = PL.text(p, ex, r, prefs.lang);
    say(draft, { facts: Object.assign({ money: p.amount, from: p.start, to: p.end, days: p.days, expenses: ex }, r ? { totalNeeded: r.need, left: r.left, perDay: r.perDay, comingIn: r.incoming, cuts: r.cuts } : {}), how: "Plan by FinTwin" });
  }

  async function setBalance(v) {
    const hi = prefs.lang === "Hinglish", md = mode();
    if (md === "twin") {
      say(hi ? `Noted, ${inr(v)} 👍 Aapke numbers bank statement se aate hain. Naya statement upload karo toh sab update ho jayega.` : `Noted, ${inr(v)} 👍 Your numbers come from your bank statement, so upload a newer one to bring everything up to date.`, { buttons: [[hi ? "📄 Statement upload karo" : "📄 Upload statement", "upload"]] });
      return;
    }
    if (md === "quick" && quick && !quickNow().stale) {   // fresh balance from today; earlier payments are already in it
      quick = Object.assign({}, quick, { balance: v, asOf: today() });
      try { await persist(st => st.setQuick(quick)); } catch (e) { /* this visit only */ }
      render();
      const c = quickNow();
      say((hi ? `Balance update ho gaya: ${inr(v)} ✅\n\n` : `Balance updated to ${inr(v)} ✅\n\n`) + Q.text("safe", c, prefs.lang) + "\n\n" + Q.text("month", c, prefs.lang), { how: hi ? "Aapke answers se · numbers FinTwin ke" : "From your answers · numbers by FinTwin" });
      return;
    }
    // new (or a new month): this was question 1, so ask the other 3
    if (isSample()) { prefs.mode = "mine"; savePrefs(); if (!store) await openMine(); render(); }
    onb = { step: 1, answers: { balance: v }, then: null };
    say((hi ? `Samajh gaya, abhi ${inr(v)} hain 👍 Bas 3 aur chhote sawaal, phir main bataunga aaj kitna safe kharch hai aur month end mein kitna bachega:\n\n` : `Got it, ${inr(v)} right now 👍 Just 3 more quick questions and I'll tell you what's safe to spend today and what'll be left at month end:\n\n`) + (hi ? Q.QUESTIONS[1].hi : Q.QUESTIONS[1].en), { how: hi ? "Rukna ho toh 'skip' likho." : "Type 'skip' to stop." });
  }

  function explainLast() {
    const hi = prefs.lang === "Hinglish", how = KB.TOPICS.find(t => t.id === "how_predict"), md = mode();
    let extra = "";
    if (md === "quick") { const c = quickNow(); if (!c.stale) extra = "\n\n" + Q.text("month", c, prefs.lang); }
    say((hi ? "Maine aise hisaab lagaya: " : "Here's how I worked it out: ") + (hi ? how.hi : how.en) + extra +
      (hi ? "\n\nHar jawab ke neeche 'Numbers behind this' kholke saare numbers dekh sakte ho." : "\n\nOpen 'Numbers behind this' under any answer to see every number."));
  }

  async function answerKB(q, k) {
    const hi = prefs.lang === "Hinglish";
    await sayKnown(q, hi ? k.hi : k.en);
    const m = chat[chat.length - 1];
    if (k.id === "what_can" || k.id === "greet") m.buttons = optionButtons();
    if (k.id === "statement_how" || k.id === "privacy") m.buttons = [[hi ? "📄 Bank statement upload karo" : "📄 Upload bank statement", "upload"]];
    renderChat();
  }

  async function answerTwin(q, forced) {
    const s = getState(), hi = prefs.lang === "Hinglish";
    if (!s) return;
    if (forced ? forced.intent === "future" : F.isFuture(q)) {
      const d = /what if|what happens if|agar|two lives|2 lives/i.test(q) ? F.parseWhatIf(q) : null;
      if (d || !/what if|what happens if|agar/i.test(q)) return answerFuture(q, d, { income: s.avgIncome, spend: s.avgSpend }, s.monthsOfData);
      say(hi ? "Amount bhi batao, jaise \"What if I buy a ₹90,000 bike on EMI?\" 🙂" : "Tell me the amount too, like \"What if I buy a ₹90,000 bike on EMI?\" or \"What if I spend ₹3,000 less a month?\" 🙂");
      return;
    }
    const p = T.parseQuestion(q), qi = forced ? Object.assign(Q.intent(q), forced, { amount: forced.amount != null ? forced.amount : Q.intent(q).amount }) : Q.intent(q);
    if (MONTH_END.test(q) || qi.intent === "month") p.intent = "month";
    else if (qi.intent === "buy") { p.intent = "purchase"; p.amount = qi.amount; p.item = qi.item || (/^(ka|ki|ke|a|an)$/.test(p.item || "") ? null : p.item); }
    else if (qi.intent === "safe") p.intent = "safe";
    else if (qi.intent === "where") p.intent = "breakdown";
    else if (qi.intent === "tips") p.intent = "breakdown";
    let facts = null, draft = null;
    const missing = ["monthly_cost", "purchase", "goal"].includes(p.intent) && !p.amount;
    if (missing) draft = hi ? "Amount bhi batao, jaise \"kya main 15000 ka phone le sakta hoon?\" 🙂" : "Tell me the amount too, like \"Should I buy a ₹15,000 phone?\" 🙂";
    else if (p.intent === "safe") facts = T.safeToSpend(s, allUp()) || {};
    else if (p.intent === "monthly_cost") facts = T.monthlyCostCheck(s, p.amount, Math.max(balanceAllTime(), 0));
    else if (p.intent === "goal") facts = T.goalPlan(s, p.amount, p.item, 0);
    else if (p.intent === "purchase") facts = T.purchaseCheck(s, p.amount, p.item, 0, "");
    else if (p.intent === "breakdown") facts = T.moneyBreakdown(s);
    else if (p.intent === "month") {
      facts = T.monthFacts(s);
      const kept = (T.safeToSpend(s, allUp()) || {}).keptAside || 0;
      if (kept && facts.projectedLeftAtMonthEnd != null) { facts.keptForImportantPayments = kept; facts.projectedLeftAtMonthEnd -= kept; }
    }
    if (!draft && facts) draft = T.replyText(p.intent, facts, TONE, prefs.lang);
    if (facts && facts.keptForImportantPayments) draft += hi ? ` (Isme ${inr(facts.keptForImportantPayments)} rent/EMI ke liye gina hai.)` : ` (That counts ${inr(facts.keptForImportantPayments)} for rent/EMI still to pay.)`;
    const msg = say("…", { facts });
    if (!missing) {
      const context = facts || { month: T.monthFacts(s), whereMoneyGoes: T.moneyBreakdown(s), safeToSpend: T.safeToSpend(s, allUp()) };
      const text = await aiWord(q, context, draft, part => { msg.text = part; renderChat(); });
      if (text) { msg.text = text; msg.how = "Words by AI · numbers by FinTwin"; renderChat(); return; }
    }
    if (draft) { msg.text = draft; msg.how = facts ? "Numbers by FinTwin" : ""; }
    else { msg.text = hi ? "Ye main theek se samajh nahi paaya 🙂 Main in cheezon mein help kar sakta hoon:" : "I didn't quite get that 🙂 Here's what I can help with:"; msg.buttons = optionButtons(); msg.facts = null; }
    renderChat();
  }

  // ---------------------------------------------------------------- Future You (in the chat)
  const series = (rows, key, label, cls) => ({ label, cls, values: [0].concat(rows.map(r => r[key])) });

  async function answerFuture(q, decision, base, monthsOfData) {
    const year = Number(today().slice(0, 4)), g = F.defaults(SAMPLE);
    let facts, draft, lines;
    if (decision) {
      const r = F.twoLivesFacts(base, g, decision, year, monthsOfData);
      facts = r.facts; draft = F.twoLivesText(facts, prefs.lang);
      lines = [series(r.lives.without.rows, "likely", "Without it", "l-likely"), series(r.lives.with.rows, "likely", "With it", "l-with")];
    } else {
      const r = F.futureFacts(base, g, year, monthsOfData);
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

  async function addPayment(t, opts) {
    if (mode() !== "twin") return addPaymentQuick(t, opts);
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
    if (!(opts && opts.fromChat)) me(`${isExp ? "Paid" : "Received"} ${inr(rec.amount)} · ${rec.description}`);
    say(isExp ? "Here's what I think of this payment:" : "Got it!", { verdict: judge(alert, rec, s) });
    render();
  }

  async function addPaymentQuick(t, opts) {
    const isExp = t.type === "expense", hi = prefs.lang === "Hinglish";
    const cat = isExp ? T.guessCategory(null, t.description) : T.guessIncomeCategory(t.description);
    const rec = { date: t.date, description: t.description.slice(0, 60), amount: Math.round(t.amount * 100) / 100, type: t.type, category: cat, source: "manual", createdAt: new Date().toISOString() };
    const before = quick ? quickNow() : null;
    if (!store) await openMine();
    try { tx.push(await persist(st => st.addTx(rec))); } catch (e) { say("Sorry, I couldn't save that payment. Please try again."); return; }
    if (!(opts && opts.fromChat)) me(`${isExp ? "Paid" : "Received"} ${inr(rec.amount)} · ${rec.description}`);
    const what = `${inr(rec.amount)} · ${rec.description} · ${rec.category}`;
    if (!before || before.stale) {
      say(hi ? "Payment save ho gaya ✅" : "Payment saved ✅", { verdict: { cls: "ok", icon: "✅", word: hi ? "Save ho gaya" : "Saved", what, lines: [[hi ? "Ek kaam" : "One thing", hi ? "4 chhote sawaalon ka jawab do, phir main har payment ke baad bataunga sahi tha ya nahi." : "Answer 4 quick questions and I'll tell you after every payment if it was fine."]] }, buttons: [[hi ? "💬 4 sawaal answer karo" : "💬 Answer 4 quick questions", "quick"]] });
      render(); return;
    }
    const after = quickNow();
    if (!isExp) {
      say(hi ? "Mil gaya!" : "Got it!", { verdict: { cls: "ok", icon: "✅", word: hi ? "Paise aaye" : "Money in", what, lines: [[hi ? "Safe kharch" : "Safe to spend now", `${inr(after.perDay)} ${hi ? "roz" : "a day"}`]] } });
      render(); return;
    }
    const v = Q.verdict(before, after, rec, prefs.lang);
    const look = { ok: { cls: "ok", icon: "✅", word: hi ? "Theek hai" : "Fine" }, warn: { cls: "warn", icon: "⚠️", word: hi ? "Dhyan do" : "Careful" }, bad: { cls: "bad", icon: "❌", word: hi ? "Achha nahi" : "Not good" } }[v.level];
    say(hi ? "Is payment ke baare mein:" : "Here's what I think of this payment:", { verdict: Object.assign({}, look, { what, lines: v.lines }) });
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

  // ---------------------------------------------------------------- plans: Free vs Plus
  // Free: 2 statement uploads a month. Plus: unlimited. (No payments yet: "Plus" comes from a tester code.)
  const FREE_UPLOADS = 2, PLUS_CODES = ["FINTWIN-EARLY", "FINTWIN-TEST"];
  const isPlus = () => meta.plan === "plus";
  const uploadsThisMonth = () => (meta.uploads || []).filter(d => String(d).slice(0, 7) === T.todayISO().slice(0, 7)).length;
  const uploadsLeft = () => (isPlus() ? Infinity : Math.max(FREE_UPLOADS - uploadsThisMonth(), 0));
  async function saveMeta() { if (!store) await openMine(); try { await persist(st => st.setMeta(meta)); } catch (e) { /* this visit only */ } }

  function plusCard(reason) {
    const hi = prefs.lang === "Hinglish";
    say((reason ? reason + "\n\n" : "") + (hi ? "⭐ FinTwin Plus: ₹49/mahina ya ₹399/saal" : "⭐ FinTwin Plus: ₹49/month or ₹399/year"), {
      can: hi ? ["📄 Unlimited bank statements aur CSV/Excel uploads", "🏦 Kai bank accounts aur mahino ki history", "🔮 Future You aur Two Lives jitna chaho", "💬 Aane wala: AI chat bina limit ke"]
        : ["📄 Unlimited bank statement and CSV/Excel uploads", "🏦 Several bank accounts and months of history", "🔮 Future You and Two Lives as often as you like", "💬 Coming: AI chat with no limit"],
      buttons: meta.early ? [[hi ? "✅ Aap early access list mein ho" : "✅ You're on the early access list", "noop", true]]
        : [[hi ? "🔔 Plus launch hone pe batana" : "🔔 Notify me when Plus launches", "early"], [hi ? "Mere paas Plus code hai" : "I have a Plus code", "menu", true]],
      how: hi ? "Plus abhi launch nahi hua. Free plan mein har mahine 2 uploads." : "Plus hasn't launched yet. The free plan includes 2 uploads a month.",
    });
  }

  // ---------------------------------------------------------------- bank statement upload
  function pickFile() {
    if (!isSample() && !isPlus() && uploadsLeft() <= 0) {
      const hi = prefs.lang === "Hinglish";
      plusCard(hi ? `Is mahine ke aapke ${FREE_UPLOADS} free statement uploads ho gaye 🙂 Agle mahine ${FREE_UPLOADS} aur milenge. Abhi bhi aap payments add kar sakte ho aur sab kuch pooch sakte ho.`
        : `You've used your ${FREE_UPLOADS} free statement uploads this month 🙂 You get ${FREE_UPLOADS} more next month. You can still add payments and ask me anything.`);
      return;
    }
    const f = $("stmtFile"); f.value = ""; f.click();
  }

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
    meta.uploads = (meta.uploads || []).filter(d => String(d).slice(0, 7) === T.todayISO().slice(0, 7)).concat([T.todayISO()]);
    await saveMeta();
    const s = getState(), f = s && T.safeToSpend(s, allUp());
    msg.text = `Done! ✅ I added ${list.length} transactions.\n\n` + (s ? T.greeting(s, TONE, prefs.lang) : "") + (f ? "\n\n" + T.safeText(f, TONE, prefs.lang) : "");
    msg.buttons = upcoming.length ? [] : [["Add rent / EMI / fees", "menu", true]];
    if (!isPlus()) msg.how = uploadsLeft() > 0 ? `Free plan: ${uploadsLeft()} statement upload${uploadsLeft() === 1 ? "" : "s"} left this month.` : "Free plan: that was your last statement upload this month. Plus gives unlimited uploads.";
    if (!upcoming.length) msg.text += "\n\nTip: add important payments like rent or EMI, so I keep that money aside for you.";
    render(); renderChat();
  }

  // ---------------------------------------------------------------- menu: important payments, language, data
  function renderMenu() {
    const ups = allUp();
    $("upList").innerHTML = ups.length ? ups.map(u => `<li class="up"><span class="what">${esc(u.payment)}<small>due ${esc(T.shortDate(u.due))}${u.monthly ? " · every month" : ""}</small></span><b>${inr(u.amount)}</b><button class="del" type="button" data-del="${esc(u.id)}" aria-label="Remove ${esc(u.payment)}">×</button>
        <span class="upacts"><a href="${esc(RM.gcalLink(upEvent(u)))}" target="_blank" rel="noopener">🔔 Google Calendar</a><button type="button" data-ics="${esc(u.id)}">📅 Phone calendar</button></span></li>`).join("")
      : '<li class="note" style="border:0">None yet.</li>';
    $("uDue").min = today();
    $("dGcal").href = RM.gcalLink(dailyEvent());
    $("lEn").setAttribute("aria-pressed", prefs.lang === "English"); $("lHi").setAttribute("aria-pressed", prefs.lang === "Hinglish");
    $("sampleBtn").textContent = isSample() ? "Use my own money" : "Try with sample data";
    $("dataNote").textContent = isSample() ? "You're looking at made-up sample data." : store && store.kind === "account" ? "Saved privately to your account." : "Saved on this device only.";
    $("quickBtn").hidden = hasStatement(); $("quickBtn").closest(".sect").hidden = hasStatement();
    $("planLine").textContent = isPlus() ? "⭐ FinTwin Plus: unlimited statement uploads." : `Free plan: ${uploadsThisMonth()} of ${FREE_UPLOADS} statement uploads used this month.`;
    $("plusBtn").hidden = isPlus(); $("codeForm").hidden = isPlus();
    $("clearBtn").hidden = isSample(); delete $("clearBtn").dataset.sure; $("clearBtn").textContent = "Delete all my data";
  }

  async function setMode(mode) {
    prefs.mode = mode; savePrefs();
    sampleExtra = []; sampleUp = null;
    if (mode === "mine" && !store) await openMine();
    render(); hello();
  }

  async function act(a) {
    if (a.startsWith("paid:")) return markPaid(a.slice(5));
    if (a === "noop") return;
    if (a === "plus") { if ($("menuDlg").open) $("menuDlg").close(); return plusCard(); }
    if (a === "early") {
      meta.early = true; await saveMeta();
      chat.forEach(m => { if (m.buttons) m.buttons = m.buttons.filter(b => b[1] !== "early"); });
      say(prefs.lang === "Hinglish" ? "Done! ✅ Plus launch hote hi sabse pehle aapko bataenge. Shukriya! 🙏" : "Done! ✅ You'll be among the first to know when Plus launches. Thank you! 🙏");
      return;
    }
    if (a === "upload") return pickFile();
    if (a === "pay") return openPay();
    if (a === "menu") { renderMenu(); $("menuDlg").showModal(); return; }
    if (a === "sample") return;
    if (a === "quick") { if ($("menuDlg").open) $("menuDlg").close(); if (isSample()) { prefs.mode = "mine"; savePrefs(); if (!store) await openMine(); render(); } return startQuick(); }
    if (a === "mine") return setMode("mine");
    if (a === "import") return doImport();
    if (a === "aiRead") return aiRead();
    if (a === "cancelImport") { pending = null; chat.forEach(m => { if (m.buttons && m.buttons.some(b => ["import", "aiRead"].includes(b[1]))) m.buttons = []; }); say("No problem, I didn't add anything."); return; }
    if (a.startsWith("ask:")) { if (onb || incomeAsk) { onb = null; incomeAsk = null; } return ask(a.slice(4)); }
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
      const u = { payment: $("uName").value.trim().slice(0, 40), amount: parseFloat($("uAmt").value), due: $("uDue").value, monthly: $("uMonthly").checked };
      if (!u.payment || !(u.amount > 0) || !u.due) return;
      if (isSample()) allUp().push({ ...u, id: "s" + newId() });
      else { if (!store) await openMine(); upcoming.push(await persist(st => st.addUp(u))); }
      $("upForm").reset(); renderMenu(); render();
    });
    $("dTime").addEventListener("input", () => { $("dGcal").href = RM.gcalLink(dailyEvent()); });
    $("dIcs").addEventListener("click", () => downloadICS("fintwin-daily-reminder.ics", RM.ics(dailyEvent())));
    $("upList").addEventListener("click", async e => {
      const ic = e.target.closest("[data-ics]");
      if (ic) { const u = allUp().find(x => x.id === ic.dataset.ics); if (u) downloadICS(`fintwin-${u.payment.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`, RM.ics(upEvent(u))); return; }
      const b = e.target.closest("[data-del]");
      if (!b) return;
      const id = b.dataset.del;
      if (isSample()) sampleUp = allUp().filter(u => u.id !== id);
      else { await persist(st => st.delUp(id)); upcoming = upcoming.filter(u => u.id !== id); }
      renderMenu(); render();
    });
    $("codeForm").addEventListener("submit", async e => {
      e.preventDefault();
      const code = $("plusCode").value.trim().toUpperCase();
      if (!PLUS_CODES.includes(code)) { $("codeMsg").textContent = "That code didn't work. Check it and try again."; return; }
      meta.plan = "plus"; await saveMeta(); $("plusCode").value = ""; $("codeMsg").textContent = "";
      renderMenu(); say(prefs.lang === "Hinglish" ? "⭐ Plus chalu ho gaya! Ab jitne chaho utne statements upload karo." : "⭐ Plus is on! Upload as many statements as you like.");
    });
    $("lEn").addEventListener("click", () => { prefs.lang = "English"; savePrefs(); renderMenu(); });
    $("lHi").addEventListener("click", () => { prefs.lang = "Hinglish"; savePrefs(); renderMenu(); });
    $("sampleBtn").addEventListener("click", () => { $("menuDlg").close(); setMode(isSample() ? "mine" : "sample"); });
    $("clearBtn").addEventListener("click", async () => {
      const b = $("clearBtn");
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to delete everything (can't be undone)"; return; }
      delete b.dataset.sure; b.textContent = "Delete all my data";
      await persist(st => st.clear()); tx = []; upcoming = []; quick = null; onb = null;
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
