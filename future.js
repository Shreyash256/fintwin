/*
 * future.js - FinTwin's long-range twin: "Future You" and "Two Lives".
 * Plays a person's money forward month by month for up to 15 years from their own habits.
 * All numbers come from here. The AI only puts them into words.
 *
 *   project(base, opts)        -> savings at the end of each year in 3 cases (careful / likely / good)
 *   twoLives(base, decision)   -> the same future with and without one decision
 *   parseWhatIf(question)      -> a decision from a chat question ("what if I buy a 90k bike on EMI")
 *   futureFacts / twoLivesFacts / futureText / twoLivesText -> facts for the AI and plain-word fallbacks
 */
(function (root) {
  "use strict";

  const YEARS = 15;
  const EMI_RATE = 0.12;     // assumed yearly interest for an EMI when the person doesn't say
  const DEFAULT_EMI_MONTHS = 12;

  // Likely-case guesses per kind of person. Careful and good cases are worked out from these.
  const DEFAULTS = {
    student: { incomeGrowth: 8, priceGrowth: 6, savingsReturn: 7 },
    salaried: { incomeGrowth: 8, priceGrowth: 6, savingsReturn: 7 },
    self_employed: { incomeGrowth: 8, priceGrowth: 6, savingsReturn: 7 },
    retired: { incomeGrowth: 3, priceGrowth: 6, savingsReturn: 7 },
  };
  const defaults = profile => Object.assign({}, DEFAULTS[profile] || DEFAULTS.salaried);

  // Careful: income grows 3 points slower, prices 1 point faster, savings earn 2 points less. Good: the other way.
  function cases(likely) {
    const g = Number(likely.incomeGrowth), p = Number(likely.priceGrowth), r = Number(likely.savingsReturn);
    const pct = v => Math.max(v, 0) / 100;
    return {
      careful: { incomeGrowth: pct(g - 3), priceGrowth: pct(p + 1), savingsReturn: pct(r - 2) },
      likely: { incomeGrowth: pct(g), priceGrowth: pct(p), savingsReturn: pct(r) },
      good: { incomeGrowth: pct(g + 2), priceGrowth: pct(p - 1), savingsReturn: pct(r + 2) },
    };
  }

  function emiPayment(price, months, rate) {
    const i = (rate == null ? EMI_RATE : rate) / 12;
    if (!(months > 0)) return price;
    if (i === 0) return price / months;
    return price * i * Math.pow(1 + i, months) / (Math.pow(1 + i, months) - 1);
  }

  // One life, played month by month. Income and spending grow once a year.
  // A decision: {kind:"once", amount} | {kind:"emi", amount (price), months, monthly?} | {kind:"monthly", amount (+ more, - less)}
  function run(income, spend, c, decision, years) {
    let bal = 0;
    const out = [];
    const emi = decision && decision.kind === "emi" ? (decision.monthly || emiPayment(decision.amount, decision.months)) : 0;
    for (let m = 0; m < years * 12; m++) {
      const y = Math.floor(m / 12);
      let net = income * Math.pow(1 + c.incomeGrowth, y) - spend * Math.pow(1 + c.priceGrowth, y);
      if (decision) {
        if (decision.kind === "once" && m === 0) net -= decision.amount;
        if (decision.kind === "emi" && m < decision.months) net -= emi;
        if (decision.kind === "monthly") net -= decision.amount * Math.pow(1 + c.priceGrowth, y);
      }
      // Savings earn a return; a shortfall earns nothing (in real life it would cost interest).
      bal = (bal > 0 ? bal * (1 + c.savingsReturn / 12) : bal) + net;
      if ((m + 1) % 12 === 0) out.push(bal);
    }
    return out;
  }

  // base: {income, spend} per month (from the twin), likely: guesses in %, decision optional
  function project(base, likely, decision, years) {
    years = years || YEARS;
    const cs = cases(likely || DEFAULTS.salaried), res = {};
    for (const k of ["careful", "likely", "good"]) res[k] = run(base.income, base.spend, cs[k], decision, years);
    const rows = res.likely.map((_, i) => ({ year: i + 1, careful: res.careful[i], likely: res.likely[i], good: res.good[i] }));
    const peak = arr => { let best = 0; arr.forEach((v, i) => { if (v > arr[best]) best = i; }); return best + 1; };
    const firstShort = arr => { const i = arr.findIndex(v => v < 0); return i < 0 ? null : i + 1; };
    return {
      rows, cases: cs, years,
      carefulPeakYear: peak(res.careful) < years ? peak(res.careful) : null,   // savings start shrinking after this year
      shortYear: { careful: firstShort(res.careful), likely: firstShort(res.likely), good: firstShort(res.good) },
    };
  }

  function twoLives(base, likely, decision, years) {
    const without = project(base, likely, null, years), withD = project(base, likely, decision, years);
    const emi = decision.kind === "emi" ? (decision.monthly || emiPayment(decision.amount, decision.months)) : 0;
    return {
      decision, without, with: withD,
      emiMonthly: emi, emiTotal: emi * (decision.months || 0),
      interestPaid: decision.kind === "emi" && !decision.monthly ? emi * decision.months - decision.amount : 0,
    };
  }

  // ---------------------------------------------------------------- reading "what if" questions
  const low = s => String(s || "").toLowerCase();
  const MONTHLY = /(per month|a month|\/month|\/mo\b|monthly|every month|each month|mahina|mahine)/;
  function amounts(t) {
    const out = [], re = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l\b|cr|crores?)?/g;
    let m;
    while ((m = re.exec(t))) {
      let v = parseFloat(m[1].replace(/,/g, ""));
      const u = low(m[2]), after = t.slice(re.lastIndex, re.lastIndex + 8);
      if (isNaN(v)) continue;
      if (/^\s*(months?|mo\b|years?|yrs?|%|percent|saal|mahin)/.test(after)) continue;   // durations, rates
      if (u === "k" || u === "thousand") v *= 1000;
      else if (u.startsWith("l")) v *= 100000;
      else if (u.startsWith("cr")) v *= 10000000;
      out.push(v);
    }
    return out;
  }
  function duration(t) {
    const m = t.match(/(\d+)\s*(months?|mo\b|mahine|years?|yrs?|saal)/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return /^(y|saal)/.test(m[2]) ? n * 12 : n;
  }
  const SKIP = new Set(["a", "an", "the", "new", "on", "emi", "for", "of", "per", "rupees", "rs", "worth", "k", "lakh", "my", "more", "less", "extra"]);
  function item(t) {
    const m = t.match(/(?:buy|get|take|purchase|kharid\w*|lena|lun|loon)\s+(?:a |an |the |new |my )*(?:₹?\s*[\d,.]+\s*(?:k|lakhs?|l)?\s+)?(?:rupees?\s+|rs\.?\s+)?([a-z]+)/)
      || t.match(/\d[\d,]*\s*(?:k|lakhs?)?\s+(?:rupees?\s+|rs\.?\s+)?([a-z]+)/);
    return m && !SKIP.has(m[1]) ? m[1] : null;
  }

  function isFuture(q) {
    const t = low(q);
    return /what if|what happens if|agar main|agar mai|future|years? from now|in \d+ years|after \d+ years|\d+ saal|next \d+ years|two lives|2 lives|retire/.test(t);
  }

  // -> {kind, amount, months?, monthly?, item, label} or null when there's no amount
  function parseWhatIf(q) {
    const t = low(q), nums = amounts(t);
    if (!nums.length) return null;
    const monthly = MONTHLY.test(t), months = duration(t), thing = item(t);
    if (/\bemi\b|\bloan\b|installment|instalment|kist/.test(t)) {
      if (monthly) {   // "an EMI of 4,000 a month for 24 months"
        const m = months || DEFAULT_EMI_MONTHS, pay = Math.min(...nums);
        return { kind: "emi", monthly: pay, months: m, amount: pay * m, item: thing, label: `${thing ? thing + " on " : ""}EMI of ₹${pay.toLocaleString("en-IN")} a month for ${m} months` };
      }
      const price = Math.max(...nums), m = months || DEFAULT_EMI_MONTHS;
      return { kind: "emi", amount: price, months: m, item: thing, label: `${thing ? "a ₹" + price.toLocaleString("en-IN") + " " + thing : "₹" + price.toLocaleString("en-IN")} on EMI for ${m} months` };
    }
    if (monthly) {
      const v = Math.max(...nums);
      const less = /\bless\b|\bcut\b|\bsave\b|\bstop\b|\bquit\b|reduce|kam\b|bacha/.test(t);
      return { kind: "monthly", amount: less ? -v : v, item: thing, label: less ? `₹${v.toLocaleString("en-IN")} a month less spending` : `₹${v.toLocaleString("en-IN")} a month more spending` };
    }
    const v = Math.max(...nums);
    return { kind: "once", amount: v, item: thing, label: thing ? `a ₹${v.toLocaleString("en-IN")} ${thing}, paid at once` : `₹${v.toLocaleString("en-IN")} spent at once` };
  }

  // ---------------------------------------------------------------- facts + words
  function lakh(v) {
    const n = Math.abs(v), sign = v < 0 ? "-" : "";
    if (n >= 1e7) return `${sign}₹${(n / 1e7).toFixed(n >= 1e9 ? 0 : 2).replace(/\.?0+$/, "")} crore`;
    if (n >= 1e5) return `${sign}₹${(n / 1e5).toFixed(1).replace(/\.0$/, "")} lakh`;
    return `${sign}₹${Math.round(n).toLocaleString("en-IN")}`;
  }
  const at = (p, y, k) => p.rows[Math.min(y, p.years) - 1][k];
  const MILESTONES = [1, 5, 10, 15];
  const pctTxt = c => `income +${Math.round(c.incomeGrowth * 100)}%/yr, prices +${Math.round(c.priceGrowth * 100)}%/yr, savings earn ${Math.round(c.savingsReturn * 100)}%/yr`;

  function basics(base, startYear, monthsOfData) {
    return {
      fromYourHabits: `₹${Math.round(base.income).toLocaleString("en-IN")} a month in, ₹${Math.round(base.spend).toLocaleString("en-IN")} out, so ₹${Math.round(base.income - base.spend).toLocaleString("en-IN")} saved a month`,
      basedOn: monthsOfData > 0 ? `${monthsOfData} month${monthsOfData === 1 ? "" : "s"} of your transactions` : "this month so far (upload 3-6 months for a better picture)",
      thisYear: startYear,
      note: "Savings from today only (money you already have isn't counted). Ranges, not promises. Not investment advice.",
    };
  }

  function futureFacts(base, likely, startYear, monthsOfData) {
    const p = project(base, likely);
    const f = basics(base, startYear, monthsOfData);
    f.futureYear = startYear + p.years;
    f.savings = {};
    MILESTONES.forEach(y => { f.savings[`in ${y} year${y > 1 ? "s" : ""}`] = { careful: lakh(at(p, y, "careful")), likely: lakh(at(p, y, "likely")), good: lakh(at(p, y, "good")) }; });
    f.guesses = { careful: pctTxt(p.cases.careful), likely: pctTxt(p.cases.likely), good: pctTxt(p.cases.good) };
    if (p.carefulPeakYear) f.warning = `In the careful case prices grow faster than income, so savings stop growing after year ${p.carefulPeakYear} and start shrinking.`;
    if (p.shortYear.likely) f.warning = `Even in the likely case you start running short in year ${p.shortYear.likely}: you spend more than you earn.`;
    if (base.income - base.spend <= 0) f.warning = "Right now you spend as much as you earn or more, so there's nothing building up for the future yet.";
    return { facts: f, projection: p };
  }

  function twoLivesFacts(base, likely, decision, startYear, monthsOfData) {
    const tl = twoLives(base, likely, decision);
    const f = basics(base, startYear, monthsOfData);
    f.decision = decision.label;
    if (decision.kind === "emi") {
      f.emi = `₹${Math.round(tl.emiMonthly).toLocaleString("en-IN")} a month for ${decision.months} months` + (tl.interestPaid > 0 ? ` (assumed ${Math.round(EMI_RATE * 100)}% a year interest, so about ${lakh(tl.interestPaid)} extra in interest)` : "");
    }
    f.likelyCase = {};
    MILESTONES.forEach(y => {
      const a = at(tl.without, y, "likely"), b = at(tl.with, y, "likely");
      f.likelyCase[`in ${y} year${y > 1 ? "s" : ""}`] = { lifeA_without: lakh(a), lifeB_with: lakh(b), difference: lakh(a - b) };
    });
    const gap15 = at(tl.without, 15, "likely") - at(tl.with, 15, "likely");
    f.costIn15Years = lakh(gap15);
    f.range15 = `With it, year 15 lands between ${lakh(at(tl.with, 15, "careful"))} (careful) and ${lakh(at(tl.with, 15, "good"))} (good).`;
    if (tl.with.shortYear.likely && !tl.without.shortYear.likely) f.warning = `With this you'd run short in year ${tl.with.shortYear.likely} in the likely case.`;
    if (gap15 < 0) { f.good = true; f.gainIn15Years = lakh(-gap15); delete f.costIn15Years; }
    return { facts: f, lives: tl };
  }

  const pick = (lang, en, hi) => (lang === "Hinglish" ? hi : en);

  function futureText(f, lang) {
    const s15 = f.savings["in 15 years"], s5 = f.savings["in 5 years"];
    let t = pick(lang,
      `Hey, it's you from ${f.futureYear} 👋 If we keep living like now (${f.fromYourHabits}), in 5 years we'd have about ${s5.likely}, and in 15 years about ${s15.likely}. It could be anywhere from ${s15.careful} to ${s15.good}, depending on how our income and prices grow.`,
      `Hey, main ${f.futureYear} wala tum hoon 👋 Agar aise hi chalte rahe (${f.fromYourHabits}), toh 5 saal mein lagbhag ${s5.likely} aur 15 saal mein lagbhag ${s15.likely} honge. Income aur mehngai ke hisaab se ye ${s15.careful} se ${s15.good} tak kuch bhi ho sakta hai.`);
    if (f.warning) t += " " + pick(lang, `Heads up: ${f.warning}`, `Dhyan do: ${f.warning}`);
    return t + pick(lang, " Want to test a decision? Ask me \"what if I buy a ₹90,000 bike on EMI?\"", " Koi decision test karna hai? Pucho \"what if I buy a ₹90,000 bike on EMI?\"");
  }

  function twoLivesText(f, lang) {
    const y5 = f.likelyCase["in 5 years"], y15 = f.likelyCase["in 15 years"];
    let t;
    if (f.good) {
      t = pick(lang,
        `Love this one 😄 With ${f.decision}, we'd have ${y15.lifeB_with} in 15 years instead of ${y15.lifeA_without}. That's ${f.gainIn15Years} more, just from a small habit.`,
        `Ye badhiya hai 😄 ${f.decision} se 15 saal mein ${y15.lifeA_without} ki jagah ${y15.lifeB_with} honge. Chhoti si aadat se ${f.gainIn15Years} zyada.`);
    } else {
      t = pick(lang,
        `Here are our two lives. Without ${f.decision}: ${y5.lifeA_without} in 5 years and ${y15.lifeA_without} in 15. With it: ${y5.lifeB_with} and ${y15.lifeB_with}. So in 15 years it really costs us about ${f.costIn15Years}.`,
        `Ye rahi hamari do zindagiyaan. ${f.decision} ke bina: 5 saal mein ${y5.lifeA_without}, 15 saal mein ${y15.lifeA_without}. Iske saath: ${y5.lifeB_with} aur ${y15.lifeB_with}. Matlab 15 saal mein iski asli keemat lagbhag ${f.costIn15Years} hai.`);
      if (f.emi) t += " " + pick(lang, `The EMI would be ${f.emi}.`, `EMI hogi ${f.emi}.`);
    }
    if (f.warning) t += " " + pick(lang, `Heads up: ${f.warning}`, `Dhyan do: ${f.warning}`);
    return t + pick(lang, " Your call 🙂", " Tumhari marzi 🙂");
  }
  const Future = { YEARS, EMI_RATE, DEFAULTS, defaults, cases, emiPayment, project, twoLives, parseWhatIf, isFuture, futureFacts, twoLivesFacts, futureText, twoLivesText, lakh };
  root.Future = Future;
  if (typeof module !== "undefined" && module.exports) module.exports = Future;
})(typeof window !== "undefined" ? window : globalThis);
