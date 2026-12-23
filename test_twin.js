// Checks the JavaScript twin against the Python twin's answers (reference.json)
const fs = require("fs"), T = require("./twin.js"), ref = require("./reference.json");
const lines = fs.readFileSync("../data/transaction.csv", "utf8").trim().split("\n").slice(1);
const tx = lines.map(l => { const [date, description, amount, type, category] = l.split(","); return { date, description, amount: +amount, type, category }; });
let fails = 0;
const eq = (name, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `\n   js: ${JSON.stringify(a)}\n   py: ${JSON.stringify(b)}`); };
const s = T.buildState(tx);
const up = [{ payment: "Exam form fee", amount: 500, due: "2026-12-20" }];
eq("greeting", T.greeting(s), ref.greeting);
eq("greeting hinglish strict", T.greeting(s, "Strict coach", "Hinglish"), ref.greeting_hi_strict);
const sf = T.safeToSpend(s, up);
eq("safe numbers", [sf.moneyLeft, sf.keptAside, sf.free, sf.perDay, sf.usualPerDay, sf.status, sf.daysLeft],
   [ref.safe.money_left_this_month, ref.safe.kept_aside, ref.safe.free_to_spend, ref.safe.safe_per_day, ref.safe.usual_per_day, ref.safe.status, ref.safe.days_left]);
eq("expected income", sf.expectedIncome, [{ from: "Tutoring income", amount: 2667, around: "15 Dec" }]);
eq("safe text", T.safeText(sf), ref.safe_text);
for (const k of ["goal", "purchase", "breakdown", "month"]) {
  const f = k === "goal" ? T.goalPlan(s, 40000, "laptop") : k === "purchase" ? T.purchaseCheck(s, 2500, "sneakers", 40000, "Laptop") : k === "breakdown" ? T.moneyBreakdown(s) : T.monthFacts(s);
  eq("reply " + k, T.replyText(k, f), ref.replies[k]);
}
for (const [d, a] of Object.entries(ref.alerts)) {
  const j = T.transactionAlert(s, a.amount, d, up);
  eq("alert " + d, [j.level, j.category, j.lines, j.perDayAfter], [a.level, a.category, a.lines, a.safe_per_day_after]);
}
const today = "2026-12-12";
const sms = [
  ["Rs.450.00 debited from A/c XX1234 on 12-12-26 to VPA swiggy@icici (UPI Ref No 6345)", [450, "expense", "swiggy@icici", "2026-12-12"]],
  ["Your A/c XX1234 is debited for INR 2,000.00 on 12/12/2026 and credited to raj.k@okaxis. UPI Ref 1234567.", [2000, "expense", "raj.k@okaxis", "2026-12-12"]],
  ["INR 59.00 spent on HDFC Bank Card x1234 at SPOTIFY on 2026-12-10. Avl bal INR 1,200", [59, "expense", "SPOTIFY", "2026-12-10"]],
  ["Rs 8000.00 credited to A/c XX1234 on 01-12-26 by UPI from PAPA@okhdfc. Avl Bal Rs 9100", [8000, "income", "PAPA@okhdfc", "2026-12-01"]],
  ["Sent Rs.120.00 From HDFC Bank A/C x1234 To CANTEEN On 12/12/26 Ref 6345", [120, "expense", "CANTEEN", "2026-12-12"]],
  ["Rs.99 paid to Mr. Sharma Stores via UPI", [99, "expense", "Mr Sharma Stores", "2026-12-12"]],
  ["Refund of Rs 200 credited to your account from AMAZON on 11-Dec-26", [200, "income", "AMAZON", "2026-12-11"]],
];
for (const [t, want] of sms) { const p = T.parseSms(t, today); eq("sms " + t.slice(0, 30), p && [p.amount, p.type, p.description, p.date], want); }
for (const t of ["123456 is your OTP for Rs 500 at FLIPKART.", "Rs 1500 will be debited on 15-12-26 for NETFLIX", "raj@okaxis has requested money Rs 999 from you", "Hello"])
  eq("sms ignored: " + t.slice(0, 25), T.parseSms(t, today), null);
const qs = { "How much can I spend today?": "safe", "Where is my money going?": "breakdown", "Should I buy ₹2,500 sneakers?": "purchase", "When can I buy a ₹40,000 laptop?": "goal", "How's my month?": "month", "Can I afford a ₹999/month gym?": "monthly_cost", "How is the weather?": "other" };
for (const [q, want] of Object.entries(qs)) eq("intent " + q, T.parseQuestion(q).intent, want);
// real-date mode: today after the data
const s2 = T.buildState(tx, "2026-12-23"); eq("today param", [s2.asOf, s2.forecast.daysLeft], ["2026-12-23", 8]);
eq("empty", T.buildState([]), null);
// first month only: a brand-new user
const fresh = [{ date: "2026-12-01", description: "Pocket money", amount: 8000, type: "income", category: "Pocket money" },
  { date: "2026-12-03", description: "Swiggy order", amount: 450, type: "expense", category: "Food delivery" },
  { date: "2026-12-05", description: "Recharge", amount: 299, type: "expense", category: "Recharge" }];
const fs1 = T.buildState(fresh, "2026-12-10");
const f1 = T.safeToSpend(fs1, []);
eq("first month safe", [fs1.firstMonth, f1.moneyLeft, f1.daysLeft, f1.perDay, f1.status], [true, 7251, 21, 345, "ok"]);
console.log("   ", T.greeting(fs1)); console.log("   ", T.safeText(f1));
const a1 = T.transactionAlert(fs1, 450, "Swiggy order", [], null, "English"); console.log("   ", a1.level, JSON.stringify(a1.lines));
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
