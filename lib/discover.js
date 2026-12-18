// "AI o'zi topsin" — finds products on Taobao by keyword via Apify (no links needed).
// Much cheaper than Claude web search: ~$0.29 per 1,000 products (laptime/taobao-scraper).
// Input  (POST JSON): { cat?: "tech|shoes|fashion|home|", count?: 1-12, hint?: "keyword (English or Chinese)" }
// Output (JSON): { products: [ { name, price, images, url } ], keyword }
// The admin UI then runs each product through /api/ai-enrich and shows cards for approval.
//
// Vercel env vars:
//   APIFY_TOKEN     (required)  Apify -> Settings -> API & Integrations
//   ADMIN_EMAILS    (recommended)
//   APIFY_ACTOR     (optional, default laptime~taobao-scraper)

const APIFY_TOKEN = (process.env.APIFY_TOKEN || "").trim().replace(/^["']+|["']+$/g, "").trim();
const ACTOR = (process.env.APIFY_ACTOR || "laptime~taobao-scraper").trim().replace("/", "~");

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";

// Small, light, easy-to-ship items. One is picked at random each time so results vary.
const CAT_KEYWORDS = {
  tech: ["蓝牙耳机", "数据线 快充", "手机支架", "充电宝 迷你", "LED 小夜灯", "无线鼠标", "手机壳"],
  shoes: ["拖鞋 夏季", "运动鞋 男", "帆布鞋 女", "洞洞鞋", "儿童运动鞋"],
  fashion: ["T恤 男 纯棉", "袜子 女", "棒球帽", "斜挎包 女", "项链 女", "围巾"],
  home: ["收纳盒", "厨房 小工具", "保温杯", "香薰 摆件", "毛巾 纯棉", "挂钩 免打孔"],
};

async function isAllowed(req) {
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token },
    });
    if (!r.ok) return false;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allow.length === 0) return !!u.id;
    return allow.includes((u.email || "").toLowerCase());
  } catch (e) {
    return false;
  }
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST kerak" }); return; }
  if (!APIFY_TOKEN) { res.status(500).json({ error: "APIFY_TOKEN Vercel da o'rnatilmagan" }); return; }
  if (!(await isAllowed(req))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const count = Math.min(12, Math.max(1, parseInt(body.count) || 8));
  const hint = String(body.hint || "").trim().slice(0, 80);
  const cat = CAT_KEYWORDS[body.cat] ? body.cat : pick(Object.keys(CAT_KEYWORDS));
  const keyword = hint || pick(CAT_KEYWORDS[cat]);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 55000);
    const r = await fetch(
      "https://api.apify.com/v2/acts/" + ACTOR + "/run-sync-get-dataset-items?timeout=50&token=" + encodeURIComponent(APIFY_TOKEN),
      {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        // Ask for a few extra: some rows come back without a photo or price and are dropped below.
        body: JSON.stringify({ searchQueries: [keyword], maxItems: count + 4, sort: "sales" }),
      }
    );
    clearTimeout(timer);
    if (!r.ok) {
      let msg = "";
      try { const j = await r.json(); msg = (j && j.error && (j.error.message || j.error.type)) || ""; } catch (e) {}
      res.status(502).json({ error: "Apify xato: " + r.status + (msg ? " — " + msg : "") });
      return;
    }
    const rows = await r.json();
    const products = (Array.isArray(rows) ? rows : [])
      .filter((x) => x && !x.error && x.title && (x.imageUrl || (x.images && x.images.length)))
      .map((x) => {
        let images = Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl];
        images = images.filter(Boolean).map((u) => (String(u).startsWith("//") ? "https:" + u : String(u))).slice(0, 8);
        return {
          name: String(x.title).slice(0, 300),
          price: x.price != null ? String(x.price) : "",
          images,
          url: x.url || x.catalogUrl || "",
        };
      })
      .slice(0, count);

    if (!products.length) {
      const errRow = (Array.isArray(rows) ? rows : []).find((x) => x && x.error);
      res.status(200).json({ products: [], keyword, note: errRow ? "Apify: " + (errRow.message || errRow.error) : "Mahsulot topilmadi (" + keyword + ")" });
      return;
    }
    res.status(200).json({ products, keyword });
  } catch (e) {
    res.status(500).json({ error: "Qidiruv ishlamadi: " + (e.name === "AbortError" ? "vaqt tugadi, qayta urinib ko'ring" : e.message || "") });
  }
}

module.exports = handler;
