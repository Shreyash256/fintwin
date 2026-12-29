/*
 * brain.js - FinTwin's chat understanding: a small machine-learning model that runs on the phone.
 *
 * A Naive Bayes text classifier, trained (in the browser, in a few milliseconds) on example sentences
 * in English and Hinglish. It looks at whole words, word pairs and pieces of words (so typos like
 * "prdict" or "kitna bachga" still match). It returns the most likely intent with a confidence,
 * plus the amounts, months and item it finds. No server, no cost.
 *
 *   understand(text, context) -> {intent, confidence, top:[{intent,p}], amount, months, item, followUp}
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- training examples
  // Numbers are written as N (the model sees every amount the same way).
  const EXAMPLES = {
    safe: [
      "how much can i spend today", "how much can i spend", "what is my daily limit", "safe to spend today", "how much is safe to spend",
      "what can i spend per day", "daily budget", "how much money can i use today", "can i spend today", "how much should i spend daily",
      "aaj kitna kharch kar sakta hoon", "aaj kitna kharcha kar sakti hu", "roz kitna kharch karu", "aaj ka budget kitna hai", "kitna kharch kar sakta hu",
      "rozana kitne paise use karu", "per day kitna", "aaj kitne paise uda sakta hu", "safe kharch kitna hai", "daily kitna spend karna chahiye",
    ],
    month: [
      "how much will be left at month end", "how much money will be left at the end of the month", "predict my month end", "will i have money at month end",
      "how much will i save this month", "month end balance", "what will be left by the end of month", "can you predict how much is left at end of month",
      "how is my month going", "will i run out of money this month", "how much will remain this month", "month end prediction", "forecast my month",
      "month end mein kitna bachega", "mahine ke end me kitne paise bachenge", "is mahine kitna bachega", "mahina khatam hone tak kitna bachega",
      "month end tak paise bachenge kya", "kitne paise bachenge", "mera mahina kaisa chal raha hai", "paise khatam toh nahi honge", "month ka hisaab batao",
    ],
    buy: [
      "can i buy a phone for N", "should i buy shoes for N", "can i afford a N laptop", "is it ok to buy a watch of N", "should i get a bike for N",
      "can i buy this for N", "i want to buy a tv for N", "can i spend N on a trip", "is buying a N phone ok", "afford N headphones",
      "kya main N ka phone le sakta hu", "N ke shoes le lu kya", "N ka laptop lena chahiye kya", "kya mai N ki watch kharid sakti hu", "N ka tv le sakta hu",
      "N wala phone lu kya", "kya N kharch karna theek hai", "N ki shopping karu kya", "N ka gift le sakta hu", "bike leni hai N ki le sakta hu",
    ],
    where: [
      "where is my money going", "where does my money go", "show my spending", "what am i spending on", "spending breakdown", "my expenses by category",
      "which category do i spend most on", "where did i spend the most", "where did all my money go", "show my categories", "what are my biggest expenses",
      "paisa kaha ja raha hai", "paise kahan jaa rahe hain", "sabse zyada kharcha kahan hota hai", "mera kharcha kidhar ja raha hai", "kharche dikhao", "kis cheez pe zyada kharch hota hai",
    ],
    tips: [
      "how can i save more", "give me tips to save money", "how do i reduce my spending", "help me save", "how to spend less", "suggest ways to save",
      "how to control expenses", "i spend too much what to do", "how to spend less", "ways to spend less money", "how to cut costs", "saving advice",
      "paise kaise bachau", "kharcha kaise kam karu", "bachat kaise karu", "saving ke tips do", "paise bachane ka tarika batao", "main bahut kharch karta hu kya karu",
    ],
    future: [
      "talk to future me", "show my future", "how much will i have in 10 years", "my money in 15 years", "future you", "what will my savings be in 5 years",
      "how rich will i be", "future savings", "show me future me", "where will i be in 10 years financially",
      "10 saal baad kitne paise honge", "future me se baat karao", "mera future dikhao", "15 saal mein kitna bachega", "aage chalke kitne paise honge",
    ],
    whatif: [
      "what if i buy a bike on emi", "what if i take a loan of N", "what if i save N a month", "what if my rent goes up by N", "what if i spend N less every month",
      "what happens if i buy a car for N", "what if i get a N phone on emi", "what if i stop ordering food", "two lives for a N bike",
      "agar main N ki bike emi pe lu toh", "agar main har mahine N bachau toh", "agar rent N badh gaya toh", "agar loan le lu toh kya hoga",
    ],
    emi: [
      "emi for N at N percent for N years", "calculate emi", "what is the emi on a loan of N", "emi calculator", "how much emi for N lakh loan", "monthly emi for N",
      "N lakh loan ki emi kitni hogi", "emi kitni banegi", "emi nikalo", "loan ki kist kitni hogi",
    ],
    spent: [
      "i spent N on food", "spent N on swiggy", "paid N for rent", "i paid N to raj", "bought groceries for N", "N on petrol", "spent N today", "just paid N for uber",
      "i bought shoes for N", "paid electricity bill N", "N went on shopping", "gave N to a friend", "N ka recharge kiya",
      "aaj N ka petrol dala", "N ka khana mangaya", "maine N kharch kiye", "N diye rent ke", "N ki shopping ki", "N ka chai nashta kiya", "dost ko N diye", "N ka bill bhara",
    ],
    received: [
      "i got my salary of N", "received N salary", "got N from dad", "N salary credited", "received N from a client", "got N pocket money", "my salary came N", "N refund received",
      "salary aa gayi N", "papa ne N bheje", "N mile client se", "pocket money mili N", "N credit hue", "N ka refund aaya",
    ],
    plan: [
      "help me plan my spending", "how to manage my money till salary", "make a spending plan", "plan my money for the next few days", "how should i use my money till month end",
      "how do i make my money last", "budget for next week", "paise kaise chalau salary tak", "kharcha plan karo", "agle kuch din ka plan banao", "paise kaise manage karu tab tak",
    ],
    balance: [
      "i have N right now", "i have N", "i have only N left", "my balance is N", "i have N in my account", "there is N in my bank", "right now i have N",
      "i have N left for the month", "my bank balance is N", "currently i have N", "balance N hai", "mere paas N hai", "abhi N hai", "abhi mere paas N bache hai",
      "account mein N hai", "sirf N bache hai", "N bacha hai abhi", "mera balance N hai", "N hi hai mere paas", "bas N hai",
    ],
    upload: [
      "upload statement", "i want to upload my bank statement", "add my bank statement", "how to upload statement", "upload pdf", "import my transactions",
      "statement upload karna hai", "bank statement daalna hai", "pdf upload karu",
    ],
    reminder: [
      "remind me to pay rent", "set a reminder", "remind me about emi", "can you remind me", "add a reminder for my bill", "alert me before rent",
      "rent ka yaad dila dena", "reminder laga do", "emi yaad dilana", "bill ki yaad dilao",
    ],
    update: [
      "update my numbers", "change my balance", "my balance changed", "edit my answers", "redo the questions", "start again", "reset my numbers",
      "mera balance badal gaya", "numbers update karo", "phir se sawaal pucho",
    ],
    greet: ["hi", "hello", "hey", "hii", "hey there", "good morning", "good evening", "namaste", "namaskar", "hello fintwin", "kaise ho fintwin hello"],
    thanks: ["thanks", "thank you", "thanks a lot", "great thanks", "ok thank you", "shukriya", "dhanyavad", "thnx", "thank u so much", "nice thanks"],
    bye: ["bye", "goodbye", "see you", "ok bye", "talk later", "chalo bye", "tata", "milte hai"],
    who: ["who are you", "what are you", "what is fintwin", "what is this", "what is this app about", "are you a bot", "are you human", "who made you", "tum kaun ho", "aap kaun ho", "fintwin kya hai", "tumhe kisne banaya"],
    howareyou: ["how are you", "how r u", "how is it going", "whats up", "kaise ho", "kya haal hai", "sab badhiya", "how are you doing"],
    help: ["what can you do", "help", "what all can you do", "show options", "features", "how do i use this", "kya kya kar sakte ho", "madad karo", "help me", "how does this app work",
      "i dont understand", "i am confused", "samajh nahi aa raha", "kuch samajh nahi aaya", "how to use fintwin", "kaise use karu"],
    joke: ["tell me a joke", "say something funny", "make me laugh", "joke sunao", "kuch funny bolo"],
  };
  // The money-knowledge topics from kb.js (SIP, CIBIL, fraud...) are added as intents "kb:<id>" by train() if KB is loaded.
  const KB_EXAMPLES = {
    sip: ["what is sip", "explain mutual funds", "should i start a sip", "sip kya hai", "mutual fund kya hota hai", "how does sip work", "index fund kya hai"],
    cibil: ["how to improve credit score", "what is cibil", "my cibil score is low", "credit score kaise badhaye", "cibil kya hai", "loan rejected due to score"],
    fraud: ["someone stole my money", "upi fraud happened", "i got scammed", "money deducted without my permission", "fraud ho gaya", "kisi ne paise kaat liye", "otp share kar diya", "kyc call aaya"],
    emergency: ["what is an emergency fund", "how much emergency fund should i keep", "emergency fund kitna rakhu", "emergency ke liye kitne paise rakhu"],
    budget: ["how to make a budget", "what is 50 30 20 rule", "how to plan my salary", "budget kaise banaye", "salary ka plan kaise karu"],
    fd: ["what is fd", "fd or rd", "fixed deposit kya hai", "is fd safe", "recurring deposit kya hai", "fd ke baare mein batao", "fd kaise kaam karta hai"],
    ppf: ["what is ppf", "ppf vs epf", "nps kya hai", "provident fund kya hai"],
    stocks: ["should i invest in stocks", "how does share market work", "stock market kya hai", "trading karu kya", "intraday trading"],
    credit_card: ["how to use credit card", "should i pay minimum due", "credit card bill kaise bharu", "credit card lena chahiye kya"],
    loan: ["should i take a personal loan", "how to pay off debt", "loan lena chahiye", "karz kaise chukau", "i have too many loans"],
    emi_what: ["what is emi", "emi kya hai", "what is no cost emi", "how does emi work"],
    insurance: ["do i need insurance", "what is term insurance", "health insurance kya hai", "bima lena chahiye kya"],
    gold: ["should i buy gold", "is gold a good investment", "sona kharidna chahiye kya", "digital gold kya hai", "gold mein paisa lagana", "sone mein invest"],
    inflation: ["what is inflation", "mehngai kya hai", "why do prices go up"],
    tax: ["how much income tax", "how to save tax", "tax kaise bachaye", "itr kaise bhare", "old vs new regime"],
    split: ["how to split bills with friends", "friends owe me money", "dost se paise wapas kaise lu", "trip ka kharcha kaise baante"],
    student: ["money tips for students", "i am a student how to manage money", "college student budget", "pocket money kaise manage karu"],
    subscriptions: ["how to cancel netflix", "too many subscriptions", "stop autopay", "subscription kaise band karu"],
    statement_how: ["how to download bank statement", "where to get my statement", "how do i download my statement", "get statement from bank app", "statement kaise download karu", "statement ka password kya hai"],
    privacy: ["is my data safe", "who can see my data", "is it safe to upload my statement", "mera data safe hai kya", "privacy"],
    how_predict: ["how do you predict", "how does the prediction work", "how do you calculate month end", "prediction kaise karte ho", "kaise pata chalta hai"],
  };

  // ---------------------------------------------------------------- text cleaning
  const FIX = {   // common spellings and typos -> one form
    prdict: "predict", predct: "predict", predic: "predict", ktna: "kitna", kitni: "kitna", kitne: "kitna", kitnaa: "kitna",
    pese: "paise", paisa: "paise", pais: "paise", rupees: "rupaye", rupay: "rupaye", rs: "rupaye", inr: "rupaye",
    bachega: "bachega", bachaga: "bachega", bachegi: "bachega", bachenge: "bachega", bachegaa: "bachega",
    kharcha: "kharch", kharche: "kharch", karchha: "kharch", kharach: "kharch", mahina: "mahine", mahinaa: "mahine", mahene: "mahine",
    hu: "hoon", hun: "hoon", hoo: "hoon", mai: "main", me: "mein", mujhe: "main", u: "you", r: "are", ur: "your", pls: "please", plz: "please",
    monthend: "month end", eom: "month end", spnd: "spend", spent: "spent", recieved: "received", recived: "received", salry: "salary", sallary: "salary",
    thx: "thanks", thnx: "thanks", ty: "thanks", tq: "thanks", shukriya: "thanks", dhanyavad: "thanks",
  };
  function clean(text) {
    let t = String(text || "").toLowerCase().replace(/₹/g, " N ").replace(/[^a-z0-9%\s.]/g, " ");
    t = t.replace(/\d[\d,.]*\s*(k|thousand|hazar|hazaar|lakh|lakhs|lac|cr|crore)?\b/g, " N ");
    return t.split(/\s+/).filter(Boolean).map(w => FIX[w] || w).join(" ").replace(/\b(N\s+)+N\b/g, "N").trim();
  }
  function features(text) {
    const words = clean(text).split(" ").filter(Boolean), out = [];
    words.forEach((w, i) => {
      out.push("w:" + w);
      if (i) out.push("b:" + words[i - 1] + "_" + w);
      const g = `^${w}$`;
      if (w.length > 2) for (let n = 3; n <= 4; n++) for (let k = 0; k + n <= g.length; k++) out.push("c:" + g.slice(k, k + n));
    });
    return out;
  }

  // ---------------------------------------------------------------- Naive Bayes
  let model = null;
  function train(extra) {
    const data = Object.assign({}, EXAMPLES);
    Object.entries(KB_EXAMPLES).forEach(([id, ex]) => { data["kb:" + id] = ex; });
    const kb = root.KB;   // extra topics from kb_more.js bring their own example questions
    if (kb && kb.MORE) kb.MORE.forEach(t => { if (t.q && t.q.length) data["kb:" + t.id] = t.q; });
    if (extra) Object.assign(data, extra);
    const counts = {}, totals = {}, vocab = new Set();
    for (const [intent, list] of Object.entries(data)) {
      counts[intent] = new Map(); totals[intent] = 0;
      list.forEach(s => features(s).forEach(f => { counts[intent].set(f, (counts[intent].get(f) || 0) + 1); totals[intent]++; vocab.add(f); }));
    }
    model = { counts, totals, V: vocab.size, intents: Object.keys(data), vocab };
    return model;
  }

  function classify(text) {
    if (!model) train();
    const all = features(text), fs = all.filter(f => model.vocab.has(f));   // features never seen in training carry no evidence
    const scores = model.intents.map(intent => {
      const c = model.counts[intent], tot = model.totals[intent] + 0.5 * model.V;
      let s = 0;
      fs.forEach(f => { s += Math.log(((c.get(f) || 0) + 0.5) / tot); });
      return { intent, s };
    });
    const max = Math.max(...scores.map(x => x.s));
    const exp = scores.map(x => ({ intent: x.intent, e: Math.exp((x.s - max) / Math.max(1, Math.sqrt(fs.length))) }));
    const sum = exp.reduce((a, x) => a + x.e, 0);
    const top = exp.map(x => ({ intent: x.intent, p: x.e / sum })).sort((a, b) => b.p - a.p);
    return { top, known: fs.length, wordsKnown: all.filter(f => f.startsWith("w:") && model.vocab.has(f)).length };
  }

  // ---------------------------------------------------------------- understanding a message
  function amount(text) {
    const t = String(text || "").toLowerCase().replace(/,/g, "");
    const re = /(\d+(?:\.\d+)?)\s*(k\b|thousand|hazar|hazaar|lakhs?|lac|l\b|cr\b|crores?)?/g;
    let m = null, x;
    while ((x = re.exec(t))) {   // the first number that isn't a duration or a rate
      if (/^\s*(%|percent|months?|mahine|years?|saal|yrs?|days?|din)\b/.test(t.slice(re.lastIndex)) && !x[2]) continue;
      m = x; break;
    }
    if (!m) return null;
    let v = parseFloat(m[1]); const u = m[2] || "";
    if (/^(k|thousand|haz)/.test(u)) v *= 1000; else if (/^(l|lac|lakh)/.test(u)) v *= 100000; else if (/^cr/.test(u)) v *= 1e7;
    return Math.round(v);
  }
  // what a payment was for: "spent 450 on swiggy", "aaj 300 ka petrol dala", "paid 2000 rent", "N diye rent ke"
  function what(text) {
    const t = String(text || "").toLowerCase().replace(/₹/g, "");
    const pats = [
      /\b(?:on|for|at|to|towards)\s+(?:a |an |the |my )?([a-z][a-z .@'-]{1,30}?)(?:\s+(?:today|yesterday|just now|now|again))?\s*$/,
      /\d[\d,.]*\s*(?:k\b)?\s*(?:rs|rupees|rupaye)?\s*(?:ka|ki|ke)\s+([a-z][a-z ]{1,25}?)\s+(?:dala|liya|li|kiya|ki|mangaya|bhara|khareeda|kharida|diya|diye|pee|piya|pi|khaya|khayi)\b/,
      /\d[\d,.]*\s*(?:k\b)?\s*(?:diye|diya)\s+([a-z][a-z ]{1,20}?)\s+(?:ke|ka|ki|ko)\b/,
      /\b(?:paid|bought|got)\s+([a-z][a-z ]{1,25}?)\s+(?:for\s+)?(?:₹|rs)?\s*\d/,
      /\b(?:paid|bought)\s+(?:₹|rs)?\s*\d[\d,.]*\s*(?:k\b)?\s+([a-z][a-z .@-]{1,25})$/,
      /\b(?:from|se)\s+([a-z][a-z ]{1,20}?)\s*$/,
      /([a-z][a-z.]*@[a-z]+)/,
    ];
    for (const re of pats) {
      const m = t.match(re);
      if (m) {
        const w = m[1].trim().replace(/\s+(bill|today|now)$/, (x, y) => (y === "bill" ? " bill" : ""));
        if (w && !/^(it|this|that|me|you|food items?)$/.test(w)) return w.replace(/\b\w/g, c => c.toUpperCase());
      }
    }
    return null;
  }
  function source(text) {   // what money came in for
    const t = String(text || "").toLowerCase();
    const m = [["salary", "Salary"], ["pocket money", "Pocket money"], ["refund", "Refund"], ["pension", "Pension"], ["client", "Client payment"], ["bonus", "Bonus"],
      ["papa", "From family"], ["mummy", "From family"], ["mom", "From family"], ["dad", "From family"], ["rent received", "Rent received"], ["interest", "Interest"]].find(([k]) => t.includes(k));
    return m ? m[1] : null;
  }
  function months(text) {
    const m = String(text || "").toLowerCase().match(/(\d+)\s*(months?|mahine|years?|yrs?|saal)/);
    return m ? (/^(y|saal)/.test(m[2]) ? +m[1] * 12 : +m[1]) : null;
  }

  // context: {lastIntent, lastAmount, lastItem}
  function understand(text, context) {
    const raw = String(text || "").trim(), t = raw.toLowerCase(), ctx = context || {};
    const amt = amount(raw);
    // follow-ups that only make sense with the previous answer
    if (/^(why|kyun|kyu|kyon|how so|how|kaise|explain|samjhao|matlab)\??$/.test(t) && ctx.lastIntent) return { intent: "why", confidence: 1, top: [], followUp: true };
    if (ctx.lastIntent && amt != null && /^(and |aur |what about |how about |or |and what about |toh |to )?(₹|rs\.?\s*)?[\d,.]+\s*(k|lakh|hazar|thousand)?\s*(ka|ki|ke|wala|wali)?\s*(phone|one|wala)?\??$/.test(t))
      return { intent: ctx.lastIntent, confidence: 1, top: [], amount: amt, item: ctx.lastItem || null, followUp: true };
    // a clear past-tense payment with an amount is a payment, not a question ("spent 2k today", "300 ka petrol dala")
    const asking = /\?|\b(can|could|should|shall|will|would) i\b|\bkya (main|mai|mein)\b|\bsakta|\bsakti|\bafford|\bhow much\b|\bkitna\b/.test(t);
    if (amt != null && !asking) {
      if (/\b(spent|paid|bought|gave|ordered|purchased|kharch kiye|kharcha kiya|kharch kiya|diye|diya|dala|daala|liya|li|bhara|bhari|mangaya|kharida|khareeda|pee|piya|khaya)\b/.test(t) && !/\b(got|received|credited|refund|mile|mila|aaye|aaya|aa gayi|bheje)\b/.test(t))
        return { intent: "spent", confidence: 1, top: [], amount: amt, months: months(raw), item: what(raw), known: 1 };
      if (/\b(got|received|credited|mile|mila|aaye|aaya|aa gayi|aa gaya|bheje|refund)\b/.test(t))
        return { intent: "received", confidence: 1, top: [], amount: amt, months: months(raw), item: source(raw) || what(raw), known: 1 };
    }
    const { top, known, wordsKnown } = classify(raw);
    let intent = top[0].intent, conf = top[0].p;
    const words = clean(raw).split(" ").filter(Boolean).length;
    if (!known || !wordsKnown || known < Math.max(3, words * 2)) { intent = "unknown"; conf = 0; }   // no word the model knows (gibberish)
    // intents that need an amount: without one they're really something else
    if ((intent === "spent" || intent === "received") && amt == null) { const alt = top.find(x => !["spent", "received", "buy"].includes(x.intent)); if (alt) { intent = alt.intent; conf = alt.p; } }
    // with ~70 intents, a clear lead over the runner-up matters more than the raw share
    if (intent !== "unknown" && top[1]) conf = Math.min(1, conf + Math.max(0, conf - top[1].p));
    return { intent, confidence: conf, top: top.slice(0, 3), amount: amt, months: months(raw), item: intent === "received" ? (source(raw) || what(raw)) : what(raw), known };
  }

  const Brain = { EXAMPLES, KB_EXAMPLES, clean, features, train, classify, understand, amount, what, source, months };
  root.Brain = Brain;
  if (typeof module !== "undefined" && module.exports) module.exports = Brain;
})(typeof window !== "undefined" ? window : globalThis);
