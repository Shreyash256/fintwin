/*
 * app.js - FinTwin: chat on Home, bank statement upload, Money / Add / Plan.
 * All money math comes from twin.js. Statement reading: reader.js + statement.js.
 * Claude (when available) only puts the twin's numbers into words.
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

  // ---------------------------------------------------------------- who it's for
  const PROFILES = {
    student: {
      label: "Student", hint: "Pocket money, hostel, food orders", who: "a student in India",
      demo: "Riya, a student", income: "Pocket money from parents", spend: "Swiggy order",
      goal: ["Laptop", 40000], buy: ["sneakers", 2500], keep: ["Exam form fee", 500],
      incomeCats: ["Pocket money", "Tutoring", "Scholarship", "Part-time job", "Gift", "Refund", "Other income"],
      spendCats: ["Food delivery", "Mess", "Snacks", "Transport", "Shopping", "Entertainment", "Subscriptions", "Recharge", "Books", "Fees", "Rent", "Health", "Other"],
      whatIf: "What if I spend ₹1,500 less on food delivery a month?",
      tries: [[450, "Swiggy order", "₹450 Swiggy order"], [59, "Spotify student", "₹59 Spotify, again"], [2000, "raj.k@okaxis", "₹2,000 to an unknown UPI ID"]],
    },
    salaried: {
      label: "Working professional", hint: "Salary, rent, EMIs, bills", who: "a salaried working professional in India",
      demo: "Arjun, a working professional", income: "Salary credit", spend: "BigBasket groceries",
      goal: ["Emergency fund", 100000], buy: ["phone", 15000], keep: ["Car service", 4000],
      incomeCats: ["Salary", "Bonus", "Interest", "Refund", "Rent received", "Other income"],
      spendCats: ["Rent", "EMI", "Groceries", "Utilities", "Recharge", "Fuel", "Transport", "Food delivery", "Eating out", "Shopping", "Subscriptions", "Fitness", "Medical", "Insurance", "Travel", "Other"],
      whatIf: "What if I buy a ₹90,000 bike on EMI?",
      tries: [[3200, "Myntra order", "₹3,200 Myntra order"], [649, "Netflix", "₹649 Netflix, again"], [5000, "unknown.payee@ybl", "₹5,000 to an unknown UPI ID"]],
    },
    self_employed: {
      label: "Self-employed", hint: "Income comes at different times", who: "a self-employed person or freelancer in India whose income comes at different times",
      demo: "Meera, a freelance designer", income: "Client payment", spend: "Coworking desk",
      goal: ["New laptop", 80000], buy: ["office chair", 9000], keep: ["Advance tax", 6000],
      incomeCats: ["Client payment", "Sales", "Interest", "Refund", "Other income"],
      spendCats: ["Rent", "Work", "Groceries", "Utilities", "Transport", "Food delivery", "Eating out", "Shopping", "Travel", "Subscriptions", "Tax", "Medical", "Insurance", "Other"],
      whatIf: "What if I save ₹5,000 a month?",
      tries: [[2500, "Weekend trip booking", "₹2,500 trip booking"], [1700, "Adobe subscription", "₹1,700 Adobe, again"], [8000, "pay.urgent@paytm", "₹8,000 to an unknown UPI ID"]],
    },
    retired: {
      label: "Retired", hint: "Pension, medicines, family", who: "a retired person in India living on a pension. Use simple, respectful words",
      demo: "Mr. Rao, retired", income: "Pension credit", spend: "Apollo Pharmacy medicines",
      goal: ["Pilgrimage trip", 50000], buy: ["TV", 18000], keep: ["Health insurance premium", 9000],
      incomeCats: ["Pension", "Interest", "Rent received", "Family support", "Refund", "Other income"],
      spendCats: ["Medicines", "Medical", "Groceries", "Utilities", "Household help", "Recharge", "Subscriptions", "Transport", "Gifts", "Donations", "Insurance", "Other"],
      whatIf: "What if I spend ₹2,000 more on medicines a month?",
      tries: [[2000, "Gift to grandchildren", "₹2,000 gift"], [350, "Tata Play DTH", "₹350 DTH, again"], [10000, "kyc.update.help@ybl", "₹10,000 to an unknown UPI ID"]],
    },
  };
  const SAMPLE_TODAY = "2026-12-12";
  const TABS = ["chat", "money", "future", "add", "plan"];

  // ---------------------------------------------------------------- settings (this browser)
  const PREFS_KEY = "fintwin.prefs.v1";
  const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const saved = readJSON(PREFS_KEY) || {};
  const prefs = Object.assign({ profile: null, mode: "mine", tone: "Chill friend", lang: "English", goalItem: "", goalAmount: 0, goalSaved: 0, futureGuess: null }, saved);
  if (saved.mode === "sample" && !saved.profile) { prefs.profile = "student"; }   // people from the first version
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ } };
  const P = () => PROFILES[prefs.profile] || PROFILES.student;
  if (!prefs.goalItem) { prefs.goalItem = P().goal[0]; prefs.goalAmount = P().goal[1]; }

  // ---------------------------------------------------------------- data
  let tx = [], upcoming = [], store = null, loading = false, saveNote = "";
  let sampleExtra = [], sampleUp = null, alertsLog = [], chat = [], tab = "chat", addKind = "expense";
  let toastTimer = null, aiCtrl = null, pending = null, pendingFile = null, lifeChoice = null;

  const isSample = () => prefs.mode === "sample";
  const sampleKey = () => (PROFILES[prefs.profile] ? prefs.profile : "student");
  const today = () => (isSample() ? SAMPLE_TODAY : T.todayISO());
  const allTx = () => (isSample() ? (window.FINTWIN_SAMPLES[sampleKey()] || []).concat(sampleExtra) : tx);
  const defaultSampleUp = () => [{ id: "sup1", payment: P().keep[0], amount: P().keep[1], due: "2026-12-20" }];
  const allUp = () => (isSample() ? (sampleUp || (sampleUp = defaultSampleUp())) : upcoming);
  const getState = () => T.buildState(allTx(), today());

  const LOCAL_KEY = "fintwin.mine.v1";
  const deviceStore = {
    kind: "device", mem: null,
    read() { return readJSON(LOCAL_KEY) || this.mem || { tx: [], upcoming: [] }; },
    write(d) { this.mem = d; try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch (e) { /* memory only */ } },
    async load() { const d = this.read(); return { tx: d.tx || [], upcoming: d.upcoming || [] }; },
    async addTx(t) { const d = this.read(), r = { ...t, id: newId() }; (d.tx = d.tx || []).push(r); this.write(d); return r; },
    async addMany(list) { const d = this.read(), out = list.map(t => ({ ...t, id: newId() })); d.tx = (d.tx || []).concat(out); this.write(d); return out; },
    async delTx(id) { const d = this.read(); d.tx = (d.tx || []).filter(r => r.id !== id); this.write(d); },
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
      async delTx(id) { await txc.doc(id).delete(); },
      addUp: u => add(upc, u),
      async delUp(id) { await upc.doc(id).delete(); },
      async clear() { for (const r of tx) await txc.doc(r.id).delete(); for (const r of upcoming) await upc.doc(r.id).delete(); },
    };
  }

  async function persist(fn) {
    try { return await fn(store); } catch (e) {
      if (store && store.kind === "account") {
        store = deviceStore;
        deviceStore.write({ tx: tx.slice(), upcoming: upcoming.slice() });
        saveNote = "Couldn't save to your account here, so FinTwin is saving on this device instead.";
        return await fn(store);
      }
      throw e;
    }
  }

  async function openMine() {
    loading = true; render();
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
    render();
  }

  // ---------------------------------------------------------------- chat
  function say(text, extra) { const m = Object.assign({ who: "tw", text: text || "" }, extra || {}); chat.push(m); renderChat(); return m; }
  function me(text) { chat.push({ who: "me", text }); renderChat(); }

  function msgHTML(m, i) {
    if (m.who === "me") return `<div class="msg me">${esc(m.text)}</div>`;
    let h = esc(m.text || "…");
    if (m.alert) h += notifHTML(m.alert, false);
    if (m.lines) h += `<div class="mchart">${chartSVG(m.lines, true)}</div>${legendHTML(m.lines)}`;
    if (m.summary) {
      const s = m.summary;
      h += `<div class="sum"><div><b>${s.count}</b><span>transactions</span></div><div><b>${esc(T.shortDate(s.from))} – ${esc(T.shortDate(s.to))}</b><span>dates</span></div>
        <div><b style="color:var(--green)">${inr(s.moneyIn)}</b><span>came in</span></div><div><b>${inr(s.moneyOut)}</b><span>went out</span></div></div>`;
    }
    if (m.profiles) h += `<div class="who">${Object.entries(PROFILES).map(([k, p]) => `<button type="button" data-act="profile:${k}"><b>${esc(p.label)}</b><span>${esc(p.hint)}</span></button>`).join("")}</div>`;
    if (m.password) h += `<form class="pw" data-pw="${i}"><input type="password" autocomplete="off" aria-label="PDF password" placeholder="PDF password"><button class="btn" type="submit">Open</button></form>`;
    if (m.buttons && m.buttons.length) h += `<div class="acts">${m.buttons.map(([label, act, alt]) => `<button type="button" class="${alt ? "alt" : ""}" data-act="${esc(act)}">${esc(label)}</button>`).join("")}</div>`;
    if (m.how) h += `<small>${esc(m.how)}</small>`;
    if (m.facts) h += `<details><summary>Numbers behind this</summary><pre>${esc(JSON.stringify(m.facts, null, 1))}</pre></details>`;
    return `<div class="msg tw">${h}</div>`;
  }

  function renderChat() {
    $("chat").innerHTML = chat.map(msgHTML).join("");
    if (tab === "chat") { const m = $("main"); m.scrollTop = m.scrollHeight; }
  }

  function startChat() {
    chat = [];
    if (!prefs.profile) {
      say("Hi! I'm FinTwin, your AI money twin. 👋\nI tell you how much is safe to spend, warn you after payments, and answer any question about your money.\n\nFirst, who is FinTwin for?", { profiles: true });
      return;
    }
    const s = getState();
    if (loading) { say("Loading your money…"); return; }
    if (!s) {
      say(`Hi! I'm your money twin. 👋 Upload your bank statement (PDF, Excel or CSV) and I'll show you where your money goes and how much is safe to spend.`,
        { buttons: [["📄 Upload bank statement", "upload"], ["Add money myself", "goto:add", true], [`See a demo (${P().demo})`, "demo", true]] });
      return;
    }
    const f = T.safeToSpend(s, allUp());
    say(T.greeting(s, prefs.tone, prefs.lang) + (f ? "\n\n" + T.safeText(f, prefs.tone, prefs.lang) : ""),
      isSample() ? { how: `Demo: ${P().demo} (made-up data, today is 12 Dec)`, buttons: [["🔮 Meet Future You", "ask:Talk to future me"], ["📄 Upload my statement", "upload", true], ["Use my own money", "mine", true]] }
        : { buttons: [["🔮 Meet Future You", "ask:Talk to future me", true]] });
  }

  function renderChips() {
    const s = !loading && prefs.profile ? getState() : null;
    const g = `When can I get my ${String(prefs.goalItem || P().goal[0]).toLowerCase()}?`;
    const list = !prefs.profile ? [] : !s ? [["📄 Upload statement", "upload"], ["See a demo", "demo"]]
      : [["How much can I spend today?"], ["🔮 Talk to Future You", "ask:Talk to future me"], [P().whatIf], ["Where is my money going?"], [`Should I buy a ₹${P().buy[1].toLocaleString("en-IN")} ${P().buy[0]}?`], [g], ["How's my month?"], ["📄 Upload statement", "upload"]];
    $("chips").innerHTML = list.map(([l, act]) => `<button type="button" data-act="${esc(act || "ask:" + l)}">${esc(l)}</button>`).join("");
  }

  // ---------------------------------------------------------------- answering questions
  let sampleNS, sampleAsked = false;
  async function getSample() { if (!sampleAsked) { sampleAsked = true; sampleNS = await use("sample"); } return sampleNS; }

  function aiStyle() {
    const style = prefs.tone === "Strict coach" ? "a direct, no-nonsense coach who is honest but kind" : "a warm, friendly helper who may use an emoji";
    const language = prefs.lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English";
    return `You are FinTwin, the AI money twin of ${P().who}. Be ${style}. Reply in ${language}.`;
  }

  function futureStyle(year) {
    const language = prefs.lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English";
    return `You are the future self of ${P().who}, talking to them from the year ${year}. Speak as an older, wiser, warm and funny version of them, using "we" and "us". Reply in ${language}.
Rules: Use ONLY the numbers in FACTS, copied exactly as written (they are already in ₹ lakh or crore). Never calculate, round differently, estimate or invent numbers. Always make clear it's a range that depends on how income and prices grow, not a promise. If FACTS has a warning, mention it gently. For a decision, show both lives and let them decide; never shame them. Never recommend investments, funds, stocks, loans, insurance, credit cards or any financial product. Under 90 words, plain text, no headings or lists.`;
  }

  async function aiWord(question, facts, draft, onText, system) {
    const ai = await getSample();
    if (!ai) return null;
    const prompt = system ? `${system}
QUESTION: ${question}
FACTS: ${JSON.stringify(facts)}
${draft ? "A correct draft you may rephrase: " + draft : ""}` : `${aiStyle()}
Rules: Use ONLY the numbers in FACTS, written with ₹ and Indian digit grouping (₹1,34,953). Never calculate, estimate or invent numbers. If FACTS has a verdict or status, explain it and don't change it. For "should I buy" questions, show the trade-off and let them decide; never shame them. Never recommend loans, credit cards, investments or any financial product. If the question isn't about their money, say in one friendly line that you only help with their money. Under 80 words, plain text, no headings or lists.
QUESTION: ${question}
FACTS: ${JSON.stringify(facts)}
${draft ? "A correct draft you may rephrase: " + draft : ""}`;
    try {
      if (aiCtrl) aiCtrl.abort();
      aiCtrl = new AbortController();
      const r = await ai(prompt, { onText: ({ text }) => onText(text), signal: aiCtrl.signal, cache: false });
      return r && r.text ? r.text.trim() : null;
    } catch (e) { if (e && e.code === "not_granted") sampleNS = null; return null; }
  }

  const balanceAllTime = () => allTx().reduce((a, r) => a + (r.type === "income" ? 1 : -1) * Number(r.amount || 0), 0);

  async function ask(q) {
    q = (q || "").trim();
    if (!q) return;
    me(q);
    if (!prefs.profile) { say("First, tell me who FinTwin is for 🙂", { profiles: true }); return; }
    if (/upload|statement/i.test(q) && !/\?$/.test(q)) { pickFile(); return; }
    const s = getState();
    if (!s) { say("I don't have any of your money yet. Upload a bank statement or add a payment, then ask me anything.", { buttons: [["📄 Upload bank statement", "upload"], ["Add money myself", "goto:add", true]] }); return; }
    if (F.isFuture(q)) {
      const d = /what if|what happens if|agar|two lives|2 lives/i.test(q) ? F.parseWhatIf(q) : null;
      if (d || !/what if|what happens if|agar/i.test(q)) return answerFuture(q, d);
      say("Tell me the amount so I can play both lives forward, like \"What if I buy a ₹90,000 bike on EMI?\" or \"What if I spend ₹3,000 less a month?\" 🙂");
      return;
    }
    const p = T.parseQuestion(q);
    let facts = null, draft = null;
    if (p.intent === "goal" && !p.amount && /my /i.test(q) && prefs.goalAmount > 0) { p.amount = Number(prefs.goalAmount); p.item = String(prefs.goalItem).toLowerCase(); }
    const missing = ["monthly_cost", "purchase", "goal"].includes(p.intent) && !p.amount;
    if (missing) draft = "Tell me the amount too, like ₹2,000 per month or a ₹40,000 laptop 🙂";
    else if (p.intent === "safe") facts = T.safeToSpend(s, allUp()) || {};
    else if (p.intent === "monthly_cost") facts = T.monthlyCostCheck(s, p.amount, Math.max(balanceAllTime(), 0));
    else if (p.intent === "goal") facts = T.goalPlan(s, p.amount, p.item, Number(prefs.goalSaved) || 0);
    else if (p.intent === "purchase") facts = T.purchaseCheck(s, p.amount, p.item, Number(prefs.goalAmount) || 0, prefs.goalItem);
    else if (p.intent === "breakdown") facts = T.moneyBreakdown(s);
    else if (p.intent === "month") facts = T.monthFacts(s);
    else if (p.intent === "unclear") draft = T.replyText("unclear", { amount: p.amount }, prefs.tone, prefs.lang);
    if (!draft && facts) draft = T.replyText(p.intent, facts, prefs.tone, prefs.lang);
    const msg = say("…", { facts });
    if (!missing) {
      const context = facts || { month: T.monthFacts(s), whereMoneyGoes: T.moneyBreakdown(s), safeToSpend: T.safeToSpend(s, allUp()) };
      const text = await aiWord(q, context, draft, part => { msg.text = part; renderChat(); });
      if (text) { msg.text = text; msg.how = "Words by AI · numbers by FinTwin"; renderChat(); return; }
    }
    msg.text = draft || T.replyText("other", {}, prefs.tone, prefs.lang);
    msg.how = facts ? "Numbers by FinTwin" : "";
    renderChat();
  }

  // ---------------------------------------------------------------- Future You + Two Lives
  const guess = () => Object.assign(F.defaults(prefs.profile), prefs.futureGuess || {});
  const futureBase = s => ({ income: s.avgIncome, spend: s.avgSpend });
  const startYear = () => Number(today().slice(0, 4));
  const yearsFrom = rows => [0].concat(rows.map(r => r.year));
  const series = (rows, key, label, cls) => ({ label, cls, values: [0].concat(rows.map(r => r[key])) });

  async function answerFuture(q, decision) {
    const s = getState();
    if (!s) return;
    let facts, draft, lines;
    if (decision) {
      const r = F.twoLivesFacts(futureBase(s), guess(), decision, startYear(), s.monthsOfData);
      facts = r.facts; draft = F.twoLivesText(facts, prefs.lang);
      lines = [series(r.lives.without.rows, "likely", "Life A: without it", "l-likely"), series(r.lives.with.rows, "likely", "Life B: with it", "l-with")];
      lifeChoice = decision;
    } else {
      const r = F.futureFacts(futureBase(s), guess(), startYear(), s.monthsOfData);
      facts = r.facts; draft = F.futureText(facts, prefs.lang);
      const rows = r.projection.rows;
      lines = [series(rows, "good", "Good", "l-good"), series(rows, "likely", "Likely", "l-likely"), series(rows, "careful", "Careful", "l-careful")];
    }
    const msg = say("…", { facts, lines, buttons: [["Open the Future tab", "goto:future", true]] });
    const text = await aiWord(q, facts, draft, part => { msg.text = part; renderChat(); }, futureStyle(startYear() + F.YEARS));
    msg.text = text || draft;
    msg.how = text ? "Words by AI · numbers by FinTwin · a range, not a promise" : "Numbers by FinTwin · a range, not a promise";
    renderChat(); renderFuture(s);
  }

  // A small line chart of savings over the years (SVG, no library).
  function chartSVG(lines, small) {
    const W = 600, H = small ? 230 : 280, L = 104, Rt = 18, Tp = 14, B = 30;
    const all = lines.flatMap(l => l.values), max = Math.max(...all, 1), min = Math.min(...all, 0);
    const n = lines[0].values.length - 1, x = i => L + (W - L - Rt) * i / n, y = v => Tp + (H - Tp - B) * (max - v) / (max - min || 1);
    const ticks = [0, 1, 2, 3].map(i => min + (max - min) * i / 3);
    let h = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(lines.map(l => `${l.label}: ${F.lakh(l.values[n])} after ${n} years`).join("; "))}">`;
    ticks.forEach(t => { h += `<line class="grid" x1="${L}" x2="${W - Rt}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text x="${L - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${esc(F.lakh(t))}</text>`; });
    if (min < 0) h += `<line class="zero" x1="${L}" x2="${W - Rt}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>`;
    [0, 5, 10, 15].filter(i => i <= n).forEach(i => { h += `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${i === 0 ? "now" : i + " yr"}</text>`; });
    lines.forEach(l => { h += `<polyline class="${l.cls}" points="${l.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`; });
    lines.forEach(l => { const v = l.values[n]; h += `<circle class="${l.cls}" cx="${x(n).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4"/>`; });
    return h + "</svg>";
  }
  const legendHTML = lines => `<div class="key flegend">${lines.map(l => `<span><i class="${l.cls}"></i>${esc(l.label)} · ${esc(F.lakh(l.values[l.values.length - 1]))}</span>`).join("")}</div>`;

  function renderFuture(s) {
    const body = $("futureBody");
    if (!body) return;
    if (loading) { body.innerHTML = '<p class="muted">Loading…</p>'; return; }
    if (!s) {
      body.innerHTML = `<div class="card"><h2 style="margin:0">Meet Future You 🔮</h2><p>Upload a bank statement and FinTwin plays your money forward 15 years, from your own habits. Then test any big decision before you make it.</p><div class="opts"><button class="btn" type="button" data-act="upload">📄 Upload bank statement</button><button class="btn alt" type="button" data-act="demo">See a demo</button></div></div>`;
      return;
    }
    const g = guess(), base = futureBase(s), r = F.futureFacts(base, g, startYear(), s.monthsOfData), f = r.facts, rows = r.projection.rows, last = rows[rows.length - 1];
    let h = `<h2>Your money in 15 years</h2>
      <p class="explain" style="margin-top:0">If you keep living like now: ${esc(f.fromYourHabits)} (from ${esc(f.basedOn)}).</p>
      <div class="fbig ${last.likely < 0 ? "bad" : ""}">${esc(F.lakh(last.likely))}<small>likely by ${f.futureYear}</small></div>
      <p style="margin:2px 0 0">Could be anywhere from <b>${esc(F.lakh(last.careful))}</b> to <b>${esc(F.lakh(last.good))}</b>, depending on how your income and prices grow.</p>
      <div class="fchart">${chartSVG([series(rows, "good", "Good", "l-good"), series(rows, "likely", "Likely", "l-likely"), series(rows, "careful", "Careful", "l-careful")])}</div>
      ${legendHTML([series(rows, "good", "Good", "l-good"), series(rows, "likely", "Likely", "l-likely"), series(rows, "careful", "Careful", "l-careful")])}
      <table class="ftable"><thead><tr><th>Savings</th><th>Careful</th><th>Likely</th><th>Good</th></tr></thead><tbody>
      ${[1, 5, 10, 15].map(y => { const w = rows[y - 1]; return `<tr><td>${y} year${y > 1 ? "s" : ""} (${startYear() + y})</td><td>${esc(F.lakh(w.careful))}</td><td><b>${esc(F.lakh(w.likely))}</b></td><td>${esc(F.lakh(w.good))}</td></tr>`; }).join("")}
      </tbody></table>`;
    if (f.warning) h += `<div class="leak">${esc(f.warning)}</div>`;
    if (s.monthsOfData < 3) h += `<p class="note">Based on only ${esc(f.basedOn)}. Upload 3–6 months of statements for a better picture.</p>`;
    h += `<div class="opts"><button class="btn org" type="button" data-act="ask:Talk to future me">🔮 Talk to Future You</button></div>`;

    // Two lives
    const d = lifeChoice;
    h += `<h2>Two lives: test a decision</h2>
      <p class="explain" style="margin-top:0">See your future with and without a big choice, before you make it.</p>
      <form id="tlForm" autocomplete="off">
        <label>The decision<select id="tlKind">
          <option value="emi" ${!d || d.kind === "emi" ? "selected" : ""}>Buy something on EMI</option>
          <option value="once" ${d && d.kind === "once" ? "selected" : ""}>Buy something, pay at once</option>
          <option value="more" ${d && d.kind === "monthly" && d.amount > 0 ? "selected" : ""}>Spend more every month (rent, a new bill)</option>
          <option value="less" ${d && d.kind === "monthly" && d.amount < 0 ? "selected" : ""}>Spend less / save more every month</option>
        </select></label>
        <div class="two">
          <label><span id="tlAmtLbl">Price (₹)</span><input id="tlAmt" type="number" inputmode="decimal" min="1" step="any" required value="${d ? Math.abs(d.kind === "emi" && d.monthly ? d.amount : d.amount) : ""}" placeholder="90000"></label>
          <label id="tlMonthsWrap">EMI months<input id="tlMonths" type="number" inputmode="numeric" min="1" max="120" step="1" value="${d && d.months ? d.months : 12}"></label>
        </div>
        <label>What is it? (optional)<input id="tlItem" maxlength="30" value="${esc(d && d.item ? d.item : "")}" placeholder="bike"></label>
        <button class="btn" type="submit">Show both lives</button>
      </form>`;
    if (d) {
      const t = F.twoLivesFacts(base, g, d, startYear(), s.monthsOfData), tf = t.facts, wo = t.lives.without.rows, wi = t.lives.with.rows;
      const lines = [series(wo, "likely", "Life A: without it", "l-likely"), series(wi, "likely", "Life B: with it", "l-with")];
      h += `<div class="card" style="margin-top:14px"><h3 style="font-size:18px">${esc(tf.decision)}</h3>
        ${tf.emi ? `<p class="explain">EMI: ${esc(tf.emi)}</p>` : ""}
        <div class="fchart">${chartSVG(lines)}</div>${legendHTML(lines)}
        <table class="ftable"><thead><tr><th>Likely case</th><th>Without</th><th>With</th><th>Difference</th></tr></thead><tbody>
        ${[1, 5, 10, 15].map(y => { const c = tf.likelyCase[`in ${y} year${y > 1 ? "s" : ""}`]; return `<tr><td>${y} year${y > 1 ? "s" : ""}</td><td>${esc(c.lifeA_without)}</td><td>${esc(c.lifeB_with)}</td><td>${esc(c.difference.startsWith("-") ? "+" + c.difference.slice(1) : c.difference === "₹0" ? "₹0" : "-" + c.difference)}</td></tr>`; }).join("")}
        </tbody></table>
        <p style="margin:10px 0 0"><b>${tf.good ? `Gain in 15 years: ${esc(tf.gainIn15Years)}` : `Real cost in 15 years: ${esc(tf.costIn15Years)}`}</b></p>
        <p class="explain">${esc(tf.range15)}</p>
        ${tf.warning ? `<div class="leak">${esc(tf.warning)}</div>` : ""}
        <div class="opts"><button class="btn" type="button" data-act="tlAsk">Ask Future You about this</button></div></div>`;
    }

    // Guesses
    h += `<h2>Your guesses</h2>
      <p class="explain" style="margin-top:0">These are for the likely case. Careful assumes income grows 3% slower, prices 1% faster and savings earn 2% less; good is the other way.</p>
      <div class="three">
        <label>Income grows (%/yr)<input id="gIncome" type="number" inputmode="decimal" step="0.5" min="0" max="30" value="${g.incomeGrowth}"></label>
        <label>Prices grow (%/yr)<input id="gPrice" type="number" inputmode="decimal" step="0.5" min="0" max="20" value="${g.priceGrowth}"></label>
        <label>Savings earn (%/yr)<input id="gReturn" type="number" inputmode="decimal" step="0.5" min="0" max="15" value="${g.savingsReturn}"></label>
      </div>
      <div class="opts"><button class="btn alt" type="button" id="gReset">Reset to usual guesses</button></div>
      <p class="note" style="margin-top:16px">${esc(f.note)} Real life brings surprises (a new job, marriage, illness), so FinTwin updates this every time you add new statements.</p>`;
    body.innerHTML = h;
    syncLifeForm();
  }

  function syncLifeForm() {
    const k = $("tlKind");
    if (!k) return;
    $("tlMonthsWrap").hidden = k.value !== "emi";
    $("tlAmtLbl").textContent = k.value === "more" || k.value === "less" ? "Amount per month (₹)" : "Price (₹)";
  }

  function lifeFromForm() {
    const kind = $("tlKind").value, amt = parseFloat($("tlAmt").value), item = $("tlItem").value.trim().toLowerCase().slice(0, 30) || null;
    if (!(amt > 0)) return null;
    const money = `₹${Math.round(amt).toLocaleString("en-IN")}`;
    if (kind === "emi") {
      const m = Math.min(Math.max(parseInt($("tlMonths").value, 10) || 12, 1), 120);
      return { kind: "emi", amount: amt, months: m, item, label: `${item ? "a " + money + " " + item : money} on EMI for ${m} months` };
    }
    if (kind === "once") return { kind: "once", amount: amt, item, label: item ? `a ${money} ${item}, paid at once` : `${money} spent at once` };
    if (kind === "more") return { kind: "monthly", amount: amt, item, label: `${money} a month more spending${item ? " on " + item : ""}` };
    return { kind: "monthly", amount: -amt, item, label: `${money} a month less spending${item ? " on " + item : ""}` };
  }

  // ---------------------------------------------------------------- bank statement upload
  function pickFile() { const f = $("stmtFile"); f.value = ""; f.click(); }

  async function readStatement(file, password) {
    setTab("chat");
    if (!password) me(`📄 ${file.name}`);
    const msg = say("Reading your statement…");
    let got;
    try { got = await R.readFile(file, { password }); }
    catch (e) {
      const code = e && e.code;
      if (code === "need_password" || code === "wrong_password") {
        pendingFile = file;
        msg.text = code === "wrong_password" ? "That password didn't work. Try again?" : "This PDF is password-protected. Banks often use your date of birth or part of your customer ID. Type the password to open it (it's only used on your phone and never saved).";
        msg.password = true; renderChat();
        setTimeout(() => { const i = document.querySelector(".pw input"); if (i) i.focus(); }, 50);
        return;
      }
      msg.text = code === "old_xls" ? "This is an old Excel format (.xls) I can't open. Please download the statement as PDF, CSV or .xlsx instead."
        : code === "no_xlsx" ? "This browser can't open Excel files. Please try the PDF or CSV version of your statement."
        : code === "too_big" ? "That file is too big. Try a shorter date range (1–6 months)."
        : "I couldn't open that file. Please try the PDF or CSV version of your statement.";
      renderChat(); return;
    }
    if (!store && !isSample()) await openMine();
    let rows = got.rows ? S.parseTable(got.rows) : S.parseLines(got.lines);
    if (rows.length < 3 && got.text && await getSample()) {
      msg.text = "This statement's layout is new to me. Want me to ask AI to read it? Only the statement's text is sent, to read the transactions.";
      msg.buttons = [["Let AI read it", "aiRead"], ["Cancel", "cancelImport", true]];
      pending = { aiText: got.text.slice(0, 40000), name: file.name };
      renderChat(); return;
    }
    showPreview(msg, rows);
  }

  async function aiRead() {
    const ai = await getSample();
    const text = pending && pending.aiText;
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
      msg.text = "I couldn't find any transactions in that file. Make sure it's an account statement (not a credit card bill or a summary), or try the CSV/Excel version.";
      renderChat(); return;
    }
    const s = getState();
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
      ? `I found ${list.length} transactions in your statement.` + (dup ? ` (${dup} were already in FinTwin, so I skipped them.)` : "") + (note ? `\n${note}` : "")
      : "Everything in this statement is already in FinTwin. Nothing new to add.";
    msg.buttons = list.length ? [[`Add all ${list.length}`, "import"], ["Cancel", "cancelImport", true]] : [];
    renderChat();
  }

  async function doImport() {
    const list = pending && pending.list;
    pending = null;
    if (!list || !list.length) return;
    chat.forEach(m => { if (m.buttons && m.buttons.some(b => b[1] === "import")) m.buttons = []; });
    if (isSample()) { prefs.mode = "mine"; savePrefs(); if (!store) await openMine(); }
    if (!store) await openMine();
    const msg = say(`Saving ${list.length} transactions…`);
    try {
      const out = await persist(st => st.addMany(list, n => { msg.text = `Saving ${n} of ${list.length}…`; renderChat(); }));
      tx = tx.concat(out);
    } catch (e) { msg.text = "Something went wrong while saving. Please try again."; renderChat(); return; }
    const s = getState(), f = s && T.safeToSpend(s, allUp());
    msg.text = `Done! ✅ I added ${list.length} transactions.\n\n` + (s ? T.greeting(s, prefs.tone, prefs.lang) : "") + (f ? "\n\n" + T.safeText(f, prefs.tone, prefs.lang) : "");
    msg.buttons = [["See where my money goes", "goto:money"], ["🔮 Meet Future You", "ask:Talk to future me", true]];
    render(); renderChat();
  }

  // ---------------------------------------------------------------- adding one by one + alerts
  function notifHTML(n, closable) {
    const word = { ok: "All good", warn: "Heads up", alert: "Check this payment" }[n.level];
    const head = n.title ? esc(n.title) : n.income ? `Money in: ${inr(n.amount)} · ${esc(n.description)}` : `${word}: ${inr(n.amount)} · ${esc(n.description)}`;
    return `<div class="notif ${n.level}">${closable ? '<button class="close" type="button" aria-label="Dismiss">×</button>' : ""}
      <div class="from">FinTwin · ${n.preview ? "preview, not saved" : "just now"}</div><h3>${head}</h3><div class="cat">${esc(n.category)}</div>
      ${n.lines.map(([l, t]) => `<p><b>${esc(l)}</b>${esc(t)}</p>`).join("")}</div>`;
  }

  function showToast(n) {
    $("toast").innerHTML = notifHTML(n, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").innerHTML = ""; }, 10000);
  }

  async function addTransaction(t, preview) {
    if (!prefs.profile) { prefs.profile = "student"; savePrefs(); }
    const s = getState(), isExp = t.type === "expense";
    const cat = t.category || (isExp ? T.guessCategory(s, t.description) : T.guessIncomeCategory(t.description));
    let alert = null;
    if (isExp && s && s.inProgress && t.date.slice(0, 7) === s.current) alert = T.transactionAlert(s, t.amount, t.description, allUp(), cat, prefs.lang);
    const rec = { date: t.date, description: t.description.slice(0, 60), amount: Math.round(t.amount * 100) / 100, type: t.type, category: cat, source: t.source || "manual", createdAt: new Date().toISOString() };
    if (!preview) {
      if (isSample()) sampleExtra.push({ ...rec, id: "x" + newId() });
      else { if (!store) await openMine(); tx.push(await persist(st => st.addTx(rec))); }
    }
    const n = alert ? { ...alert, preview } : {
      level: "ok", amount: rec.amount, description: rec.description, category: cat, preview, income: !isExp,
      lines: [[isExp ? "Saved" : "Added", !isExp ? "Your safe-to-spend is updated." : s ? "It's not from this month, so this month's budget doesn't change." : "Add a few more and I'll start spotting patterns."]],
    };
    showToast(n);
    if (!preview) {
      alertsLog.unshift(n); alertsLog = alertsLog.slice(0, 10);
      say(isExp ? "I noticed a new payment:" : "Money came in:", { alert: n });
    }
    render();
  }

  function fillCats() {
    const p = P(), inc = addKind === "income";
    $("fCat").innerHTML = (inc ? "" : '<option value="">Auto (FinTwin guesses)</option>') + (inc ? p.incomeCats : p.spendCats).map(c => `<option>${esc(c)}</option>`).join("");
    $("fTo").placeholder = inc ? p.income : p.spend;
  }

  function setKind(kind) {
    addKind = kind;
    $("segPay").setAttribute("aria-pressed", kind === "expense");
    $("segInc").setAttribute("aria-pressed", kind === "income");
    $("segSms").setAttribute("aria-pressed", kind === "sms");
    $("addForm").hidden = kind === "sms"; $("smsForm").hidden = kind !== "sms";
    $("fToLbl").textContent = kind === "income" ? "From / for" : "Paid to / for";
    $("addBtn").textContent = kind === "income" ? "Save money in" : "Save payment";
    if (kind !== "sms") fillCats();
  }

  function renderTry() {
    $("tryBtns").innerHTML = P().tries.map(([a, d, l], i) => `<button type="button" data-try="${i}">${esc(l)}</button>`).join("");
    $("alerts").innerHTML = alertsLog.length ? alertsLog.map(n => notifHTML(n, false)).join("") : '<p class="muted" style="margin:0">Alerts you get after saving a payment show up here and in your chat.</p>';
  }

  // ---------------------------------------------------------------- top band + Money tab
  function renderBand(s) {
    $("modeChip").textContent = isSample() ? `Demo · ${P().demo.split(",")[0]}` : "My money";
    const strip = $("strip"), onMoney = tab === "money";
    $("hero").hidden = !onMoney; strip.hidden = onMoney;
    renderHero(s);
    if (loading) { strip.innerHTML = "<p>Loading your money…</p>"; return; }
    if (!prefs.profile) { strip.innerHTML = "<p>Your AI money twin: safe-to-spend, payment alerts and answers in plain words.</p>"; return; }
    if (!s) { strip.innerHTML = "<p>Upload a bank statement to get started.</p>"; return; }
    const f = T.safeToSpend(s, allUp()), fc = s.forecast;
    if (f && fc) {
      strip.innerHTML = `<div><span>Safe to spend today</span><b class="${f.free < 0 ? "bad" : ""}">${f.free < 0 ? "₹0" : inr(f.perDay)}</b></div>
        <div><span>Left at month end</span><b class="${fc.projectedLeft < 0 ? "bad" : ""}">${inr(fc.projectedLeft)}</b></div>`;
    } else {
      strip.innerHTML = `<div><span>Usual money in</span><b>${inr(s.avgIncome)}</b></div><div><span>Usual savings</span><b>${inr(s.avgSavings)}</b></div>`;
    }
  }

  function renderHero(s) {
    const big = $("big"), sub = $("sub"), pill = $("pill"), run = $("run");
    $("heroLbl").textContent = "Safe to spend each day"; pill.innerHTML = ""; run.innerHTML = "";
    if (!s) { big.innerHTML = `${inr(0)}<small>/day</small>`; sub.textContent = "Upload a statement or add your money to see this."; return; }
    const f = T.safeToSpend(s, allUp());
    if (!f) { $("heroLbl").textContent = "Usual savings"; big.innerHTML = `${inr(s.avgSavings)}<small>/month</small>`; sub.textContent = "Add this month's payments to see your daily safe-to-spend."; return; }
    big.innerHTML = f.free >= 0 ? `${inr(f.perDay)}<small>/day</small>` : `${inr(-f.free)}<small>short</small>`;
    sub.textContent = f.free >= 0
      ? `You can spend this much every day for the next ${f.daysLeft} days without running short` + (f.keptAside ? `, after keeping ${inr(f.keptAside)} aside for important payments.` : ".")
      : `You've already spent more than you have this month. Stick to essentials until money comes in.`;
    pill.innerHTML = f.status === "short" ? '<span class="pill short">Short this month</span>' : f.status === "tight" ? '<span class="pill warn">Slow down</span>' : '<span class="pill">On track</span>';
    const fc = s.forecast, spent = fc.spentSoFar, kept = f.keptAside, free = Math.max(f.free, 0), base = spent + kept + free;
    if (base > 0 && fc.incomeReceived > 0) {
      const w = v => `${(v / base * 100).toFixed(1)}%`;
      run.innerHTML = `<div class="runbar" role="img" aria-label="This month: spent ${inr(spent)}, kept aside ${inr(kept)}, free ${inr(free)}"><span class="s-spent" style="width:${w(spent)}"></span><span class="s-kept" style="width:${w(kept)}"></span><span class="s-free" style="width:${w(free)}"></span></div>
        <div class="key"><span><i class="s-spent"></i>Spent ${inr(spent)}</span>${kept ? `<span><i class="s-kept"></i>Kept aside ${inr(kept)}</span>` : ""}<span><i class="s-free"></i>Free ${inr(free)}</span></div>`;
    }
  }

  function renderMoney(s) {
    const body = $("moneyBody");
    if (loading) { body.innerHTML = '<p class="muted">Loading…</p>'; return; }
    if (!s) {
      body.innerHTML = `<div class="card"><p style="margin-top:0">Nothing here yet. Upload a bank statement and FinTwin fills this page for you.</p><div class="opts"><button class="btn" type="button" data-act="upload">📄 Upload bank statement</button><button class="btn alt" type="button" data-act="demo">See a demo</button></div></div>`;
      return;
    }
    let h = "";
    const fc = s.forecast;
    if (fc) {
      h += `<h2>This month</h2><div class="figs">
        <div class="fig"><b>${inr(fc.spentSoFar)}</b><span>Spent so far</span></div>
        <div class="fig"><b>${inr(fc.projectedSpend)}</b><span>Likely total spend</span></div>
        <div class="fig ${fc.projectedLeft < 0 ? "bad" : ""}"><b>${inr(fc.projectedLeft)}</b><span>Left at month end</span></div></div>
        <p class="explain">"Likely total spend" is where this month will end if you keep spending the way you usually do${s.firstMonth ? " (based on your pace so far)" : ""}. "Left at month end" is the money you got this month minus that. Red means you'll run short.</p>`;
    }
    const b = T.moneyBreakdown(s);
    if (b.totalSpent > 0) {
      const usual = new Map(fc ? fc.byCategory.map(c => [c.category, c.usualByNow]) : []);
      const hot = fc && fc.hot ? fc.hot.category : null, top = b.categories.slice(0, 7);
      const max = Math.max(...top.map(c => Math.max(c.amount, usual.get(c.category) || 0)), 1);
      const needPct = b.needs / b.totalSpent * 100;
      h += `<h2>Where your money goes</h2><p class="explain" style="margin-top:0">${esc(b.period)}. "Needs" are things you must pay (rent, bills, groceries, medicines). "Wants" are the rest.</p>
        <div class="split" role="img" aria-label="Needs ${inr(b.needs)}, wants ${inr(b.wants)}"><span class="need" style="width:${needPct.toFixed(1)}%"></span><span class="want" style="width:${(100 - needPct).toFixed(1)}%"></span></div>
        <div class="key" style="margin-top:0"><span><i class="need"></i>Needs ${inr(b.needs)}</span><span><i class="want"></i>Wants ${inr(b.wants)} (${b.wantsPercent}%)</span></div>
        <div class="rows">${top.map(c => {
          const u = usual.get(c.category);
          return `<div class="row"><div class="head"><b>${esc(c.category)}</b><span>${inr(c.amount)} · ${c.times}×</span></div>
          <div class="bar"><span class="${c.category === hot ? "hot" : ""}" style="width:${(c.amount / max * 100).toFixed(1)}%"></span>${u ? `<i style="left:${Math.min(u / max * 100, 99.5).toFixed(1)}%"></i>` : ""}</div></div>`;
        }).join("")}</div>`;
      if (fc && !s.firstMonth) h += `<p class="note">The thin dark line on each bar is what you usually spend there by this day of the month.</p>`;
      if (b.hotCategory) h += `<div class="leak">${esc(b.hotCategory)} is much higher than usual: ${inr(b.hotSoFar)} so far.</div>`;
      if (b.smallWantBuys >= 3) h += `<div class="leak">Small buys add up: ${b.smallWantBuys} purchases under ₹500 came to ${inr(b.smallWantTotal)}.</div>`;
    }
    const recent = allTx().slice().sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : 0)).slice(0, 8);
    const canDel = r => !isSample() || String(r.id || "").startsWith("x");
    h += `<h2>Recent transactions</h2><ul class="list">${recent.map(r => `<li><div class="what">${esc(r.description)}<small>${esc(T.shortDate(r.date))} · ${esc(r.category)}${r.source === "sms" ? " · from SMS" : r.source === "statement" ? " · from statement" : ""}</small></div>
      <span class="amt ${r.type === "income" ? "in" : ""}">${r.type === "income" ? "+" : ""}${inr(r.amount)}</span>${canDel(r) ? `<button class="x" type="button" data-del="${esc(r.id)}" aria-label="Delete ${esc(r.description)}">×</button>` : ""}</li>`).join("")}</ul>`;
    if (isSample()) h += `<p class="note">Demo data for ${esc(P().demo)} (made up).</p>`;
    body.innerHTML = h;
  }

  // ---------------------------------------------------------------- Plan tab
  function renderPlan(s) {
    $("pWho").innerHTML = (prefs.profile ? "" : '<option value="">Choose…</option>') + Object.entries(PROFILES).map(([k, p]) => `<option value="${k}" ${k === prefs.profile ? "selected" : ""}>${esc(p.label)}</option>`).join("");
    $("uName").placeholder = P().keep[0]; $("uAmt").placeholder = String(P().keep[1]);
    const ups = allUp().slice().sort((a, b) => (a.due < b.due ? -1 : 1));
    $("upList").innerHTML = ups.length ? ups.map(u => `<li><div class="what">${esc(u.payment)}<small>Due ${esc(T.shortDate(u.due))}${u.due <= today() ? " · past" : ""}</small></div>
      <span class="amt">${inr(Number(u.amount))}</span><button class="x" type="button" data-delup="${esc(u.id)}" aria-label="Remove ${esc(u.payment)}">×</button></li>`).join("")
      : '<li><div class="what muted">Nothing planned yet.</div></li>';
    const amt = Number(prefs.goalAmount) || 0, savedAmt = Number(prefs.goalSaved) || 0, item = String(prefs.goalItem || "goal");
    if (!s || amt <= 0) $("goalOut").innerHTML = `<p style="margin:0" class="muted">${amt <= 0 ? "Set a goal amount." : "Add your money to see when you'll get there."}</p>`;
    else {
      const g = T.goalPlan(s, amt, item.toLowerCase(), savedAmt), pct = Math.min(savedAmt / amt * 100, 100);
      $("goalOut").innerHTML = (g.monthsNeeded === null ? `<b style="font:700 28px Outfit,sans-serif">Not yet</b><p style="margin:4px 0 0">You're not saving each month right now, so this goal isn't reachable yet.</p>`
        : g.monthsNeeded === 0 ? `<b style="font:700 28px Outfit,sans-serif">You have enough</b>`
        : `<b style="font:700 28px Outfit,sans-serif">${g.monthsNeeded === 1 ? "1 month" : g.monthsNeeded + " months"}</b><p style="margin:4px 0 0">to reach your ${esc(item.toLowerCase())}, around ${esc(g.targetMonth)}, if your usual ${inr(g.avgMonthlySavings)}/month savings go towards it.</p>`)
        + (g.tipCategory ? `<p style="margin:8px 0 0"><b>Tip:</b> spend ${inr(g.tipCutPerMonth)} less on ${esc(g.tipCategory)} each month and it's ${g.monthsWithTip} months.</p>` : "")
        + `<div class="split" style="background:var(--bg)"><span class="need" style="width:${pct.toFixed(1)}%;background:var(--sky)"></span></div><span class="muted">${inr(savedAmt)} of ${inr(amt)} saved</span>`;
    }
    $("dataNote").textContent = isSample() ? `You're looking at a demo (${P().demo}, made-up data). Nothing you add here is saved.`
      : (saveNote ? saveNote + " " : "") + (loading ? "Loading…" : store && store.kind === "account" ? "Your money is saved privately to you. Other people who open this app can't see it." : "Your money is saved only in this browser on this device.");
    $("dataBtns").innerHTML = isSample()
      ? '<button class="btn" type="button" data-act="mine">Use my own money</button><button class="btn alt" type="button" id="resetSample">Reset the demo</button>'
      : '<button class="btn alt" type="button" data-act="demo">See a demo</button><button class="btn danger" type="button" id="askDelete">Delete all my data</button>';
  }

  // ---------------------------------------------------------------- render + navigation
  function render() {
    const s = loading || !prefs.profile ? null : getState();
    renderBand(s); renderMoney(s); renderFuture(s); renderPlan(s); renderTry(); renderChips();
  }

  function setTab(t) {
    if (!TABS.includes(t)) t = "chat";
    tab = t;
    TABS.forEach(x => $("v-" + x).classList.toggle("on", x === t));
    document.querySelectorAll("nav button").forEach(b => { if (b.dataset.tab === t) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    $("composer").hidden = t !== "chat";
    if (location.hash.slice(1) !== t) history.replaceState(null, "", "#" + t);
    renderBand(loading || !prefs.profile ? null : getState());
    const m = $("main");
    m.scrollTop = t === "chat" ? m.scrollHeight : 0;
  }

  function setProfile(k) {
    if (!PROFILES[k]) return;
    const changed = prefs.profile !== k;
    prefs.profile = k;
    if (changed) { prefs.goalItem = PROFILES[k].goal[0]; prefs.goalAmount = PROFILES[k].goal[1]; prefs.goalSaved = 0; prefs.futureGuess = null; sampleExtra = []; sampleUp = null; lifeChoice = null; }
    savePrefs();
    $("gItem").value = prefs.goalItem; $("gAmt").value = prefs.goalAmount; $("gSaved").value = prefs.goalSaved;
    fillCats(); render();
  }

  async function setMode(mode) {
    prefs.mode = mode; savePrefs();
    if (mode === "mine" && !store) await openMine();
    $("fDate").value = today(); $("fDate").max = today(); $("uDue").min = today();
    render(); startChat();
  }

  // ---------------------------------------------------------------- events
  async function act(a) {
    if (a === "upload") return pickFile();
    if (a === "demo") { await setMode("sample"); setTab("chat"); return; }
    if (a === "mine") { await setMode("mine"); setTab("chat"); return; }
    if (a === "import") return doImport();
    if (a === "aiRead") return aiRead();
    if (a === "tlAsk") {
      if (!lifeChoice) return;
      setTab("chat"); me(`What if: ${lifeChoice.label}?`); return answerFuture(`What if: ${lifeChoice.label}?`, lifeChoice);
    }
    if (a === "cancelImport") { pending = null; chat.forEach(m => { if (m.buttons && m.buttons.some(b => ["import", "aiRead"].includes(b[1]))) m.buttons = []; }); say("No problem, I didn't add anything."); return; }
    if (a.startsWith("goto:")) return setTab(a.slice(5));
    if (a.startsWith("ask:")) return ask(a.slice(4));
    if (a.startsWith("profile:")) {
      const k = a.slice(8);
      chat.forEach(m => { m.profiles = false; });
      me(PROFILES[k].label);
      setProfile(k);
      if (!isSample() && !store) await openMine();
      startChat();
    }
  }

  function bind() {
    document.querySelector("nav").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); });
    addEventListener("hashchange", () => setTab(location.hash.slice(1)));
    $("modeChip").addEventListener("click", () => { setTab("plan"); $("dataNote").scrollIntoView({ block: "center" }); });
    $("stmtFile").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (f) readStatement(f); });

    document.body.addEventListener("submit", e => {
      const f = e.target.closest("form[data-pw]");
      if (!f) return;
      e.preventDefault();
      const pw = f.querySelector("input").value;
      const m = chat[+f.dataset.pw]; if (m) m.password = false;
      if (pendingFile && pw) readStatement(pendingFile, pw);
    });

    document.body.addEventListener("click", async e => {
      const t = e.target;
      const a = t.closest("[data-act]"); if (a) { act(a.dataset.act); return; }
      const del = t.closest("[data-del]");
      if (del) {
        const id = del.dataset.del;
        if (isSample()) sampleExtra = sampleExtra.filter(r => r.id !== id);
        else { await persist(st => st.delTx(id)); tx = tx.filter(r => r.id !== id); }
        render(); return;
      }
      const delup = t.closest("[data-delup]");
      if (delup) {
        const id = delup.dataset.delup;
        if (isSample()) sampleUp = allUp().filter(u => u.id !== id);
        else { await persist(st => st.delUp(id)); upcoming = upcoming.filter(u => u.id !== id); }
        render(); return;
      }
      const tr = t.closest("[data-try]");
      if (tr) { const [amt, d] = P().tries[+tr.dataset.try]; addTransaction({ date: today(), description: d, amount: amt, type: "expense" }, true); return; }
      if (t.closest("#toast .close")) { $("toast").innerHTML = ""; return; }
      if (t.id === "resetSample") { sampleExtra = []; sampleUp = null; alertsLog = []; render(); startChat(); return; }
      if (t.id === "askDelete") {
        $("confirm").hidden = false;
        $("confirm").innerHTML = `<p style="margin-top:0">Delete all ${tx.length} transactions and ${upcoming.length} planned payments? This can't be undone.</p>
          <div class="opts"><button class="btn danger" type="button" id="doDelete">Delete everything</button><button class="btn alt" type="button" id="noDelete">Cancel</button></div>`;
        return;
      }
      if (t.id === "noDelete") { $("confirm").hidden = true; return; }
      if (t.id === "doDelete") {
        t.disabled = true; t.textContent = "Deleting…";
        await persist(st => st.clear()); tx = []; upcoming = []; alertsLog = [];
        $("confirm").hidden = true; render(); startChat(); return;
      }
    });

    $("segPay").addEventListener("click", () => setKind("expense"));
    $("segInc").addEventListener("click", () => setKind("income"));
    $("segSms").addEventListener("click", () => setKind("sms"));

    $("addForm").addEventListener("submit", async e => {
      e.preventDefault();
      const amount = parseFloat($("fAmt").value), description = $("fTo").value.trim(), date = $("fDate").value || today();
      if (!(amount > 0) || !description) return;
      const btn = $("addBtn"); btn.disabled = true;
      try { await addTransaction({ date, description, amount, type: addKind === "income" ? "income" : "expense", category: $("fCat").value || null }); $("fAmt").value = ""; $("fTo").value = ""; }
      catch (err) { showToast({ level: "warn", title: "Couldn't save", category: "", lines: [["Please try again", "Something went wrong while saving."]] }); }
      btn.disabled = false;
    });

    $("smsForm").addEventListener("submit", async e => {
      e.preventDefault();
      const p = T.parseSms($("fSms").value, today());
      if (!p) { showToast({ level: "ok", title: "Not a payment, nothing saved", category: "Bank SMS", lines: [["Ignored", "This looks like an OTP, a payment request, a reminder or an unknown format."]] }); return; }
      try { await addTransaction({ ...p, category: null, source: "sms" }); $("fSms").value = ""; }
      catch (err) { showToast({ level: "warn", title: "Couldn't save", category: "", lines: [["Please try again", "Something went wrong while saving."]] }); }
    });

    $("askForm").addEventListener("submit", e => { e.preventDefault(); const q = $("q").value; $("q").value = ""; ask(q); });

    $("futureBody").addEventListener("submit", e => {
      if (e.target.id !== "tlForm") return;
      e.preventDefault();
      const d = lifeFromForm();
      if (!d) return;
      lifeChoice = d; renderFuture(getState());
      const c = document.querySelector("#futureBody .card h3"); if (c) c.scrollIntoView({ block: "start", behavior: "smooth" });
    });
    $("futureBody").addEventListener("change", e => {
      if (e.target.id === "tlKind") { syncLifeForm(); return; }
      if (["gIncome", "gPrice", "gReturn"].includes(e.target.id)) {
        const n = (id, lo, hi, d) => { const v = parseFloat($(id).value); return isNaN(v) ? d : Math.min(Math.max(v, lo), hi); };
        const dflt = F.defaults(prefs.profile);
        prefs.futureGuess = { incomeGrowth: n("gIncome", 0, 30, dflt.incomeGrowth), priceGrowth: n("gPrice", 0, 20, dflt.priceGrowth), savingsReturn: n("gReturn", 0, 15, dflt.savingsReturn) };
        savePrefs(); renderFuture(getState());
      }
    });
    $("futureBody").addEventListener("click", e => { if (e.target.id === "gReset") { prefs.futureGuess = null; savePrefs(); renderFuture(getState()); } });

    $("upForm").addEventListener("submit", async e => {
      e.preventDefault();
      const u = { payment: $("uName").value.trim().slice(0, 60), amount: parseFloat($("uAmt").value), due: $("uDue").value };
      if (!u.payment || !(u.amount > 0) || !u.due) return;
      if (isSample()) sampleUp = allUp().concat({ ...u, id: newId() });
      else { if (!store) await openMine(); upcoming.push(await persist(st => st.addUp(u))); }
      $("uName").value = ""; $("uAmt").value = ""; $("uDue").value = "";
      render();
    });

    $("pWho").addEventListener("change", () => { if ($("pWho").value) { setProfile($("pWho").value); startChat(); } });
    const goal = () => { prefs.goalItem = $("gItem").value.trim() || "goal"; prefs.goalAmount = parseFloat($("gAmt").value) || 0; prefs.goalSaved = parseFloat($("gSaved").value) || 0; savePrefs(); render(); };
    ["gItem", "gAmt", "gSaved"].forEach(id => $(id).addEventListener("input", goal));
    $("pTone").addEventListener("change", () => { prefs.tone = $("pTone").value; savePrefs(); render(); startChat(); });
    $("pLang").addEventListener("change", () => { prefs.lang = $("pLang").value; savePrefs(); render(); startChat(); });
  }

  // ---------------------------------------------------------------- start
  async function boot() {
    $("pTone").value = prefs.tone; $("pLang").value = prefs.lang;
    $("gItem").value = prefs.goalItem; $("gAmt").value = prefs.goalAmount; $("gSaved").value = prefs.goalSaved;
    $("fDate").value = today(); $("fDate").max = today(); $("uDue").min = today();
    bind(); setKind("expense");
    setTab(location.hash.slice(1) || "chat");
    render(); startChat();
    if (prefs.profile && !isSample()) { await openMine(); startChat(); }
  }
  boot();
}
