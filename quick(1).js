/*
 * quick.js - FinTwin without a bank statement.
 * The person answers 4 quick questions in the chat (English or Hinglish):
 *   1. money they have right now   2. normal monthly spending on daily things
 *   3. money still coming in this month   4. rent / EMI / fees still to pay this month
 * From that (plus payments they add later) it works out safe-to-spend and the month-end prediction.
 * All maths here; the AI only words it.
 */
(function (root) {
  "use strict";

  const inr = n => (n < 0 ? "-₹" : "₹") + Math.round(Math.abs(n)).toLocaleString("en-IN");
  const pad = n => String(n).padStart(2, "0");
  const parts = iso => { const [y, m, d] = String(iso).split("-").map(Number); return { y, m, d }; };
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // ---------------------------------------------------------------- language
  const HI_WORDS = /\b(kitna|kitne|kitni|kya|hai|hain|hoon|hu|hun|mera|meri|mere|mujhe|main|mein|me|paisa|paise|kharch|kharcha|bachega|bachenge|bacha|mahina|mahine|lena|lu|loon|sakta|sakti|kar|karo|kaha|kahan|nahi|nhi|haan|aaj|abhi|chahiye|wala|batao|bata|ka|ki|ke|aur|toh|tha|thi|rupaye|rupay|hazar|hazaar|lakh|kab|kaise|kyun|karu|karun|kare|karein|ya|liye|hoga|hogi|raha|rahi|gaya|gayi|diya|diye|batao|samjhao|pe|par|bhi|kuch|zyada|kam|wala|wali)\b/g;
  function isHinglish(text) {
    const t = String(text || "").toLowerCase(), hits = t.match(HI_WORDS) || [];
    return new Set(hits).size >= 2;
  }

  // ---------------------------------------------------------------- reading an amount ("12k", "1.5 lakh", "50 hazar", "₹12,000", "nahi" = 0)
  function parseMoney(text) {
    const t = String(text || "").toLowerCase().replace(/,/g, "").trim();
    if (/^(0|zero|none|nothing|no|nope|nil|nahi|nhi|kuch nahi|kuchh nahi|koi nahi|na)\b/.test(t)) return 0;
    const m = t.match(/(\d+(?:\.\d+)?)\s*(k\b|thousand|hazar|hazaar|hajar|l\b|lakh|lac|lakhs|cr\b|crore)?/);
    if (!m) return null;
    let v = parseFloat(m[1]);
    const u = m[2] || "";
    if (/^(k|thousand|haz|haj)/.test(u)) v *= 1000;
    else if (/^(l|lac|lakh)/.test(u)) v *= 100000;
    else if (/^(cr|crore)/.test(u)) v *= 10000000;
    return Math.round(v);
  }

  // ---------------------------------------------------------------- what the person is asking (English + Hinglish)
  function intent(text) {
    const t = String(text || "").toLowerCase();
    const amount = parseMoney(t.replace(/\b\d+\s*(days?|din|months?|mahine|years?|saal)\b/g, ""));
    if (/what if|agar main|agar mai|future|years? from now|in \d+ years|\d+ saal|retire/.test(t)) return { intent: "future" };
    const im = t.match(/(?:buy|get|purchase|afford)\s+(?:a |an |the |new |some )*([a-z]+)/) || t.match(/\d[\d,.]*\s*(?:k|lakh|hazar|hazaar)?\s*(?:rs|rupees|rupaye|rupay)?\s*(?:ka|ki|ke|wala|wali)\s+([a-z]+)/);
    const item = im && !/^(for|of|ka|ki|ke|it|this|that|something)$/.test(im[1]) ? im[1] : null;
    if (/(should|can|could|shall) i (buy|get|purchase|afford)|afford|\b(le|lu|loon|lun|kharid\w*)\b.*\b(sakta|sakti|lu|loon|chahiye|kya)\b|\bkya\b.*\b(le|lu|loon|kharid\w*)\b|\bbuy\b/.test(t) && amount) return { intent: "buy", amount, item };
    if (/month.?end|end of (the )?month|left (at|by) (the )?end|left at the end|mahin\w* (ke )?end|month (khatam|end)|bachega|bachenge|bachegi|how('s| is) my month|will (be )?left|how much (will|would) (i|be) (have|left)|kitna bach|kitne bach/.test(t)) return { intent: "month" };
    if (/safe to spend|safely spend|spend (today|aaj)|can i spend|should i spend|aaj kitna|kitna kharch|kitne kharch|kharch kar sakt|per day (budget|limit)|daily (budget|limit)|roz kitna/.test(t)) return { intent: "safe" };
    if (/where|kaha|kahan|kidhar|breakdown|category|categories|going/.test(t)) return { intent: "where" };
    if (/save|bacha(na|o|u)|saving|budget|tip|advice|kaise/.test(t)) return { intent: "tips" };
    return { intent: "other", amount };
  }

  // ---------------------------------------------------------------- the 4 questions
  const QUESTIONS = [
    { key: "balance", en: "1 of 4: How much money do you have right now? (bank + cash, roughly is fine, like 25000 or 25k)", hi: "1/4: Abhi aapke paas kitne paise hain? (bank + cash, andaaza bhi chalega, jaise 25000 ya 25k)" },
    { key: "monthly", en: "2 of 4: How much do you spend in a normal month on daily things like food, travel and shopping? Don't count rent or EMI.", hi: "2/4: Normal mahine mein roz ki cheezon pe kitna kharch hota hai, jaise khana, travel, shopping? Rent ya EMI mat jodna." },
    { key: "incoming", en: "3 of 4: Is any more money coming in before this month ends, like salary or pocket money? Type the amount, or 0.", hi: "3/4: Is mahine ke end tak aur paise aane wale hain, jaise salary ya pocket money? Amount likho, ya 0." },
    { key: "keep", en: "4 of 4: Any big payment still to pay this month, like rent, EMI or fees? Type the total, or 0.", hi: "4/4: Is mahine koi bada payment baaki hai, jaise rent, EMI ya fees? Total likho, ya 0." },
  ];

  // ---------------------------------------------------------------- the maths
  // quick: {balance, monthly, incoming, keep, asOf}; tx: payments added after asOf ({date, amount, type})
  function compute(quick, tx, todayISO) {
    if (!quick) return null;
    const a = parts(quick.asOf), n = parts(todayISO);
    if (a.y !== n.y || a.m !== n.m) return { stale: true, month: MONTHS[n.m - 1] };
    const D = daysIn(n.y, n.m), daysLeft = D - n.d + 1;   // today counts
    let spentSince = 0, inSince = 0;
    (tx || []).forEach(r => {
      if (!r || r.date < quick.asOf || r.date > todayISO) return;
      if (r.type === "income") inSince += Number(r.amount) || 0; else spentSince += Number(r.amount) || 0;
    });
    const balance = quick.balance + inSince - spentSince;
    const incoming = Math.max(quick.incoming - inSince, 0);   // money that came in was part of what was expected
    const free = balance + incoming - quick.keep;              // after keeping rent/EMI aside
    const usualPerDay = quick.monthly / D;
    const perDay = daysLeft > 0 ? free / daysLeft : free;
    const monthEnd = free - usualPerDay * daysLeft;            // if they keep spending like a normal month
    return {
      month: MONTHS[n.m - 1], day: n.d, daysInMonth: D, daysLeft,
      balance: Math.round(balance), incomingStill: Math.round(incoming), keptAside: Math.round(quick.keep),
      free: Math.round(free), perDay: Math.max(Math.round(perDay), 0), usualPerDay: Math.round(usualPerDay),
      monthEnd: Math.round(monthEnd), short: free < 0, willRunShort: monthEnd < 0,
      spentSinceAnswers: Math.round(spentSince),
    };
  }

  // A new payment: Fine / Careful / Not good
  function verdict(before, after, payment, lang) {
    const hi = lang === "Hinglish", lines = [];
    let level = "ok";
    if (after.short) {
      level = "bad";
      lines.push([hi ? "Paise kam" : "Over budget", hi ? `Ab is mahine ${inr(-after.free)} kam pad rahe hain (rent/EMI ke paise rakh ke).` : `You're now ${inr(-after.free)} short this month, after keeping rent/EMI aside.`]);
    } else {
      if (payment.amount > before.perDay) {
        level = "warn";
        lines.push([hi ? "Aaj ki limit se zyada" : "More than today's safe amount", hi ? `Aaj ka safe amount ${inr(before.perDay)} tha.` : `Today's safe amount was ${inr(before.perDay)}.`]);
      }
      lines.push([hi ? "Baaki mahina" : "Rest of the month", hi ? `Safe kharch ${inr(before.perDay)}/din se ${inr(after.perDay)}/din ho gaya, ${after.daysLeft} din ke liye.` : `Safe to spend goes from ${inr(before.perDay)} to ${inr(after.perDay)} a day for ${after.daysLeft} days.`]);
      if (after.willRunShort && !before.willRunShort) {
        level = "warn";
        lines.push([hi ? "Month end" : "Month end", hi ? `Aise hi chala toh mahine ke end mein ${inr(-after.monthEnd)} kam padenge.` : `At your normal pace you'd now end the month ${inr(-after.monthEnd)} short.`]);
      }
    }
    if (/@/.test(payment.description || "")) {
      if (level === "ok") level = "warn";
      lines.unshift([hi ? "Naya UPI ID" : "New payee", hi ? `Agar ye payment aapne nahi kiya, turant bank ko call karo aur 1930 ya cybercrime.gov.in pe report karo.` : `If this wasn't you, call your bank right away and report it on 1930 or cybercrime.gov.in.`]);
    }
    return { level, lines };
  }

  function purchase(c, amount) {
    const after = c.free - amount, endAfter = c.monthEnd - amount;
    return {
      price: amount, freeNow: c.free, freeAfter: after, monthEndNow: c.monthEnd, monthEndAfter: endAfter,
      perDayAfter: Math.max(Math.round(after / c.daysLeft), 0), daysLeft: c.daysLeft,
      verdict: after <= 0 ? "no" : endAfter < 0 ? "risky" : "ok",
    };
  }

  // ---------------------------------------------------------------- plain words (used when the AI isn't there)
  function text(kind, c, lang, extra) {
    const hi = lang === "Hinglish";
    if (kind === "safe") {
      if (c.short) return hi ? `Rent/EMI ke ${inr(c.keptAside)} rakhne ke baad aap ${inr(-c.free)} short ho. Abhi sirf zaroori kharcha karo.` : `After keeping ${inr(c.keptAside)} for rent/EMI, you're ${inr(-c.free)} short. Only essentials for now.`;
      return hi ? `Aap aaj ${inr(c.perDay)} tak safely kharch kar sakte ho, aur baaki ${c.daysLeft} din bhi itna hi. Normally aap ${inr(c.usualPerDay)}/din kharch karte ho.`
        : `You can safely spend ${inr(c.perDay)} today, and the same each day for the ${c.daysLeft} days left. Normally you spend about ${inr(c.usualPerDay)} a day.`;
    }
    if (kind === "month") {
      const how = hi ? `(Abhi ${inr(c.balance)} hain${c.incomingStill ? ` + ${inr(c.incomingStill)} aane wale` : ""}${c.keptAside ? ` − ${inr(c.keptAside)} rent/EMI` : ""} − normal kharch ${inr(c.usualPerDay)}/din × ${c.daysLeft} din)`
        : `(You have ${inr(c.balance)}${c.incomingStill ? ` + ${inr(c.incomingStill)} coming in` : ""}${c.keptAside ? ` − ${inr(c.keptAside)} rent/EMI` : ""} − normal spending ${inr(c.usualPerDay)}/day × ${c.daysLeft} days)`;
      if (c.monthEnd >= 0) return (hi ? `Aise hi kharch kiya toh ${c.month} ke end mein lagbhag ${inr(c.monthEnd)} bachenge. ` : `If you keep spending like normal, you'll have about ${inr(c.monthEnd)} left at the end of ${c.month}. `) + how;
      return (hi ? `Dhyan do: aise hi chala toh ${c.month} ke end tak ${inr(-c.monthEnd)} kam pad jayenge. Roz ${inr(c.perDay)} tak hi kharch karo. ` : `Heads up: at your normal pace you'll be ${inr(-c.monthEnd)} short by the end of ${c.month}. Try to keep to ${inr(c.perDay)} a day. `) + how;
    }
    if (kind === "buy") {
      const p = extra;
      if (p.verdict === "no") {
        const gap = p.freeAfter < 0 ? (hi ? `rent/EMI ke liye ${inr(-p.freeAfter)} kam padenge` : `you'd be ${inr(-p.freeAfter)} short for rent/EMI`) : (hi ? `baaki ${p.daysLeft} din ke liye kuch nahi bachega` : `you'd have nothing left for the ${p.daysLeft} days left`);
        return hi ? `Is mahine nahi. ${inr(p.price)} lene ke baad ${gap}. Agle mahine tak ruk jao.` : `Not this month. After ${inr(p.price)}, ${gap}. Better to wait till next month.`;
      }
      if (p.verdict === "risky") return hi ? `Le sakte ho, par risky hai: month end mein ${inr(p.monthEndNow)} ki jagah ${inr(-p.monthEndAfter)} kam padenge. Baaki din roz sirf ${inr(p.perDayAfter)}.` : `You can, but it's risky: instead of ${inr(p.monthEndNow)} left at month end, you'd end ${inr(-p.monthEndAfter)} short. You'd have only ${inr(p.perDayAfter)} a day after.`;
      return hi ? `Haan, le sakte ho 🙂 Month end mein phir bhi lagbhag ${inr(p.monthEndAfter)} bachenge. Baaki din roz ${inr(p.perDayAfter)} tak.` : `Yes, you can 🙂 You'd still have about ${inr(p.monthEndAfter)} left at month end, and ${inr(p.perDayAfter)} a day after.`;
    }
    if (kind === "where") return hi ? "Paise kahan ja rahe hain ye dekhne ke liye apna bank statement upload karo. Main har category dikha dunga." : "To see where your money goes, upload your bank statement and I'll show you every category.";
    if (kind === "tips") {
      if (c.short || c.willRunShort) return hi ? `Is mahine roz ${inr(c.perDay)} tak hi kharch karo, bahar khana aur online shopping thoda kam karo, aur har payment yahan add karo taaki main track kar sakun.` : `This month, keep to ${inr(c.perDay)} a day, cut back on eating out and online shopping, and add each payment here so I can keep track.`;
      return hi ? `Achha chal raha hai! Month end mein jo ${inr(c.monthEnd)} bachenge, unka kuch hissa salary aate hi alag rakh do. Har payment yahan add karo, main bataunga sahi tha ya nahi.` : `You're doing fine! When money comes in, move part of the ${inr(c.monthEnd)} you'd have left into savings first. Add each payment here and I'll tell you if it was fine.`;
    }
    return hi ? `Main aapke paison ke baare mein help karta hoon. Pucho: "aaj kitna kharch kar sakta hoon?", "month end mein kitna bachega?" ya "kya main 5000 ka phone le sakta hoon?"`
      : `I help with your money. Try: "How much can I spend today?", "How much will be left at month end?" or "Can I buy a ₹5,000 phone?"`;
  }

  const Quick = { QUESTIONS, isHinglish, parseMoney, intent, compute, verdict, purchase, text, inr };
  root.Quick = Quick;
  if (typeof module !== "undefined" && module.exports) module.exports = Quick;
})(typeof window !== "undefined" ? window : globalThis);
