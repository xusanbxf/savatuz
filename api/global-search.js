// "🌏 Global qidiruv": when the site has nothing similar, search Taobao for the customer.
//  - only logged-in customers, GLOBAL_SEARCH_PER_DAY per customer (default 3)
//  - the same search within 24 h is served from cache (free, instant)
//  - results are NOT products of the site: the customer can only send a request ("Shuni buyurtma qilish")
//
// POST { words: ["oq","krossovka","ayollar"] }  Authorization: Bearer <customer token>
// -> { items: [{ id, url, img, images, name_uz, name_ru, yuan, china, sold_label }], keyword, cached, left }
//
// Vercel env: APIFY_TOKEN, SUPABASE_SERVICE_KEY (server-only secret, for cache + limits), GLOBAL_SEARCH_PER_DAY (optional)

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const APIFY_TOKEN = clean(process.env.APIFY_TOKEN);
const SERVICE = clean(process.env.SUPABASE_SERVICE_KEY);
const LIMIT = parseInt(process.env.GLOBAL_SEARCH_PER_DAY) || 3;
const ACTOR = (process.env.APIFY_TAOBAO_ACTOR || "laptime~taobao-scraper").replace("/", "~");

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }
function https(u) { u = String(u || ""); return u.startsWith("//") ? "https:" + u : u; }
// New Supabase secret keys (sb_secret_...) go only in the "apikey" header; legacy JWT keys (eyJ...) also as Bearer.
const svc = () => (/^sb_/.test(SERVICE)
  ? { apikey: SERVICE, "Content-Type": "application/json" }
  : { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" });

async function translate(text, to, from) {
  try {
    const r = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + (from || "zh-CN") + "&tl=" + to + "&dt=t&q=" + encodeURIComponent(text));
    const d = await r.json();
    return (d && d[0] ? d[0].map((x) => x && x[0]).filter(Boolean).join("") : "") || "";
  } catch (e) { return ""; }
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  async function w() { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, w));
  return out;
}

// Same rate the admin uses: CBU rate + markup from settings, or the manual rate
async function rate() {
  let st = {};
  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/settings?id=eq.1&select=cny_rate,cny_auto,cny_markup", { headers: { apikey: SB_PUBLISHABLE } });
    st = ((await r.json()) || [])[0] || {};
  } catch (e) {}
  if (st.cny_auto !== false) {
    try {
      const r = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/CNY/");
      const d = await r.json();
      const row = Array.isArray(d) ? d.find((x) => x && x.Ccy === "CNY") || d[0] : d;
      const v = parseFloat(String(row && row.Rate).replace(",", "."));
      if (v > 100) return Math.round(v * (1 + (st.cny_markup != null ? parseFloat(st.cny_markup) : 3) / 100));
    } catch (e) {}
  }
  return parseFloat(st.cny_rate) || 1780;
}

const requestHandler = require("../lib/global-request");

async function handler(req, res) {
  // "Shuni buyurtma qilish" — same endpoint (Vercel Hobby allows only 12 functions)
  let pre = req.body;
  if (typeof pre === "string") { try { pre = JSON.parse(pre); } catch (e) { pre = {}; } }
  if (req.method === "POST" && pre && pre.action === "request") return requestHandler(req, res);

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST" }); return; }
  if (!APIFY_TOKEN || !SERVICE) { res.status(500).json({ error: "server sozlanmagan (APIFY_TOKEN / SUPABASE_SERVICE_KEY)" }); return; }

  // 1. who is it
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  let user = null;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (r.ok) user = await r.json();
  } catch (e) {}
  if (!user || !user.id) { res.status(401).json({ error: "login" }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const words = ((body && body.words) || []).map((w) => String(w).trim()).filter(Boolean).slice(0, 4);
  if (!words.length) { res.status(400).json({ error: "words" }); return; }

  // 2. keyword in Chinese — the cache key
  const phrase = words.join(" ").slice(0, 80);
  const keyword = (/[一-鿿]/.test(phrase) ? phrase : await translate(phrase, "zh-CN", "auto")) || phrase;
  const key = keyword.toLowerCase().replace(/\s+/g, " ").trim();

  try {
    const R = await rate();
    const priced = (items) => items.map((x) => Object.assign({}, x, { china: x.yuan ? Math.round(x.yuan * R / 100) * 100 : 0 }));

    // 3. cache (24 h) — free
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const c = await fetch(SUPABASE_URL + "/rest/v1/search_cache?key=eq." + encodeURIComponent(key) + "&created_at=gte." + since + "&select=items", { headers: svc() });
    const hit = c.ok ? ((await c.json()) || [])[0] : null;
    if (hit && Array.isArray(hit.items) && hit.items.length) {
      res.status(200).json({ items: priced(hit.items), keyword, cached: true });
      return;
    }

    // 4. daily limit per customer (only real Taobao searches count)
    const day = new Date(); day.setUTCHours(0, 0, 0, 0);
    const l = await fetch(SUPABASE_URL + "/rest/v1/global_search_log?user_id=eq." + user.id + "&created_at=gte." + day.toISOString() + "&select=id", { headers: svc() });
    const used = l.ok ? ((await l.json()) || []).length : 0;
    if (used >= LIMIT) { res.status(429).json({ error: "limit", limit: LIMIT }); return; }

    // 5. Taobao via Apify (~$0.003 for 12 products)
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 50000);
    const a = await fetch("https://api.apify.com/v2/acts/" + ACTOR + "/run-sync-get-dataset-items?timeout=48&token=" + encodeURIComponent(APIFY_TOKEN), {
      method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ searchQueries: [keyword], maxItems: 12, sort: "sales", minPrice: 3 }),
    });
    clearTimeout(timer);
    if (!a.ok) throw new Error("Taobao " + a.status);
    const rows = (await a.json()) || [];
    const base = rows.filter((x) => x && !x.error && x.title && x.itemId && (x.imageUrl || (x.images && x.images.length))).slice(0, 12).map((x) => ({
      id: String(x.itemId),
      url: x.url || x.catalogUrl || "",
      img: https((x.images && x.images[0]) || x.imageUrl),
      images: (Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl]).filter(Boolean).map(https).slice(0, 8),
      name_cn: String(x.title).slice(0, 200),
      yuan: parseFloat(x.price) || 0,
      sold_label: x.sold30dLabel || "",
    }));
    const [uz, ru] = await Promise.all([
      mapLimit(base, 8, (x) => translate(x.name_cn, "uz")),
      mapLimit(base, 8, (x) => translate(x.name_cn, "ru")),
    ]);
    const items = base.map((x, i) => Object.assign(x, { name_uz: uz[i] || x.name_cn, name_ru: ru[i] || x.name_cn }));

    // 6. remember: log this search, cache the result
    await fetch(SUPABASE_URL + "/rest/v1/global_search_log", { method: "POST", headers: Object.assign({ Prefer: "return=minimal" }, svc()), body: JSON.stringify({ user_id: user.id, keyword: key }) }).catch(() => {});
    if (items.length) {
      await fetch(SUPABASE_URL + "/rest/v1/search_cache?on_conflict=key", {
        method: "POST", headers: Object.assign({ Prefer: "resolution=merge-duplicates,return=minimal" }, svc()),
        body: JSON.stringify({ key, items, created_at: new Date().toISOString() }),
      }).catch(() => {});
    }
    res.status(200).json({ items: priced(items), keyword, cached: false, left: Math.max(0, LIMIT - used - 1) });
  } catch (e) {
    res.status(502).json({ error: e.name === "AbortError" ? "Taobao javob bermadi" : e.message });
  }
}

module.exports = handler;
