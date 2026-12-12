// Search by photo: the customer uploads a picture, AI describes it in a few keywords (UZ + RU),
// the site then finds matching products in its own catalogue. ~1 500 tokens per search (~$0.0002 on Haiku).
//
// Input (POST JSON): { image: "data:image/jpeg;base64,..." }   (resized in the browser to ~512 px)
// Output (JSON):     { uz: ["krossovka", ...], ru: ["кроссовки", ...], cat: "shoes" }
//
// Uses AI_BASE_URL + AI_API_KEY + AI_MODEL (AnyModel) if set, otherwise ANTHROPIC_API_KEY.
// Public endpoint, so it is limited per visitor (IMAGE_SEARCH_PER_DAY, default 20).

const LIMIT = parseInt(process.env.IMAGE_SEARCH_PER_DAY) || 20;
const hits = new Map(); // ip -> { day, n }   (per server instance; enough to stop casual abuse)

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }

const SYSTEM =
  'You help an online store in Uzbekistan find products by photo. Look at the main product in the image. ' +
  'Reply with ONLY JSON, no markdown: {"uz":[...],"ru":[...],"cat":"tech|shoes|fashion|home"}. ' +
  '"uz": 3-6 short search words in Uzbek LATIN script (product type first, then colour, material, style), e.g. ["krossovka","oq","sport","ayollar"]. ' +
  '"ru": the same words in Russian. Use common everyday nouns a shop would put in a product name. ' +
  'If there is no product in the image, reply {"uz":[],"ru":[],"cat":""}.';

function allow(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const h = hits.get(ip);
  if (!h || h.day !== day) { hits.set(ip, { day, n: 1 }); return true; }
  if (h.n >= LIMIT) return false;
  h.n++;
  return true;
}

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST" }); return; }

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "x";
  if (!allow(ip)) { res.status(429).json({ error: "limit" }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const img = String((body && body.image) || "");
  const m = img.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) { res.status(400).json({ error: "image" }); return; }
  if (m[2].length > 600000) { res.status(413).json({ error: "too big" }); return; }

  const altBase = clean(process.env.AI_BASE_URL).replace(/\/+$/, "");
  const altKey = clean(process.env.AI_API_KEY);
  const altModel = clean(process.env.AI_MODEL);
  const antKey = clean(process.env.ANTHROPIC_API_KEY);

  async function bad(r, who) {
    let msg = "";
    try { const j = await r.json(); msg = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) {}
    return new Error(who + " " + r.status + (msg ? ": " + String(msg).slice(0, 120) : ""));
  }
  try {
    let text = "";
    let altErr = null;
    if (altBase && altKey && altModel) {
      const r = await fetch(altBase + "/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + altKey },
        body: JSON.stringify({
          model: altModel, max_tokens: 200,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: [{ type: "image_url", image_url: { url: img } }, { type: "text", text: "Keywords for this product." }] },
          ],
        }),
      });
      if (r.ok) {
        const d = await r.json();
        text = String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
      } else altErr = await bad(r, "AnyModel");
    }
    if (!text && antKey) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": antKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 200, system: SYSTEM,
          messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }, { type: "text", text: "Keywords for this product." }] }],
        }),
      });
      if (!r.ok) throw altErr || (await bad(r, "Claude"));
      const d = await r.json();
      text = (d.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    }
    if (!text) throw altErr || new Error("AI sozlanmagan (AI_BASE_URL / AI_API_KEY / AI_MODEL)");
    const j = JSON.parse((text.replace(/```json|```/g, "").match(/\{[\s\S]*\}/) || ["{}"])[0]);
    const list = (a) => (Array.isArray(a) ? a : []).map((x) => String(x).toLowerCase().trim().slice(0, 30)).filter(Boolean).slice(0, 8);
    res.status(200).json({ uz: list(j.uz), ru: list(j.ru), cat: ["tech", "shoes", "fashion", "home"].includes(j.cat) ? j.cat : "" });
  } catch (e) {
    res.status(502).json({ error: e.message || "AI" });
  }
}

module.exports = handler;
