/**
 * Vercel Serverless Function: POST /api/search
 * Semantic / recall-based search over candidate MCQs using Groq's open-source model.
 */

const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "GROQ_API_KEY not configured", fallback: true });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const query = String(body.query || "").trim();
    const candidates = Array.isArray(body.candidates) ? body.candidates.slice(0, 70) : [];

    if (!query || !candidates.length) {
      return res.status(400).json({ error: "Query and candidates are required." });
    }

    const compact = candidates.map(c => ({
      id: c.id,
      tag: c.tagLabel || c.tag,
      q: String(c.q || "").slice(0, 180),
      expl: String(c.expl || "").slice(0, 100)
    }));

    const systemPrompt = `You are a semantic search assistant for a UPSC MCQ bank.
Given a user's fuzzy recall query (they may not remember exact terms) and a list of candidate questions, return the top matching question IDs ranked by relevance (up to 6). If none match, return {"matches":[]}.
Return ONLY valid JSON: {"matches":[{"id":0,"reason":"brief 5-8 word match reason"}]}`;

    const payload = {
      model: DEFAULT_MODEL,
      temperature: 0,
      max_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: JSON.stringify({ query, candidates: compact }) }
      ]
    };
    if (/gpt-oss|qwen/i.test(DEFAULT_MODEL)) payload.reasoning_effort = "low";

    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(8500),
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      return res.status(groqRes.status === 429 ? 429 : 502).json({
        error: "Groq search error",
        detail: errText.slice(0, 200),
        fallback: true
      });
    }

    const data = await groqRes.json();
    const content = data?.choices?.[0]?.message?.content || "{}";
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      const start = content.indexOf("{");
      if (start === -1) return res.status(200).json({ matches: [] });
      let depth = 0, end = -1;
      for (let i = start; i < content.length; i++) {
        if (content[i] === "{") depth++;
        else if (content[i] === "}") { depth--; if (depth === 0) { end = i; break; } }
      }
      parsed = JSON.parse(end !== -1 ? content.slice(start, end + 1) : content.slice(start));
    }

    const matches = Array.isArray(parsed.matches) ? parsed.matches : [];
    return res.status(200).json({ model: DEFAULT_MODEL, matches });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Search failed", fallback: true });
  }
};
