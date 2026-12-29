/*
 * kb_more.js - more money topics for FinTwin's built-in knowledge (loaded after kb.js).
 * Each topic: id, keys (exact words), q (example questions the ML model learns from), en, hi.
 * Plain, neutral explanations; no product names; no numbers that change every year.
 */
(function (root) {
  "use strict";
  const KB = root.KB || (typeof require !== "undefined" ? require("./kb.js") : null);
  if (!KB) return;
  const N_EN = " (General information, not financial advice.)", N_HI = " (General jaankari, financial advice nahi.)";

  const MORE = [
    { id: "repo_rate", keys: /repo rate|reverse repo|\brbi rate|interest rates? (go|going) up|rate hike|rate cut/,
      q: ["what is repo rate", "repo rate kya hai", "how does rbi rate affect my emi", "why did my loan interest go up", "rate cut ka matlab"],
      en: "The repo rate is the interest rate at which the RBI (India's central bank) lends money to banks. When it goes up, banks usually raise loan rates, so floating-rate EMIs can rise and FD rates often go up too. When it goes down, the opposite tends to happen. Check the RBI's website for the current rate.",
      hi: "Repo rate woh byaj dar hai jis pe RBI banks ko paisa udhaar deta hai. Ye badhta hai toh banks aksar loan ka byaj badhate hain, floating EMI badh sakti hai aur FD rate bhi badhte hain. Ghatta hai toh ulta hota hai. Current rate RBI ki website pe dekho." },
    { id: "rbi", keys: /\bwhat (is|does) (the )?rbi\b|reserve bank|rbi kya/,
      q: ["what does rbi do", "rbi kya karta hai", "what is reserve bank of india"],
      en: "The RBI (Reserve Bank of India) is India's central bank. It prints currency, sets the repo rate to control inflation, and regulates banks, UPI and payment apps. If a bank doesn't fix a complaint within 30 days, you can complain to the RBI Ombudsman at cms.rbi.org.in.",
      hi: "RBI (Reserve Bank of India) desh ka central bank hai. Ye note chhapta hai, mehngai control karne ke liye repo rate tay karta hai, aur banks, UPI aur payment apps ko regulate karta hai. Bank 30 din mein complaint solve na kare toh cms.rbi.org.in pe RBI Ombudsman ko complaint kar sakte ho." },
    { id: "gst_what", keys: /\bgst\b|goods and services tax/,
      q: ["what is gst", "gst kya hai", "why is gst added to my bill"],
      en: "GST (Goods and Services Tax) is a tax added to most things you buy, from restaurant bills to phones. Different items have different GST rates. The price on a bill often shows GST separately. Ask me something like \"18% GST on 1000\" to work it out.",
      hi: "GST (Goods and Services Tax) zyadatar cheezon pe lagne wala tax hai, restaurant bill se phone tak. Alag cheezon pe alag GST rate hota hai. Bill pe GST aksar alag dikhta hai. Mujhse pucho jaise \"18% GST on 1000\"." },
    { id: "demat", keys: /demat|trading account|broker account/,
      q: ["what is a demat account", "demat account kya hai", "how to start investing in shares", "do i need a demat account"],
      en: "A demat account holds your shares and other investments in electronic form, and a trading account lets you buy and sell them. You open both with a SEBI-registered broker, using your PAN, Aadhaar and bank details. Check the account opening fee, yearly maintenance charge and brokerage before choosing." + N_EN,
      hi: "Demat account mein aapke shares aur investments electronic form mein rehte hain, aur trading account se aap unhe khareedte-bechte ho. Dono SEBI-registered broker ke paas PAN, Aadhaar aur bank details se khulte hain. Chunne se pehle opening fee, saalana charge aur brokerage dekh lo." + N_HI },
    { id: "nav", keys: /\bnav\b|net asset value|expense ratio|exit load/,
      q: ["what is nav", "nav kya hota hai", "what is expense ratio", "what is exit load in mutual fund"],
      en: "NAV is the price of one unit of a mutual fund; a low NAV doesn't mean a fund is cheap or better. The expense ratio is the yearly fee the fund takes, so lower is better over time. An exit load is a charge if you sell within a set period. Compare these in the fund's documents." + N_EN,
      hi: "NAV mutual fund ki ek unit ka daam hai; kam NAV ka matlab sasta ya behtar fund nahi. Expense ratio fund ki saalana fees hai, kam ho toh lambe samay mein achha. Exit load ek charge hai agar tay samay se pehle becho. Ye sab fund ke documents mein compare karo." + N_HI },
    { id: "elss", keys: /\belss\b|tax saving (fund|mutual)|80c (invest|option)/,
      q: ["what is elss", "elss kya hai", "tax saving mutual fund", "how to save tax with mutual funds"],
      en: "ELSS (Equity Linked Savings Scheme) is a type of mutual fund that can be used for tax deductions under the old tax regime, with a lock-in period of a few years. It invests in shares, so its value goes up and down. Whether it helps you depends on your tax regime: check the latest rules on incometax.gov.in." + N_EN,
      hi: "ELSS ek mutual fund hai jo old tax regime mein tax deduction ke kaam aata hai, aur isme kuch saal ka lock-in hota hai. Ye shares mein lagta hai, isliye value upar-neeche hoti hai. Aapke liye faydemand hai ya nahi, ye aapke tax regime pe depend karta hai: latest rules incometax.gov.in pe dekho." + N_HI },
    { id: "hra", keys: /\bhra\b|house rent allowance|rent receipt/,
      q: ["what is hra", "hra kya hai", "how to claim hra", "do i need rent receipts"],
      en: "HRA (House Rent Allowance) is part of many salaries to help with rent. If you pay rent, part of it may be tax-free under the old tax regime. Keep rent receipts and your landlord's details, and give them to your employer when asked. Rules depend on your regime, so check with your HR or a CA.",
      hi: "HRA (House Rent Allowance) kai salaries ka hissa hota hai, rent ke liye. Agar aap rent dete ho, old tax regime mein iska kuch hissa tax-free ho sakta hai. Rent receipts aur landlord ki details rakho aur employer maange toh do. Rules regime pe depend karte hain, HR ya CA se pucho." },
    { id: "form16", keys: /form ?16|salary slip|payslip|ctc|in.?hand salary|take home/,
      q: ["what is form 16", "ctc vs in hand salary", "why is my in hand salary less than ctc", "salary slip kaise samjhe", "form 16 kya hai"],
      en: "CTC is everything your employer spends on you; in-hand salary is what reaches your bank after deductions like PF, professional tax and income tax (TDS). Your salary slip lists each part. Form 16 is the yearly certificate from your employer showing your salary and the tax deducted, which you use to file your return.",
      hi: "CTC woh sab hai jo company aap pe kharch karti hai; in-hand salary woh hai jo PF, professional tax aur TDS katne ke baad bank mein aati hai. Salary slip mein har hissa likha hota hai. Form 16 company ka saalana certificate hai jisme salary aur kata hua tax hota hai, return file karne mein kaam aata hai." },
    { id: "pan_kyc", keys: /\bpan card|\bpan\b.*(link|need|kya)|aadhaar link|bank kyc|re.?kyc|full kyc/,
      q: ["why do i need pan card", "pan aadhaar link", "bank asking for kyc update", "what is re kyc", "pan card kyu chahiye"],
      en: "PAN is your tax ID, needed for opening bank and investment accounts, big purchases and filing taxes. Banks periodically ask for KYC updates; do it only through your bank's official app, website or branch. Never through a link or a caller. A genuine bank will never ask for your OTP, PIN or password.",
      hi: "PAN aapka tax ID hai, bank aur investment accounts, bade purchase aur tax file karne ke liye chahiye. Bank kabhi kabhi KYC update maangta hai; ye sirf bank ke official app, website ya branch se karo, kisi link ya call se nahi. Asli bank kabhi OTP, PIN ya password nahi maangta." },
    { id: "nominee", keys: /nominee|nomination|if i die|mere baad paise/,
      q: ["what is a nominee", "nominee kya hota hai", "should i add a nominee", "who gets my money if i die"],
      en: "A nominee is the person who receives your money in a bank account, FD, insurance or investment if something happens to you. Adding one is free and avoids a lot of paperwork for your family. Check that every account and policy has a nominee and that their details are up to date.",
      hi: "Nominee woh vyakti hai jise aapke na rehne pe bank account, FD, insurance ya investment ka paisa milta hai. Nominee jodna free hai aur parivaar ka bahut kaagazi kaam bachata hai. Check karo ki har account aur policy mein nominee ho aur details sahi hon." },
    { id: "transfers", keys: /\bneft\b|\brtgs\b|\bimps\b|ifsc|bank transfer (time|kab)|transfer kaise/,
      q: ["difference between neft rtgs imps", "what is ifsc code", "how long does neft take", "imps kya hai", "bank transfer kaise kare"],
      en: "NEFT, RTGS and IMPS are ways to send money between bank accounts. IMPS is instant and works 24×7; NEFT settles in batches through the day; RTGS is for large amounts. UPI is the easiest for everyday payments. The IFSC code identifies the bank branch; double-check the account number before sending, since wrong transfers are hard to reverse.",
      hi: "NEFT, RTGS aur IMPS bank accounts ke beech paise bhejne ke tareeke hain. IMPS turant aur 24×7 chalta hai; NEFT din bhar batches mein settle hota hai; RTGS bade amount ke liye hai. Roz ke payment ke liye UPI sabse aasaan hai. IFSC code bank branch ki pehchaan hai; bhejne se pehle account number dobara check karo, galat transfer wapas lena mushkil hai." },
    { id: "upi_tips", keys: /upi lite|upi (limit|pin|safe|tips|failed|pending)|payment (failed|pending)|paise kat gaye par/,
      q: ["upi payment failed but money deducted", "what is upi lite", "is upi safe", "upi pin kisi ko bata sakte hai", "payment pending what to do"],
      en: "If a UPI payment failed but money was deducted, it's usually reversed automatically within a few working days; if not, raise a complaint in your UPI app and then with your bank. UPI Lite lets you make small payments faster from a small wallet balance. Keep UPI safe: your PIN is only for sending money, never for receiving.",
      hi: "Agar UPI payment fail hua par paise kat gaye, aam taur pe kuch working days mein apne aap wapas aa jaate hain; na aayein toh UPI app mein complaint karo, phir bank mein. UPI Lite chhote payments jaldi karne ke liye ek chhota wallet hai. Dhyan rakho: PIN sirf paise bhejne ke liye hai, lene ke liye kabhi nahi." },
    { id: "cheque", keys: /cheque|check bounce|cheque bounce/,
      q: ["what happens if a cheque bounces", "cheque bounce ho gaya", "how to write a cheque safely"],
      en: "A cheque bounces if there isn't enough money in the account or details don't match; banks charge a fee and repeated bounces can have legal consequences. When writing one, fill the amount in words and numbers, cross it for account payee, and keep the space after the amount closed.",
      hi: "Cheque tab bounce hota hai jab account mein paise kam hon ya details match na karein; bank fees lagata hai aur baar baar bounce hone pe legal problem ho sakti hai. Likhte waqt amount shabdon aur numbers dono mein likho, 'account payee' cross karo, aur amount ke baad jagah khaali mat chhodo." },
    { id: "bank_charges", keys: /minimum balance|bank charges|account charges|penalty for balance|zero balance/,
      q: ["minimum balance penalty", "why did my bank cut money", "bank charges kyu kate", "zero balance account kya hai"],
      en: "Many savings accounts charge a penalty if your average balance falls below a minimum, plus fees for SMS alerts, cards or extra ATM use. Check your statement for these charges. A zero-balance or basic savings account avoids the minimum balance rule if you can't keep it up.",
      hi: "Kai savings accounts mein average balance minimum se kam hone pe penalty lagti hai, saath mein SMS, card ya extra ATM ki fees. Statement mein ye charges check karo. Minimum balance na rakh pao toh zero-balance ya basic savings account se ye problem nahi hoti." },
    { id: "overdraft", keys: /overdraft|\bod\b facility|credit line/,
      q: ["what is overdraft", "overdraft kya hai", "is overdraft better than personal loan"],
      en: "An overdraft lets you spend more than your account balance up to a limit, and you pay interest only on what you use, for as long as you use it. It can be cheaper than a personal loan for short gaps, but the interest is still high, so use it briefly and pay it back fast." + N_EN,
      hi: "Overdraft se aap balance se zyada ek limit tak kharch kar sakte ho, aur byaj sirf utne pe jitna use karo, jitne din use karo. Chhote gap ke liye personal loan se sasta ho sakta hai, par byaj phir bhi zyada hai, isliye kam samay ke liye use karo aur jaldi chukao." + N_HI },
    { id: "bnpl", keys: /bnpl|buy now pay later|pay later|paylater|simpl|lazypay/,
      q: ["is buy now pay later safe", "pay later kya hai", "should i use bnpl", "pay later ka bill nahi bhara"],
      en: "Buy Now Pay Later lets you shop now and pay later, often in instalments. It's a loan: missing a payment brings late fees and can hurt your credit score. It also makes overspending easy. If you use it, treat it like spending today: add it in FinTwin so your safe-to-spend stays honest.",
      hi: "Buy Now Pay Later mein abhi khareedo, baad mein bharo, aksar kiston mein. Ye ek loan hai: payment chhuta toh late fees aur credit score kharab ho sakta hai. Isse zyada kharch karna bhi aasaan ho jata hai. Use karo toh ise aaj ka kharch maano aur FinTwin mein add karo." },
    { id: "gold_loan", keys: /gold loan|loan against gold|sone pe loan/,
      q: ["what is a gold loan", "gold loan lena chahiye", "sone pe loan kaise milta hai"],
      en: "A gold loan gives you money against your gold jewellery, usually quickly and at a lower rate than a personal loan. If you can't repay, the lender can sell the gold. Borrow only what you can repay, compare the interest and charges, and keep the receipt for your jewellery." + N_EN,
      hi: "Gold loan mein sone ke zevar ke badle paisa milta hai, aam taur pe jaldi aur personal loan se kam byaj pe. Na chuka pao toh lender sona bech sakta hai. Utna hi lo jitna chuka sako, byaj aur charges compare karo, aur zevar ki receipt sambhal ke rakho." + N_HI },
    { id: "prepay", keys: /prepay|pre.?pay|part payment|foreclose|close (my )?loan early|loan jaldi/,
      q: ["should i prepay my home loan or invest", "prepay loan or invest", "loan jaldi chukau ya invest karu", "what is part payment of loan"],
      en: "Prepaying a loan gives a 'guaranteed return' equal to its interest rate, so it usually makes sense for costly loans (credit cards, personal loans) first. For cheaper loans like a home loan, people weigh prepaying against investing, after keeping an emergency fund. Check for prepayment charges and ask the bank to reduce the tenure or the EMI." + N_EN,
      hi: "Loan jaldi chukana uske byaj jitna 'pakka return' deta hai, isliye pehle mehenge loans (credit card, personal loan) chukana aam taur pe samajhdaari hai. Home loan jaise saste loan mein log emergency fund rakhne ke baad prepay aur invest ko tolte hain. Prepayment charges check karo aur bank se tenure ya EMI kam karne ko kaho." + N_HI },
    { id: "rent_buy", keys: /rent (or|vs) buy|buy a (house|flat|home)|ghar (lu|kharid|lena)|should i buy a house/,
      q: ["should i rent or buy a house", "ghar kharidu ya rent pe rahu", "when should i buy a flat", "is buying a home a good idea"],
      en: "Buying makes sense when you plan to stay for many years, have a down payment saved, and the EMI is comfortable (many people aim to keep all EMIs under about a third of income). Renting keeps you flexible and avoids a big loan. Compare total yearly cost (EMI + maintenance vs rent) and keep an emergency fund either way." + N_EN,
      hi: "Ghar khareedna tab theek hai jab kai saal wahin rehna ho, down payment bacha ho, aur EMI aaram se bhari ja sake (log saari EMIs income ke ek-tihaai se kam rakhte hain). Rent pe rehna flexible hai aur bada loan nahi lena padta. Saalana total kharch (EMI + maintenance vs rent) compare karo aur dono mein emergency fund rakho." + N_HI },
    { id: "car_loan", keys: /car loan|bike loan|vehicle loan|gaadi (loan|kharid)/,
      q: ["should i take a car loan", "bike loan lena chahiye", "how much car can i afford"],
      en: "A vehicle loses value every year, so keep the loan small and short. A common guide: make a solid down payment, keep the EMI well within your budget, and include fuel, insurance and maintenance in the monthly cost. Try \"what if I buy a ₹90,000 bike on EMI\" to see both lives.",
      hi: "Gaadi ki value har saal ghatti hai, isliye loan chhota aur kam samay ka rakho. Aam rule: achha down payment do, EMI budget mein aaram se aaye, aur petrol, insurance, maintenance bhi monthly kharch mein jodo. \"what if I buy a ₹90,000 bike on EMI\" try karo, dono zindagiyaan dikhega." },
    { id: "edu_loan", keys: /education loan|student loan|study loan|padhai ka loan/,
      q: ["how does an education loan work", "education loan kaise milta hai", "should i take a student loan"],
      en: "An education loan pays for fees and sometimes living costs, and repayment usually starts after your course ends plus a short gap. Interest may build up during study. Compare interest rates, collateral needs and moratorium terms, and borrow only what the course really needs." + N_EN,
      hi: "Education loan fees aur kabhi kabhi rehne ka kharch deta hai, aur chukana aam taur pe course khatam hone ke kuch baad shuru hota hai. Padhai ke dauraan byaj jud sakta hai. Byaj dar, collateral aur moratorium compare karo, aur sirf utna lo jitna course ko sach mein chahiye." + N_HI },
    { id: "debt_methods", keys: /snowball|avalanche|many loans|multiple loans|bahut (saare )?loan|debt free|karz se/,
      q: ["how to become debt free", "i have many loans what to do", "snowball vs avalanche", "karz se kaise niklu"],
      en: "List every debt with its balance, interest rate and minimum payment. Pay the minimum on all, then put every extra rupee on one: the highest interest rate first (avalanche, saves the most) or the smallest balance first (snowball, quick wins). Stop adding new debt, and talk to the lender early if you can't pay.",
      hi: "Har karz likho: balance, byaj dar aur minimum payment. Sab ka minimum bharo, phir har extra rupaya ek pe lagao: sabse zyada byaj wala pehle (avalanche, sabse zyada bachat) ya sabse chhota balance pehle (snowball, jaldi jeet). Naya karz mat lo, aur na bhar pao toh lender se jaldi baat karo." },
    { id: "net_worth", keys: /net worth|kitna amir|how rich am i|assets and liabilities/,
      q: ["what is net worth", "how to calculate my net worth", "net worth kya hota hai"],
      en: "Net worth = everything you own (bank balance, investments, gold, property) minus everything you owe (loans, card dues). It's the best single number to track over years: if it grows, you're moving forward even when one month is tight.",
      hi: "Net worth = jo kuch aapke paas hai (bank balance, investments, sona, property) minus jo aap pe udhaar hai (loans, card ka bill). Saalon tak track karne ka sabse achha number: badh raha hai toh aap aage badh rahe ho, chahe koi mahina tight ho." },
    { id: "retirement", keys: /retire|retirement|pension plan|budhape|budhapa/,
      q: ["how to plan for retirement", "retirement ke liye kitna chahiye", "when should i start saving for retirement", "pension plan kaise banaye"],
      en: "The earlier you start, the less you need to save each month, because growth compounds over decades. A simple start: build an emergency fund, use long-term options like EPF, PPF or NPS, and raise your saving every time your income rises. Try \"talk to future me\" to see where your habits lead." + N_EN,
      hi: "Jitna jaldi shuru karo, har mahine utna kam bachana padta hai, kyunki saalon mein compounding hoti hai. Simple shuruaat: emergency fund banao, EPF, PPF ya NPS jaise lambe options use karo, aur har income badhne pe saving badhao. \"talk to future me\" try karo." + N_HI },
    { id: "compounding", keys: /compounding|compound interest kya|power of compound|what is compound interest/,
      q: ["what is compound interest", "compounding kya hai", "how does compounding work"],
      en: "Compounding means you earn returns on your returns. ₹10,000 growing 10% a year becomes ₹11,000, then ₹12,100, and so on: the growth itself grows. Time matters more than amount, which is why starting early helps so much. Ask me \"compound interest on 50000 at 8% for 5 years\" to try it.",
      hi: "Compounding matlab return pe bhi return milna. ₹10,000 pe 10% saalana: ₹11,000, phir ₹12,100, aise hi badhta hai. Amount se zyada time maayne rakhta hai, isliye jaldi shuru karna itna faydemand hai. Pucho \"compound interest on 50000 at 8% for 5 years\"." },
    { id: "cagr", keys: /\bcagr\b|annuali[sz]ed return|xirr/,
      q: ["what is cagr", "cagr kya hai", "what is xirr"],
      en: "CAGR is the average yearly growth rate over a period, as if it grew steadily every year. XIRR does the same for investments with many dates, like a SIP. They're useful for comparing options, but past returns don't promise future ones.",
      hi: "CAGR ek period mein average saalana growth rate hai, jaise har saal barabar badha ho. XIRR yahi SIP jaise kai dates wale investments ke liye karta hai. Compare karne mein kaam aate hain, par purana return aage ki guarantee nahi." },
    { id: "diversify", keys: /diversif|all eggs|risk kam|spread (my )?money|where to invest/,
      q: ["where should i invest", "how to diversify", "kaha invest karu", "how to reduce investment risk"],
      en: "Diversifying means not putting all your money in one place, so one fall doesn't sink everything. Many people keep an emergency fund in safe places, then spread long-term money across different kinds of investments based on their goals and how much ups and downs they can handle. A SEBI-registered adviser can help with a personal plan." + N_EN,
      hi: "Diversify matlab saara paisa ek jagah na lagana, taaki ek giravat sab na dubo de. Log emergency fund safe jagah rakhte hain, phir lambe samay ka paisa apne goals aur risk sehne ki kshamta ke hisaab se alag alag investments mein baant-te hain. Personal plan ke liye SEBI-registered adviser madad kar sakta hai." + N_HI },
    { id: "crypto", keys: /crypto|bitcoin|ethereum|nft/,
      q: ["should i invest in crypto", "bitcoin lena chahiye", "is crypto safe"],
      en: "Crypto prices can rise or fall very sharply, and the rules and taxes around it in India are strict and can change. Treat it as very high risk: never invest borrowed money or your emergency fund, and be wary of anyone promising sure returns, which is a common scam." + N_EN,
      hi: "Crypto ke daam bahut tezi se upar-neeche hote hain, aur India mein iske rules aur tax sakht hain aur badal sakte hain. Ise bahut high risk maano: udhaar ka paisa ya emergency fund kabhi mat lagao, aur 'pakka return' ka vaada karne walon se bacho, ye aam scam hai." + N_HI },
    { id: "first_salary", keys: /first salary|pehli salary|first job|new job money/,
      q: ["what to do with my first salary", "pehli salary ka kya karu", "i got my first job how to manage money"],
      en: "Congrats on the first salary! 🎉 A simple plan: celebrate a little, then set up an automatic saving the day salary arrives, start an emergency fund, get health cover if your employer doesn't give enough, and avoid taking EMIs in the first months. Answer FinTwin's 4 quick questions to see your daily safe-to-spend.",
      hi: "Pehli salary ki badhai! 🎉 Simple plan: thoda celebrate karo, phir salary aate hi automatic saving set karo, emergency fund shuru karo, company ka health cover kam ho toh apna lo, aur shuru ke mahino mein EMI mat lo. FinTwin ke 4 sawaal answer karo, roz ka safe kharch dikhega." },
    { id: "wedding", keys: /wedding|shaadi|marriage (budget|expense)/,
      q: ["how to plan a wedding budget", "shaadi ka budget kaise banaye", "how much to save for marriage"],
      en: "Set the total first, then split it (venue, food, clothes, jewellery, gifts) and keep 10% spare for surprises. Start saving a fixed amount every month well ahead, and avoid personal loans for wedding costs. Ask me \"how to save 3 lakh in 12 months\" to get a monthly target.",
      hi: "Pehle total tay karo, phir baanto (venue, khana, kapde, zevar, gifts) aur 10% achanak kharch ke liye rakho. Kaafi pehle se har mahine fixed amount bachao, aur shaadi ke liye personal loan se bacho. Pucho \"12 mahine mein 3 lakh kaise bachau\", monthly target milega." },
    { id: "festival", keys: /diwali|festival|tyohar|holi|eid|christmas|new year (spend|party)/,
      q: ["how to plan diwali spending", "festival mein kharcha kaise control kare", "diwali ke liye kitna bachau"],
      en: "Festivals are predictable, so plan them: note what you spent last year, save a little every week for 6–8 weeks before, and set a gift and shopping limit. Sales make it easy to overspend, so add each payment to FinTwin as you go and watch your safe-to-spend.",
      hi: "Tyohar pehle se pata hote hain, toh plan karo: pichle saal ka kharch dekho, 6–8 hafte pehle se har hafte thoda bachao, aur gifts aur shopping ki limit rakho. Sale mein zyada kharch aasaan hai, isliye har payment FinTwin mein add karte raho aur safe-to-spend dekho." },
    { id: "impulse", keys: /impulse|overspend|shopping addiction|control (my )?spending|bahut kharch|online shopping zyada/,
      q: ["how to stop impulse buying", "i spend too much on online shopping", "kharcha control nahi hota", "how to control my spending"],
      en: "Try these: wait 24 hours before buying anything non-essential, remove saved cards from shopping apps, unsubscribe from sale emails, and set a weekly 'fun money' amount. After each payment, FinTwin tells you if it was fine or not, which helps you notice patterns.",
      hi: "Ye try karo: gair-zaroori cheez khareedne se pehle 24 ghante ruko, shopping apps se saved cards hatao, sale emails band karo, aur hafte ka 'fun money' fixed rakho. Har payment ke baad FinTwin batata hai sahi tha ya nahi, isse pattern samajh aata hai." },
    { id: "side_income", keys: /side income|extra income|earn more|part time|freelanc|paise kaise kamaye|kamai badhaye/,
      q: ["how to earn extra income", "side income kaise kare", "part time job ideas", "paise kaise kamaye"],
      en: "Common ways: freelancing your skills (writing, design, coding, tutoring), part-time work, selling things you no longer use, or growing your main income through a skill or certification. Avoid schemes that ask you to pay first or promise easy money, as they're usually scams. Track side income in FinTwin as money in.",
      hi: "Aam tareeke: apni skill se freelancing (writing, design, coding, tuition), part-time kaam, purani cheezein bechna, ya kisi skill/certification se main income badhana. Pehle paise maangne wali ya 'aasaan kamai' wali schemes se bacho, aksar scam hoti hain. Side income FinTwin mein 'money in' mein add karo." },
    { id: "goals", keys: /financial goal|money goal|set a goal|goal kaise|target kaise/,
      q: ["how to set financial goals", "financial goal kaise banaye", "how to plan my savings goals"],
      en: "Make each goal specific: what, how much, by when (\"₹60,000 laptop in 10 months\"). Divide the amount by the months to get a monthly target, keep short-term goal money somewhere safe, and review every few months. Ask me \"how to save 60000 in 10 months\".",
      hi: "Har goal clear banao: kya, kitna, kab tak (\"10 mahine mein ₹60,000 ka laptop\"). Amount ko mahino se divide karo, monthly target mil jayega; chhote goals ka paisa safe jagah rakho aur kuch mahino mein review karo. Pucho \"10 mahine mein 60000 kaise bachau\"." },
    { id: "cash_upi", keys: /cash or upi|cash vs|use cash|cash mein kharch/,
      q: ["should i use cash or upi", "cash se kharch kam hota hai kya", "does using cash help save"],
      en: "Some people spend less with cash because they see it leave. UPI is easier to track. Whichever you use, the key is noticing every spend: add cash payments to FinTwin by typing something like \"200 cash on vegetables\".",
      hi: "Kuch log cash se kam kharch karte hain kyunki paisa jaata dikhta hai. UPI track karna aasaan hai. Jo bhi use karo, har kharch pe nazar zaroori hai: cash payment FinTwin mein type karo jaise \"200 cash on vegetables\"." },
    { id: "savings_account", keys: /savings account|which bank|bank account kholna|interest on savings/,
      q: ["which savings account is best", "savings account kaise khole", "how much interest does a savings account give"],
      en: "Look at four things: minimum balance rules, the bank's app and customer service, ATM access near you, and the interest rate (it changes, so check the bank's website). A savings account is for day-to-day money and your emergency fund, not long-term growth." + N_EN,
      hi: "Chaar cheezein dekho: minimum balance ke rules, bank ka app aur customer service, paas mein ATM, aur interest rate (badalta hai, bank ki website pe dekho). Savings account roz ke paise aur emergency fund ke liye hai, lambi growth ke liye nahi." + N_HI },
  ];

  // specific topics go before the general ones (e.g. "prepay my home loan" before "loan")
  const fraud = KB.TOPICS.findIndex(t => t.id === "fraud");
  KB.TOPICS.splice(fraud + 1, 0, ...MORE);
  KB.SPECIFIC = new Set(MORE.map(t => t.id).concat(["fraud", "sip", "cibil", "emergency", "fd", "ppf", "stocks", "credit_card", "insurance", "gold", "inflation", "tax", "split", "subscriptions", "statement_how", "privacy", "how_predict"]));
  KB.MORE = MORE;

  // Search across every answer: for wordings the ML model hasn't seen (a tiny BM25)
  const STOP = new Set("a an the is are am i me my to of in on for and or what how do does can should will be it this that with you your kya hai hain ka ki ke ko se me mein main mai mera meri kaise kitna kitne karu kare karna".split(" "));
  const words = s => String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));
  let index = null;
  function build() {
    const docs = KB.TOPICS.filter(t => !["greet", "thanks", "what_can"].includes(t.id)).map(t => ({ t, w: words([t.id.replace(/_/g, " "), (t.q || []).join(" "), (t.q || []).join(" "), t.en].join(" ")) }));
    const df = new Map(); docs.forEach(d => new Set(d.w).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
    const avg = docs.reduce((a, d) => a + d.w.length, 0) / docs.length;
    index = { docs, df, avg, N: docs.length };
  }
  KB.search = function (q) {
    if (!index) build();
    const qs = [...new Set(words(q))];
    if (!qs.length) return null;
    let best = null, second = 0;
    index.docs.forEach(d => {
      const tf = new Map(); d.w.forEach(w => tf.set(w, (tf.get(w) || 0) + 1));
      let s = 0, hits = 0;
      qs.forEach(w => { const f = tf.get(w); if (!f) return; hits++; const idf = Math.log(1 + (index.N - index.df.get(w) + 0.5) / (index.df.get(w) + 0.5)); s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.w.length / index.avg)); });
      if (best == null || s > best.s) { second = best ? best.s : 0; best = { t: d.t, s, hits }; } else if (s > second) second = s;
    });
    if (!best || best.hits < Math.min(2, qs.length) || best.s < 3 || best.s < second * 1.15) return null;
    return best.t;
  };
})(typeof window !== "undefined" ? window : globalThis);
