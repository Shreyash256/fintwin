/*
 * FinTwin AI chat: a small server between the app and Claude.
 * - Keeps the Claude API key secret (set ANTHROPIC_API_KEY in Netlify → Site configuration → Environment variables).
 * - Answers money questions only, with FinTwin's own numbers (the app sends them as FACTS).
 * - Limits: short questions, short answers, and a daily cap per visitor, so costs stay tiny.
 * Optional settings: FINTWIN_MODEL (default claude-haiku-5-5), FINTWIN_DAILY_LIMIT (default 40), FINTWIN_SITE (your site address, to block other sites).
 */
const MODEL = () => process.env.FINTWIN_MODEL || "claude-haiku-5-5";
const DAILY = () => Number(process.env.FINTWIN_DAILY_LIMIT || 40);
const seen = new Map();   // visitor -> {day, n}  (per server copy; the app has its own daily limit too)

const SYSTEM = (lang, future) => `You are FinTwin, a friendly AI money assistant for people in India (students, salaried, self-employed, retired). Reply in ${lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English"}.
${future ? "In this reply, speak as the user's future self from the year given in FACTS, warmly, using \"we\" and \"us\".\n" : ""}SCOPE: Only personal finance and money: budgeting, saving, spending, bills, rent, EMIs, loans, credit cards, credit score, UPI and banking, scams and fraud, insurance as a money topic, investing concepts (SIP, mutual funds, FD, PPF, stocks, gold), taxes in general terms, and the user's own numbers. A question that mixes money with another area (a hospital bill, school fees, a wedding budget) is fine: answer the money part. For anything else (health or medical advice, sports, movies, politics, coding, homework, relationships), reply in one friendly sentence that you only help with money, and suggest one money question they could ask.
NUMBERS: The app's code has calculated the user's numbers and gives them in FACTS. Use only those numbers for anything about the user's own money; never invent, estimate or recalculate them. If FACTS doesn't have a number you'd need, say what they should add (their bank statement or the 4 quick questions). For general examples you may use simple illustrative numbers, clearly marked as examples.
SAFETY: Never name or recommend specific funds, stocks, loans, credit cards, insurance policies or apps. Explain concepts neutrally and say it's general information, not financial advice. Don't state current interest rates or tax slabs from memory; point to the official source. If someone mentions fraud or money stolen, tell them to call 1930 or use cybercrime.gov.in and contact their bank right away. Never ask for or accept OTPs, PINs or passwords.
STYLE: Warm, short and clear: under 120 words, plain text, no markdown headings or tables. A light emoji is fine.`;

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "use POST" });
  const site = process.env.FINTWIN_SITE;
  const origin = req.headers.get("origin") || "";
  if (site && origin && !origin.startsWith(site)) return json(403, { error: "not allowed" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json(503, { error: "ai_not_set_up" });

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: "bad json" }); }
  const question = str(body.question, 500).trim();
  if (!question) return json(400, { error: "empty question" });
  const facts = body.facts && typeof body.facts === "object" ? JSON.stringify(body.facts).slice(0, 6000) : "{}";
  const draft = str(body.draft, 1200);
  const lang = body.lang === "Hinglish" ? "Hinglish" : "English";
  const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
    .map(m => ({ role: m && m.who === "me" ? "user" : "assistant", content: str(m && m.text, 600) }))
    .filter(m => m.content);

  // daily cap per visitor
  const who = (context && context.ip) || req.headers.get("x-nf-client-connection-ip") || "anon";
  const day = new Date().toISOString().slice(0, 10), rec = seen.get(who);
  if (rec && rec.day === day && rec.n >= DAILY()) return json(429, { error: "daily_limit" });
  seen.set(who, rec && rec.day === day ? { day, n: rec.n + 1 } : { day, n: 1 });
  if (seen.size > 5000) seen.clear();

  // the conversation must start with the user and alternate
  const msgs = [];
  history.forEach(m => { if (!msgs.length && m.role !== "user") return; if (msgs.length && msgs[msgs.length - 1].role === m.role) msgs[msgs.length - 1].content += "\n" + m.content; else msgs.push(m); });
  if (msgs.length && msgs[msgs.length - 1].role === "user") msgs.pop();   // the current question goes last, with its facts
  msgs.push({ role: "user", content: `${question}\n\nFACTS (from FinTwin's code): ${facts}${draft ? `\nA correct short answer you may improve: ${draft}` : ""}` });

  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctrl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL(), max_tokens: 400, system: SYSTEM(lang, !!body.future), messages: msgs }),
    });
    if (!r.ok) return json(502, { error: "ai_error", status: r.status });
    const data = await r.json();
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim();
    if (!text) return json(502, { error: "empty_answer" });
    return json(200, { text });
  } catch (e) {
    return json(504, { error: "ai_timeout" });
  } finally { clearTimeout(timer); }
};

export const config = { path: "/api/chat" };
