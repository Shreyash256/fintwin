/*
 * planner.js - "I have ₹2,000 till 1st Jan, how should I spend it?"
 * FinTwin asks what expenses are coming, then makes a day-by-day plan: keep money for one-time costs,
 * a daily amount for everyday things, a buffer, and if it doesn't fit, which non-essentials to cut.
 *   detect(text, todayISO)        -> {amount, start, end, days} or null
 *   parseExpenses(text)           -> [{name, amount, daily, day}]   ("food 150 a day, recharge 199, party 500 on 31st")
 *   plan(p, expenses)             -> numbers;  text(p, expenses, result, lang) -> words
 */
(function (root) {
  "use strict";
  const inr = n => (n < 0 ? "-₹" : "₹") + Math.round(Math.abs(n)).toLocaleString("en-IN");
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pad = n => String(n).padStart(2, "0");
  const toD = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addDays = (s, n) => iso(new Date(toD(s).getTime() + n * 86400000));
  const between = (a, b) => Math.round((toD(b) - toD(a)) / 86400000);
  const nice = s => { const d = toD(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()][0].toUpperCase() + MON[d.getUTCMonth()].slice(1)}`; };

  function money(t) {
    const re = /(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(k\b|thousand|hazar|hazaar|lakhs?|l\b)?/g;
    let m;
    while ((m = re.exec(t))) {
      const after = t.slice(re.lastIndex, re.lastIndex + 12);
      if (!m[2] && /^\s*(st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|days?|din|tarikh|date|%)/.test(after)) continue;
      if (!m[2] && /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*$/.test(t.slice(Math.max(0, m.index - 10), m.index))) continue;
      let v = parseFloat(m[1]); const u = m[2] || "";
      if (/^(k|thousand|haz)/.test(u)) v *= 1e3; else if (/^l/.test(u)) v *= 1e5;
      return Math.round(v);
    }
    return null;
  }
  // a date in the text: "1st jan", "jan 1", "1 jan tak", "31st", "month end", "new year"
  function dateIn(t, today, allowPast) {
    const y = +today.slice(0, 4), mo = +today.slice(5, 7);
    let m = t.match(/(\d{1,2})\s*(st|nd|rd|th)?\s*(?:of\s*)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/) || null, d, mm;
    if (m) { d = +m[1]; mm = MON.indexOf(m[3]) + 1; }
    else if ((m = t.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(\d{1,2})(st|nd|rd|th)?\b/))) { d = +m[2]; mm = MON.indexOf(m[1]) + 1; }
    else if (/new year|naya saal/.test(t)) { d = 1; mm = 1; }
    else if (/month end|end of (the )?month|mahin\w* (ke )?(end|aakhir)|month khatam/.test(t)) { const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${y}-${pad(mo)}-${pad(last)}`; }
    else if ((m = t.match(/(?:till|until|upto|up to|by|tak|on)\s*(?:the\s*)?(\d{1,2})(st|nd|rd|th)\b/) || t.match(/\b(\d{1,2})(st|nd|rd|th)?\s*(?:tak|tarikh)/))) { d = +m[1]; mm = 0; }
    else return null;
    if (!(d >= 1 && d <= 31)) return null;
    if (!mm) { mm = d >= +today.slice(8, 10) ? mo : mo + 1; }   // "till 5th": this month if still ahead, else next month
    let yy = y; if (!allowPast && (mm < mo || (mm === mo && d < +today.slice(8, 10)))) yy = y + 1;
    if (allowPast && mm - mo > 6) yy = y - 1;
    if (mm > 12) { mm -= 12; yy = y + 1; }
    return `${yy}-${pad(mm)}-${pad(Math.min(d, new Date(Date.UTC(yy, mm, 0)).getUTCDate()))}`;
  }

  function detect(text, today) {
    const t = String(text || "").toLowerCase().replace(/,/g, "");
    if (!/(how|kaise|plan|manage|spend|use|chala|kharch|budget|survive|nikal|guzara|enough|kaafi)/.test(t)) return null;
    const amount = money(t.replace(/today is[^,.]*?(?=\s(and|i|,|\.)|$)/, " "));
    if (!amount) return null;
    let start = today;
    const ti = t.match(/today is ([^,.]+?)(?=\s+(?:and|i|so)\b|[,.]|$)/);
    if (ti) { const s = dateIn(ti[1], today, true); if (s) start = s; }
    let end = null, days = null;
    const dm = t.match(/(?:for|next)\s+(\d{1,2})\s*(days?|din)|(\d{1,2})\s*(days?|din)\s*(?:tak|ke liye|for)?/);
    if (dm) { days = +(dm[1] || dm[3]); end = addDays(start, days - 1); }
    else {
      const rest = ti ? t.replace(ti[0], " ") : t;
      const tm = rest.match(/(?:till|until|upto|up to|by|tak|before|se pehle|to)\s+[^,.?]*|[^,.?]*\s+tak\b/);
      end = dateIn(tm ? tm[0] : rest, start);
      if (end) days = between(start, end) + 1;
    }
    if (!end || !(days >= 1 && days <= 62)) return null;
    return { amount, start, end, days };
  }

  const ESSENTIAL = /food|khana|meal|grocer|sabzi|vegetable|milk|doodh|ration|travel|auto|bus|metro|train|cab|petrol|fuel|recharge|mobile|phone bill|rent|electric|bijli|water|gas|medicine|dawa|doctor|fees|emi|bill|tiffin|mess|canteen/;
  const INCOMING = /\bowes?\b|owe me|will (give|pay|return|send)|pay(s|ing)? me back|returning|give me back|paise? (wapas|lene)|lena hai|lene hai|\bdega\b|\bdegi\b|denge|wapas|aayega|aayegi|aayenge|milega|milenge|\bmilne\b|getting|will get|i get|coming in|refund|salary|pocket money|income/;
  function parseExpenses(text, today) {
    const t = String(text || "").toLowerCase().replace(/₹/g, "");
    if (/^(none|nothing|no|nahi|kuch nahi|pata nahi|don'?t know|nhi)\b/.test(t.trim())) return [];
    return t.split(/,|\n|;|\band\b|\baur\b|\bplus\b|\+/).map(s => s.trim()).filter(Boolean).map(s => {
      const m = s.match(/(\d+(?:\.\d+)?)\s*(k\b)?/);
      if (!m) return null;
      const amount = Math.round(parseFloat(m[1]) * (m[2] ? 1000 : 1));
      const daily = /(a|per|each|every|\/)\s*day|daily|roz|rozana|har din|per din|din ka|\/day/.test(s);
      let day = null; const dm = s.match(/\bon\s+(?:the\s+)?(\d{1,2})(st|nd|rd|th)?|(\d{1,2})(st|nd|rd|th)\s*(ko|ka)?\b/);
      if (dm) day = +(dm[1] || dm[3]);
      if (!day && /new ?year|nye|naya saal/.test(s)) day = 31;
      if (!day && /christmas|xmas/.test(s)) day = 25;
      let name = s.replace(/\b(on\s+(the\s+)?)?\d{1,2}\s*(st|nd|rd|th)\b(\s*(ko|ka))?/g, " ").replace(/(\d+(?:\.\d+)?)\s*(k\b)?/g, " ").replace(/\b(rs|rupees?|rupaye|a day|per day|each day|every day|daily|roz|rozana|har din|per din|din ka|on|the|for|ke liye|ka|ki|ke|\d+(st|nd|rd|th)|ko)\b/g, " ").replace(/\s+/g, " ").trim();
      const incoming = INCOMING.test(s);
      if (incoming) name = name.replace(/\b(so|to|and)\b.*$/, " ").replace(/\b(my|owes?|owe|me|will|give|giving|gives|pay|pays|paying|back|return|returning|send|is|has|to|dega|degi|denge|wapas|lena|lene|hai|aayega|aayegi|aayenge|milega|milenge|milne|from|se|mujhe|mere|getting|get|i|coming|in)\b/g, " ").replace(/\s+/g, " ").trim();
      else name = name.replace(/\b(cost|costs|is|in|of|so|it|will|be|hai|ka|the|i|have|has|a|an|there|to|spend|spending|need|pay|my|rs|rupees?|also|want|going|maine|mujhe|mera|meri|karna|karne|dena|dene|wahan|waha)\b/g, " ").replace(/\s+/g, " ").trim();
      if (!name) name = incoming ? "Money coming in" : "Other";
      name = name.replace(/\b\w/g, c => c.toUpperCase()).slice(0, 30);
      return incoming ? { name, amount, daily: false, day, incoming: true } : { name, amount, daily, day, essential: ESSENTIAL.test(s) };
    }).filter(Boolean);
  }

  function plan(p, ex) {
    ex = ex.filter(e => !e.incoming);
    const dailyItems = ex.filter(e => e.daily), once = ex.filter(e => !e.daily);
    const perDay = dailyItems.reduce((a, e) => a + e.amount, 0), onceTotal = once.reduce((a, e) => a + e.amount, 0);
    const need = perDay * p.days + onceTotal, left = p.amount - need;
    const r = { days: p.days, perDay, onceTotal, need, left, short: left < 0, cuts: [], buffer: 0, extraPerDay: 0 };
    if (left >= 0) {
      r.buffer = Math.round(Math.min(left, Math.max(p.amount * 0.1, 0)));   // keep ~10% for surprises
      r.extraPerDay = Math.floor((left - r.buffer) / p.days);
    } else {
      // cut non-essentials first, biggest first, never below zero
      let gap = -left;
      const flex = ex.filter(e => !e.essential).map(e => ({ e, total: e.daily ? e.amount * p.days : e.amount })).sort((a, b) => b.total - a.total);
      flex.forEach(({ e, total }) => {
        if (gap <= 0) return;
        const cut = Math.min(total, Math.ceil(gap / 10) * 10);
        gap -= cut;
        r.cuts.push({ name: e.name, from: total, to: total - cut, cut, daily: e.daily });
      });
      r.stillShort = Math.max(0, Math.round(gap));
    }
    // a simple day-by-day list
    r.schedule = [];
    for (let i = 0; i < p.days; i++) {
      const d = addDays(p.start, i), dn = +d.slice(8, 10);
      const todayOnce = once.filter(e => e.day === dn);
      const cutFactor = n => { const c = r.cuts.find(x => x.name === n.name); return c ? c.to / c.from : 1; };
      const dayAmt = dailyItems.reduce((a, e) => a + e.amount * cutFactor(e), 0) + todayOnce.reduce((a, e) => a + e.amount * cutFactor(e), 0) + (r.short ? 0 : r.extraPerDay);
      r.schedule.push({ date: d, label: nice(d), amount: Math.round(dayAmt), once: todayOnce.map(e => e.name) });
    }
    r.anytime = once.filter(e => !e.day || !r.schedule.some(s => +s.date.slice(8, 10) === e.day)).map(e => ({ name: e.name, amount: e.amount }));
    return r;
  }

  // With money coming in: plan using it, say which expense it covers, and a backup plan if it doesn't come
  function planAll(p, ex) {
    const inc = ex.filter(e => e.incoming), out = ex.filter(e => !e.incoming);
    const incoming = inc.reduce((a, e) => a + e.amount, 0);
    const main = plan(Object.assign({}, p, { amount: p.amount + incoming }), out);
    main.incoming = incoming; main.inc = inc;
    if (incoming) {
      const once = out.filter(e => !e.daily).sort((a, b) => b.amount - a.amount);
      main.covers = once.find(e => e.amount <= incoming) || once[0] || null;
      main.backup = plan(p, out);
    }
    return main;
  }

  function askText(p, lang) {
    const span = p.days === 1 ? nice(p.start) : `${nice(p.start)} – ${nice(p.end)}`;
    return lang === "Hinglish"
      ? `Theek hai! ${inr(p.amount)}, ${p.days} din ke liye (${span}). Is beech kya kya kharche hain? Ek line mein likho, jaise:\n"khana 150 roz, auto 50 roz, party 1600 31st ko"\n\nKoi paise wapas dega ya kuch aane wala hai? Woh bhi likho, jaise "dost 1700 dega".\n\nPata nahi toh "nahi" likho, main simple plan bana dunga.`
      : `Sure! ${inr(p.amount)} for ${p.days} day${p.days === 1 ? "" : "s"} (${span}). What expenses do you have in these days? List them in one line, like:\n"food 150 a day, auto 50 a day, party 1600 on 31st"\n\nIs anyone paying you back, or any money coming in? Add that too, like "friend owes me 1700".\n\nNot sure? Type "none" and I'll make a simple plan.`;
  }

  function text(p, ex, r, lang) {
    const hi = lang === "Hinglish", L = [];
    if (!ex.length) {
      const per = Math.floor(p.amount * 0.9 / p.days), keep = p.amount - per * p.days;
      return hi ? `Simple plan: roz ${inr(per)} tak kharch karo (${p.days} din) aur ${inr(keep)} achanak kharche ke liye alag rakho. Koi din kam kharch ho toh bacha hua agle din ke liye rakh lo. Har kharch yahan type karte raho, jaise "spent 120 on food", main bataunga sahi ja rahe ho ya nahi.`
        : `Simple plan: spend up to ${inr(per)} a day for ${p.days} days and keep ${inr(keep)} aside for surprises. If you spend less one day, carry it to the next. Type each spend here, like "spent 120 on food", and I'll tell you if you're on track.`;
    }
    const inc = ex.filter(e => e.incoming);
    ex = ex.filter(e => !e.incoming);
    const daily = ex.filter(e => e.daily), once = ex.filter(e => !e.daily);
    const total = p.amount + (r.incoming || 0);
    L.push(r.incoming
      ? (hi ? `📋 ${p.days} din ka plan: aapke ${inr(p.amount)} + ${inc.map(e => `${e.name} ke ${inr(e.amount)}`).join(", ")} = ${inr(total)}` : `📋 Your ${p.days}-day plan: your ${inr(p.amount)} + ${inc.map(e => `${inr(e.amount)} from ${e.name}`).join(", ")} = ${inr(total)}`)
      : (hi ? `📋 ${p.days} din ka plan, ${inr(p.amount)} mein:` : `📋 Your ${p.days}-day plan with ${inr(p.amount)}:`));
    if (daily.length) L.push((hi ? "• Roz ke kharche: " : "• Every day: ") + daily.map(e => `${e.name} ${inr(e.amount)}`).join(", ") + ` = ${inr(r.perDay)}${hi ? "/din" : "/day"} × ${p.days} = ${inr(r.perDay * p.days)}`);
    const dayName = n => { const sd = r.schedule.find(x => +x.date.slice(8, 10) === n); return sd ? sd.label : `${n}th`; };
    if (once.length) L.push((hi ? "• Ek baar ke: " : "• One-time: ") + once.map(e => `${e.name} ${inr(e.amount)}${e.day ? (hi ? ` (${dayName(e.day)} ko)` : ` (on ${dayName(e.day)})`) : ""}`).join(", ") + ` = ${inr(r.onceTotal)}`);
    L.push((hi ? "• Total zaroorat: " : "• Total needed: ") + inr(r.need) + (hi ? ` / aapke paas ${inr(total)}` : ` of ${inr(total)}`));
    if (r.incoming && r.covers) {
      const c = r.covers, diff = r.incoming - c.amount, who = inc.map(e => e.name).join(" + ");
      L.push(hi
        ? `\n🤝 ${who} ke ${inr(r.incoming)} se ${c.name} (${inr(c.amount)}) ho jayega${diff > 0 ? `, ${inr(diff)} bach bhi jayenge` : diff < 0 ? `, bas ${inr(-diff)} apne paise se` : ""}. Unse ${c.day ? `${dayName(c.day)} se pehle` : "pehle hi"} paise le lo!`
        : `\n🤝 ${who}'s ${inr(r.incoming)} covers the ${c.name} (${inr(c.amount)})${diff > 0 ? `, with ${inr(diff)} extra` : diff < 0 ? `; you add just ${inr(-diff)}` : ""}. Ask for it ${c.day ? `before ${dayName(c.day)}` : "early"}!`);
    }
    if (!r.short) {
      L.push(hi ? `\n✅ Ho jayega! ${inr(r.left)} bachenge.` : `\n✅ It fits! You'll have ${inr(r.left)} spare.`);
      if (r.buffer) L.push(hi ? `${inr(r.buffer)} achanak kharche ke liye rakho${r.extraPerDay ? `, aur roz ${inr(r.extraPerDay)} extra aaram se kharch kar sakte ho.` : "."}` : `Keep ${inr(r.buffer)} for surprises${r.extraPerDay ? `, and you can spend about ${inr(r.extraPerDay)} extra a day.` : "."}`);
    } else {
      L.push(hi ? `\n⚠️ ${inr(-r.left)} kam pad rahe hain. Zaroori cheezein (khana, travel, recharge) waisi hi rakho, aur ye kam karo:` : `\n⚠️ You're ${inr(-r.left)} short. Keep the essentials (food, travel, recharge) and cut these:`);
      r.cuts.forEach(c => L.push(`• ${c.name}: ${inr(c.from)} → ${inr(c.to)}${c.to === 0 ? (hi ? " (is baar skip)" : " (skip this time)") : ""}`));
      if (r.stillShort) L.push(hi ? `Phir bhi ${inr(r.stillShort)} kam hain: sasta khana/travel try karo, aur card ya udhaar pe kharch se bacho. Ghar walon se pehle hi baat kar lo.` : `Still ${inr(r.stillShort)} short: try cheaper food or travel, and avoid putting it on a card or borrowing. If you can, talk to family early.`);
    }
    if (r.backup) {
      const b = r.backup;
      if (!b.short) L.push(hi ? `Agar paise na aaye: phir bhi ho jayega, bas ${inr(b.left)} hi bachenge.` : `If the money doesn't come: still fine, you'll just have ${inr(b.left)} spare.`);
      else L.push((hi ? `Agar paise na aaye (backup): ` : `If the money doesn't come (backup): `) + (b.cuts.length ? b.cuts.map(c => `${c.name} ${inr(c.from)} → ${inr(c.to)}`).join(", ") : "") + (b.stillShort ? (hi ? `${b.cuts.length ? ", aur " : ""}${inr(b.stillShort)} aur kam karne padenge` : `${b.cuts.length ? ", and " : ""}cut ${inr(b.stillShort)} more`) : "") + ".");
    }
    if (r.schedule.length <= 7) {
      L.push(hi ? "\n🗓️ Din ke hisaab se:" : "\n🗓️ Day by day:");
      r.schedule.forEach(s => L.push(`• ${s.label}: ${inr(s.amount)}${s.once.length ? ` (${hi ? "isme" : "incl."} ${s.once.join(", ")})` : ""}`));
      const any = r.anytime.filter(a => !r.cuts.some(c => c.name === a.name && c.to === 0));
      if (any.length) L.push((hi ? "• Jab bhi zaroorat ho: " : "• Whenever needed: ") + any.map(a => { const c = r.cuts.find(x => x.name === a.name); return `${a.name} ${inr(c ? c.to : a.amount)}`; }).join(", "));
    }
    L.push(hi ? "\nHar kharch yahan type karte raho (jaise \"spent 120 on food\"), main batata rahunga." : "\nType each spend here (like \"spent 120 on food\") and I'll keep you on track.");
    return L.join("\n");
  }

  // "I have 2k till 1st jan and a party of 1600 and my friend owes me 1700": pick out the expenses from the question itself
  function inlineExpenses(text) {
    let t = String(text || "").toLowerCase().replace(/,/g, " , ");
    t = t.replace(/today is [^,.]*?(?=\s+(and|i|so)\b|[,.]|$)/g, " , ")
      .replace(/(till|until|upto|up to|by|tak|before)\s+(the\s+)?\d{1,2}\s*(st|nd|rd|th)?\s*(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)?[a-z]*/g, " , ")
      .replace(/(for|next)\s+\d{1,2}\s*(days?|din)|\d{1,2}\s*(days?|din)\s*(tak|ke liye)?/g, " , ")
      .replace(/(i have|i've|ive|ihave|i got|mere paas|my balance is|balance)\s*(only\s*)?(₹|rs\.?\s*)?\d+(\.\d+)?\s*(k\b|thousand|hazar)?\s*(rs|rupees?)?(\s*(right now|now|abhi|left|hai))?/g, " , ");
    return parseExpenses(t).filter(e => e.amount >= 10);
  }

  const Planner = { detect, parseExpenses, inlineExpenses, plan, planAll, askText, text, dateIn };
  root.Planner = Planner;
  if (typeof module !== "undefined" && module.exports) module.exports = Planner;
})(typeof window !== "undefined" ? window : globalThis);
