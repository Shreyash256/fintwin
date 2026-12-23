/*
 * app.js - the FinTwin app: screens, saving data, and asking Claude.
 * All money math comes from twin.js. Claude only words the answers.
 */
{
  "use strict";
  const T = window.Twin, inr = T.inr;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: "timeout" }), ms))]);
  const use = name => (window.claude && typeof window.claude.use === "function")
    ? timeout(Promise.resolve(window.claude.use(name)), 15000).catch(() => null)
    : Promise.resolve(null);

  const SAMPLE_TODAY = "2026-12-12";
  const SPEND_CATS = ["Food delivery", "Groceries", "Mess", "Snacks", "Transport", "Shopping", "Entertainment",
    "Subscriptions", "Recharge", "Books", "Fees", "Rent", "Health", "Other"];
  const INCOME_CATS = ["Pocket money", "Salary", "Tutoring", "Freelance", "Gift", "Refund", "Other income"];
  const TABS = ["home", "add", "ask", "plan"];

  // ---------------------------------------------------------------- settings (this browser)
  const PREFS_KEY = "fintwin.prefs.v1";
  const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const prefs = Object.assign({ mode: "sample", tone: "Chill friend", lang: "English", goalItem: "Laptop", goalAmount: 40000, goalSaved: 0 }, readJSON(PREFS_KEY) || {});
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ } };

  // ---------------------------------------------------------------- data
  let tx = [], upcoming = [], store = null, loading = false, saveNote = "";
  let sampleExtra = [], sampleUp = [{ id: "sup1", payment: "Exam form fee", amount: 500, due: "2026-12-20" }];
  let alertsLog = [], chat = [], tab = "home", addKind = "expense", toastTimer = null, aiCtrl = null;

  const isSample = () => prefs.mode === "sample";
  const today = () => (isSample() ? SAMPLE_TODAY : T.todayISO());
  const allTx = () => (isSample() ? window.FINTWIN_SAMPLE.concat(sampleExtra) : tx);
  const allUp = () => (isSample() ? sampleUp : upcoming);
  const getState = () => T.buildState(allTx(), today());

  // Saved on this device only (used when the account store isn't available)
  const LOCAL_KEY = "fintwin.mine.v1";
  const deviceStore = {
    kind: "device", mem: null,
    read() { return readJSON(LOCAL_KEY) || this.mem || { tx: [], upcoming: [] }; },
    write(d) { this.mem = d; try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch (e) { /* memory only */ } },
    async load() { const d = this.read(); return { tx: d.tx || [], upcoming: d.upcoming || [] }; },
    async addTx(t) { const d = this.read(), r = { ...t, id: newId() }; (d.tx = d.tx || []).push(r); this.write(d); return r; },
    async delTx(id) { const d = this.read(); d.tx = (d.tx || []).filter(r => r.id !== id); this.write(d); },
    async addUp(u) { const d = this.read(), r = { ...u, id: newId() }; (d.upcoming = d.upcoming || []).push(r); this.write(d); return r; },
    async delUp(id) { const d = this.read(); d.upcoming = (d.upcoming || []).filter(r => r.id !== id); this.write(d); },
    async clear() { this.write({ tx: [], upcoming: [] }); },
  };

  // Saved privately in the person's own space (nobody else can read it)
  function accountStore(db, uid) {
    const prof = db.doc(`data/users/${uid}/profile`), txc = prof.collection("tx"), upc = prof.collection("upcoming");
    const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
    return {
      kind: "account",
      async load() { const [a, b] = await Promise.all([txc.get(), upc.get()]); return { tx: rows(a), upcoming: rows(b) }; },
      async addTx(t) { const ref = txc.doc(); await ref.set(t); return { ...t, id: ref.id }; },
      async delTx(id) { await txc.doc(id).delete(); },
      async addUp(u) { const ref = upc.doc(); await ref.set(u); return { ...u, id: ref.id }; },
      async delUp(id) { await upc.doc(id).delete(); },
      async clear() {
        for (const r of tx) await txc.doc(r.id).delete();
        for (const r of upcoming) await upc.doc(r.id).delete();
      },
    };
  }

  async function persist(fn) {
    try { return await fn(store); } catch (e) {
      if (store && store.kind === "account") {
        // This viewer can't save to the account space: keep working on this device.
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

  function setMode(mode) {
    prefs.mode = mode; savePrefs();
    if (mode === "mine" && !store) openMine();
    $("fDate").value = today(); $("fDate").max = today(); $("uDue").min = today();
    chat = []; render(); renderChat();
  }

  // ---------------------------------------------------------------- top band
  function renderBand(s) {
    $("modeChip").textContent = isSample() ? "Sample student" : "My money";
    $("hero").hidden = tab !== "home";
    $("mini").style.display = tab === "home" ? "none" : "block";
    const big = $("big"), sub = $("sub"), pill = $("pill"), run = $("run"), lbl = $("heroLbl");
    lbl.textContent = "Safe to spend"; pill.innerHTML = ""; run.innerHTML = "";
    if (loading) { big.textContent = "…"; sub.textContent = "Loading your data…"; $("mini").textContent = "Loading…"; return; }
    if (!s) {
      big.innerHTML = `${inr(0)}<small>/day</small>`;
      sub.textContent = "Add this month's pocket money and payments to see what's safe to spend.";
      $("mini").textContent = "Add your money to get started";
      return;
    }
    const f = T.safeToSpend(s, allUp());
    if (!f) {
      lbl.textContent = "Average savings";
      big.innerHTML = `${inr(s.avgSavings)}<small>/month</small>`;
      sub.textContent = "Add this month's payments to see your daily safe-to-spend.";
      $("mini").textContent = `Average savings ${inr(s.avgSavings)}/month`;
      return;
    }
    big.innerHTML = f.free >= 0 ? `${inr(f.perDay)}<small>/day</small>` : `${inr(-f.free)}<small>short</small>`;
    sub.textContent = `for the next ${f.daysLeft} days of ${f.month}` + (f.keptAside ? `, with ${inr(f.keptAside)} kept aside` : "") + (isSample() ? " · sample data, today is 12 Dec" : "");
    pill.innerHTML = f.status === "short" ? '<span class="pill short">Short this month</span>'
      : f.status === "tight" ? '<span class="pill warn">Slow down</span>' : '<span class="pill">On track</span>';
    $("mini").textContent = f.free >= 0 ? `Safe to spend ${inr(f.perDay)}/day · ${f.daysLeft} days left` : `${inr(-f.free)} short this month`;
    const fc = s.forecast, spent = fc.spentSoFar, kept = f.keptAside, free = Math.max(f.free, 0), base = spent + kept + free;
    if (base > 0 && fc.incomeReceived > 0) {
      const w = v => `${(v / base * 100).toFixed(1)}%`;
      run.innerHTML = `<div class="runbar" role="img" aria-label="This month's money: spent ${inr(spent)}, kept aside ${inr(kept)}, free ${inr(free)}">
        <span class="s-spent" style="width:${w(spent)}"></span><span class="s-kept" style="width:${w(kept)}"></span><span class="s-free" style="width:${w(free)}"></span></div>
        <div class="runkey"><span><i class="s-spent"></i>Spent ${inr(spent)}</span>${kept ? `<span><i class="s-kept"></i>Kept aside ${inr(kept)}</span>` : ""}<span><i class="s-free"></i>Free ${inr(free)}</span></div>`;
    }
  }

  // ---------------------------------------------------------------- home
  function renderHome(s) {
    $("greet").textContent = loading ? "Loading your data…" : s ? T.greeting(s, prefs.tone, prefs.lang)
      : "Hi! I'm your money twin. Add your pocket money and a few payments, and I'll tell you what's safe to spend each day.";
    const body = $("homeBody");
    if (loading) { body.innerHTML = ""; return; }
    if (!s) {
      body.innerHTML = `<div class="empty" style="margin-top:14px"><p style="margin-top:0">Start with the money you got this month, then add payments as you make them.</p>
        <div class="opts" style="justify-content:center"><button class="btn" type="button" data-go="add">Add money in or out</button><button class="btn alt" type="button" data-go="plan">Import a CSV</button><button class="btn alt" type="button" data-mode="sample">See the sample student</button></div></div>`;
      return;
    }
    let h = "";
    const fc = s.forecast;
    if (fc) {
      h += `<div class="figs"><div class="fig"><b>${inr(fc.spentSoFar)}</b><span>Spent so far</span></div>
        <div class="fig"><b>${inr(fc.projectedSpend)}</b><span>Heading for</span></div>
        <div class="fig ${fc.projectedLeft < 0 ? "bad" : ""}"><b>${inr(fc.projectedLeft)}</b><span>Left at month end</span></div></div>`;
    }
    const b = T.moneyBreakdown(s);
    if (b.totalSpent > 0) {
      const usual = new Map(fc ? fc.byCategory.map(c => [c.category, c.usualByNow]) : []);
      const hot = fc && fc.hot ? fc.hot.category : null;
      const top = b.categories.slice(0, 6);
      const max = Math.max(...top.map(c => Math.max(c.amount, usual.get(c.category) || 0)), 1);
      const needPct = b.totalSpent ? b.needs / b.totalSpent * 100 : 0;
      h += `<h2 style="margin-top:24px">Where your money goes</h2><p class="muted" style="margin:0">${esc(b.period)}</p>
        <div class="split" role="img" aria-label="Needs ${inr(b.needs)}, wants ${inr(b.wants)}"><span class="need" style="width:${needPct.toFixed(1)}%"></span><span class="want" style="width:${(100 - needPct).toFixed(1)}%"></span></div>
        <div class="runkey" style="margin-top:0"><span><i class="need"></i>Needs ${inr(b.needs)}</span><span><i class="want"></i>Wants ${inr(b.wants)} (${b.wantsPercent}%)</span></div>
        <div class="rows">${top.map(c => {
          const u = usual.get(c.category);
          return `<div class="row"><div class="head"><b>${esc(c.category)}</b><span>${inr(c.amount)} · ${c.times}×</span></div>
          <div class="bar"><span class="${c.category === hot ? "hot" : ""}" style="width:${(c.amount / max * 100).toFixed(1)}%"></span>${u ? `<i style="left:${Math.min(u / max * 100, 99.5).toFixed(1)}%" title="Usual by now: ${inr(u)}"></i>` : ""}</div></div>`;
        }).join("")}</div>`;
      if (fc && !s.firstMonth) h += `<p class="note">The dark line marks what you usually spend by this day of the month.</p>`;
      const leaks = [];
      if (b.hotCategory) leaks.push(`${esc(b.hotCategory)} is way above usual: ${inr(b.hotSoFar)} so far vs ${inr(b.hotUsualByNow)} by now.`);
      if (b.smallWantBuys >= 3) leaks.push(`Sneaky leak: ${b.smallWantBuys} small buys under ₹500 added up to ${inr(b.smallWantTotal)}.`);
      h += leaks.map(l => `<div class="leak">${l}</div>`).join("");
    }
    const recent = allTx().slice().sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : 0)).slice(0, 6);
    const canDel = r => !isSample() || String(r.id || "").startsWith("x");
    h += `<h2 style="margin-top:24px">Recent</h2><ul class="list">${recent.map(r => `<li><div class="what">${esc(r.description)}<small>${esc(T.shortDate(r.date))} · ${esc(r.category)}${r.source === "sms" ? " · from SMS" : ""}</small></div>
      <span class="amt ${r.type === "income" ? "in" : ""}">${r.type === "income" ? "+" : ""}${inr(r.amount)}</span>${canDel(r) ? `<button class="x" type="button" data-del="${esc(r.id)}" aria-label="Delete ${esc(r.description)}">×</button>` : ""}</li>`).join("")}</ul>`;
    if (isSample()) h += `<p class="note">Sample student data (made up). Switch to your own money in Plan.</p>`;
    body.innerHTML = h;
  }

  // ---------------------------------------------------------------- adding money + alerts
  function fillCats() {
    const cats = addKind === "income" ? INCOME_CATS : SPEND_CATS;
    $("fCat").innerHTML = (addKind === "income" ? "" : '<option value="">Auto (FinTwin guesses)</option>') + cats.map(c => `<option>${esc(c)}</option>`).join("");
  }

  function setKind(kind) {
    addKind = kind;
    $("segPay").setAttribute("aria-pressed", kind === "expense");
    $("segInc").setAttribute("aria-pressed", kind === "income");
    $("segSms").setAttribute("aria-pressed", kind === "sms");
    $("addForm").hidden = kind === "sms"; $("smsForm").hidden = kind !== "sms";
    $("fToLbl").textContent = kind === "income" ? "From / for" : "Paid to / for";
    $("fTo").placeholder = kind === "income" ? "Pocket money from parents" : "Swiggy order";
    $("addBtn").textContent = kind === "income" ? "Save money in" : "Save payment";
    if (kind !== "sms") fillCats();
    renderTry();
  }

  const TRY_PAY = [[450, "Swiggy order", "₹450 Swiggy order"], [59, "Spotify student", "₹59 Spotify, again"], [2000, "raj.k@okaxis", "₹2,000 to an unknown UPI ID"]];
  const TRY_SMS = [
    ["Swiggy SMS", "Rs.450.00 debited from A/c XX1234 on {d} to VPA swiggy@icici (UPI Ref No 634512345678)."],
    ["Unknown UPI SMS", "Your A/c XX1234 is debited for INR 2,000.00 on {d} and credited to raj.k@okaxis. UPI Ref 1234567."],
    ["OTP SMS (ignored)", "482913 is your OTP for a transaction of Rs 500 at FLIPKART. Do not share it with anyone."],
  ];
  function renderTry() {
    const t = today().split("-"), d = `${t[2]}-${t[1]}-${t[0].slice(2)}`;
    $("tryBtns").innerHTML = addKind === "sms"
      ? TRY_SMS.map(([l, txt], i) => `<button type="button" data-sms="${i}">${esc(l)}</button>`).join("")
      : TRY_PAY.map(([a, d2, l], i) => `<button type="button" data-try="${i}">${esc(l)}</button>`).join("");
    $("tryBtns").dataset.d = d;
    $("tryBox").querySelector("p").textContent = addKind === "sms"
      ? "Tap one to paste a sample bank SMS, then save it."
      : "Tap one to preview the notification your twin would send. Nothing is saved.";
  }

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
    const s = getState(), isExp = t.type === "expense";
    const cat = t.category || (isExp ? T.guessCategory(s, t.description) : "Other income");
    let alert = null;
    if (isExp && s && s.inProgress && t.date.slice(0, 7) === s.current) alert = T.transactionAlert(s, t.amount, t.description, allUp(), cat, prefs.lang);
    const rec = { date: t.date, description: t.description.slice(0, 60), amount: Math.round(t.amount * 100) / 100, type: t.type, category: cat, source: t.source || "manual", createdAt: new Date().toISOString() };
    if (!preview) {
      if (isSample()) sampleExtra.push({ ...rec, id: "x" + newId() });
      else tx.push(await persist(st => st.addTx(rec)));
    }
    const n = alert ? { ...alert, preview } : {
      level: "ok", amount: rec.amount, description: rec.description, category: cat, preview, income: !isExp,
      lines: [[isExp ? "Saved" : "Added", !isExp ? "Your safe-to-spend is updated."
        : s ? "It's not from this month, so this month's budget doesn't change." : "Add a few more payments and I'll start spotting patterns."]],
    };
    showToast(n);
    if (!preview) { alertsLog.unshift(n); alertsLog = alertsLog.slice(0, 10); }
    render();
  }

  function renderAlerts() {
    $("alerts").innerHTML = alertsLog.length ? alertsLog.map(n => notifHTML(n, false)).join("")
      : '<p class="muted" style="margin:0">Alerts you get after saving a payment show up here.</p>';
  }

  // ---------------------------------------------------------------- ask your twin
  let sampleNS, sampleAsked = false;
  async function getSample() {
    if (!sampleAsked) { sampleAsked = true; sampleNS = await use("sample"); }
    return sampleNS;
  }

  async function aiWord(question, facts, draft, onText) {
    const ai = await getSample();
    if (!ai) return null;
    const style = prefs.tone === "Strict coach" ? "a direct, no-nonsense coach who is honest but kind" : "a warm, casual friend who uses an emoji or two";
    const language = prefs.lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English, the way Indian students text)" : "simple English";
    const prompt = `You are FinTwin, the money twin of an Indian student: ${style}. Reply in ${language}.
Rules: Use ONLY the numbers in FACTS, written with ₹ and Indian digit grouping (₹1,34,953). Never calculate, estimate or invent numbers. If FACTS has a verdict or status, explain it and don't change it. For "should I buy" questions, show the trade-off and let them decide; never shame them for what they enjoy. Never recommend loans, credit cards, investments or any financial product. If the question isn't about their money, say in one friendly line that you only help with their money. Under 80 words, plain text, no headings or lists.
QUESTION: ${question}
FACTS: ${JSON.stringify(facts)}
${draft ? "A correct draft you may rephrase: " + draft : ""}`;
    try {
      if (aiCtrl) aiCtrl.abort();
      aiCtrl = new AbortController();
      const r = await ai(prompt, { onText: ({ text }) => onText(text), signal: aiCtrl.signal, cache: false });
      return r && r.text ? r.text.trim() : null;
    } catch (e) {
      if (e && e.code === "not_granted") sampleNS = null;
      return null;
    }
  }

  function balanceAllTime() {
    return allTx().reduce((a, r) => a + (r.type === "income" ? 1 : -1) * Number(r.amount || 0), 0);
  }

  async function ask(q) {
    q = (q || "").trim();
    if (!q) return;
    chat.push({ me: true, text: q });
    const msg = { me: false, text: "", facts: null, how: "" };
    chat.push(msg); renderChat();
    const s = getState();
    if (!s) { msg.text = "Add some transactions first, then ask me anything."; renderChat(); return; }
    const p = T.parseQuestion(q), needAmt = ["monthly_cost", "purchase", "goal"].includes(p.intent) && !p.amount;
    let facts = null, draft = null;
    if (needAmt) draft = "Tell me the amount too, like ₹2,000 per month or a ₹40,000 laptop 🙂";
    else if (p.intent === "safe") facts = T.safeToSpend(s, allUp()) || {};
    else if (p.intent === "monthly_cost") facts = T.monthlyCostCheck(s, p.amount, Math.max(balanceAllTime(), 0));
    else if (p.intent === "goal") facts = T.goalPlan(s, p.amount, p.item);
    else if (p.intent === "purchase") facts = T.purchaseCheck(s, p.amount, p.item, Number(prefs.goalAmount) || 0, prefs.goalItem);
    else if (p.intent === "breakdown") facts = T.moneyBreakdown(s);
    else if (p.intent === "month") facts = T.monthFacts(s);
    else if (p.intent === "unclear") draft = T.replyText("unclear", { amount: p.amount }, prefs.tone, prefs.lang);
    if (!draft && facts) draft = T.replyText(p.intent, facts, prefs.tone, prefs.lang);
    msg.facts = facts;
    if (!needAmt) {
      const context = facts || { month: T.monthFacts(s), whereMoneyGoes: T.moneyBreakdown(s), safeToSpend: T.safeToSpend(s, allUp()) };
      msg.text = "…"; renderChat();
      const text = await aiWord(q, context, draft, part => { msg.text = part; renderChat(); });
      if (text) { msg.text = text; msg.how = "Words by AI · numbers by FinTwin"; renderChat(); return; }
    }
    msg.text = draft || T.replyText("other", {}, prefs.tone, prefs.lang);
    msg.how = facts ? "Numbers by FinTwin" : "";
    renderChat();
  }

  function renderChips() {
    const g = `When can I buy a ${inr(Number(prefs.goalAmount) || 40000)} ${String(prefs.goalItem || "laptop").toLowerCase()}?`;
    $("chips").innerHTML = ["How much can I spend today?", "Where is my money going?", "Should I buy ₹2,500 sneakers?", g, "How's my month?"]
      .map(c => `<button type="button" data-ask="${esc(c)}">${esc(c)}</button>`).join("");
  }

  function renderChat() {
    const s = getState();
    const first = `<div class="msg tw">${esc(loading ? "Loading…" : s ? T.greeting(s, prefs.tone, prefs.lang) : "Hi! Add your money first, then ask me anything.")}</div>`;
    $("chat").innerHTML = first + chat.map(m => m.me ? `<div class="msg me">${esc(m.text)}</div>`
      : `<div class="msg tw">${esc(m.text || "…")}${m.how ? `<small>${esc(m.how)}</small>` : ""}${m.facts ? `<details><summary>Numbers behind this</summary><pre>${esc(JSON.stringify(m.facts, null, 1))}</pre></details>` : ""}</div>`).join("");
    if (tab === "ask") { const m = $("main"); m.scrollTop = m.scrollHeight; }
  }

  // ---------------------------------------------------------------- plan
  function renderPlan(s) {
    const ups = allUp().slice().sort((a, b) => (a.due < b.due ? -1 : 1));
    $("upList").innerHTML = ups.length ? ups.map(u => `<li><div class="what">${esc(u.payment)}<small>Due ${esc(T.shortDate(u.due))}${u.due <= today() ? " · past" : ""}</small></div>
      <span class="amt">${inr(Number(u.amount))}</span><button class="x" type="button" data-delup="${esc(u.id)}" aria-label="Remove ${esc(u.payment)}">×</button></li>`).join("")
      : '<li><div class="what muted">Nothing planned yet.</div></li>';

    const amt = Number(prefs.goalAmount) || 0, saved = Number(prefs.goalSaved) || 0, item = String(prefs.goalItem || "goal");
    if (!s || amt <= 0) {
      $("goalOut").innerHTML = `<p style="margin:0" class="muted">${amt <= 0 ? "Set a goal amount." : "Add your transactions to see when you'll get there."}</p>`;
    } else {
      const g = T.goalPlan(s, amt, item.toLowerCase(), saved);
      const pct = Math.min(saved / amt * 100, 100);
      $("goalOut").innerHTML = `${g.monthsNeeded === null ? `<b class="big">Not yet</b><p style="margin:4px 0 0">You're not saving each month right now, so this goal isn't reachable yet.</p>`
        : g.monthsNeeded === 0 ? `<b class="big">You have enough</b>`
        : `<b class="big">${g.monthsNeeded === 1 ? "1 month" : g.monthsNeeded + " months"}</b><p style="margin:4px 0 0">to get your ${esc(item.toLowerCase())}, around ${esc(g.targetMonth)}, if your usual ${inr(g.avgMonthlySavings)}/month savings go towards it.</p>`}
        ${g.tipCategory ? `<p style="margin:8px 0 0"><b>Tip:</b> spend ${inr(g.tipCutPerMonth)} less on ${esc(g.tipCategory)} each month and it's ${g.monthsWithTip} months.</p>` : ""}
        <div class="prog" role="img" aria-label="${pct.toFixed(0)}% saved"><span style="width:${pct.toFixed(1)}%"></span></div><span class="muted">${inr(saved)} of ${inr(amt)} saved</span>`;
    }

    const note = isSample() ? "You're looking at a made-up student's month. Anything you add here is only for trying the app and isn't saved."
      : loading ? "Loading your data…"
      : store && store.kind === "account" ? "Your money is saved privately to you. Other people who open this app can't see it."
      : "Your money is saved only in this browser on this device.";
    $("dataNote").textContent = (saveNote && !isSample() ? saveNote + " " : "") + note;
    $("dataBtns").innerHTML = isSample()
      ? '<button class="btn" type="button" data-mode="mine">Use my own money</button><button class="btn alt" type="button" id="resetSample">Reset the sample</button>'
      : '<button class="btn alt" type="button" data-mode="sample">Show the sample student</button><button class="btn danger" type="button" id="askDelete">Delete all my data</button>';
    $("csvBox").hidden = isSample();
  }

  // ---------------------------------------------------------------- render + navigation
  function render() {
    const s = loading ? null : getState();
    renderBand(s); renderHome(s); renderAlerts(); renderPlan(s); renderChips();
  }

  function setTab(t) {
    if (!TABS.includes(t)) t = "home";
    tab = t;
    TABS.forEach(x => $("v-" + x).classList.toggle("on", x === t));
    document.querySelectorAll("nav button").forEach(b => b.toggleAttribute("aria-current", b.dataset.tab === t));
    document.querySelectorAll("nav button[aria-current]").forEach(b => b.setAttribute("aria-current", "page"));
    if (location.hash.slice(1) !== t) history.replaceState(null, "", "#" + t);
    $("main").scrollTop = 0;
    renderBand(loading ? null : getState());
    if (t === "ask") renderChat();
  }

  // ---------------------------------------------------------------- CSV import
  function parseCSV(text) {
    const lines = text.replace(/\r/g, "").split("\n").filter(l => l.trim());
    const split = l => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map(c => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim());
    const head = split(lines[0] || "").map(h => h.toLowerCase());
    const col = (...names) => names.map(n => head.indexOf(n)).find(i => i >= 0);
    const ci = { date: col("date", "transaction_date"), desc: col("description", "details"), amt: col("amount"), type: col("type", "transaction_type"), cat: col("category") };
    if (ci.date === undefined || ci.amt === undefined || ci.type === undefined) throw new Error("The CSV needs date, amount and type columns.");
    const out = [];
    lines.slice(1).forEach(l => {
      const c = split(l), kind = String(c[ci.type] || "").toLowerCase(), amount = Math.abs(parseFloat(String(c[ci.amt]).replace(/,/g, "")));
      const type = ["income", "credit", "salary"].includes(kind) ? "income" : ["expense", "debit", "spending"].includes(kind) ? "expense" : null;
      const m = String(c[ci.date] || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!type || !(amount > 0) || !m) return;
      out.push({ date: `${m[1]}-${m[2]}-${m[3]}`, description: (ci.desc !== undefined && c[ci.desc]) || "Transaction", amount, type,
        category: (ci.cat !== undefined && c[ci.cat]) || (type === "income" ? "Other income" : "Other"), source: "csv", createdAt: new Date().toISOString() });
    });
    return out;
  }

  // ---------------------------------------------------------------- events
  function bind() {
    document.querySelector("nav").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); });
    addEventListener("hashchange", () => setTab(location.hash.slice(1)));
    $("modeChip").addEventListener("click", () => { setTab("plan"); $("dataNote").scrollIntoView({ block: "center" }); });

    document.body.addEventListener("click", async e => {
      const t = e.target;
      const go = t.closest("[data-go]"); if (go) { setTab(go.dataset.go); return; }
      const mode = t.closest("[data-mode]"); if (mode) { setMode(mode.dataset.mode); return; }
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
        if (isSample()) sampleUp = sampleUp.filter(u => u.id !== id);
        else { await persist(st => st.delUp(id)); upcoming = upcoming.filter(u => u.id !== id); }
        render(); return;
      }
      const tr = t.closest("[data-try]");
      if (tr) { const [a, d] = TRY_PAY[+tr.dataset.try]; addTransaction({ date: today(), description: d, amount: a, type: "expense" }, true); return; }
      const sm = t.closest("[data-sms]");
      if (sm) { $("fSms").value = TRY_SMS[+sm.dataset.sms][1].replace("{d}", $("tryBtns").dataset.d); $("fSms").focus(); return; }
      const ak = t.closest("[data-ask]"); if (ak) { ask(ak.dataset.ask); return; }
      if (t.closest("#toast .close")) { $("toast").innerHTML = ""; return; }
      if (t.id === "resetSample") { sampleExtra = []; sampleUp = [{ id: "sup1", payment: "Exam form fee", amount: 500, due: "2026-12-20" }]; alertsLog = []; render(); return; }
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
        $("confirm").hidden = true; render(); return;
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
      try {
        await addTransaction({ date, description, amount, type: addKind === "income" ? "income" : "expense", category: $("fCat").value || null, source: "manual" });
        $("fAmt").value = ""; $("fTo").value = "";
      } catch (err) { showToast({ level: "warn", amount, description, category: "Not saved", lines: [["Couldn't save", "Please try again in a moment."]] }); }
      btn.disabled = false;
    });

    $("smsForm").addEventListener("submit", async e => {
      e.preventDefault();
      const p = T.parseSms($("fSms").value, today());
      if (!p) {
        showToast({ level: "ok", title: "Not a payment, nothing saved", amount: 0, description: "", category: "Bank SMS", lines: [["Ignored", "This looks like an OTP, a payment request, a reminder or an unknown format, so nothing was saved."]] });
        return;
      }
      try { await addTransaction({ ...p, category: null, source: "sms" }); $("fSms").value = ""; }
      catch (err) { showToast({ level: "warn", amount: p.amount, description: p.description, category: "Not saved", lines: [["Couldn't save", "Please try again in a moment."]] }); }
    });

    $("askForm").addEventListener("submit", e => { e.preventDefault(); const q = $("q").value; $("q").value = ""; ask(q); });

    $("upForm").addEventListener("submit", async e => {
      e.preventDefault();
      const u = { payment: $("uName").value.trim().slice(0, 60), amount: parseFloat($("uAmt").value), due: $("uDue").value };
      if (!u.payment || !(u.amount > 0) || !u.due) return;
      if (isSample()) sampleUp = sampleUp.concat({ ...u, id: newId() });
      else upcoming.push(await persist(st => st.addUp(u)));
      $("uName").value = ""; $("uAmt").value = ""; $("uDue").value = "";
      render();
    });

    const goal = () => { prefs.goalItem = $("gItem").value.trim() || "goal"; prefs.goalAmount = parseFloat($("gAmt").value) || 0; prefs.goalSaved = parseFloat($("gSaved").value) || 0; savePrefs(); render(); };
    ["gItem", "gAmt", "gSaved"].forEach(id => $(id).addEventListener("input", goal));
    $("pTone").addEventListener("change", () => { prefs.tone = $("pTone").value; savePrefs(); render(); renderChat(); });
    $("pLang").addEventListener("change", () => { prefs.lang = $("pLang").value; savePrefs(); render(); renderChat(); });

    $("csvFile").addEventListener("change", async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const note = $("csvNote");
      try {
        const rows = parseCSV(await file.text());
        if (!rows.length) { note.textContent = "No valid rows found."; return; }
        for (let i = 0; i < rows.length; i++) {
          note.textContent = `Importing ${i + 1} of ${rows.length}…`;
          tx.push(await persist(st => st.addTx(rows[i])));
        }
        note.textContent = `Imported ${rows.length} transactions.`;
        render();
      } catch (err) { note.textContent = (err && err.message) || "Couldn't read that file."; }
      e.target.value = "";
    });
  }

  // ---------------------------------------------------------------- start
  function boot() {
    $("pTone").value = prefs.tone; $("pLang").value = prefs.lang;
    $("gItem").value = prefs.goalItem; $("gAmt").value = prefs.goalAmount; $("gSaved").value = prefs.goalSaved;
    $("fDate").value = today(); $("fDate").max = today(); $("uDue").min = today();
    bind(); setKind("expense");
    setTab(location.hash.slice(1) || "home");
    if (!isSample()) openMine();
    render(); renderChat();
  }
  boot();
}
