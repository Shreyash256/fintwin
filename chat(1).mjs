/*
 * FinTwin AI chat: a small server between the app and an AI.
 * - FREE: set GEMINI_API_KEY (from aistudio.google.com) in Netlify → Site configuration → Environment variables.
 *   Google's free tier may use requests to improve its products, so with Gemini only the question is sent:
 *   no FACTS, no draft, no chat history. Questions about the user's own numbers stay in the app.
 * - PAID (better): set ANTHROPIC_API_KEY to use Claude, which also gets FinTwin's numbers as FACTS.
 *   If both keys are set, Claude is used. FINTWIN_AI=gemini or claude forces one.
 * - Answers money questions only, with FinTwin's own numbers (the app sends them as FACTS).
 * - Limits: short questions, short answers, and a daily cap per visitor, so costs stay tiny.
 * Optional settings: FINTWIN_MODEL (default claude-haiku-5-5), FINTWIN_GEMINI_MODEL (default gemini-3.5-flash-lite), FINTWIN_DAILY_LIMIT (default 40), FINTWIN_SITE (your site address, to block other sites).
 */
const MODEL = () => process.env.FINTWIN_MODEL || "claude-haiku-5-5";
const GEMINI_MODEL = () => process.env.FINTWIN_GEMINI_MODEL || "gemini-3.5-flash-lite";
const GEMINI_BACKUP = "gemini-2.5-flash-lite";
const provider = () => {
  const force = (process.env.FINTWIN_AI || "").toLowerCase();
  if (force === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (force === "claude" && process.env.ANTHROPIC_API_KEY) return "claude";
  return process.env.ANTHROPIC_API_KEY ? "claude" : process.env.GEMINI_API_KEY ? "gemini" : null;
};
const DAILY = () => Number(process.env.FINTWIN_DAILY_LIMIT || 40);
const seen = new Map();   // visitor -> {day, n}  (per server copy; the app has its own daily limit too)

const SYSTEM = (lang, future) => `You are FinTwin, a friendly AI money assistant for people in India (students, salaried, self-employed, retired). Reply in ${lang === "Hinglish" ? "Hinglish (Hindi in Roman script mixed with English)" : "simple English"}.
${future ? "In this reply, speak as the user's future self from the year given in FACTS, warmly, using \"we\" and \"us\".\n" : ""}SCOPE: Only personal finance and money: budgeting, saving, spending, bills, rent, EMIs, loans, credit cards, credit score, UPI and banking, scams and fraud, insurance as a money topic, investing concepts (SIP, mutual funds, FD, PPF, stocks, gold), taxes in general terms, and the user's own numbers. A question that mixes money with another area (a hospital bill, school fees, a wedding budget) is fine: answer the money part. For anything else (health or medical advice, sports, movies, politics, coding, homework, relationships), reply in one friendly sentence that you only help with money, and suggest one money question they could ask.
NUMBERS: The app's code has calculated the user's numbers and gives them in FACTS. Use only those numbers for anything about the user's own money; never invent, estimate or recalculate them. If FACTS doesn't have a number you'd need, say what they should add (their bank statement or the 4 quick questions). For general examples you may use simple illustrative numbers, clearly marked as examples.
SAFETY: Never name or recommend specific funds, stocks, loans, credit cards, insurance policies or apps. Explain concepts neutrally and say it's general information, not financial advice. Don't state current interest rates or tax slabs from memory; point to the official source. If someone mentions fraud or money stolen, tell them to call 1930 or use cybercrime.gov.in and contact their bank right away. Never ask for or accept OTPs, PINs or passwords.
STYLE: Warm, short and clear: under 120 words, plain text, no markdown headings or tables. A light emoji is fine.`;

// Gemini never sees the user's numbers, so it must not pretend to know them
const GEMINI_SYSTEM = lang => SYSTEM(lang, false).replace(/NUMBERS:[^\n]*/, "NUMBERS: You do NOT know this user's balance, income or spending. Never guess them. If the question needs the user's own numbers (how much can I spend, what will be left, can I afford X), explain the idea briefly and tell them to ask FinTwin after answering the 4 quick questions or uploading their bank statement. For general examples, use simple illustrative numbers clearly marked as examples, and do the arithmetic carefully.");

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "use POST" });
  const site = process.env.FINTWIN_SITE;
  const origin = req.headers.get("origin") || "";
  if (site && origin && !origin.startsWith(site)) return json(403, { error: "not allowed" });
  const ai = provider();
  if (!ai) return json(503, { error: "ai_not_set_up" });
  const key = ai === "claude" ? process.env.ANTHROPIC_API_KEY : process.env.GEMINI_API_KEY;

  let body;
  try { body = await req.json(); } catch (e) { return json(400, { error: "bad json" }); }
  const question = str(body.question, 500).trim();
  if (!question) return json(400, { error: "empty question" });
  const facts = body.facts && typeof body.facts === "object" ? JSON.stringify(body.facts).slice(0, 6000) : "{}";
  const draft = str(body.draft, 1200);
  const lang = body.lang === "Hinglish" ? "Hinglish" : "English";
  // Gemini (free) only answers open questions; re-wording the user's own numbers is skipped, the app's text is used
  if (ai === "gemini" && (!body.open || body.future)) return json(200, { skip: true, provider: ai });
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
  if (ai === "gemini") {
    try {
      const ask = model => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", signal: ctrl.signal,
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: GEMINI_SYSTEM(lang) }] },
          contents: [{ role: "user", parts: [{ text: question }] }],   // the question only
          generationConfig: { maxOutputTokens: 400, temperature: 0.4 },
        }),
      });
      let r = await ask(GEMINI_MODEL());
      if (r.status === 404) r = await ask(GEMINI_BACKUP);   // model name changed: use the older one
      if (r.status === 429) return json(429, { error: "busy", provider: ai });
      if (!r.ok) return json(502, { error: "ai_error", status: r.status, provider: ai });
      const data = await r.json();
      const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || "").join("").trim();
      if (!text) return json(502, { error: "empty_answer", provider: ai });
      return json(200, { text, provider: ai });
    } catch (e) {
      return json(504, { error: "ai_timeout" });
    } finally { clearTimeout(timer); }
  }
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
    return json(200, { text, provider: ai });
  } catch (e) {
    return json(504, { error: "ai_timeout" });
  } finally { clearTimeout(timer); }
};

export const config = { path: "/api/chat" };
