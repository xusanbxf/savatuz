// Full Taobao product details (gallery, colors, sizes) for the products the admin is publishing.
// Uses Apify actor memo23~taobao-scraper (item ids -> variants included, ~$0.004/product + $0.005/run).
// The actor reads ~10 s per product, longer than a Vercel function may run, so it works in two steps:
//   POST { ids: ["666640816810", ...] }  (max 20)  -> { runId }
//   GET  ?run=<runId>                              -> { status: "RUNNING" } | { status: "SUCCEEDED", products: { <itemId>: {...} } }
//
// Vercel env: APIFY_TOKEN (required), ADMIN_EMAILS (recommended), APIFY_DETAIL_ACTOR (optional)

const APIFY_TOKEN = clean(process.env.APIFY_TOKEN);
const ACTOR = (process.env.APIFY_DETAIL_ACTOR || "memo23~taobao-scraper").replace("/", "~");
const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }
// Typical price of a product with several variant prices: the most common one; if none repeats, the middle one.
function typicalPrice(prices) {
  if (!prices.length) return null;
  const cnt = new Map();
  for (const p of prices) cnt.set(p, (cnt.get(p) || 0) + 1);
  let best = null, n = 1;
  for (const [p, c] of cnt) if (c > n || (c === n && n > 1 && p < best)) { best = p; n = c; }
  if (best != null) return best;
  const s = prices.slice().sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}
function https(u) { u = String(u || ""); return u.startsWith("//") ? "https:" + u : u; }

async function isAllowed(req) {
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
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

async function apify(path, opts) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch("https://api.apify.com/v2" + path + sep + "token=" + encodeURIComponent(APIFY_TOKEN), opts);
  if (!r.ok) {
    let msg = "";
    try { const j = await r.json(); msg = (j && j.error && (j.error.message || j.error.type)) || ""; } catch (e) {}
    throw new Error("Apify " + r.status + (msg ? " — " + msg : ""));
  }
  return r.json();
}

// ---------- translation ----------
const tcache = new Map();
async function translate(text, to) {
  if (!text) return "";
  const k = to + "|" + text;
  if (tcache.has(k)) return tcache.get(k);
  let out = "";
  try {
    const r = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=" + to + "&dt=t&q=" + encodeURIComponent(text));
    const d = await r.json();
    out = (d && d[0] ? d[0].map((x) => x && x[0]).filter(Boolean).join("") : "") || "";
  } catch (e) {}
  tcache.set(k, out || text);
  return out || text;
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------- variant parsing ----------
// "颜色分类:白色;尺码:S （80斤—90斤）" -> [["颜色分类","白色"],["尺码","S （80斤—90斤）"]]
function props(name) {
  const out = [];
  String(name || "").split(";").forEach((p) => {
    const i = p.indexOf(":");
    const key = i > 0 ? p.slice(0, i).trim() : "";
    const val = (i > 0 ? p.slice(i + 1) : p).trim();
    if (!val) return;
    // Some shops pack colour and size into one option: "Black/39", "黑色 / 42码", "白色-XL".
    const m = val.match(/^(.+?)\s*[\/／\-—|]\s*((?:\d{2}(?:\.5)?|\d{2,3}\s*码|[2-5]?X{0,3}[SML]|均码|XS|\d{2,3}(?:cm|CM)?)(?:\s*[（(][^）)]*[）)])?)$/);
    if (m && !/尺码|尺寸|码/.test(key)) { out.push(["颜色", m[1].trim()]); out.push(["尺码", m[2].trim()]); }
    else out.push([key, val]);
  });
  return out;
}
function typeOf(key, value) {
  if (/尺码|尺寸|码数|鞋码|size/i.test(key)) return "size";
  if (/颜色|色/.test(key)) {
    // Shops often put pack sizes under "颜色" (e.g. "550ml*24瓶") — those are not colours.
    return /\d\s*(ml|毫升|l|升|g|克|kg|瓶|包|件|个|只|支|片|双|套|装|盒|箱|提)|\*\s*\d/i.test(value) ? "model" : "color";
  }
  return "model";
}

// Sellers stuff shipping promises and promo notes into option names: "S 顺丰包邮", "白色【现货速发】".
const NOISE = /顺丰包邮|顺丰|包邮|现货速发|现货|速发|当天发货?|24小时发货?|48小时发货?|预售[^,，;；\s]*|拍下[^,，;；\s]*|赠品?[^,，;；\s]*|送[^\s,，;；]{0,8}|限时[^\s,，;；]*|特价|秒杀|热卖|爆款|推荐|官方|正品|新品/g;
function cleanVal(v) {
  let s = String(v || "")
    .replace(/【[^】]*】|\[[^\]]*\]|「[^」]*」/g, " ")                       // bracketed promo text
    .replace(/[（(]([^）)]*)[）)]/g, (m, inner) => (/斤|kg|cm|码|岁|\d/.test(inner) && !NOISE.test(inner) ? m : " ")) // keep size hints
    .replace(NOISE, " ")
    .replace(/[-—_/|,，;；]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  NOISE.lastIndex = 0;
  const r = s || String(v || "").trim();
  // Latin text: cut at a word boundary (a half word like "Bru" reads as nonsense); Chinese has no spaces
  if (r.length > 40 && /[A-Za-z]{3}/.test(r)) { const w = r.slice(0, 61).replace(/\s+\S*$/, "").replace(/[\s,.;:+–-]+$/, ""); if (w.length >= 6) return w; }
  return r.slice(0, 40);
}
// 斤 (0.5 kg) is meaningless to customers in Uzbekistan: "S （80斤—90斤）" -> "S (40–45 kg)"
function jinToKg(s) {
  return String(s)
    .replace(/[（]/g, "(").replace(/[）]/g, ")")
    .replace(/(\d+)\s*斤?\s*[—\-–~～到至]+\s*(\d+)\s*斤/g, (_, a, b) => Math.round(a / 2) + "–" + Math.round(b / 2) + " kg")
    .replace(/(\d+)\s*斤/g, (_, a) => Math.round(a / 2) + " kg")
    .replace(/建议|适合|推荐/g, "")
    .replace(/\(\s+/g, "(").replace(/\s+\)/g, ")")
    .replace(/([A-Za-z0-9])\(/g, "$1 (");
}
const COLOR_HEX = [
  [/白|^white/i, "#ffffff"], [/黑|^black/i, "#111111"], [/^gr[ae]y/i, "#9ca3af"], [/^navy/i, "#1f2a5a"], [/^blue/i, "#2563eb"], [/^red/i, "#e11d48"], [/^green/i, "#22a55a"], [/^pink/i, "#f4a6c1"], [/^brown|^khaki/i, "#7b5537"], [/^beige/i, "#efe3cc"], [/军绿|墨绿|橄榄/, "#556b2f"], [/绿/, "#22a55a"],
  [/天蓝|浅蓝/, "#7cc4f0"], [/藏青|深蓝|海军/, "#1f2a5a"], [/蓝/, "#2563eb"], [/酒红|枣红/, "#7b1e2b"],
  [/粉/, "#f4a6c1"], [/红/, "#e11d48"], [/橘|橙/, "#f97316"], [/黄/, "#facc15"], [/紫/, "#8b5cf6"],
  [/卡其/, "#c3b091"], [/杏|米/, "#efe3cc"], [/咖啡|棕|褐|驼/, "#7b5537"], [/灰/, "#9ca3af"], [/银/, "#c0c0c0"], [/金/, "#d4af37"],
];
function hexOf(v) { for (const [re, hex] of COLOR_HEX) if (re.test(v)) return hex; return null; }

async function shape(row) {
  const variants = Array.isArray(row.variants) ? row.variants : [];
  const seen = { color: new Map(), size: new Map(), model: new Map() };
  const skus = [];   // which colour + size pairs really exist and are in stock
  const vp = new Map();   // "type|value" -> [min, max] price of the SKUs that have it
  for (const v of variants) {
    const sku = {};
    const price = parseFloat(v.price) || 0;
    for (const [k, raw] of props(v.name)) {
      const val = cleanVal(raw);
      const t = typeOf(k, val);
      // Only colour and model photos mean something; a size has no photo of its own
      const im = t !== "size" && v.imageUrl ? https(v.imageUrl) : null;
      if (!seen[t].has(val) && seen[t].size < 24) seen[t].set(val, im);
      else if (im && seen[t].get(val) === null) seen[t].set(val, im);
      if (t === "color" || t === "size") sku[t] = val;
      if (price > 0) { const k = t + "|" + val, o = vp.get(k); vp.set(k, o ? [Math.min(o[0], price), Math.max(o[1], price)] : [price, price]); }
    }
    sku.price = price;
    const q = [v.quantity, v.stock, v.inventory, v.quantityAvailable].find((x) => x != null && x !== "");
    if (q == null || parseFloat(q) > 0) skus.push(sku);
  }
  const list = [];
  // A size/model group with a single option is not a choice — skip it.
  // Colours are always kept: even a single colour tells the customer what they get.
  for (const t of ["color", "size", "model"]) if (t === "color" ? seen[t].size > 0 : seen[t].size > 1) for (const [val, img] of seen[t]) list.push({ type: t, cn: val, img });
  // Only text with Chinese characters needs translating ("S (40–45 kg)", "XL" stay as they are)
  const values = await mapLimit(list, 8, (x) => { const v = jinToKg(x.cn); return /[\u4e00-\u9fff]/.test(v) ? translate(v, "uz") : v; });
  const tr = new Map(list.map((x, i) => [x.type + "|" + x.cn, jinToKg(values[i] || x.cn).slice(0, 80)]));
  const combos = [];
  if (seen.color.size && seen.size.size > 1) {
    const key = new Map();
    for (const s of skus) {
      const c = tr.get("color|" + s.color), z = tr.get("size|" + s.size);
      if (!c || !z) continue;
      const k = c + "\u0001" + z;
      if (!key.has(k)) { key.set(k, combos.length); combos.push([c, z, s.price || null]); }
      else { const o = combos[key.get(k)]; if (s.price > (o[2] || 0)) o[2] = s.price; }   // a pair's price = its dearest SKU
    }
  }
  const gallery = (Array.isArray(row.images) && row.images.length ? row.images : [row.imageUrl]).filter(Boolean).map(https);
  const extra = (Array.isArray(row.descriptionImages) ? row.descriptionImages : []).map(https).filter((u) => !gallery.includes(u));
  const prices = variants.map((v) => parseFloat(v.price)).filter((p) => p > 0);
  // Real sales / rating from the shop page (field names differ between scraper versions)
  const num = (...vals) => { for (const v of vals) { const n = parseFloat(String(v == null ? "" : v).replace(/[^\d.]/g, "")); if (n > 0) return n; } return 0; };
  let sold = num(row.sold, row.soldCount, row.sales, row.salesCount, row.totalSold, row.sellCount, row.sold30d);
  const soldText = String(row.soldText || row.soldLabel || row.sold30dLabel || row.salesText || "");
  if (!sold && soldText) {
    const m = soldText.match(/([\d.]+)\s*(万)?/);
    if (m) sold = Math.round(parseFloat(m[1]) * (m[2] ? 10000 : 1)) || 0;
  }
  let rating = num(row.rating, row.score, row.itemScore, row.ratingScore, row.averageRating);
  // memo23 actor: no item rating — use the shop's own scores (description / service / shipping, 0–5)
  const shop = row.shop || {};
  if (!rating && Array.isArray(shop.ratings)) {
    const sc = shop.ratings.map((x) => parseFloat(x && x.score)).filter((n) => n > 0 && n <= 5);
    if (sc.length) rating = sc.reduce((a, b) => a + b, 0) / sc.length;
  }
  if (!rating) rating = num(shop.descriptionMatchScore);
  if (rating > 5 && rating <= 100) rating = rating / 20;   // some shops give 0-100
  if (!(rating >= 1 && rating <= 5)) rating = 0;
  const rv = row.reviews && typeof row.reviews === "object" ? row.reviews : {};
  const reviews = num(rv.reviewCount, rv.count, row.commentCount, row.reviewCount, row.reviewsCount, row.rateCount, row.totalReviews);
  return {
    sold: Math.round(sold) || 0,
    rating: rating ? Math.round(rating * 10) / 10 : null,
    reviews: Math.round(reviews) || 0,
    images: gallery.slice(0, 10),      // product gallery — shown selected in the admin review
    extra: extra.slice(0, 16),         // description pictures (size charts, promo text) — shown unselected
    price_min: prices.length ? Math.min.apply(null, prices) : parseFloat(row.price) || null,
    price_max: prices.length ? Math.max.apply(null, prices) : parseFloat(row.price) || null,
    price_typ: typicalPrice(prices) || parseFloat(row.price) || null,   // most common variant price, else the middle one
    combos,                            // [[colour, size], ...] in stock; empty = no per-colour limits known
    variants: list.map((x, i) => ({
      type: x.type,
      cn: x.cn,                        // seller's own option name (colour words are read from it)
      value: jinToKg(values[i] || x.cn).slice(0, 80),
      color_hex: x.type === "color" ? hexOf(x.cn) : null,
      image: x.img,
      // Each option's own price range: one site price must not cover a much dearer option (e.g. 5-pack vs 20-pack)
      price_min: (vp.get(x.type + "|" + x.cn) || [])[0] || null,
      price_max: (vp.get(x.type + "|" + x.cn) || [])[1] || null,
    })),
  };
}

const rateHandler = require("../lib/rate");
const { vet } = require("../lib/ai-vision");
const tagHandler = require("../lib/tag-products");
const usersHandler = require("../lib/admin-users");
const deleteAccountHandler = require("../lib/delete-account");

async function handler(req, res) {
  // Merged endpoints (Vercel Hobby allows only 12 functions):
  //   GET  /api/detail?rate=1           -> today's yuan rate (public)
  //   POST /api/detail {action:"tag"}   -> AI tags from product photos (admin)
  //   GET  /api/detail?users=1          -> customer list for admin (server-side secret key)
  //   POST /api/detail {action:"delete_account", confirm:"DELETE"} -> customer deletes own account
  if (req.method === "GET" && req.query && req.query.rate) return rateHandler(req, res);
  if (req.method === "GET" && req.query && req.query.users) return usersHandler(req, res);
  let pre = req.body;
  if (typeof pre === "string") { try { pre = JSON.parse(pre); } catch (e) { pre = {}; } }
  if (req.method === "POST" && pre && pre.action === "tag") return tagHandler(req, res);
  if (req.method === "POST" && pre && pre.action === "delete_account") return deleteAccountHandler(req, res, pre);
  if (req.method === "POST" && pre && pre.action === "vet") {
    // AI photo check before publishing: overlaid text on gallery photos, colour options that don't match. Max 4 products per call.
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (!(await isAllowed(req))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }
    const items = (Array.isArray(pre.items) ? pre.items : []).slice(0, 3);
    const out = await Promise.all(items.map((it) => vet(it, 20000).catch((e) => ({ error: e.message }))));
    res.status(200).json({ results: out });
    return;
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (!APIFY_TOKEN) { res.status(500).json({ error: "APIFY_TOKEN Vercel da o'rnatilmagan" }); return; }
  if (!(await isAllowed(req))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }

  try {
    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      const ids = ((body && body.ids) || []).map((x) => String(x).replace(/\D/g, "")).filter(Boolean).slice(0, body && body.big ? 120 : 20);
      if (!ids.length) { res.status(400).json({ error: "ids kerak" }); return; }
      const run = await apify("/acts/" + ACTOR + "/runs", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ startUrls: ids, includeVariants: true, maxItems: Math.max(100, ids.length) }),
      });
      res.status(200).json({ runId: run.data.id });
      return;
    }

    if (req.query.usage) {
      // This month's Apify spend, for the admin's cost report
      const lim = (await apify("/users/me/limits")).data || {};
      const cur = lim.current || {}, max = lim.limits || {};
      res.status(200).json({ usedUsd: cur.monthlyUsageUsd != null ? cur.monthlyUsageUsd : null, limitUsd: max.maxMonthlyUsageUsd != null ? max.maxMonthlyUsageUsd : null });
      return;
    }
    const runId = String(req.query.run || "").replace(/[^A-Za-z0-9]/g, "");
    if (!runId) { res.status(400).json({ error: "run kerak" }); return; }
    const run = (await apify("/actor-runs/" + runId)).data;
    if (["READY", "RUNNING"].includes(run.status)) { res.status(200).json({ status: "RUNNING" }); return; }
    if (run.status !== "SUCCEEDED") { res.status(200).json({ status: run.status, error: "Apify run: " + run.status }); return; }
    const rows = await apify("/datasets/" + run.defaultDatasetId + "/items?clean=true");
    const products = {};
    let items = (Array.isArray(rows) ? rows : []).filter((r) => r && r.itemId && r.type !== "review");
    // Big runs are read in pages so each call stays well inside the time limit: ?peek=1 gives the count, ?offset=&limit= a page
    if (req.query.peek) { res.status(200).json({ status: "SUCCEEDED", total: items.length }); return; }
    if (req.query.limit) { const off = Math.max(0, parseInt(req.query.offset) || 0); items = items.slice(off, off + Math.min(30, parseInt(req.query.limit) || 15)); }
    const shaped = await mapLimit(items, 4, shape);
    items.forEach((r, i) => { products[String(r.itemId)] = shaped[i]; });
    res.status(200).json({ status: "SUCCEEDED", products });
  } catch (e) {
    res.status(500).json({ error: e.message || "xato" });
  }
}

module.exports = handler;
module.exports._test = { props, typeOf, jinToKg, hexOf, shape, cleanVal };
