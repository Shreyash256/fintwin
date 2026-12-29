/*
 * calc.js - money calculators FinTwin can do right in the chat (English + Hinglish).
 *   solve(text, lang) -> {kind, text, facts} or null
 * SIP, FD / compound interest, savings goal, inflation, "when will my money double", GST, percentages.
 * Returns are examples, never promises; the text says so.
 */
(function (root) {
  "use strict";
  const inr = n => (n < 0 ? "-₹" : "₹") + Math.round(Math.abs(n)).toLocaleString("en-IN");
  const big = n => (Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2).replace(/\.?0+$/, "")} crore` : Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(2).replace(/\.?0+$/, "")} lakh` : inr(n));
  const low = s => String(s || "").toLowerCase().replace(/,/g, "");

  // all amounts in the text (not durations or rates)
  function amounts(t) {
    const out = [], re = /(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(k\b|thousand|hazar|hazaar|lakhs?|lacs?|l\b|cr\b|crores?)?/g;
    let m;
    while ((m = re.exec(t))) {
      const after = t.slice(re.lastIndex, re.lastIndex + 10);
      if (!m[2] && /^\s*(%|percent|pct|months?|mahine|mo\b|years?|yrs?|saal|days?|din|x\b|times)/.test(after)) continue;
      let v = parseFloat(m[1]); const u = m[2] || "";
      if (/^(k|thousand|haz)/.test(u)) v *= 1e3; else if (/^(l|lac|lakh)/.test(u)) v *= 1e5; else if (/^cr/.test(u)) v *= 1e7;
      out.push(v);
    }
    return out;
  }
  const rate = t => { const m = t.match(/(\d+(?:\.\d+)?)\s*(%|percent|pct)/); return m ? parseFloat(m[1]) : null; };
  const months = t => { const m = t.match(/(\d+(?:\.\d+)?)\s*(months?|mahine|mahina|mo\b|years?|yrs?|saal)/); return m ? Math.round(/^(y|saal)/.test(m[2]) ? parseFloat(m[1]) * 12 : parseFloat(m[1])) : null; };
  const yrs = n => (n % 12 === 0 ? `${n / 12} year${n === 12 ? "" : "s"}` : `${n} months`);
  const hiYrs = n => (n % 12 === 0 ? `${n / 12} saal` : `${n} mahine`);
  const NOTE = { en: " (Example only: real returns go up and down and aren't guaranteed.)", hi: " (Sirf example: asli return upar-neeche hota hai, guaranteed nahi.)" };

  function sipFV(p, r, n) { const i = r / 1200; return i === 0 ? p * n : p * ((Math.pow(1 + i, n) - 1) / i) * (1 + i); }
  function compound(p, r, n, perYear) { return p * Math.pow(1 + r / 100 / perYear, perYear * n / 12); }

  function solve(text, lang) {
    const t = low(text), hi = lang === "Hinglish", A = amounts(t), R = rate(t), N = months(t);

    // SIP: "sip of 5000 for 10 years at 12%"
    if (/\bsip\b|monthly invest|har mahine invest|every month invest/.test(t) && A.length && N) {
      const p = A[0], r = R != null ? R : 12, fv = sipFV(p, r, N), put = p * N;
      return { kind: "sip", facts: { monthly: p, ratePct: r, months: N, invested: Math.round(put), value: Math.round(fv), gain: Math.round(fv - put), rateGiven: R != null },
        text: hi ? `₹${p.toLocaleString("en-IN")} har mahine ${hiYrs(N)} tak, ${r}% saalana return pe: aap ${big(put)} lagaoge aur ye lagbhag ${big(fv)} ban sakta hai (${big(fv - put)} kamaai).${R == null ? " Maine 12% maana hai." : ""}${NOTE.hi}`
          : `₹${p.toLocaleString("en-IN")} a month for ${yrs(N)} at ${r}% a year: you'd put in ${big(put)} and it could grow to about ${big(fv)} (${big(fv - put)} of growth).${R == null ? " I assumed 12% a year." : ""}${NOTE.en}` };
    }
    // FD / compound interest: "fd of 1 lakh at 7% for 3 years", "compound interest on 50000 at 8% for 5 years"
    if (/\bfd\b|fixed deposit|compound|interest on|byaj|maturity/.test(t) && A.length && N && R != null) {
      const p = A[0], fd = /\bfd\b|fixed deposit|maturity/.test(t), m = fd ? 4 : 1, v = compound(p, R, N, m);
      return { kind: "compound", facts: { principal: p, ratePct: R, months: N, compounding: fd ? "quarterly" : "yearly", value: Math.round(v), interest: Math.round(v - p) },
        text: hi ? `${big(p)} pe ${R}% saalana, ${hiYrs(N)} ke liye (${fd ? "har 3 mahine" : "saalana"} compounding): maturity pe lagbhag ${big(v)}, yaani ${big(v - p)} byaj. Tax se pehle ka hisaab hai.`
          : `${big(p)} at ${R}% a year for ${yrs(N)} (${fd ? "quarterly" : "yearly"} compounding): about ${big(v)} at maturity, so ${big(v - p)} in interest, before tax.` };
    }
    // savings goal: "how to save 1 lakh in 6 months", "6 mahine mein 50000 kaise bachau"
    if (/save|bacha|jama|collect|goal|target|chahiye/.test(t) && !/\bsip\b|\bemi\b/.test(t) && A.length && N) {
      const goal = A[0], per = goal / N, perDay = goal / (N * 30.4);
      return { kind: "goal", facts: { goal, months: N, perMonth: Math.round(per), perDay: Math.round(perDay) },
        text: hi ? `${hiYrs(N)} mein ${big(goal)} ke liye har mahine lagbhag ${inr(per)} bachao (roz lagbhag ${inr(perDay)}). Tip: salary/pocket money aate hi ye amount alag account mein daal do. FinTwin ka 'safe to spend' baaki ka dhyan rakhega.`
          : `To reach ${big(goal)} in ${yrs(N)}, save about ${inr(per)} a month (about ${inr(perDay)} a day). Tip: move it out the day your money comes in, and let FinTwin's 'safe to spend' handle the rest.` };
    }
    // inflation: "what will 1 lakh be worth in 10 years", "50000 ka cost 5 saal baad"
    if (/inflation|mehngai|worth in|value after|cost after|cost in|baad (kitna|kitne)|future (cost|value)/.test(t) && A.length && N) {
      const c = A[0], r = R != null ? R : 6, y = N / 12, future = c * Math.pow(1 + r / 100, y), today = c / Math.pow(1 + r / 100, y);
      return { kind: "inflation", facts: { amount: c, years: y, inflationPct: r, costLater: Math.round(future), worthToday: Math.round(today) },
        text: hi ? `${r}% mehngai pe, aaj ki ${big(c)} wali cheez ${hiYrs(N)} baad lagbhag ${big(future)} ki hogi. Ulta, tab ke ${big(c)} ki value aaj ke hisaab se sirf ${big(today)} hogi.${R == null ? " (6% mehngai maani hai.)" : ""}`
          : `At ${r}% inflation, something costing ${big(c)} today would cost about ${big(future)} in ${yrs(N)}. Put the other way, ${big(c)} then is worth only about ${big(today)} in today's money.${R == null ? " (I assumed 6% inflation.)" : ""}` };
    }
    // rule of 72: "when will my money double at 8%"
    if (/double|doguna|dugna|2x/.test(t) && R) {
      const y = 72 / R;
      return { kind: "double", facts: { ratePct: R, years: +y.toFixed(1) },
        text: hi ? `Rule of 72: ${R}% saalana pe paisa lagbhag ${y.toFixed(1)} saal mein doguna hota hai (72 ÷ ${R}).${NOTE.hi}` : `Rule of 72: at ${R}% a year, money roughly doubles in ${y.toFixed(1)} years (72 ÷ ${R}).${NOTE.en}` };
    }
    // GST: "18% gst on 1000", "1180 including 18% gst"
    if (/\bgst\b/.test(t) && A.length && R != null) {
      const a = A[0];
      if (/incl|including|ke saath|with gst|inclusive/.test(t)) {
        const base = a / (1 + R / 100);
        return { kind: "gst", facts: { total: a, ratePct: R, base: +base.toFixed(2), gst: +(a - base).toFixed(2) },
          text: hi ? `${inr(a)} mein ${R}% GST shaamil hai: asli daam ${inr(base)} aur GST ${inr(a - base)}.` : `${inr(a)} including ${R}% GST: price before GST ${inr(base)}, GST ${inr(a - base)}.` };
      }
      const g = a * R / 100;
      return { kind: "gst", facts: { base: a, ratePct: R, gst: +g.toFixed(2), total: +(a + g).toFixed(2) },
        text: hi ? `${inr(a)} pe ${R}% GST = ${inr(g)}, total ${inr(a + g)}.` : `${R}% GST on ${inr(a)} = ${inr(g)}, so ${inr(a + g)} in total.` };
    }
    // percentage: "20% of 50000", "50000 ka 20%"
    const pm = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of|ka|ki|ke)\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(k|lakh)?/) || t.match(/(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(k|lakh)?\s*(?:ka|ki|ke)\s*(\d+(?:\.\d+)?)\s*%/);
    if (pm) {
      let pct, amt;
      if (/%\s*(?:of|ka|ki|ke)/.test(pm[0])) { pct = +pm[1]; amt = +pm[2] * (pm[3] === "k" ? 1e3 : pm[3] === "lakh" ? 1e5 : 1); }
      else { amt = +pm[1] * (pm[2] === "k" ? 1e3 : pm[2] === "lakh" ? 1e5 : 1); pct = +pm[3]; }
      const v = amt * pct / 100;
      return { kind: "percent", facts: { pct, amount: amt, value: v }, text: hi ? `${inr(amt)} ka ${pct}% = ${inr(v)}.` : `${pct}% of ${inr(amt)} = ${inr(v)}.` };
    }
    return null;
  }

  // a calculator question with a number missing: say what to add
  function hint(text, lang) {
    const t = low(text), hi = lang === "Hinglish";
    if (/\bsip\b.*(calc|kitna|how much|return|banega|value)|sip calculator/.test(t)) return hi ? "SIP ke liye amount aur time batao, jaise \"SIP of 5000 for 10 years at 12%\"." : "Tell me the amount and time, like \"SIP of 5000 for 10 years at 12%\".";
    if (/(fd|fixed deposit|compound).*(calc|kitna|how much|maturity|banega)/.test(t)) return hi ? "Amount, rate aur time batao, jaise \"FD of 1 lakh at 7% for 3 years\"." : "Tell me the amount, rate and time, like \"FD of 1 lakh at 7% for 3 years\".";
    if (/(how (to|can i|do i) save|kaise bacha|kaise jama).*\d/.test(t)) return hi ? "Kitne time mein? Jaise \"6 mahine mein 50000 kaise bachau\"." : "In how long? Like \"How to save 50000 in 6 months\".";
    return null;
  }

  const Calc = { solve, hint, sipFV, compound };
  root.Calc = Calc;
  if (typeof module !== "undefined" && module.exports) module.exports = Calc;
})(typeof window !== "undefined" ? window : globalThis);
