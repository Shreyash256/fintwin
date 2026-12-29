/*
 * kb.js - FinTwin's built-in money knowledge, so people can ask general questions
 * (saving, SIP, CIBIL, UPI fraud, EMI...) even without uploading anything and even without AI.
 * Plain explanations only: no product recommendations, no numbers that change every year (tax slabs, rates).
 *   match(question) -> {id, en, hi} or null
 *   emi(question)   -> {loan, ratePct, months, emi, totalPaid, interest} or null   ("EMI for 5 lakh at 10% for 3 years")
 */
(function (root) {
  "use strict";
  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
  const NOTE_EN = " (General information, not financial advice.)";
  const NOTE_HI = " (Ye general jaankari hai, financial advice nahi.)";

  const TOPICS = [
    { id: "fraud", keys: /fraud|scam|hack|stolen|cheat|thag|dhokha|galat payment|wrong (upi|payment|transfer)|money (gone|deducted)|otp (share|maanga)|kyc (call|update)|1930/,
      en: "If money left your account without you, act fast: call 1930 (national cyber fraud helpline) or report on cybercrime.gov.in, and call your bank to block the card or UPI. Never share OTP, UPI PIN or screen with anyone. You never need a PIN to receive money. Banks never ask for KYC updates over a call or link.",
      hi: "Agar bina aapke paise kat gaye, turant 1930 pe call karo (cyber fraud helpline) ya cybercrime.gov.in pe report karo, aur bank ko call karke card/UPI block karwao. OTP, UPI PIN ya screen kabhi kisi ke saath share mat karo. Paise lene ke liye PIN kabhi nahi lagta. Bank kabhi call ya link pe KYC update nahi maangta." },
    { id: "emergency", keys: /emergency fund|emergency money|rainy day|aapat|emergency ke liye/,
      en: "An emergency fund is money kept aside only for surprises like job loss, illness or urgent repairs. A common rule of thumb is 3 to 6 months of your essential expenses, kept somewhere safe and easy to take out, like a savings account or a sweep-in FD. Build it slowly: even a small fixed amount every month adds up." + NOTE_EN,
      hi: "Emergency fund matlab sirf achanak zaroorat ke liye alag rakha paisa, jaise job jaana, bimari ya urgent repair. Aam rule hai 3 se 6 mahine ke zaroori kharche jitna, kisi safe aur jaldi nikalne wali jagah, jaise savings account ya sweep-in FD. Dheere dheere banao: har mahine thoda fixed amount bhi kaafi hai." + NOTE_HI },
    { id: "budget", keys: /budget|50.?30.?20|plan (my )?(salary|money|month)|salary (kaise|plan)|paise ka plan|kharcha plan/,
      en: "A simple way to budget is the 50/30/20 idea: about 50% of income for needs (rent, food, bills, EMI), 30% for wants (eating out, shopping, trips) and 20% for savings. The best trick: move your savings out on salary day itself, then spend from what's left. FinTwin's 'safe to spend today' number does the daily part for you.",
      hi: "Budget ka simple tareeka 50/30/20 hai: income ka lagbhag 50% zaroorat (rent, khana, bills, EMI), 30% shauk (bahar khana, shopping, ghoomna) aur 20% saving. Sabse achha trick: salary aate hi saving alag kar do, phir baaki se kharch karo. FinTwin ka 'safe to spend today' roz ka hisaab kar deta hai." },
    { id: "save", keys: /how (to|do i|can i) save|save (more )?money|saving tips|tips to save|paise (kaise )?bacha|bachat|saving kaise|kharcha kam/,
      en: "A few habits that work for most people: 1) Save first, on the day money comes in, not what's left at month end. 2) Check subscriptions and cancel the ones you don't use. 3) Set a weekly limit for food delivery and shopping. 4) Wait 24 hours before any non-essential buy over ₹2,000. 5) Add every payment in FinTwin, so you see the effect right away.",
      hi: "Ye aadatein kaam karti hain: 1) Paise aate hi pehle saving karo, mahine ke end mein jo bache woh nahi. 2) Subscriptions check karo, jo use nahi karte unhe band karo. 3) Food delivery aur shopping ki weekly limit rakho. 4) ₹2,000 se upar ki gair-zaroori cheez lene se pehle 24 ghante ruko. 5) Har payment FinTwin mein add karo, turant asar dikhega." },
    { id: "sip", keys: /\bsip\b|mutual fund|\bmf\b|index fund|systematic investment/,
      en: "A SIP (Systematic Investment Plan) means putting a fixed amount into a mutual fund every month, automatically. Mutual funds pool money from many people and invest it in shares, bonds or both. Returns are not guaranteed and the value goes up and down, so they suit money you won't need for several years. Check a fund's details on AMFI or the fund house's site, or ask a SEBI-registered adviser." + NOTE_EN,
      hi: "SIP (Systematic Investment Plan) matlab har mahine ek fixed amount automatically mutual fund mein daalna. Mutual fund bahut logon ka paisa ikattha karke shares, bonds ya dono mein lagata hai. Return guaranteed nahi hota aur value upar-neeche hoti hai, isliye ye us paise ke liye theek hai jo kuch saal tak nahi chahiye. Fund ki details AMFI ya fund house ki site pe dekho, ya SEBI-registered adviser se pucho." + NOTE_HI },
    { id: "stocks", keys: /stock|share market|shares|trading|intraday|nifty|sensex|demat/,
      en: "Stocks are small pieces of ownership in a company. Prices move every day, and you can lose money, especially with trading or intraday. Before investing, most people first build an emergency fund and clear costly debt. Only invest money you won't need soon, learn the basics, and be careful of 'sure-shot tips' on social media." + NOTE_EN,
      hi: "Stock matlab company mein chhota sa hissa. Daam roz badalte hain aur nuksaan ho sakta hai, khaaskar trading ya intraday mein. Invest karne se pehle zyadatar log emergency fund banate hain aur mehenga loan chukate hain. Sirf woh paisa lagao jo jaldi nahi chahiye, basics seekho, aur social media ke 'pakka tips' se bacho." + NOTE_HI },
    { id: "fd", keys: /\bfd\b|fixed deposit|\brd\b|recurring deposit|savings account interest/,
      en: "A Fixed Deposit (FD) locks your money with a bank for a set time at a fixed interest rate, so it's low risk. A Recurring Deposit (RD) is the same idea, but you put in a fixed amount every month. Breaking an FD early usually means a small penalty. Rates change, so compare on the bank's website." + NOTE_EN,
      hi: "FD (Fixed Deposit) mein paisa bank mein ek fixed time ke liye fixed interest pe lock hota hai, risk kam hai. RD (Recurring Deposit) mein har mahine fixed amount daalte ho. FD jaldi todne pe thoda penalty lagta hai. Rates badalte rehte hain, bank ki website pe compare karo." + NOTE_HI },
    { id: "ppf", keys: /\bppf\b|public provident|\bepf\b|provident fund|\bnps\b/,
      en: "PPF, EPF and NPS are long-term government-backed savings schemes in India. EPF is deducted from salary for salaried people, PPF is open to anyone and runs for 15 years, and NPS is for retirement. They have lock-in periods and tax rules that change, so check the latest details on the official sites before deciding." + NOTE_EN,
      hi: "PPF, EPF aur NPS India ki lambi avadhi ki sarkari saving schemes hain. EPF salary se katta hai, PPF koi bhi khol sakta hai aur 15 saal chalta hai, NPS retirement ke liye hai. Inme lock-in aur tax rules hote hain jo badalte rehte hain, isliye official site pe latest details dekho." + NOTE_HI },
    { id: "cibil", keys: /cibil|credit score|credit report|score (badhana|improve)|loan (reject|approval)/,
      en: "Your credit score (like CIBIL) shows lenders how reliably you repay. To keep it healthy: pay every EMI and credit card bill on time, use less than about 30% of your card limit, don't apply for many loans at once, and check your free credit report once a year for mistakes.",
      hi: "Credit score (jaise CIBIL) batata hai ki aap loan kitni achhi tarah chukate ho. Achha rakhne ke liye: har EMI aur credit card bill time pe bharo, card limit ka 30% se kam use karo, ek saath bahut loans apply mat karo, aur saal mein ek baar free credit report check karo." },
    { id: "credit_card", keys: /credit card|card bill|minimum due|card limit/,
      en: "Credit cards are useful if you pay the full bill every month. Paying only the 'minimum due' leaves the rest on very high interest, which grows fast. Set up auto-pay for the full amount, keep spending well under your limit, and treat the card like a debit card.",
      hi: "Credit card tab theek hai jab har mahine poora bill bharo. Sirf 'minimum due' bharne pe baaki pe bahut zyada interest lagta hai jo tezi se badhta hai. Poore amount ka auto-pay lagao, limit se kaafi kam kharch karo, aur card ko debit card ki tarah use karo." },
    { id: "loan", keys: /personal loan|take (a )?loan|loan (lena|lu|loon)|debt|karz|udhaar|repay|pay off/,
      en: "Before taking a loan, check the total you'll pay back (EMI × months), not just the EMI. Keep all EMIs together under about a third of your monthly income. If you have several debts, pay the one with the highest interest first while paying the minimum on others. Ask me: \"EMI for 2 lakh at 14% for 2 years\" to see the cost." + NOTE_EN,
      hi: "Loan lene se pehle total kitna wapas doge (EMI × mahine) woh dekho, sirf EMI nahi. Saari EMIs milakar income ke lagbhag ek-tihaai se kam rakho. Kai loans hain toh sabse zyada interest wala pehle chukao, baaki ka minimum bharte raho. Mujhse pucho: \"EMI for 2 lakh at 14% for 2 years\"." + NOTE_HI },
    { id: "emi_what", keys: /what is (an )?emi|emi (kya|matlab|meaning)|how emi works|no.?cost emi/,
      en: "EMI (Equated Monthly Instalment) is a fixed amount you pay every month to repay a loan, covering both the price and the interest. 'No-cost EMI' often hides the interest as a discount or processing fee, so check the total you pay. Ask me something like \"EMI for 90k at 12% for 12 months\".",
      hi: "EMI matlab loan chukane ke liye har mahine ek fixed amount, jisme daam aur interest dono hote hain. 'No-cost EMI' mein aksar interest discount ya processing fee mein chhupa hota hai, total check karo. Mujhse pucho jaise \"EMI for 90k at 12% for 12 months\"." },
    { id: "insurance", keys: /insurance|term plan|health cover|mediclaim|bima/,
      en: "Two basics most families look at: health insurance (pays big hospital bills) and term life insurance (pays your family if you pass away, if others depend on your income). Plans that mix insurance with investment are often costly, so compare carefully. Read what's covered and excluded before buying." + NOTE_EN,
      hi: "Zyadatar parivaar do basic cheezein dekhte hain: health insurance (hospital ke bade bills) aur term life insurance (agar aap pe parivaar nirbhar hai, aapke na rehne pe unhe paisa). Insurance aur investment mix wale plans aksar mehenge hote hain, dhyan se compare karo. Lene se pehle kya cover hai aur kya nahi, padho." + NOTE_HI },
    { id: "gold", keys: /\bgold\b|\bsona\b|\bsone\b|sovereign gold|digital gold/,
      en: "Many Indian families keep some savings in gold. Physical gold has making charges and storage worries; there are also paper/digital forms. Gold prices go up and down too, so it's usually a small part of savings, not all of it." + NOTE_EN,
      hi: "Kai Indian parivaar thodi saving sone mein rakhte hain. Asli sone mein making charges aur sambhalne ki tension hoti hai; paper/digital forms bhi hote hain. Sone ke daam bhi upar-neeche hote hain, isliye ye saving ka chhota hissa hota hai, poora nahi." + NOTE_HI },
    { id: "inflation", keys: /inflation|mehngai|prices (going|go) up|value of money/,
      en: "Inflation means prices rise over time, so the same ₹100 buys less next year. Money sitting idle loses value slowly, which is why people try to save in places that grow at least as fast as prices. FinTwin's Future You counts inflation when it shows your money in 15 years.",
      hi: "Mehngai (inflation) matlab daam samay ke saath badhte hain, aaj ke ₹100 agle saal kam cheezein khareedenge. Pada hua paisa dheere dheere value khota hai. FinTwin ka Future You 15 saal dikhate waqt mehngai ginta hai." },
    { id: "tax", keys: /income tax|\btax\b|itr|tds|80c|old regime|new regime/,
      en: "Income tax rules, slabs and deductions change often, so I don't give tax figures. For the latest, use the official Income Tax portal (incometax.gov.in) or ask a CA. Tip: keep your salary slips, rent receipts and investment proofs in one folder through the year.",
      hi: "Income tax ke rules, slabs aur deductions badalte rehte hain, isliye main tax ke numbers nahi deta. Latest ke liye official Income Tax portal (incometax.gov.in) dekho ya CA se pucho. Tip: salary slips, rent receipts aur investment proofs saal bhar ek folder mein rakho." },
    { id: "split", keys: /split|friends? owes?|owes? me|udhaar diya|paise wapas|trip (cost|kharcha)|share (bill|expense)/,
      en: "For shared costs with friends or roommates, note who paid what right away and settle up weekly, not at the end of a trip. In FinTwin, add only your own share as a payment, so your safe-to-spend stays right.",
      hi: "Doston ya roommates ke saath kharche mein, kisne kitna diya turant likho aur hafte mein hisaab karo, trip ke end mein nahi. FinTwin mein sirf apna hissa payment mein add karo, taaki safe-to-spend sahi rahe." },
    { id: "student", keys: /student|pocket money|college|hostel/,
      en: "Student money tips: split your pocket money into weekly amounts, keep food delivery as a treat, use student discounts, and save a little every month even if it's ₹500. Tell FinTwin your pocket money in the 4 questions and it will tell you each day how much is safe to spend.",
      hi: "Students ke liye: pocket money ko hafte ke hisaab se baant lo, food delivery kabhi kabhi treat rakho, student discounts use karo, aur har mahine thoda bachao chahe ₹500 hi ho. 4 sawaalon mein pocket money batao, FinTwin roz bataega kitna safe hai." },
    { id: "subscriptions", keys: /subscription|netflix|prime|hotstar|spotify|autopay|auto.?debit|mandate/,
      en: "Subscriptions add up quietly. Check your UPI app's autopay or mandates section and your card statements, list every subscription, and cancel what you haven't used in a month. FinTwin warns you when a monthly charge repeats.",
      hi: "Subscriptions chupke se jud jaate hain. UPI app ka autopay/mandate section aur card statement check karo, saare subscriptions likho, aur jo mahine bhar use nahi kiya woh band karo. FinTwin batata hai jab koi monthly charge dobara lage." },
    { id: "statement_how", keys: /(download|get|find|kaise).*(statement)|statement (kaise|kahan|download)|net ?banking/,
      en: "To get your bank statement: open your bank's app or net banking, go to Accounts → Statement (or 'Download statement'), choose the last 3–6 months and download it as PDF, Excel or CSV. Many PDFs have a password, often your date of birth or customer ID; FinTwin will ask for it and never saves it.",
      hi: "Bank statement ke liye: bank ka app ya net banking kholo, Accounts → Statement (ya 'Download statement') mein jao, last 3–6 mahine chuno aur PDF, Excel ya CSV download karo. Kai PDFs mein password hota hai, aksar date of birth ya customer ID; FinTwin poochega aur kabhi save nahi karega." },
    { id: "privacy", keys: /safe to upload|privacy|my data|data (safe|secure)|kaun dekh|who can see/,
      en: "Your statement is read right here on your phone, and FinTwin never asks for your bank password, OTP or UPI PIN. Your data is saved privately for you. You can delete everything anytime from Menu → Delete all my data.",
      hi: "Aapka statement aapke phone pe hi padha jata hai, aur FinTwin kabhi bank password, OTP ya UPI PIN nahi maangta. Data sirf aapke liye private save hota hai. Menu → Delete all my data se kabhi bhi sab delete kar sakte ho." },
    { id: "how_predict", keys: /how (do|does|can) (you|it|fintwin) (predict|know|work|calculate)|kaise predict|prediction kaise|kaise kaam/,
      en: "Without a statement: money you have + money still coming in − rent/EMI − your normal daily spending × days left = what's left at month end. With a bank statement, FinTwin learns how you usually spend through a month (for example, how much is usually gone by the 15th) and predicts from that, which is more exact. Every answer has 'Numbers behind this' so you can check.",
      hi: "Statement ke bina: abhi ke paise + aane wale paise − rent/EMI − roz ka normal kharch × baaki din = mahine ke end mein bachega. Bank statement ke saath, FinTwin seekhta hai aap mahine mein kaise kharch karte ho (jaise 15 tarikh tak aam taur pe kitna jaata hai) aur usse predict karta hai, jo zyada sahi hai. Har jawab mein 'Numbers behind this' hota hai." },
    { id: "what_can", keys: /what can you do|help|features|kya kar sakte|kya karta|options/,
      en: "I can: tell you how much is safe to spend today, predict what's left at month end, tell you after each payment if it was fine, answer \"can I buy this?\", show where your money goes (with a statement), work out EMIs, explain money topics like SIP, CIBIL or fraud, and show your money in 15 years. English or Hinglish, your choice.",
      hi: "Main: aaj kitna safe kharch hai bata sakta hoon, month end mein kitna bachega predict kar sakta hoon, har payment ke baad bata sakta hoon sahi tha ya nahi, \"kya main ye le sakta hoon?\" ka jawab, paise kahan ja rahe hain (statement ke saath), EMI calculate, SIP, CIBIL ya fraud jaise topics samjha sakta hoon, aur 15 saal baad ke paise dikha sakta hoon. English ya Hinglish, jo aapko pasand." },
    { id: "greet", keys: /^(hi|hello|hey|hii+|namaste|namaskar|good (morning|evening|afternoon)|yo)\b/,
      en: "Hi! 👋 Ask me anything about your money, like \"How much will be left at month end?\", \"Can I buy a ₹5,000 phone?\" or \"What is a SIP?\"",
      hi: "Namaste! 👋 Apne paison ke baare mein kuch bhi pucho, jaise \"month end mein kitna bachega?\", \"kya main 5000 ka phone le sakta hoon?\" ya \"SIP kya hai?\"" },
    { id: "thanks", keys: /^(thanks|thank you|thx|shukriya|dhanyavad|ok thanks|great|nice|awesome|cool)\b/,
      en: "Happy to help! 😊 Add your payments as you go and I'll keep an eye on your month.",
      hi: "Khushi hui! 😊 Payments add karte raho, main aapke mahine pe nazar rakhunga." },
  ];

  // general topics go last so specific ones ("save income tax") win
  ["save", "loan", "budget"].forEach(id => { const i = TOPICS.findIndex(t => t.id === id); if (i >= 0) TOPICS.push(TOPICS.splice(i, 1)[0]); });
  function match(question) {
    const t = String(question || "").toLowerCase();
    for (const tp of TOPICS) if (tp.keys.test(t)) return tp;
    return null;
  }

  // "EMI for 5 lakh at 10% for 3 years", "90k loan 12% 12 months emi", "2 lakh 14% 2 saal emi kitni"
  function emi(question) {
    const t = String(question || "").toLowerCase().replace(/,/g, "");
    if (!/\bemi\b|instalment|installment|kist/.test(t)) return null;
    const rate = t.match(/(\d+(?:\.\d+)?)\s*(%|percent|pct)/);
    const dur = t.match(/(\d+)\s*(months?|mahine|mo\b|years?|yrs?|saal)/);
    const amt = t.replace(rate ? rate[0] : "", " ").replace(dur ? dur[0] : "", " ")
      .match(/(\d+(?:\.\d+)?)\s*(k\b|thousand|hazar|hazaar|l\b|lakhs?|lacs?|cr\b|crores?)?/);
    if (!amt || !rate || !dur) return null;
    let loan = parseFloat(amt[1]);
    const u = amt[2] || "";
    if (/^(k|thousand|haz)/.test(u)) loan *= 1000; else if (/^(l|lac|lakh)/.test(u)) loan *= 100000; else if (/^cr/.test(u)) loan *= 10000000;
    const months = /^(y|saal)/.test(dur[2]) ? parseInt(dur[1], 10) * 12 : parseInt(dur[1], 10);
    const r = parseFloat(rate[1]) / 1200;
    if (!(loan > 0) || !(months > 0) || months > 480 || r < 0 || r > 0.1) return null;
    const pay = r === 0 ? loan / months : loan * r * Math.pow(1 + r, months) / (Math.pow(1 + r, months) - 1);
    return { loan: Math.round(loan), ratePct: parseFloat(rate[1]), months, emi: Math.round(pay), totalPaid: Math.round(pay * months), interest: Math.round(pay * months - loan) };
  }
  function emiText(e, lang) {
    return lang === "Hinglish"
      ? `${inr(e.loan)} ka loan, ${e.ratePct}% saalana interest, ${e.months} mahine: EMI lagbhag ${inr(e.emi)} har mahine. Total ${inr(e.totalPaid)} wapas doge, yaani ${inr(e.interest)} sirf interest.`
      : `A loan of ${inr(e.loan)} at ${e.ratePct}% a year for ${e.months} months: EMI of about ${inr(e.emi)} a month. You'd pay back ${inr(e.totalPaid)} in total, so ${inr(e.interest)} is interest.`;
  }

  const KB = { TOPICS, match, emi, emiText };
  root.KB = KB;
  if (typeof module !== "undefined" && module.exports) module.exports = KB;
})(typeof window !== "undefined" ? window : globalThis);
