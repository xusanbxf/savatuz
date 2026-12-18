// Admin: AI looks at each product's first 4 photos and writes search words into products.img_tags.
// "Search by photo" then compares the customer's photo with these words.
// POST { ids: [1,2,3] }  (max 6 per call, so it fits Vercel's time limit) -> { done: [ids], failed: [{id, error}] }
// Uses the admin's own login to read/write products. Env: AI_* (see lib/ai-vision.js), ADMIN_EMAILS.

const { describe } = require("./ai-vision");
const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";

async function isAllowed(token) {
  if (!token) return false;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (!r.ok) return false;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allow.length === 0) return !!u.id;
    return allow.includes((u.email || "").toLowerCase());
  } catch (e) { return false; }
}

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST kerak" }); return; }
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!(await isAllowed(token))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const ids = ((body && body.ids) || []).map((x) => parseInt(x)).filter((x) => x > 0).slice(0, 6);
  if (!ids.length) { res.status(400).json({ error: "ids kerak" }); return; }

  const hdr = { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const r = await fetch(SUPABASE_URL + "/rest/v1/products?select=id,image_url,image_urls&id=in.(" + ids.join(",") + ")", { headers: hdr });
  if (!r.ok) { res.status(502).json({ error: "Baza " + r.status }); return; }
  const rows = await r.json();

  const done = [], failed = [];
  await Promise.all(rows.map(async (p) => {
    const imgs = (Array.isArray(p.image_urls) && p.image_urls.length ? p.image_urls : [p.image_url]).filter(Boolean).slice(0, 4);
    if (!imgs.length) { failed.push({ id: p.id, error: "rasm yo'q" }); return; }
    try {
      const d = await describe(imgs, 40000);
      const tags = [...d.uz, ...d.ru].join(" ").slice(0, 500) + (d.cat ? " #" + d.cat : "");
      const w = await fetch(SUPABASE_URL + "/rest/v1/products?id=eq." + p.id, {
        method: "PATCH", headers: Object.assign({ Prefer: "return=minimal" }, hdr), body: JSON.stringify({ img_tags: tags || "-" }),
      });
      if (!w.ok) throw new Error("saqlanmadi " + w.status);
      done.push(p.id);
    } catch (e) {
      failed.push({ id: p.id, error: e.message });
    }
  }));
  res.status(200).json({ done, failed });
}

module.exports = handler;
