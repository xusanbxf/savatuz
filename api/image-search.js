// Search by photo: AI looks at the customer's photo and describes it in words (UZ + RU).
// The site compares those words with each product's img_tags — words the same AI wrote
// earlier from the product's own photos (/api/tag-products). So it is photo-to-photo.
//
// Input (POST JSON): { image: "data:image/jpeg;base64,..." }   (resized in the browser)
// Output (JSON):     { uz: [...], ru: [...], cat: "shoes" }
// Second step (POST JSON): { image, pick: [productId, ...] } (max 4)
//   -> { pick: { [productId]: photoIndex } }: which of each product's photos looks most like
//   the customer's photo, so the result card shows that photo and opens the product on it.
// Public endpoint, limited per visitor (IMAGE_SEARCH_PER_DAY, default 20).

const { describe, pickPhotos } = require("../lib/ai-vision");
const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const LIMIT = parseInt(process.env.IMAGE_SEARCH_PER_DAY) || 20;
const hits = new Map(); // ip -> { day, n }   (per server instance; enough to stop casual abuse)
const pickHits = new Map(); // same limit, counted apart for the second step

function allow(ip, map) {
  const day = new Date().toISOString().slice(0, 10);
  map = map || hits;
  const h = map.get(ip);
  if (!h || h.day !== day) { map.set(ip, { day, n: 1 }); return true; }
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
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const pickIds = Array.isArray(body && body.pick) ? body.pick.map((x) => parseInt(x)).filter((x) => x > 0).slice(0, 4) : null;
  if (!allow(ip, pickIds ? pickHits : hits)) { res.status(429).json({ error: "limit" }); return; }
  const img = String((body && body.image) || "");
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) { res.status(400).json({ error: "image" }); return; }
  if (img.length > 800000) { res.status(413).json({ error: "too big" }); return; }

  if (pickIds) {
    if (!pickIds.length) { res.status(200).json({ pick: {} }); return; }
    try {
      const r = await fetch(SUPABASE_URL + "/rest/v1/products?select=id,image_url,image_urls&id=in.(" + pickIds.join(",") + ")", { headers: { apikey: SB_PUBLISHABLE } });
      if (!r.ok) { res.status(502).json({ error: "db " + r.status }); return; }
      const rows = await r.json();
      const groups = rows.map((p) => ({ id: p.id, imgs: (Array.isArray(p.image_urls) && p.image_urls.length ? p.image_urls : [p.image_url]).filter(Boolean).slice(0, 5) }))
        .filter((g) => g.imgs.length > 1);
      pickPhotos.lastErr = ""; pickPhotos.lastRaw = null;
      const pick = groups.length ? await pickPhotos(img, groups, 25000) : {};
      res.status(200).json({ pick, dbg: { rows: rows.length, groups: groups.map((g) => g.imgs.length), err: pickPhotos.lastErr, raw: pickPhotos.lastRaw } });
    } catch (e) {
      res.status(502).json({ error: e.message || "AI" });
    }
    return;
  }

  try {
    res.status(200).json(await describe([img], 25000));
  } catch (e) {
    res.status(502).json({ error: e.message || "AI" });
  }
}

module.exports = handler;
