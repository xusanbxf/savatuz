// Customer pressed "Shuni buyurtma qilish" on a Taobao result from global search.
//  1) the product goes into the admin's hidden list (import_queue), marked as a customer request,
//     so the admin can publish it with one click (colours/sizes/photos are fetched then);
//  2) a message appears in the customer's chat, so the admin sees who asked and can answer there.
// POST { item: { id, url, img, images, name_cn, name_uz, name_ru, yuan, sold_label } }  Authorization: Bearer <customer token>
// Vercel env: SUPABASE_SERVICE_KEY

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const SERVICE = String(process.env.SUPABASE_SERVICE_KEY || "").trim().replace(/^["']+|["']+$/g, "");
// New Supabase secret keys (sb_secret_...) go only in the "apikey" header; legacy JWT keys (eyJ...) also as Bearer.
const svc = () => (/^sb_/.test(SERVICE)
  ? { apikey: SERVICE, "Content-Type": "application/json" }
  : { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" });

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST" }); return; }
  if (!SERVICE) { res.status(500).json({ error: "SUPABASE_SERVICE_KEY o'rnatilmagan" }); return; }

  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  let user = null;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (r.ok) user = await r.json();
  } catch (e) {}
  if (!user || !user.email) { res.status(401).json({ error: "login" }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const it = (body && body.item) || {};
  const id = String(it.id || "").replace(/\D/g, "");
  if (!id) { res.status(400).json({ error: "item" }); return; }
  const s = (v, n) => String(v || "").slice(0, n);
  const url = /^https:\/\/(item\.taobao\.com|detail\.tmall\.com|world\.taobao\.com)\//.test(it.url) ? it.url : "https://item.taobao.com/item.htm?id=" + id;

  try {
    // 1) admin's hidden list — keyword shows who asked
    await fetch(SUPABASE_URL + "/rest/v1/import_queue?on_conflict=source,ext_id", {
      method: "POST", headers: Object.assign({ Prefer: "resolution=merge-duplicates,return=minimal" }, svc()),
      body: JSON.stringify({
        source: "taobao", ext_id: id, url,
        name_cn: s(it.name_cn, 300), name_uz: s(it.name_uz, 200), name_ru: s(it.name_ru, 200),
        price_cny: parseFloat(it.yuan) || null, sold_label: s(it.sold_label, 30),
        images: (Array.isArray(it.images) ? it.images : [it.img]).filter((u) => /^https:\/\//.test(u)).slice(0, 8),
        keyword: "🙋 " + s(user.email, 80), status: "new",
      }),
    });
    // 2) chat message from the customer
    const msg = "🌏 Global qidiruvdan so'rov:\n" + s(it.name_uz, 160) + "\nNarxi (Xitoyda): ¥" + (parseFloat(it.yuan) || "?") + "\n" + url +
      "\n(Mahsulot admin → Import → Yashirin ro'yxatda, \"🙋\" belgisi bilan)";
    await fetch(SUPABASE_URL + "/rest/v1/chats", {
      method: "POST", headers: Object.assign({ Prefer: "return=minimal" }, svc()),
      body: JSON.stringify({ user_email: user.email, sender: "user", message: msg }),
    });
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: e.message || "xato" });
  }
}

module.exports = handler;
