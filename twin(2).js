/*
 * twin.js - FinTwin's brain, in JavaScript so it runs inside the app.
 * Same rules as twin.py: plain math on the user's transactions.
 * The AI only puts these numbers into words; it never calculates.
 */
(function (root) {
  "use strict";

  const INCOME = new Set(["income", "credit", "salary"]);
  const EXPENSE = new Set(["expense", "debit", "spending"]);
  const ESSENTIALS = new Set(["mess", "housing", "rent", "utilities", "health", "medical",
    "books", "education", "fees", "recharge", "transport", "groceries", "emi", "medicines",
    "insurance", "household help", "fuel", "work", "school fees", "childcare", "tax"]);
  const ONCE_A_MONTH = new Set(["subscriptions", "recharge", "mess", "housing", "rent",
    "utilities", "fees", "education", "emi", "insurance", "household help", "fitness"]);
  const KEYWORDS = [
    ["swiggy", "Food delivery"], ["zomato", "Food delivery"], ["dominos", "Food delivery"],
    ["blinkit", "Groceries"], ["zepto", "Groceries"], ["bigbasket", "Groceries"],
    ["uber", "Transport"], ["ola", "Transport"], ["rapido", "Transport"], ["metro", "Transport"],
    ["amazon", "Shopping"], ["flipkart", "Shopping"], ["myntra", "Shopping"], ["meesho", "Shopping"],
    ["jio", "Recharge"], ["airtel", "Recharge"], ["recharge", "Recharge"],
    ["netflix", "Subscriptions"], ["spotify", "Subscriptions"], ["hotstar", "Subscriptions"],
    ["pvr", "Entertainment"], ["movie", "Entertainment"], ["bookmyshow", "Entertainment"],
    ["dmart", "Groceries"], ["grocery", "Groceries"], ["groceries", "Groceries"], ["instamart", "Groceries"],
    ["electricity", "Utilities"], ["bescom", "Utilities"], ["msedcl", "Utilities"], ["tata power", "Utilities"], ["broadband", "Utilities"], ["wifi", "Utilities"], ["gas", "Utilities"],
    ["petrol", "Fuel"], ["diesel", "Fuel"], ["hpcl", "Fuel"], ["bpcl", "Fuel"], ["iocl", "Fuel"], ["indian oil", "Fuel"],
    ["pharmacy", "Medicines"], ["apollo", "Medicines"], ["pharmeasy", "Medicines"], ["1mg", "Medicines"], ["medplus", "Medicines"], ["chemist", "Medicines"],
    ["hospital", "Medical"], ["clinic", "Medical"], ["doctor", "Medical"], ["lab", "Medical"],
    ["insurance", "Insurance"], ["lic", "Insurance"], ["premium", "Insurance"],
    ["rent", "Rent"], ["emi", "EMI"], ["loan", "EMI"],
    ["irctc", "Travel"], ["makemytrip", "Travel"], ["redbus", "Travel"], ["indigo", "Travel"], ["goibibo", "Travel"],
    ["zara", "Shopping"], ["ajio", "Shopping"], ["nykaa", "Shopping"], ["tata cliq", "Shopping"],
    ["restaurant", "Eating out"], ["cafe", "Eating out"], ["starbucks", "Eating out"], ["mcdonald", "Eating out"],
    ["gym", "Fitness"], ["cult", "Fitness"], ["donation", "Donations"], ["temple", "Donations"],
  ];
  const INCOME_KEYWORDS = [["salary", "Salary"], ["sal ", "Salary"], ["pension", "Pension"], ["interest", "Interest"],
    ["refund", "Refund"], ["reversal", "Refund"], ["cashback", "Refund"], ["dividend", "Interest"], ["pocket money", "Pocket money"]];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  const SHORT = MONTHS.map(m => m.slice(0, 3));

  // ------------------------------------------------------------ helpers
  const fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const inr = v => (v < 0 && Math.round(Math.abs(v)) ? "-" : "") + "₹" + fmt.format(Math.round(Math.abs(v)));
  const say = (lang, en, hi) => (lang === "Hinglish" ? hi : en);
  const monthsTxt = (n, lang) => (lang === "Hinglish" ? `${n} mahine` : n === 1 ? "1 month" : `${n} months`);
  const pad = n => String(n).padStart(2, "0");
  const sum = rows => rows.reduce((a, r) => a + r.amt, 0);
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const low = s => String(s || "").toLowerCase();
  const parse = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return { y, m, d }; };
  const mkey = p => `${p.y}-${pad(p.m)}`;
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const shortDate = s => { const p = parse(s); return `${pad(p.d)} ${SHORT[p.m - 1]}`; };
  function todayISO() { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  function addMonthsLabel(p, n) {
    const idx = p.y * 12 + (p.m - 1) + n;
    return `${MONTHS[idx % 12]} ${Math.floor(idx / 12)}`;
  }
  function ordinal(n) {
    if (n % 100 >= 10 && n % 100 <= 20) return `${n}th`;
    return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  }
  function groupSum(rows, keyFn) {
    const m = new Map();
    rows.forEach(r => m.set(keyFn(r), (m.get(keyFn(r)) || 0) + r.amt));
    return m;
  }

  // ------------------------------------------------------------ the twin's view
  function buildState(txs, today) {
    const rows = (txs || [])
      .filter(t => t && t.date && Number(t.amount) > 0)
      .map(t => {
        const p = parse(t.date);
        return {
          date: iso(p.y, p.m, p.d), p, month: mkey(p), amt: Math.abs(Number(t.amount)),
          type: low(t.type).trim(), category: String(t.category || "Other"),
          description: String(t.description || "Transaction"), planned: !!t.planned,
        };
      })
      .filter(r => r.p.y && r.p.m && r.p.d);
    if (!rows.length) return null;

    let asOf = rows.reduce((a, r) => (r.date > a ? r.date : a), "0000-00-00");
    if (today && today > asOf) asOf = today;
    const A = parse(asOf), cur = mkey(A), D = daysIn(A.y, A.m);
    const running = A.d < D;

    const months = [...new Set(rows.map(r => r.month))].sort();
    let complete = months.filter(m => !(running && m === cur));
    if (!complete.length) complete = months;
    const n = complete.length;
    const inc = rows.filter(r => INCOME.has(r.type));
    const exp = rows.filter(r => EXPENSE.has(r.type));
    const expC = exp.filter(r => complete.includes(r.month));
    const avgIncome = sum(inc.filter(r => complete.includes(r.month))) / n;
    const avgSpend = sum(expC) / n;

    const catTotals = groupSum(expC, r => r.category);
    const categoryAvg = [...catTotals].map(([c, v]) => [c, v / n]).sort((a, b) => b[1] - a[1]);
    const counts = new Map();
    expC.forEach(r => counts.set(r.category, (counts.get(r.category) || 0) + 1));
    const categoryAvgTxn = new Map([...catTotals].map(([c, v]) => [c, v / counts.get(c)]));

    const firstMonth = running && months.length === 1 && months[0] === cur;
    const state = {
      asOf, A, current: cur, daysInMonth: D, monthsOfData: firstMonth ? 0 : n, complete: firstMonth ? [] : complete, firstMonth,
      avgIncome, avgSpend, avgSavings: avgIncome - avgSpend,
      categoryAvg, categoryAvgTxn, rows, inc, exp,
      inProgress: firstMonth || (running && !complete.includes(cur)), forecast: null,
    };
    if (firstMonth) {
      // No past month to compare with: use this month's money and current pace.
      const spent = sum(exp), share = A.d / D;
      state.avgIncome = sum(inc);
      state.avgSpend = spent / Math.max(share, 0.05);
      state.avgSavings = state.avgIncome - state.avgSpend;
    }
    if (state.inProgress) state.forecast = forecast(state);
    return state;
  }

  function forecast(s) {
    const day = s.A.d, now = s.exp.filter(r => r.month === s.current);
    const spent = sum(now);
    const received = sum(s.inc.filter(r => r.month === s.current));
    const shares = [];
    s.complete.forEach(m => {
      const me = s.exp.filter(r => r.month === m), total = sum(me);
      if (total > 0) shares.push(sum(me.filter(r => r.p.d <= day)) / total);
    });
    const share = shares.length ? mean(shares) : day / s.daysInMonth;
    // A planned payment (a reminder marked as paid, e.g. rent) is a one-off: it isn't stretched by the pace.
    const planned = sum(now.filter(r => r.planned));
    const projected = (spent - planned) / Math.max(share, 0.05) + planned;

    const past = s.exp.filter(r => s.complete.includes(r.month) && r.p.d <= day);
    const usual = groupSum(past, r => r.category), soFar = groupSum(now, r => r.category);
    const cats = new Set([...usual.keys(), ...soFar.keys()]);
    const byCategory = [...cats].map(c => ({
      category: c, soFar: soFar.get(c) || 0, usualByNow: (usual.get(c) || 0) / (s.complete.length || 1),
    })).sort((a, b) => b.soFar - a.soFar);

    let hot = null;
    const minJump = Math.max(100, 0.03 * s.avgSpend);
    byCategory.forEach(c => {
      if (s.firstMonth) return;
      const jump = c.soFar - c.usualByNow;
      if (ESSENTIALS.has(low(c.category)) || jump < minJump) return;
      if (!hot || jump > hot.overBy) hot = { category: c.category, soFar: c.soFar, usualByNow: c.usualByNow, overBy: jump };
    });

    const basis = received > 0 ? received : s.avgIncome;
    return {
      monthName: MONTHS[s.A.m - 1], day, daysLeft: s.daysInMonth - day,
      spentSoFar: spent, incomeReceived: received, projectedSpend: projected,
      usualSpend: s.avgSpend, projectedVsUsual: projected - s.avgSpend,
      projectedLeft: basis - projected, usualShareByNow: share, hot, byCategory,
    };
  }

  function monthStatus(fc) {
    if (fc.projectedLeft < 0) return "short";
    if (fc.projectedVsUsual > 0.10 * fc.usualSpend) return "over";
    if (fc.projectedVsUsual < -0.10 * fc.usualSpend) return "under";
    return "on_track";
  }

  // ------------------------------------------------------------ safe to spend
  function recurring(s, rows, essentialsOnly) {
    if (!s.inProgress || s.complete.length < 2) return [];
    const day = s.A.d, out = [];
    const groups = new Map();
    rows.filter(r => s.complete.includes(r.month)).forEach(r => {
      const k = low(r.description);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    groups.forEach((g, k) => {
      if (new Set(g.map(r => r.month)).size < s.complete.length) return;
      const cat = low(g[g.length - 1].category);
      if (essentialsOnly && !ESSENTIALS.has(cat) && !ONCE_A_MONTH.has(cat)) return;
      const days = g.map(r => r.p.d).sort((a, b) => a - b);
      const mid = days.length / 2;
      const typical = Math.floor(days.length % 2 ? days[Math.floor(mid)] : (days[mid - 1] + days[mid]) / 2);
      const doneNow = rows.some(r => r.month === s.current && low(r.description) === k);
      if (typical > day && !doneNow) {
        out.push({
          payment: g[g.length - 1].description,
          amount: Math.round(sum(g) / g.length),
          due: iso(s.A.y, s.A.m, Math.min(typical, s.daysInMonth)),
        });
      }
    });
    return out;
  }

  function safeToSpend(s, upcoming) {
    const fc = s && s.forecast;
    if (!fc) return null;
    const daysLeft = Math.max(fc.daysLeft, 1);
    const left = fc.incomeReceived - fc.spentSoFar;
    const monthEnd = iso(s.A.y, s.A.m, s.daysInMonth);
    const kept = (upcoming || [])
      .filter(u => Number(u.amount) > 0 && u.due && u.due > s.asOf && u.due <= monthEnd)
      .map(u => ({ id: u.id, payment: String(u.payment || "Payment"), amount: Math.round(Number(u.amount)), due: u.due }))
      .sort((a, b) => (a.due < b.due ? -1 : 1));
    const reserved = kept.reduce((a, k) => a + k.amount, 0);
    const free = left - reserved, perDay = free / daysLeft;
    const usualRest = s.avgSpend * (1 - fc.usualShareByNow), usualPerDay = usualRest / daysLeft;
    const status = free < 0 ? "short" : (perDay < 0.6 * usualPerDay || fc.projectedLeft < 0) ? "tight" : "ok";
    const expected = recurring(s, s.inc, false).map(e => ({ from: e.payment, amount: e.amount, around: shortDate(e.due) }));
    return {
      month: fc.monthName, daysLeft, moneyLeft: Math.round(left), keptAside: reserved,
      keptFor: kept, free: Math.round(free), perDay: Math.round(perDay),
      usualPerDay: Math.round(usualPerDay), usualRest: Math.round(usualRest), status, firstMonth: !!s.firstMonth,
      expectedIncome: expected,
    };
  }

  function safeText(f, tone, lang) {
    const chill = !tone || tone.startsWith("Chill");
    if (f.status === "short" && f.moneyLeft < 0) {
      return say(lang,
        `You've already spent ${inr(-f.moneyLeft)} more than you got this month` + (f.keptAside ? `, and ${inr(f.keptAside)} is still needed for important payments` : "") + `. Only essentials until money comes in.`,
        `Is mahine jitna aaya usse ${inr(-f.moneyLeft)} zyada kharch ho gaya` + (f.keptAside ? `, aur ${inr(f.keptAside)} zaroori payments ke liye abhi chahiye` : "") + `. Paise aane tak sirf zaroori kharcha.`);
    }
    if (f.status === "short") {
      return say(lang,
        `You have ${inr(f.moneyLeft)} left, but ${inr(f.keptAside)} is needed for important payments. You're ${inr(-f.free)} short, so only essentials until money comes in.`,
        `${inr(f.moneyLeft)} bache hain, par ${inr(f.keptAside)} zaroori payments ke liye chahiye. ${inr(-f.free)} kam hai, sirf zaroori kharcha karo.`);
    }
    let t = say(lang,
      `You can safely spend ${inr(f.perDay)} a day for the next ${f.daysLeft} days. ` + (f.firstMonth ? `At your current pace you spend about ${inr(f.usualPerDay)} a day.` : `You usually spend about ${inr(f.usualPerDay)} a day at this point in the month.`),
      `Agle ${f.daysLeft} din tak roz ${inr(f.perDay)} tak aaram se kharch kar sakte ho. ` + (f.firstMonth ? `Abhi ki speed se tum roz lagbhag ${inr(f.usualPerDay)} kharch kar rahe ho.` : `Normally is time pe tum roz lagbhag ${inr(f.usualPerDay)} kharchte ho.`));
    if (f.status === "tight") t += " " + (chill ? say(lang, "So slow down a bit 🙂", "Thoda dheere chalo 🙂") : say(lang, "Cut back now.", "Abhi kharcha kam karo."));
    return t;
  }

  // ------------------------------------------------------------ the twin speaks first
  function greeting(s, tone, lang) {
    const chill = !tone || tone.startsWith("Chill");
    const fc = s.forecast;
    if (!fc) {
      const m = say(lang, `On average you save ${inr(s.avgSavings)} a month. Ask me anything about your money.`,
        `Average tum har mahine ${inr(s.avgSavings)} bachate ho. Paise ke baare mein kuch bhi pucho.`);
      return chill ? `Hey! 👋 ${m} 💬` : m;
    }
    const st = monthStatus(fc), month = fc.monthName, proj = inr(fc.projectedSpend), usual = inr(fc.usualSpend);
    if (s.firstMonth) {
      const left = fc.projectedLeft;
      const m = say(lang,
        `In ${month} so far you've got ${inr(fc.incomeReceived)} and spent ${inr(fc.spentSoFar)}. At this pace you'll ` + (left >= 0 ? `have about ${inr(left)} left at month end.` : `run ${inr(-left)} short before the month ends.`) + ` Keep adding payments and I'll learn your habits.`,
        `${month} mein abhi tak ${inr(fc.incomeReceived)} aaye aur ${inr(fc.spentSoFar)} kharch hue. Isi speed se ` + (left >= 0 ? `mahine ke end tak lagbhag ${inr(left)} bachega.` : `mahina khatam hone se pehle ${inr(-left)} kam padega.`) + ` Payments add karte raho, main tumhari aadatein seekh lunga.`);
      return (chill ? "Hey! 👋 " : "") + m;
    }
    let msg;
    if (st === "short") msg = say(lang,
      `Heads up: at this pace you'll spend about ${proj} in ${month}, ${inr(-fc.projectedLeft)} more than you've got this month.`,
      `Dhyaan do: is speed se ${month} mein lagbhag ${proj} kharch hoga, jo is mahine ke paise se ${inr(-fc.projectedLeft)} zyada hai.`);
    else if (st === "over") msg = say(lang,
      `You're spending faster than usual: about ${proj} this ${month} vs ${usual} normally.`,
      `Is mahine kharcha thoda tez chal raha hai: lagbhag ${proj}, normally ${usual} hota hai.`);
    else if (st === "under") msg = say(lang,
      `Nice! You're on track to spend only about ${proj} in ${month}, less than your usual ${usual}.`,
      `Badhiya! ${month} mein sirf lagbhag ${proj} kharch hoga, normally ${usual} hota hai.`);
    else msg = say(lang,
      `${month} looks normal so far: you're heading for about ${proj}, close to your usual ${usual}.`,
      `${month} abhi tak normal hai: lagbhag ${proj} kharch hoga, normally ${usual} hota hai.`);
    const hot = fc.hot;
    if (hot && (st === "short" || st === "over")) msg += " " + (hot.usualByNow < 1
      ? say(lang, `Biggest jump: ${hot.category}, ${inr(hot.soFar)} so far (usually nothing by now).`,
        `Sabse zyada ${hot.category} pe gaya: abhi tak ${inr(hot.soFar)} (normally is time tak kuch nahi).`)
      : say(lang, `Biggest jump: ${hot.category}, ${inr(hot.soFar)} so far vs ${inr(hot.usualByNow)} by this time usually.`,
        `Sabse zyada ${hot.category} pe gaya: abhi tak ${inr(hot.soFar)}, normally is time tak ${inr(hot.usualByNow)}.`));
    let end = "";
    if (st === "short" || st === "over") end = chill ? say(lang, " Want help fixing it? 🙂", " Fix karne mein help karun? 🙂") : say(lang, " Cut back this week.", " Is hafte kharcha kam karo.");
    else if (chill && st === "under") end = " 🎉";
    return (chill ? "Hey! 👋 " : "") + msg + end;
  }

  // ------------------------------------------------------------ payment alerts
  function guessIncomeCategory(description) {
    const d = " " + low(description) + " ";
    for (const [w, c] of INCOME_KEYWORDS) if (d.includes(w)) return c;
    return "Other income";
  }

  function guessCategory(s, description) {
    const d = low(description).trim();
    if (s) {
      const seen = s.exp.filter(r => low(r.description) === d);
      if (seen.length) return seen[seen.length - 1].category;
    }
    for (const [w, c] of KEYWORDS) if (new RegExp(`\\b${w}\\b`).test(d)) return c;
    return "Other";
  }

  function transactionAlert(s, amount, description, upcoming, category, lang) {
    const desc = String(description || "Payment").trim().slice(0, 60) || "Payment";
    const cat = category || guessCategory(s, desc);
    const lines = [], rank = { ok: 0, warn: 1, alert: 2 };
    let level = "ok";
    const raise = l => { if (rank[l] > rank[level]) level = l; };
    const cur = s.inProgress ? s.exp.filter(r => r.month === s.current) : [];
    const sameAmt = r => Math.round(r.amt) === Math.round(amount);

    // 1. repeat charge?
    const monthly = ONCE_A_MONTH.has(low(cat)) ? cur.filter(r => sameAmt(r) && r.category === cat) : [];
    const sameToday = cur.filter(r => sameAmt(r) && low(r.description) === low(desc) && r.date === s.asOf);
    if (monthly.length) {
      const when = shortDate(monthly[monthly.length - 1].date);
      lines.push(["Charged twice?", say(lang,
        `You already paid ${inr(amount)} for ${desc} on ${when}. If you didn't mean to pay again, contact them or your bank.`,
        `${desc} ke liye ${inr(amount)} already ${when} ko diya tha. Galti se dobara gaya ho toh unhe ya bank ko batao.`)]);
      raise("alert");
    } else if (sameToday.length) {
      lines.push(["Paid twice today?", say(lang,
        `There's another ${inr(amount)} payment for ${desc} today. Check it wasn't a double payment.`,
        `Aaj ${desc} ka ${inr(amount)} ek aur baar gaya hai. Check karo double payment toh nahi.`)]);
      raise("alert");
    }

    // 2. big payment to someone new
    const known = new Set(s.exp.map(r => low(r.description)));
    if (!known.has(low(desc)) && cat === "Other" && amount >= 1000) {
      lines.push(["New payee", say(lang,
        `First time paying '${desc}'. If this wasn't you, call your bank right away and report it on 1930 or cybercrime.gov.in.`,
        `'${desc}' ko pehli baar payment gaya hai. Agar ye tumne nahi kiya, turant bank ko call karo aur 1930 ya cybercrime.gov.in pe report karo.`)]);
      raise("alert");
    }

    // 3. much bigger than usual
    const usualBuy = s.categoryAvgTxn.get(cat) || 0;
    if (usualBuy && amount >= Math.max(500, 3 * usualBuy)) {
      lines.push(["Bigger than usual", say(lang,
        `Your usual ${cat} payment is about ${inr(usualBuy)}. This one is ${Math.round(amount / usualBuy)}x that.`,
        `Tumhara normal ${cat} payment lagbhag ${inr(usualBuy)} hota hai. Ye uska ${Math.round(amount / usualBuy)} guna hai.`)]);
      raise("warn");
    }

    // 4. what it does to the rest of the month
    const before = safeToSpend(s, upcoming);
    let after = null;
    if (before) {
      const freeAfter = before.free - amount;
      after = freeAfter / before.daysLeft;
      if (freeAfter < 0 && before.free >= 0 && before.keptFor.length) {
        const k = before.keptFor[0];
        lines.push(["Uses money kept aside", say(lang,
          `This dips into money for ${k.payment} (${inr(k.amount)}, due ${shortDate(k.due)}). You're now ${inr(-freeAfter)} short.`,
          `Ye ${k.payment} (${inr(k.amount)}, ${shortDate(k.due)} tak) ke paise mein se gaya. Ab ${inr(-freeAfter)} kam hai.`)]);
        raise("warn");
      } else if (freeAfter < 0) {
        lines.push(["Over budget", say(lang,
          `You're now ${inr(-freeAfter)} short for the rest of ${before.month}.`,
          `${before.month} ke baaki din ke liye ab ${inr(-freeAfter)} kam hai.`)]);
        raise("warn");
      } else {
        lines.push(["Rest of the month", say(lang,
          `Safe to spend goes from ${inr(before.perDay)}/day to ${inr(after)}/day for ${before.daysLeft} days.`,
          `Roz ka safe kharcha ${inr(before.perDay)} se ${inr(after)} ho gaya, ${before.daysLeft} din ke liye.`)]);
        if (after < 0.5 * before.perDay) raise("warn");
      }
    }

    // 5. pattern
    if (s.inProgress && !s.firstMonth && !ESSENTIALS.has(low(cat))) {
      const nNow = cur.filter(r => r.category === cat).length + 1;
      const usualN = s.exp.filter(r => s.complete.includes(r.month) && r.category === cat && r.p.d <= s.A.d).length / s.complete.length;
      if (nNow >= 3 && nNow > 2 * Math.max(usualN, 0.5)) {
        lines.push(["Pattern", say(lang,
          `That's your ${ordinal(nNow)} ${cat} payment this month. ${Math.round(usualN) < 1 ? "Usually you have none by now." : `By now you usually have ${Math.round(usualN)}.`}`,
          `Is mahine ka ye ${nNow}va ${cat} payment hai. ${Math.round(usualN) < 1 ? "Normally abhi tak ek bhi nahi hota." : `Normally abhi tak ${Math.round(usualN)} hote hain.`}`)]);
        raise("warn");
      }
    }
    return {
      level, amount: Math.round(amount), description: desc, category: cat, lines,
      perDayBefore: before ? before.perDay : null, perDayAfter: after === null ? null : Math.round(after),
    };
  }

  // ------------------------------------------------------------ questions
  function monthFacts(s) {
    const fc = s.forecast;
    if (!fc) return { monthInProgress: false, avgMonthlyIncome: Math.round(s.avgIncome), avgMonthlySpending: Math.round(s.avgSpend), avgMonthlySavings: Math.round(s.avgSavings), monthsOfData: s.monthsOfData };
    const f = {
      monthInProgress: true, month: fc.monthName, dayOfMonth: fc.day, daysLeft: fc.daysLeft,
      spentSoFar: Math.round(fc.spentSoFar), incomeReceivedSoFar: Math.round(fc.incomeReceived),
      projectedSpend: Math.round(fc.projectedSpend), usualMonthlySpend: Math.round(fc.usualSpend),
      projectedLeftAtMonthEnd: Math.round(fc.projectedLeft), status: monthStatus(fc), monthsOfData: s.monthsOfData,
      firstMonth: !!s.firstMonth,
    };
    if (fc.hot) Object.assign(f, { biggestJumpCategory: fc.hot.category, categorySpentSoFar: Math.round(fc.hot.soFar), categoryUsualByNow: Math.round(fc.hot.usualByNow) });
    return f;
  }

  function moneyBreakdown(s) {
    const period = s.inProgress ? s.current : s.complete[s.complete.length - 1];
    const p = parse(period + "-01");
    const label = s.inProgress ? `${MONTHS[s.A.m - 1]} so far` : `${MONTHS[p.m - 1]} ${p.y}`;
    const m = s.exp.filter(r => r.month === period);
    const total = sum(m);
    const isNeed = r => ESSENTIALS.has(low(r.category));
    const needs = sum(m.filter(isNeed)), wants = total - needs;
    const byCat = new Map();
    m.forEach(r => { const c = byCat.get(r.category) || { category: r.category, amount: 0, times: 0, need: isNeed(r) }; c.amount += r.amt; c.times++; byCat.set(r.category, c); });
    const cats = [...byCat.values()].sort((a, b) => b.amount - a.amount).map(c => ({ ...c, amount: Math.round(c.amount), percent: total ? Math.round(c.amount / total * 100) : 0 }));
    const small = m.filter(r => !isNeed(r) && r.amt < 500);
    const wantsRows = m.filter(r => !isNeed(r)).sort((a, b) => b.amt - a.amt);
    const f = {
      period: label, totalSpent: Math.round(total), needs: Math.round(needs), wants: Math.round(wants),
      wantsPercent: total ? Math.round(wants / total * 100) : 0, categories: cats,
      smallWantBuys: small.length, smallWantTotal: Math.round(sum(small)), monthsOfData: s.monthsOfData,
    };
    if (wantsRows.length) { f.biggestWantBuy = wantsRows[0].description; f.biggestWantAmount = Math.round(wantsRows[0].amt); }
    if (s.inProgress && s.forecast && s.forecast.hot) Object.assign(f, { hotCategory: s.forecast.hot.category, hotSoFar: Math.round(s.forecast.hot.soFar), hotUsualByNow: Math.round(s.forecast.hot.usualByNow) });
    return f;
  }

  function goalPlan(s, goal, item, saved, extra) {
    saved = saved || 0; extra = extra || 0;
    const monthly = s.avgSavings + extra, need = Math.max(goal - saved, 0);
    const months = need === 0 ? 0 : monthly > 0 ? Math.ceil(need / monthly) : null;
    const f = {
      goalItem: item ? `your ${item}` : "your goal", goalAmount: Math.round(goal), alreadySaved: Math.round(saved),
      stillNeeded: Math.round(need), avgMonthlySavings: Math.round(s.avgSavings), monthsNeeded: months,
      targetMonth: months === null ? null : addMonthsLabel(s.A, months), monthsOfData: s.monthsOfData,
    };
    if (months && months > 1) {
      const extraNeeded = need / (months - 1) - monthly;
      const wants = s.categoryAvg.filter(([c, v]) => !ESSENTIALS.has(low(c)) && low(c) !== "other" && v > 0).map(([c]) => c);
      const hot = s.forecast && s.forecast.hot && s.forecast.hot.category;
      if (hot && wants.includes(hot)) { wants.splice(wants.indexOf(hot), 1); wants.unshift(hot); }
      const avgOf = new Map(s.categoryAvg);
      for (const c of wants) {
        if (extraNeeded <= 0.5 * avgOf.get(c)) {
          const cut = Math.ceil(extraNeeded / 10) * 10;
          Object.assign(f, { tipCategory: c, tipCutPerMonth: cut, monthsWithTip: Math.ceil(need / (monthly + cut)) });
          break;
        }
      }
    }
    return f;
  }

  function purchaseCheck(s, price, item, goal, goalItem) {
    const fc = s.forecast;
    const before = fc ? fc.projectedLeft : s.avgSavings, after = before - price;
    const f = { item: item || null, price: Math.round(price), leftBefore: Math.round(before), leftAfter: Math.round(after), monthsOfData: s.monthsOfData };
    if (goal > 0) {
      const w = goalPlan(s, goal).monthsNeeded, wi = goalPlan(s, goal + price).monthsNeeded;
      Object.assign(f, { goalItem: goalItem || "savings goal", goalAmount: Math.round(goal), goalMonthsWithout: w, goalMonthsWith: wi, goalDelay: w !== null && wi !== null ? wi - w : null });
    }
    const wants = s.categoryAvg.map(([c]) => c).filter(c => !ESSENTIALS.has(low(c)) && low(c) !== "other");
    const hot = fc && fc.hot && fc.hot.category;
    if (hot && wants.includes(hot)) { wants.splice(wants.indexOf(hot), 1); wants.unshift(hot); }
    for (const c of wants) {
      const avg = s.categoryAvgTxn.get(c) || 0;
      if (avg >= 100 && price >= 2 * avg) { Object.assign(f, { swapCategory: c, swapTypical: Math.round(avg), swapCount: Math.ceil(price / avg) }); break; }
    }
    f.verdict = after < 0 ? "not this month" : f.goalDelay ? "yes, but it delays your goal" : "go for it";
    return f;
  }

  function monthlyCostCheck(s, cost, balance) {
    const left = s.avgIncome - s.avgSpend - cost;
    const rate = s.avgIncome > 0 ? left / s.avgIncome * 100 : -100;
    let b = balance, lowest = Infinity;
    for (let i = 0; i < 12; i++) { b += left; lowest = Math.min(lowest, b); }
    const verdict = lowest < 0 || rate < 0 ? "not affordable" : rate < 10 ? "risky" : rate < 20 ? "tight but possible" : "comfortable";
    return { newMonthlyCost: Math.round(cost), leftEachMonth: Math.round(left), savingsRatePercent: Math.round(rate), lowestBalance12m: Math.round(lowest), balanceAfter12m: Math.round(b), verdict, monthsOfData: s.monthsOfData };
  }

  const AMOUNT_RE = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?)?(?![a-z])/gi;
  function parseAmount(text) {
    let best = null, m;
    AMOUNT_RE.lastIndex = 0;
    while ((m = AMOUNT_RE.exec(text))) {
      let v = parseFloat(m[1].replace(/,/g, ""));
      if (isNaN(v)) continue;
      const u = low(m[2]);
      if (u === "k" || u === "thousand") v *= 1000; else if (u.startsWith("lakh") || u.startsWith("lac")) v *= 100000;
      if (best === null || v > best) best = v;
    }
    return best && best > 0 ? best : null;
  }
  const W = {
    safe: ["safe to spend", "can i spend today", "how much can i spend", "per day", "daily budget", "aaj kitna", "roz kitna", "spend today"],
    monthly: ["emi", "loan", "per month", "/month", "a month", "monthly", "every month", "subscription", "rent", "gym", "/mo"],
    purchase: ["should i", "worth it", "can i afford", "afford", "is it ok to", "lena chahiye", "le loon", "kharid", "lu kya", "loon kya"],
    goal: ["buy", "save for", "saving for", "goal", "when can", "purchase", "trip", "laptop", "phone", "bike", "get a"],
    breakdown: ["where", "money go", "going", "leak", "kahan", "kidhar", "breakdown", "spend on what", "spending on"],
    month: ["my month", "this month", "how am i", "how's", "hows", "how is my", "doing", "overspend", "spent", "spending", "budget", "kaisa", "kitna"],
  };
  const SKIP = new Set(["a", "an", "per", "for", "rupees", "rs", "inr", "month", "months", "every", "monthly", "emi", "loan", "the", "on", "of", "to", "k", "lakh", "lakhs", "lac", "lacs", "thousand", "rupee"]);
  function parseQuestion(q) {
    const t = low(q), amount = parseAmount(t), has = ws => ws.some(w => t.includes(w));
    const im = t.match(/\d[\d,]*\s*(?:k|lakhs?)?\s+([a-z]+)/);
    const item = im && !SKIP.has(im[1]) ? im[1] : null;
    let intent;
    if (has(W.safe)) intent = "safe";
    else if (has(W.monthly)) intent = "monthly_cost";
    else if (has(W.purchase) && (amount || t.includes("buy") || t.includes("spend"))) intent = "purchase";
    else if (has(W.goal)) intent = "goal";
    else if (has(W.breakdown)) intent = "breakdown";
    else if (has(W.month)) intent = "month";
    else intent = amount ? "unclear" : "other";
    return { intent, amount, item };
  }

  function replyText(intent, f, tone, lang) {
    const chill = !tone || tone.startsWith("Chill");
    const basis = say(lang, `(Based on your last ${monthsTxt(f.monthsOfData || 1)}, assuming income and spending stay about the same.)`,
      `(Pichhle ${f.monthsOfData || 1} mahine ke data se, maan ke ki income aur kharcha same rahega.)`);
    if (intent === "safe") return f && f.perDay !== undefined ? safeText(f, tone, lang) : say(lang, "I need this month's transactions to work out what's safe to spend.", "Safe kharcha batane ke liye is mahine ke transactions chahiye.");
    if (intent === "purchase") {
      const item = say(lang, f.item ? `the ${f.item}` : "this", f.item || "ye"), Item = item[0].toUpperCase() + item.slice(1), price = inr(f.price);
      let t;
      if (f.verdict === "not this month") {
        t = f.leftBefore < 0
          ? say(lang, `Not this month, honestly. You're already heading ${inr(-f.leftBefore)} short, so ${item} (${price}) would make it ${inr(-f.leftAfter)}. Waiting till next month is safer.`,
            `Is mahine nahi, sach mein. Pehle se ${inr(-f.leftBefore)} kam pad raha hai, ${item} (${price}) lene se ${inr(-f.leftAfter)} kam padega. Agle mahine tak ruko.`)
          : say(lang, `Not this month. ${Item} (${price}) would leave you ${inr(-f.leftAfter)} short. Waiting till next month is safer.`,
            `Is mahine nahi. ${Item} (${price}) lene se ${inr(-f.leftAfter)} kam padega. Agle mahine tak ruko.`);
      } else if (f.verdict === "yes, but it delays your goal") {
        t = say(lang, `You can afford ${item} (${price}): you'd still have ${inr(f.leftAfter)} left this month. But your ${f.goalItem} goal moves from ${monthsTxt(f.goalMonthsWithout)} to ${monthsTxt(f.goalMonthsWith)}.`,
          `${Item} (${price}) le sakte ho, is mahine ${inr(f.leftAfter)} bachega. Par ${f.goalItem} goal ${f.goalMonthsWithout} se ${f.goalMonthsWith} mahine ka ho jayega.`);
      } else {
        t = say(lang, `Go for it! ${Item} (${price}) still leaves you ${inr(f.leftAfter)} this month${f.goalItem ? `, and your ${f.goalItem} goal stays on track.` : "."}`,
          `Le lo! ${Item} (${price}) ke baad bhi is mahine ${inr(f.leftAfter)} bachega${f.goalItem ? `, aur ${f.goalItem} goal pe koi farak nahi.` : "."}`);
      }
      if (f.swapCategory) t += " " + say(lang, `For perspective, that's about ${f.swapCount} of your usual ${f.swapCategory} payments (${inr(f.swapTypical)} each).`, `Samjho toh ye lagbhag ${f.swapCount} baar ka ${f.swapCategory} kharcha hai (${inr(f.swapTypical)} har baar).`);
      return t + (chill ? say(lang, " Your call 🙂", " Tumhari marzi 🙂") : say(lang, " Decide if it's worth it.", " Socho, worth hai ya nahi."));
    }
    if (intent === "goal") {
      const m = f.monthsNeeded, goal = inr(f.goalAmount);
      let t;
      if (m === null) t = say(lang, `Right now you're not saving anything each month, so ${f.goalItem} (${goal}) isn't reachable yet.`, `Abhi har mahine kuch bach nahi raha, toh ${f.goalItem} (${goal}) abhi possible nahi hai.`);
      else if (m === 0) t = say(lang, `You already have enough for ${f.goalItem}! 🎉`, `${f.goalItem} ke liye paise already ho gaye! 🎉`);
      else t = say(lang, `If you put your usual savings towards it, you can get ${f.goalItem} (${goal}) in about ${monthsTxt(m)}, around ${f.targetMonth}.`,
        `Agar apni savings isme daalo, toh ${f.goalItem.replace("your ", "apna ")} (${goal}) lagbhag ${m} mahine mein, ${f.targetMonth} tak le sakte ho.`);
      if (f.tipCategory && m) t += " " + say(lang, `Tip: spend ${inr(f.tipCutPerMonth)} less on ${f.tipCategory} each month and you'll get there in ${monthsTxt(f.monthsWithTip)}.`,
        `Tip: ${f.tipCategory} pe har mahine ${inr(f.tipCutPerMonth)} kam karo, toh ${f.monthsWithTip} mahine mein.`);
      return t + " " + basis;
    }
    if (intent === "breakdown") {
      const tops = f.categories.slice(0, 3).map(c => `${c.category} ${inr(c.amount)} (${c.percent}%, ${c.times}x)`).join(", ");
      let t = say(lang, `${f.period}: you spent ${inr(f.totalSpent)}. Needs ${inr(f.needs)}, wants ${inr(f.wants)} (${f.wantsPercent}%). Biggest: ${tops}.`,
        `${f.period}: total ${inr(f.totalSpent)} kharch. Zaroori ${inr(f.needs)}, shauk ${inr(f.wants)} (${f.wantsPercent}%). Sabse zyada: ${tops}.`);
      if (f.smallWantBuys >= 3) t += " " + say(lang, `Sneaky leak: ${f.smallWantBuys} small buys under ₹500 added up to ${inr(f.smallWantTotal)}.`, `Chupa kharcha: ₹500 se chhote ${f.smallWantBuys} kharche milake ${inr(f.smallWantTotal)} ho gaye.`);
      if (f.hotCategory) t += " " + say(lang, `${f.hotCategory} is way above usual: ${inr(f.hotSoFar)} vs ${inr(f.hotUsualByNow)} by now.`, `${f.hotCategory} normal se bahut zyada hai: ${inr(f.hotSoFar)}, normally abhi tak ${inr(f.hotUsualByNow)}.`);
      return t;
    }
    if (intent === "month") {
      if (!f.monthInProgress) return say(lang, `You usually earn ${inr(f.avgMonthlyIncome)} and spend ${inr(f.avgMonthlySpending)}, saving ${inr(f.avgMonthlySavings)} a month.`,
        `Tum usually ${inr(f.avgMonthlyIncome)} kamate ho aur ${inr(f.avgMonthlySpending)} kharchte ho, ${inr(f.avgMonthlySavings)} bachta hai.`);
      const usual = f.firstMonth ? "" : say(lang, ` (usually ${inr(f.usualMonthlySpend)})`, ` (normally ${inr(f.usualMonthlySpend)})`);
      let t = say(lang, `Day ${f.dayOfMonth} of ${f.month}: you've spent ${inr(f.spentSoFar)}. At this pace you'll end around ${inr(f.projectedSpend)}${usual}.`,
        `${f.month} ka din ${f.dayOfMonth}: abhi tak ${inr(f.spentSoFar)} kharch hua. Isi speed se mahina lagbhag ${inr(f.projectedSpend)} pe khatam hoga${usual}.`);
      const left = f.projectedLeftAtMonthEnd;
      t += " " + (left >= 0 ? say(lang, `You'd have about ${inr(left)} left.`, `Lagbhag ${inr(left)} bachega.`) : say(lang, `You'd be short by about ${inr(-left)}.`, `Lagbhag ${inr(-left)} kam padega.`));
      if (f.biggestJumpCategory) t += " " + say(lang, `The big one is ${f.biggestJumpCategory}: ${inr(f.categorySpentSoFar)} vs ${inr(f.categoryUsualByNow)} usually by now.`,
        `Sabse bada ${f.biggestJumpCategory} hai: ${inr(f.categorySpentSoFar)}, normally abhi tak ${inr(f.categoryUsualByNow)}.`);
      return t;
    }
    if (intent === "monthly_cost") {
      const c = inr(f.newMonthlyCost), lines = {
        "comfortable": say(lang, `Yes, ${c} a month looks comfortable.`, `Haan, ${c} har mahine aaram se ho jayega.`),
        "tight but possible": say(lang, `${c} a month is possible, but it'll be tight.`, `${c} har mahine ho sakta hai, par tight rahega.`),
        "risky": say(lang, `${c} a month is risky for you right now.`, `Abhi ${c} har mahine risky hai.`),
        "not affordable": say(lang, `Honestly, ${c} a month isn't affordable right now.`, `Sach bolun toh, abhi ${c} har mahine afford nahi hoga.`),
      };
      const d = f.leftEachMonth < 0 ? say(lang, ` You'd be short by ${inr(-f.leftEachMonth)} every month.`, ` Har mahine ${inr(-f.leftEachMonth)} kam padega.`)
        : say(lang, ` You'd have ${inr(f.leftEachMonth)} left each month (${f.savingsRatePercent}% of income).`, ` Har mahine ${inr(f.leftEachMonth)} bachega (income ka ${f.savingsRatePercent}%).`);
      return lines[f.verdict] + d + " " + basis;
    }
    if (intent === "unclear") return say(lang, `Is ${inr(f.amount)} a monthly payment (like an EMI) or a one-time buy? Try "Can I afford ₹2,000 per month?" or "Should I buy ₹2,500 sneakers?"`,
      `${inr(f.amount)} har mahine dena hai (EMI jaisa) ya ek baar ka kharcha?`);
    return say(lang, chill ? "I'm your money twin, so I'll stick to money 😄 Try one of the suggestions." : "I only answer money questions. Try one of the suggestions.",
      chill ? "Main tumhara money twin hoon, paise ki baat karte hain 😄" : "Main sirf paise ke sawaal ka jawab deta hoon.");
  }

  // ------------------------------------------------------------ bank SMS reader
  const NOT_A_PAYMENT = /\botp\b|one[- ]time password|will be debited|is due|due on|due date|\brequest(?:ed|ing)?\b|collect request|pre-?approved|\boffer\b|failed|declined|reversed/i;
  const SMS_AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i;
  const DEBIT = /\b(debited|spent|sent|paid|withdrawn|purchase|debit)\b/i, CREDIT = /\b(credited|received|deposited|refund(?:ed)?)\b/i;
  const END = String.raw`(?=\s+(?:on|via|ref|upi|avl|avbl|bal|info|txn|\()|[.,;](?:\s|$)|\(|\s*$)`;
  const NAME = String.raw`(?:vpa\s+)?([A-Za-z0-9@._/\-&' ]+?)`;
  const TO = new RegExp(String.raw`\b(?:to|at)\s+` + NAME + END, "gi");
  const FROM = new RegExp(String.raw`\bfrom\s+` + NAME + END, "gi");
  const BY = new RegExp(String.raw`\bby\s+` + NAME + END, "gi");
  const ACCOUNT = /^(?:a\/?c|account|your|bank|card|upi|imps|neft|the)\b/i;
  const SMS_DATE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[- ]?[A-Za-z]{3}[- ]?\d{2,4})\b/;

  function smsDate(raw, today) {
    let y, m, d, mm;
    if ((mm = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [y, m, d] = [+mm[1], +mm[2], +mm[3]];
    else if ((mm = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/))) [d, m, y] = [+mm[1], +mm[2], +mm[3]];
    else if ((mm = raw.match(/^(\d{1,2})[- ]?([A-Za-z]{3})[- ]?(\d{2,4})$/))) [d, m, y] = [+mm[1], SHORT.map(low).indexOf(low(mm[2])) + 1, +mm[3]];
    else return null;
    if (y < 100) y += 2000;
    if (!m || m > 12 || !d || d > daysIn(y, m)) return null;
    const out = iso(y, m, d);
    return out <= today ? out : null;
  }

  function parseSms(text, today) {
    today = today || todayISO();
    if (!text || NOT_A_PAYMENT.test(text)) return null;
    text = text.replace(/\b(Mr|Mrs|Ms|Dr|M\/s)\.\s*/g, "$1 ");
    const am = text.match(SMS_AMOUNT);
    if (!am) return null;
    const amount = parseFloat(am[1].replace(/,/g, ""));
    if (!(amount > 0)) return null;
    const de = text.match(DEBIT), cr = text.match(CREDIT);
    let type;
    if (de && (!cr || de.index < cr.index)) type = "expense"; else if (cr) type = "income"; else return null;
    let payee = null;
    for (const re of type === "expense" ? [TO] : [FROM, BY]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const p = m[1].replace(/\s+/g, " ").replace(/^[ .-]+|[ .-]+$/g, "");
        if (p && !ACCOUNT.test(p) && !/^[xX*]+\d+$/.test(p)) { payee = p.slice(0, 60); break; }
      }
      if (payee) break;
    }
    const dm = text.match(SMS_DATE);
    const date = (dm && smsDate(dm[1], today)) || today;
    return { amount, type, description: payee || (type === "expense" ? "Bank debit" : "Bank credit"), date };
  }

  const Twin = {
    buildState, safeToSpend, safeText, greeting, transactionAlert, guessCategory, monthFacts,
    moneyBreakdown, goalPlan, purchaseCheck, monthlyCostCheck, parseQuestion, replyText,
    parseSms, recurring, monthStatus, inr, todayISO, shortDate, ESSENTIALS, KEYWORDS, guessIncomeCategory,
  };
  root.Twin = Twin;
  if (typeof module !== "undefined" && module.exports) module.exports = Twin;
})(typeof window !== "undefined" ? window : globalThis);
