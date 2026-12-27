// Checks future.js: the 15-year projection (same numbers as the spreadsheet), Two Lives and the "what if" reader.
const F = require("./future.js");
let failed = 0;
const ok = (name, cond, got) => { if (!cond) { failed++; console.log("FAIL", name, got === undefined ? "" : JSON.stringify(got)); } };
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1);

const base = { income: 50000, spend: 42000 };
const likely = { incomeGrowth: 8, priceGrowth: 6, savingsReturn: 7 };

// 1. Projection matches the spreadsheet (careful 5/7/5, likely 8/6/7, good 10/5/9)
const p = F.project(base, likely);
const row = y => p.rows[y - 1];
ok("15 rows", p.rows.length === 15, p.rows.length);
ok("likely y1", near(row(1).likely, 99140.68), row(1).likely);
ok("likely y10", near(row(10).likely, 2729164.80), row(10).likely);
ok("likely y15", near(row(15).likely, 6817883.68), row(15).likely);
ok("careful y10", near(row(10).careful, 807630.05), row(10).careful);
ok("careful y15", near(row(15).careful, 708895.98), row(15).careful);
ok("good y15", near(row(15).good, 13158144.09), row(15).good);
ok("careful peaks at year 12", p.carefulPeakYear === 12, p.carefulPeakYear);
ok("no shortfall in likely", p.shortYear.likely === null, p.shortYear);

// 2. A ₹3,000/month cut = the spreadsheet's "Likely + cut" column
const cut = F.twoLives(base, likely, { kind: "monthly", amount: -3000 });
ok("cut y10", near(cut.with.rows[9].likely, 3391080.84), cut.with.rows[9].likely);
ok("cut y15", near(cut.with.rows[14].likely, 8186368.62), cut.with.rows[14].likely);

// 3. EMI maths: ₹90,000 over 12 months at 12% ≈ ₹7,996 a month (standard formula)
const emi = F.emiPayment(90000, 12, 0.12);
ok("emi formula", near(emi, 7996.39, 0.01), emi);
const bike = F.twoLives(base, likely, { kind: "emi", amount: 90000, months: 12 });
ok("emi total", near(bike.emiTotal, emi * 12, 0.01), bike.emiTotal);
ok("emi interest", near(bike.interestPaid, emi * 12 - 90000, 0.01), bike.interestPaid);
ok("bike costs more than its price by year 15", bike.without.rows[14].likely - bike.with.rows[14].likely > 90000);

// 4. One-time buy hurts less than the same price on EMI (no interest)
const cash = F.twoLives(base, likely, { kind: "once", amount: 90000 });
ok("cash < emi cost", cash.with.rows[14].likely > bike.with.rows[14].likely);

// 5. Spending more than earning -> shortfall year and a warning
const tight = F.futureFacts({ income: 30000, spend: 31000 }, likely, 2026, 3);
ok("tight warning", /spend as much as you earn/.test(tight.facts.warning), tight.facts.warning);
ok("tight short year 1", tight.projection.shortYear.likely === 1, tight.projection.shortYear);
// Saving a little, but prices outgrow income -> careful case runs short later
const slow = F.project({ income: 30000, spend: 28000 }, { incomeGrowth: 4, priceGrowth: 7, savingsReturn: 6 });
ok("slow careful short", slow.shortYear.careful !== null && slow.shortYear.careful > 1, slow.shortYear);

// 6. Facts + words use the lakh strings, nothing invented
const ff = F.futureFacts(base, likely, 2026, 3);
ok("future year", ff.facts.futureYear === 2041, ff.facts.futureYear);
ok("lakh 15", ff.facts.savings["in 15 years"].likely === "₹68.2 lakh", ff.facts.savings["in 15 years"]);
ok("crore good", ff.facts.savings["in 15 years"].good === "₹1.32 crore", ff.facts.savings["in 15 years"].good);
ok("careful warning", /after year 12/.test(ff.facts.warning || ""), ff.facts.warning);
const ft = F.futureText(ff.facts, "English");
ok("text has numbers", ft.includes("₹68.2 lakh") && ft.includes("₹7.1 lakh") && ft.includes("2041"), ft);
const ftHi = F.futureText(ff.facts, "Hinglish");
ok("hinglish", ftHi.includes("saal"), ftHi);

const cf = F.twoLivesFacts(base, likely, { kind: "monthly", amount: -3000, label: "₹3,000 a month less spending" }, 2026, 3);
ok("cut is good", cf.facts.good === true && cf.facts.gainIn15Years === "₹13.7 lakh", cf.facts);
ok("cut text", F.twoLivesText(cf.facts, "English").includes("₹13.7 lakh"), F.twoLivesText(cf.facts, "English"));
const bf = F.twoLivesFacts(base, likely, F.parseWhatIf("what if I buy a 90k bike on EMI"), 2026, 3);
ok("bike emi line", /₹7,996 a month for 12 months/.test(bf.facts.emi), bf.facts.emi);
ok("bike text", /two lives/.test(F.twoLivesText(bf.facts, "English")) && /EMI would be/.test(F.twoLivesText(bf.facts, "English")), F.twoLivesText(bf.facts, "English"));

// 7. Reading "what if" questions
const W = q => F.parseWhatIf(q);
let d = W("What if I buy a ₹90,000 bike on EMI?");
ok("bike emi", d.kind === "emi" && d.amount === 90000 && d.months === 12 && d.item === "bike", d);
d = W("what if i take a 1.5 lakh car loan for 3 years");
ok("car loan", d.kind === "emi" && d.amount === 150000 && d.months === 36 && d.item === "car", d);
d = W("what if I pay an EMI of 4000 per month for 24 months for a phone");
ok("emi monthly", d.kind === "emi" && d.monthly === 4000 && d.months === 24, d);
d = W("what if I spend 3000 less on food delivery every month");
ok("cut", d.kind === "monthly" && d.amount === -3000, d);
d = W("what if my rent goes up by 8k a month");
ok("rent up", d.kind === "monthly" && d.amount === 8000, d);
d = W("what if I buy a 25k phone");
ok("once", d.kind === "once" && d.amount === 25000 && d.item === "phone", d);
d = W("what if I save 5,000 a month");
ok("save", d.kind === "monthly" && d.amount === -5000, d);
ok("no amount", W("what if I quit my job") === null);
ok("isFuture", F.isFuture("Talk to future me") && F.isFuture("where will I be in 10 years") && F.isFuture("What if I buy a bike") && !F.isFuture("How much can I spend today?"));

// 8. Retired defaults: pension grows slowly
ok("retired", F.defaults("retired").incomeGrowth === 3 && F.defaults("student").incomeGrowth === 8);

console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
