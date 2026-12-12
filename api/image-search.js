// Search by photo: AI looks at the customer's photo and describes it in words (UZ + RU).
// The site compares those words with each product's img_tags — words the same AI wrote
// earlier from the product's own photos (/api/tag-products). So it is photo-to-photo.
//
// Input (POST JSON): { image: "data:image/jpeg;base64,..." }   (resized in the browser)
// Output (JSON):     { uz: [...], ru: [...], cat: "shoes" }
// Public endpoint, limited per visitor (IMAGE_SEARCH_PER_DAY, default 20).

const { describe } = require("../lib/ai-vision");
const LIMIT = parseInt(process.env.IMAGE_SEARCH_PER_DAY) || 20;
const hits = new Map(); // ip -> { day, n }   (per server instance; enough to stop casual abuse)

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
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) { res.status(400).json({ error: "image" }); return; }
  if (img.length > 800000) { res.status(413).json({ error: "too big" }); return; }

  try {
    res.status(200).json(await describe([img], 25000));
  } catch (e) {
    res.status(502).json({ error: e.message || "AI" });
  }
}

module.exports = handler;
