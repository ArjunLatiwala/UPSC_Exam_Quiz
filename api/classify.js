/**
 * Vercel Serverless Function: POST /api/classify
 * Classifies parsed UPSC MCQ items into existing sections or creates new sections
 * when a question does not fit any existing category, using Groq's free open-source Llama API.
 */

const DEFAULT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

const BASE_TAGS = {
  polity: "Polity (Constitution, Governance, Parliament, Judiciary, Acts, Bills)",
  ir: "IR (International Relations, Treaties, Global Summits, Geopolitics)",
  eco: "Economy (RBI, Fiscal/Monetary Policy, Banking, Trade, Markets, Agriculture Economics)",
  sec: "Security (Defence, Missiles, DRDO, Military Exercises, Internal Security)",
  env: "Environment (Ecology, Climate Change, Biodiversity, Conservation, Geography-Ecology)",
  soc: "Social (Education, Health, Demographics, Women/Child, Social Justice)",
  sci: "Sci & Tech (Space, ISRO, Biotech, AI, Quantum, Physics, Diseases)",
  cul: "Culture (Art, Architecture, Ancient/Medieval Heritage, Literature, Dances, Awards)",
  eth: "Ethics (Ethics, Integrity, Probity, AI/Governance Ethics)",
  sch: "Schemes (Government Welfare Schemes, Missions, Portals, Initiatives)"
};

function sanitizeSlug(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "general";
}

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
    return res.status(503).json({
      error: "GROQ_API_KEY is not configured in environment variables.",
      fallback: true
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    const customTags = Array.isArray(body.existingTags) ? body.existingTags : [];

    if (!items.length) {
      return res.status(400).json({ error: "No items provided." });
    }
    if (items.length > 30) {
      return res.status(400).json({ error: "Batch size too large (max 30 items per request)." });
    }

    const extraTagDesc = customTags
      .filter(t => t && t.tag && !BASE_TAGS[t.tag])
      .map(t => `- ${t.tag}: ${t.label}`)
      .join("\n");

    const systemPrompt = `You are a UPSC Civil Services exam subject classifier.
Classify each MCQ (question + explanation) into the single best matching section.

Existing sections (prefer these whenever they fit well):
${Object.entries(BASE_TAGS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}
${extraTagDesc ? "\nAlready created custom sections:\n" + extraTagDesc : ""}

Rules:
1. If a question fits one of the existing sections above, use that exact "tag" key and its standard label.
2. If a question clearly belongs to a distinct UPSC subject NOT covered above (for example: "history" / "History" for Modern/Freedom Struggle history, "geography" / "Geography" for pure physical/world geography, "csat" / "CSAT" for aptitude/reasoning), create a concise lowercase slug "tag" (1 word) and a clean title-case "label" (1-2 words).
3. Do NOT dump History or Physical Geography into "polity" — put them in "history" or "geography".
4. Return ONLY valid JSON with this exact shape:
{"results":[{"index":0,"tag":"polity","label":"Polity"}]}`;

    const compactItems = items.map(it => ({
      index: it.index,
      q: String(it.q || "").slice(0, 350),
      expl: String(it.expl || "").slice(0, 220)
    }));

    const payload = {
      model: DEFAULT_MODEL,
      temperature: 0,
      max_tokens: 2048,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: JSON.stringify({ items: compactItems }) }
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
      if (groqRes.status === 429) {
        const raHdr = Number(groqRes.headers.get("retry-after"));
        const msgMatch = errText.match(/try again in\s+([\d.]+)\s*(ms|s|m)/i);
        let retryAfterSec = Number.isFinite(raHdr) && raHdr > 0 ? Math.ceil(raHdr) : 15;
        if (!raHdr && msgMatch) {
          const val = parseFloat(msgMatch[1]);
          const unit = msgMatch[2].toLowerCase();
          retryAfterSec = unit === "ms" ? Math.ceil(val / 1000) : unit === "m" ? Math.ceil(val * 60) : Math.ceil(val);
        }
        return res.status(429).json({
          error: "Groq rate limit reached",
          retryAfterSec: Math.max(2, Math.min(retryAfterSec + 1, 65)),
          fallback: true
        });
      }
      return res.status(502).json({ error: "Groq API error", detail: errText.slice(0, 300), fallback: true });
    }

    const data = await groqRes.json();
    const content = data?.choices?.[0]?.message?.content || "{}";
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      const start = content.indexOf("{");
      if (start === -1) throw new Error("No JSON object in model response");
      let depth = 0, end = -1;
      for (let i = start; i < content.length; i++) {
        if (content[i] === "{") depth++;
        else if (content[i] === "}") { depth--; if (depth === 0) { end = i; break; } }
      }
      parsed = JSON.parse(end !== -1 ? content.slice(start, end + 1) : content.slice(start));
    }
    const results = Array.isArray(parsed.results) ? parsed.results : [];

    const normalized = results.map(r => ({
      index: Number(r.index),
      tag: sanitizeSlug(r.tag),
      label: String(r.label || r.tag || "General").trim().slice(0, 28)
    }));

    return res.status(200).json({ model: DEFAULT_MODEL, results: normalized });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Classification failed", fallback: true });
  }
};
