/**
 * Vercel Serverless Function: GET / POST /api/sync
 * Syncs imported MCQs, dynamic tags, bookmarks, mistakes, history, and subject stats
 * with Supabase Postgres (table: quiz_banks, row id: 'default').
 */

function getSupabaseConfig() {
  const rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url: rawUrl, key };
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }

  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    return res.status(503).json({ error: "Supabase not configured", fallback: true });
  }

  const endpoint = `${url}/rest/v1/quiz_banks`;
  const headers = {
    "apikey": key,
    "Authorization": `Bearer ${key}`,
    "Content-Type": "application/json"
  };

  try {
    if (req.method === "GET") {
      const r = await fetch(`${endpoint}?id=eq.default&select=*`, {
        method: "GET",
        signal: AbortSignal.timeout(8000),
        headers
      });
      if (!r.ok) {
        const txt = await r.text();
        return res.status(502).json({ error: "Supabase read failed", detail: txt.slice(0, 300), fallback: true });
      }
      const rows = await r.json();
      return res.status(200).json({ ok: true, data: rows[0] || null });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const row = {
        id: "default",
        mcqs: Array.isArray(body.mcqs) ? body.mcqs : [],
        dynamic_tags: body.dynamic_tags && typeof body.dynamic_tags === "object" ? body.dynamic_tags : {},
        bookmarks: Array.isArray(body.bookmarks) ? body.bookmarks : [],
        mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
        history: Array.isArray(body.history) ? body.history : [],
        subject_stats: body.subject_stats && typeof body.subject_stats === "object" ? body.subject_stats : {},
        updated_at: new Date().toISOString()
      };

      const r = await fetch(`${endpoint}?on_conflict=id`, {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          ...headers,
          "Prefer": "resolution=merge-duplicates,return=minimal"
        },
        body: JSON.stringify(row)
      });
      if (!r.ok) {
        const txt = await r.text();
        return res.status(502).json({ error: "Supabase write failed", detail: txt.slice(0, 300), fallback: true });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Sync failed", fallback: true });
  }
};
