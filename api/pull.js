// Bulk pull from Taobao + Pinduoduo into the hidden queue (import_queue). No links needed.
// Nothing becomes visible on the site here: the admin filters the queue and publishes what they want.
//
// Input (POST JSON): { source: "taobao" | "pdd" | "both", keyword?: "any language", cat?: "tech|shoes|fashion|home|", count?: 1-30 }
// Output (JSON): { added, skipped, keyword, errors: [] }
//
// Vercel env vars:
//   APIFY_TOKEN   (required)
//   ADMIN_EMAILS  (recommended)
//   AI_BASE_URL + AI_API_KEY + AI_MODEL   (weight/category guess via AnyModel; falls back to ANTHROPIC_API_KEY)
//   APIFY_TAOBAO_ACTOR (optional, default laptime~taobao-scraper)
//   APIFY_PDD_ACTOR    (optional, default automation-lab~pinduoduo-products-scraper)

const APIFY_TOKEN = clean(process.env.APIFY_TOKEN);
const TAOBAO_ACTOR = (process.env.APIFY_TAOBAO_ACTOR || "laptime~taobao-scraper").replace("/", "~");
const PDD_ACTOR = (process.env.APIFY_PDD_ACTOR || "automation-lab~pinduoduo-products-scraper").replace("/", "~");

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const CATS = ["tech", "shoes", "fashion", "home"];
// Below this (yuan) listings are usually bait: the cheapest variant is a sticker or a cable, not the product.
const MIN_PRICE = 3;

const CAT_KEYWORDS = {
  tech: ["蓝牙耳机", "数据线 快充", "手机支架", "充电宝 迷你", "LED 小夜灯", "无线鼠标", "手机壳"],
  shoes: ["拖鞋 夏季", "运动鞋 男", "帆布鞋 女", "洞洞鞋", "儿童运动鞋"],
  fashion: ["T恤 男 纯棉", "袜子 女", "棒球帽", "斜挎包 女", "项链 女", "围巾"],
  home: ["收纳盒", "厨房 小工具", "保温杯", "香薰 摆件", "毛巾 纯棉", "挂钩 免打孔"],
};

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function soldNum(n, label) {
  const v = parseInt(n);
  if (v > 0) return v;
  const m = String(label || "").replace(/,/g, "").match(/([\d.]+)\s*(万|w|k|千|M)?/i);
  if (!m) return 0;
  const mult = { "万": 10000, "w": 10000, "W": 10000, "千": 1000, "k": 1000, "K": 1000, "M": 1000000, "m": 1000000 }[m[2]] || 1;
  return Math.round(parseFloat(m[1]) * mult) || 0;
}
function https(u) { u = String(u || ""); return u.startsWith("//") ? "https:" + u : u; }

async function getUser(token) {
  if (!token) return null;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (!r.ok) return null;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allow.length && !allow.includes((u.email || "").toLowerCase())) return null;
    return u.id ? u : null;
  } catch (e) { return null; }
}

// ---------- translation (free Google endpoint, same one scrape.js uses) ----------
async function translate(text, to, from) {
  if (!text) return "";
  try {
    const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + (from || "zh-CN") + "&tl=" + to + "&dt=t&q=" + encodeURIComponent(text);
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const d = await r.json();
    return (d && d[0] ? d[0].map((x) => x && x[0]).filter(Boolean).join("") : "") || "";
  } catch (e) { return ""; }
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------- Apify ----------
async function runActor(actor, input) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 37000);
  try {
    const r = await fetch("https://api.apify.com/v2/acts/" + actor + "/run-sync-get-dataset-items?timeout=35&token=" + encodeURIComponent(APIFY_TOKEN), {
      method: "POST", signal: controller.signal, headers: { "content-type": "application/json" }, body: JSON.stringify(input),
    });
    if (!r.ok) {
      let msg = "";
      try { const j = await r.json(); msg = (j && j.error && (j.error.message || j.error.type)) || ""; } catch (e) {}
      throw new Error("Apify " + r.status + (msg ? " — " + msg : ""));
    }
    const rows = await r.json();
    return Array.isArray(rows) ? rows : [];
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "Apify: vaqt tugadi" : e.message);
  } finally { clearTimeout(timer); }
}

function isTmall(x) { return /tmall\.com/i.test(String(x.url || "")) || x.isTmall === true || x.tmall === true; }

async function fromTaobao(keyword, count, minPrice, maxPrice, brand, en) {
  // brand: "brand" = only Tmall (official brand stores), "nobrand" = ordinary Taobao sellers, "" = any
  // en: English keyword searches the English catalogue, which carries 30-day sales (sold30d)
  const input = { searchQueries: [keyword], maxItems: count, sort: "sales", minPrice };
  if (en) input.catalogLanguage = "en";
  if (maxPrice) input.maxPrice = maxPrice;
  if (brand === "brand") input.tmallOnly = true;
  const rows = await runActor(TAOBAO_ACTOR, input);
  return rows.filter((x) => x && !x.error && x.title && x.itemId && !(brand === "nobrand" && isTmall(x))).map((x) => ({
    source: "taobao",
    ext_id: String(x.itemId),
    url: x.url || x.catalogUrl || "",
    name_cn: String(x.title).slice(0, 300),
    price_cny: parseFloat(x.price) || null,
    sold: soldNum(x.sold30d, x.sold30dLabel),
    sold_label: x.sold30dLabel || "",
    images: (Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl]).filter(Boolean).map(https).slice(0, 8),
  }));
}

// Best sellers with real sales counts: memo23~taobao-scraper sorted by sales gives soldCount/soldText (top 10 per keyword).
// Rows its own minSales / price filters drop are not billed.
const SALES_ACTOR = (process.env.APIFY_DETAIL_ACTOR || "memo23~taobao-scraper").replace("/", "~");
async function fromTaobaoSales(keyword, count, minPrice, maxPrice, minSales) {
  const input = { searchQueries: [keyword], searchSort: "sales", maxItems: Math.min(count, 10), maxProductsPerKeyword: Math.min(count, 10),
    translateKeywords: false, scrapeDetails: false, includeVariants: false, priceMin: Math.max(0, Math.floor(minPrice)) };
  if (maxPrice) input.priceMax = Math.ceil(maxPrice);
  if (minSales > 0) input.minSales = minSales;
  // Async: start the run and wait up to 40 s; if it is still running, the admin asks again with { run }
  const run = await apifyApi("/acts/" + SALES_ACTOR + "/runs?waitForFinish=30", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  return salesRowsOf(run);
}
async function apifyApi(path, opts) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch("https://api.apify.com/v2" + path + sep + "token=" + encodeURIComponent(APIFY_TOKEN), Object.assign({ signal: AbortSignal.timeout(45000) }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Apify " + r.status + ((j.error && j.error.message) ? " — " + j.error.message : ""));
  return j.data || j;
}
// One run for many keywords (the free Apify plan allows only ~10 runs of this actor a day).
async function startSalesBatch(b) {
  const kws = b.queries.map((q) => q.kw);
  const input = { searchQueries: kws, searchSort: "sales", maxProductsPerKeyword: 10, maxItems: 10 * kws.length,
    translateKeywords: false, scrapeDetails: false, includeVariants: false, priceMin: Math.max(0, Math.floor(parseFloat(b.priceMin) || 0)) };
  if (parseFloat(b.priceMax) > 0) input.priceMax = Math.ceil(parseFloat(b.priceMax));
  if (parseInt(b.minSales) > 0) input.minSales = parseInt(b.minSales);
  const run = await apifyApi("/acts/" + SALES_ACTOR + "/runs?waitForFinish=5", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  return run.id;
}
async function salesRowsOf(run) {
  if (!run || !run.id) throw new Error("Apify: run yo'q");
  if (run.status === "READY" || run.status === "RUNNING") { const e = new Error("pending"); e.pending = run.id; throw e; }
  if (run.status !== "SUCCEEDED") throw new Error("Apify run " + run.status);
  const rows = await apifyApi("/datasets/" + run.defaultDatasetId + "/items?format=json", {});
  const list = Array.isArray(rows) ? rows : [];
  lastSalesKeys = "run: " + String(run.statusMessage || "").slice(0, 500) + " · qator " + list.length + (list[0] ? " · " + Object.keys(list[0]).map((k) => k + "=" + (typeof list[0][k] === "object" ? "{}" : String(list[0][k]).slice(0, 30))).join(" ").slice(0, 700) : "");
  return mapSalesRows(list);
}
async function fromSalesRun(runId) {
  return salesRowsOf(await apifyApi("/actor-runs/" + encodeURIComponent(runId) + "?waitForFinish=30", {}));
}
// The actor's sales field name varies by mode; take the first field that looks like a sales count.
function salesOf(x) {
  const direct = soldNum(x.soldCount, x.soldText) || soldNum(x.salesCount, x.salesText) || soldNum(x.sold, x.sold) || soldNum(x.sales, x.sales)
    || soldNum(x.realSales, x.realSales) || soldNum(x.monthSales, x.monthSales) || soldNum(x.sellCount, x.sellCount);
  if (direct) return direct;
  for (const k of Object.keys(x || {})) {
    if (/sold|sale|sell|deal|付款|销量/i.test(k) && x[k] != null && typeof x[k] !== "object") { const v = soldNum(x[k], x[k]); if (v) return v; }
  }
  return 0;
}
let lastSalesKeys = "";
function mapSalesRows(rows) {

  return rows.filter((x) => x && !x.error && x.title && x.itemId && x.type !== "review").map((x) => ({
    source: "taobao",
    ext_id: String(x.itemId),
    url: x.url || "",
    name_cn: String(x.title).slice(0, 300),
    price_cny: parseFloat(x.price) || null,
    q: String(x.sourceQuery || x.searchQuery || x.query || ""),
    sold: salesOf(x),
    sold_label: String(x.soldText || x.salesText || x.sold || x.sales || "").slice(0, 40),
    images: (Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl]).filter(Boolean).map(https).slice(0, 8),
  }));
}

async function fromPdd(keyword, count, minPrice, maxPrice) {
  const input = { searchQueries: [keyword], maxItemsPerSource: count, maxItems: count, sortBy: "sales", minPriceCny: minPrice };
  if (maxPrice) input.maxPriceCny = maxPrice;
  const rows = await runActor(PDD_ACTOR, input);
  return rows.filter((x) => x && !x.error && x.title && x.goodsId).map((x) => ({
    source: "pdd",
    ext_id: String(x.goodsId),
    url: x.mobileUrl || x.url || "",
    name_cn: String(x.title).slice(0, 300),
    price_cny: parseFloat(x.wholesalePriceCny || x.groupPriceCny) || null,
    sold: soldNum(x.salesCount, x.salesText),
    sold_label: x.salesText || "",
    images: (Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl]).filter(Boolean).map(https).slice(0, 8),
  }));
}

// ---------- AI (text) ----------
async function aiText(system, user, maxTokens, timeoutMs) {
  const altBase = clean(process.env.AI_BASE_URL).replace(/\/+$/, "");
  const altKey = clean(process.env.AI_API_KEY);
  const altModel = clean(process.env.AI_MODEL);
  const antKey = clean(process.env.ANTHROPIC_API_KEY);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 50000);
  try {
    if (altBase && altKey && altModel) {
      const r = await fetch(altBase + "/chat/completions", {
        method: "POST", signal: controller.signal, headers: { "content-type": "application/json", authorization: "Bearer " + altKey },
        body: JSON.stringify({ model: altModel, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      });
      if (!r.ok) throw new Error("AI " + r.status);
      const d = await r.json();
      return String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
    }
    if (antKey) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: controller.signal, headers: { "content-type": "application/json", "x-api-key": antKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
      });
      if (!r.ok) throw new Error("AI " + r.status);
      const d = await r.json();
      return (d.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    }
    throw new Error("AI sozlanmagan");
  } catch (e) {
    throw e.name === "AbortError" ? new Error("AI javob bermadi") : e;
  } finally { clearTimeout(timer); }
}
function jsonArray(text) { const m = String(text).replace(/```json|```/g, "").match(/\[[\s\S]*\]/); return m ? JSON.parse(m[0]) : []; }

// ---------- AI: weight + category for all titles in ONE request ----------
async function guessWeights(titles) {
  const system = 'For each numbered Chinese product title, guess the realistic shipping weight of ONE unit in kg incl. packaging, its category and whether it is bulky. ' +
    'Reply with ONLY a JSON array, same order and length, no markdown: [{"w":0.3,"cat":"tech","bulky":false}, ...]. ' +
    'cat is one of "tech" | "shoes" | "fashion" | "home". bulky = large/heavy/awkward items (furniture, big appliances, anything over about 2 kg). Round weights up when unsure.';
  const arr = jsonArray(await aiText(system, titles.map((t, i) => (i + 1) + ". " + t).join("\n"), 40 * titles.length + 200, 15000));
  return titles.map((_, i) => arr[i] || {});
}

// ---------- AI: short shop names + one-line descriptions (UZ/RU) for many products in ONE request ----------
// POST /api/pull { action: "names", items: ["<chinese or long title>", ...] }  (max 20)
const NAMES_SYSTEM =
  'You write product cards for Savat.uz, an online store in Uzbekistan selling goods from China. ' +
  'For each numbered product title (Chinese, or a clumsy machine translation) write a clean short name and a one-line description. ' +
  'Reply with ONLY a JSON array, same order and length, no markdown: [{"name_uz":"...","name_ru":"...","sub_uz":"...","sub_ru":"..."}, ...]. ' +
  'name: what the product IS, natural and short, max 45 characters, Uzbek in LATIN script / Russian; drop SEO spam, years, "new", "hot", shop and brand-like noise unless it is a real known brand. ' +
  'sub: one line, max 90 characters, 2-4 key features from the title (material, size, use). Never invent specs that are not in the title.';
async function writeNames(titles) {
  const arr = jsonArray(await aiText(NAMES_SYSTEM, titles.map((t, i) => (i + 1) + ". " + String(t).slice(0, 300)).join("\n"), 120 * titles.length + 200));
  const cut = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
  return titles.map((_, i) => {
    const a = arr[i] || {};
    return { name_uz: cut(a.name_uz, 60), name_ru: cut(a.name_ru, 60), sub_uz: cut(a.sub_uz, 120), sub_ru: cut(a.sub_ru, 120) };
  });
}

async function handler(req, res) {
  // Old "O'zi topsin" search lives here too (Vercel Hobby allows only 12 functions)
  let pre = req.body;
  if (typeof pre === "string") { try { pre = JSON.parse(pre); } catch (e) { pre = {}; } }
  if (req.method === "POST" && pre && pre.action === "discover") return discoverHandler(req, res);
  if (req.method === "POST" && pre && pre.action === "names") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    const token0 = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
    if (!(await getUser(token0))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }
    const titles = (Array.isArray(pre.items) ? pre.items : []).map((t) => String(t || "")).slice(0, 20);
    if (!titles.length) { res.status(400).json({ error: "items kerak" }); return; }
    try { res.status(200).json({ names: await writeNames(titles) }); }
    catch (e) { res.status(502).json({ error: e.message }); }
    return;
  }

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "POST kerak" }); return; }
  if (!APIFY_TOKEN) { res.status(500).json({ error: "APIFY_TOKEN Vercel da o'rnatilmagan" }); return; }
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!(await getUser(token))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }

  // Admin: the last runs of the Taobao actor (status, time, rows, message) — to see why a search came back thin.
  if (pre && pre.action === "runs") {
    try {
      const list = await apifyApi("/acts/" + SALES_ACTOR + "/runs?desc=1&limit=" + Math.min(15, Math.max(1, parseInt(pre.limit) || 8)));
      const items = (list.items || []);
      const out = await Promise.all(items.map(async (r) => {
        let msg = "", inp = null, cnt = null;
        try { const full = await apifyApi("/actor-runs/" + r.id); msg = String(full.statusMessage || "").slice(0, 300); } catch (e) {}
        try { const ds = await apifyApi("/datasets/" + r.defaultDatasetId); cnt = ds.itemCount; } catch (e) {}
        let sample = null;
        if (pre.sample && cnt) try {
          const it = await apifyApi("/datasets/" + r.defaultDatasetId + "/items?limit=1&clean=1");
          const x = (Array.isArray(it) ? it : [])[0] || {}, pick = {};
          const walk = (o, pre2, d) => { for (const k of Object.keys(o || {})) { const v = o[k], key = pre2 + k;
            if (v && typeof v === "object" && !Array.isArray(v) && d < 2) walk(v, key + ".", d + 1);
            else if (/sold|sale|sell|deal|review|comment|rate|rating|count|month|pay|buy/i.test(k) && (v == null || typeof v !== "object")) pick[key] = String(v).slice(0, 40); } };
          walk(x, "", 0);
          sample = { keys: Object.keys(x).slice(0, 60).join(","), fields: pick };
        } catch (e) { sample = { err: e.message }; }
        return { id: r.id, status: r.status, started: r.startedAt, finished: r.finishedAt, usd: r.usageTotalUsd, rows: cnt, msg, sample };
      }));
      res.status(200).json({ runs: out });
    } catch (e) { res.status(502).json({ error: e.message }); }
    return;
  }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const source = ["taobao", "pdd", "both"].includes(body.source) ? body.source : "both";
  const count = Math.min(30, Math.max(1, parseInt(body.count) || 20));
  const cat = CAT_KEYWORDS[body.cat] ? body.cat : pick(Object.keys(CAT_KEYWORDS));
  const minPrice = Math.max(MIN_PRICE, parseFloat(body.minPrice) || 0); // yuan
  let maxPrice = Math.max(0, parseFloat(body.maxPrice) || 0) || null;  // yuan
  if (maxPrice && maxPrice < minPrice) maxPrice = null;
  const brand = ["brand", "nobrand"].includes(body.brand) ? body.brand : "";

  // Keyword: any language. Non-Chinese text is translated to Chinese so both marketplaces understand it.
  let keyword = clean(body.keyword).slice(0, 80);
  const en = body.en === true && keyword && !/[一-鿿]/.test(keyword);
  if (keyword && !en && !/[一-鿿]/.test(keyword)) keyword = (await translate(keyword, "zh-CN", "auto")) || keyword;
  if (!keyword) keyword = pick(CAT_KEYWORDS[cat]);

  const errors = [];
  let salesRows = -1; lastSalesKeys = "";
  // Batch sales search: { batch: { queries:[{kw,cat}], priceMin, priceMax, minSales } } starts one run;
  // then { batch, run, offset, limit } saves that run's rows a slice at a time.
  const batch = body.batch && Array.isArray(body.batch.queries) && body.batch.queries.length ? body.batch : null;
  let batchTotal = 0;
  if (batch) {
    batch.queries = batch.queries.slice(0, 80).map((q) => ({ kw: clean(q.kw).slice(0, 80), cat: CAT_KEYWORDS[q.cat] ? q.cat : "home" })).filter((q) => q.kw);
    if (!body.run) {
      try { res.status(200).json({ pending: await startSalesBatch(batch) }); }
      catch (e) { res.status(502).json({ error: "Taobao (sotuv): " + e.message }); }
      return;
    }
  }
  const per = source === "both" && brand !== "brand" ? Math.ceil(count / 2) : count;
  const jobs = [];
  let pending = null;
  if (batch) {
    const off = Math.max(0, parseInt(body.offset) || 0), lim = Math.min(60, Math.max(1, parseInt(body.limit) || 40));
    const catOf = {}; batch.queries.forEach((q) => { catOf[q.kw] = q.cat; });
    jobs.push(fromSalesRun(String(body.run)).then((rows) => {
      salesRows = rows.length; batchTotal = rows.length;
      return rows.slice(off, off + lim).map((x) => {
        const q = catOf[x.q] ? { kw: x.q, cat: catOf[x.q] } : batch.queries.find((b) => x.q && (x.q.indexOf(b.kw) >= 0 || b.kw.indexOf(x.q) >= 0)) || { kw: x.q || keyword, cat: "" };
        return Object.assign(x, { keyword: q.kw, bcat: q.cat });
      });
    }).catch((e) => { if (e.pending) pending = e.pending; else errors.push("Taobao (sotuv): " + e.message); return []; }));
  } else if (source !== "pdd" && body.sales === true && brand !== "brand")
    jobs.push((body.run ? fromSalesRun(String(body.run)) : fromTaobaoSales(keyword, per, minPrice, maxPrice, parseInt(body.minSales) || 0))
      .then((rows) => { salesRows = rows.length; return rows.length ? rows : (errors.push("Taobao (sotuv): 0 ta"), []); })
      .catch((e) => { if (e.pending) pending = e.pending; else errors.push("Taobao (sotuv): " + e.message); return []; }));
  else if (source !== "pdd") jobs.push(fromTaobao(keyword, per, minPrice, maxPrice, brand, en).catch((e) => { errors.push("Taobao: " + e.message); return []; }));
  if (batch) {} else if (source !== "taobao" && brand === "brand") errors.push("Pinduoduo: brend filtri yo'q, faqat Taobao (Tmall) tortildi");
  else if (source !== "taobao") jobs.push(fromPdd(keyword, per, minPrice, maxPrice).catch((e) => { errors.push("Pinduoduo: " + e.message); return []; }));
  // Actors filter by price too, but double-check here: some return the price of a different variant.
  const items = (await Promise.all(jobs)).flat().filter((x) => x.images.length &&
    !(x.price_cny && x.price_cny < minPrice) && !(maxPrice && x.price_cny && x.price_cny > maxPrice));

  if (pending) { res.status(200).json({ pending, keyword }); return; }
  if (!items.length) { res.status(200).json({ added: 0, skipped: 0, keyword, total: batchTotal, salesRows, salesKeys: lastSalesKeys, errors: errors.length ? errors : ["Mahsulot topilmadi"] }); return; }

  // Names UZ/RU (free) and weights (one AI call) in parallel.
  const [uz, ru, guesses] = await Promise.all([
    mapLimit(items, 8, (x) => translate(x.name_cn, "uz")),
    mapLimit(items, 8, (x) => translate(x.name_cn, "ru")),
    guessWeights(items.map((x) => x.name_cn)).catch((e) => { errors.push("Vazn (AI): " + e.message); return items.map(() => ({})); }),
  ]);

  const rows = items.map((x, i) => {
    const g = guesses[i] || {};
    const w = parseFloat(g.w);
    return Object.assign({}, x, {
      name_uz: (uz[i] || x.name_cn).slice(0, 200),
      name_ru: (ru[i] || x.name_cn).slice(0, 200),
      weight: w > 0 && w < 100 ? Math.round(w * 100) / 100 : null,
      cat: x.bcat || (CATS.includes(g.cat) ? g.cat : (CAT_KEYWORDS[body.cat] ? body.cat : "home")),
      bulky: g.bulky === true || w > 2,
      keyword: x.keyword || keyword,
      status: "new",
    });
  });
  rows.forEach((x) => { delete x.q; delete x.bcat; });

  // Save with the admin's own login. Duplicates (same source + id) are ignored, so re-pulling is safe
  // and products you already rejected or published don't come back.
  const r = await fetch(SUPABASE_URL + "/rest/v1/import_queue?on_conflict=source,ext_id", {
    method: "POST",
    headers: {
      apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token, "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=representation",
    },
    body: JSON.stringify(rows),
  });
  if (!r.ok) {
    let msg = "";
    try { const j = await r.json(); msg = j.message || j.hint || ""; } catch (e) {}
    res.status(502).json({ error: "Bazaga yozilmadi: " + r.status + (msg ? " — " + msg : "") + (r.status === 404 ? " (import_queue jadvali yaratilmaganmi?)" : ""), errors });
    return;
  }
  const saved = await r.json().catch(() => []);
  const added = Array.isArray(saved) ? saved.length : 0;
  // Rows pulled earlier without a sales count get the real one now (status is left as it is)
  await mapLimit(rows.filter((x) => x.sold > 0), 5, (x) => fetch(SUPABASE_URL + "/rest/v1/import_queue?source=eq." + x.source + "&ext_id=eq." + encodeURIComponent(x.ext_id) + "&sold=eq.0", {
    method: "PATCH", headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ sold: x.sold, sold_label: x.sold_label }),
  }).catch(() => null));
  res.status(200).json({ added, skipped: rows.length - added, keyword, total: batchTotal, errors, salesRows, salesKeys: lastSalesKeys, sold: rows.map((x) => x.sold) });
}

module.exports = handler;
