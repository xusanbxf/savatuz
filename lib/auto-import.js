// Automatic Taobao import, run on the server by a timer (Supabase pg_cron -> GET /api/auto?tick=1, every 10 min)
// and by Apify itself when one of our runs ends (webhook -> same URL). No admin page has to stay open.
//
// One "tick" does a small, safe step and saves its state in the auto_state table:
//   1. a finished detail run (memo23: colours, sizes, per-option prices) -> check every product -> publish the good ones
//   2. queue rows that already have details -> check -> publish
//   3. a finished search run (laptime: English catalogue with 30-day sales) -> pre-filter -> candidates
//   4. start the next detail run (max 20 candidates) or the next search (next keyword of the plan)
// The same quality rules as the manual review (Husan, 16–17.12):
//   - real sales (30-day) and shop rating >= 4.5; no odd items (spare parts, price-difference links, stickers ...)
//   - price on the final site price (goods + cargo), see priceRule: under 100k any; 100–150k strong sellers; over 150k tech/home only;
//     tech/home over the band are NOT published, they wait for Husan in the review list
//   - one site price must not sell a dearer option cheap: options priced far from the typical price are dropped
//   - every colour has its own photo whose main colour fits the name; sizes per colour from real stock
//   - no Chinese, no pinyin in names and options (楠竹 -> "Bambuk", never "Nanzhu"); unclear options are dropped
//   - the cover (first photo) must be clean: plain background, no text bands, no promo banners, no shop logo
// Costs: only Apify ($0.29 per 1000 search results, memo23 $0.004 per product + $0.005 per run) and a tiny text-AI call
// for names (AnyModel, ~$0.0003 per product, falls back to free Google translate). Photos are checked in code (free).

const IMG = require("./img-check");
const OCR = require("./ocr");
let OCR_UNTIL = 0;   // OCR of covers stops at this time; products not checked wait for the next tick
const detailMod = require("../api/detail");
const FREE = require("./free-sources");
const { shape } = detailMod._test;

const SB = "https://gjsaelqqubmlwnmfyuso.supabase.co";
function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }
const SERVICE = clean(process.env.SUPABASE_SERVICE_KEY);
const APIFY_TOKEN = clean(process.env.APIFY_TOKEN);
const SEARCH_ACTOR = "laptime~taobao-scraper";
const DETAIL_ACTOR = (process.env.APIFY_DETAIL_ACTOR || "memo23~taobao-scraper").replace("/", "~");
const PZ_ACTOR = "pizani~taobao-product-scraper";   // details, one product per run, ~$0.005, no free-plan run limit
const SELF = "https://www.savatmarket.uz/api/auto?tick=1";

const CARGO_PER_KG = 83000;
const DEF_W = { tech: 0.3, shoes: 0.9, fashion: 0.4, home: 0.6 };
const MARKET_MULT = 4.5;
const LIMITS = {
  apifyMonthUsd: 4.6,       // stop starting runs when this month's Apify use reaches this (free plan gives $5)
  detailRunsPer24h: 9,      // memo23 on the free plan: 10 runs in any 24 hours
  detailPerRun: 20,         // memo23 on the free plan: 20 products per run
  searchesPerDay: 90,
  takePerStep: 8,           // best sellers of one search that go on to the (paid) detail step
  candMax: 60,
  pzParallel: 4, useAi: false, perKeyword: 5,            // pizani runs at the same time; perKeyword: products of one kind on the site (Husan, Dec 18: up to 5)
  goodRating: 4.8,          // shop score from the search row; over 100k it stands in for 1000+ sales (Husan, Dec 18)
  yieldMin: 8, yieldRate: 0.15,   // a search word whose paid details pass less than 15% after 8 tries gets no more details
};

// ---------- small helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function sbHeaders(extra) {
  const h = { apikey: SERVICE, "Content-Type": "application/json" };
  if (/^eyJ/.test(SERVICE)) h.Authorization = "Bearer " + SERVICE;   // legacy service_role JWT
  return Object.assign(h, extra || {});
}
async function sb(path, opts) {
  const o = Object.assign({}, opts || {});
  o.headers = sbHeaders(o.headers);
  const r = await fetch(SB + "/rest/v1/" + path, o);
  const t = await r.text();
  if (!r.ok) throw new Error("DB " + r.status + " " + t.slice(0, 160));
  return t ? JSON.parse(t) : null;
}
async function apify(path, opts) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch("https://api.apify.com/v2" + path + sep + "token=" + encodeURIComponent(APIFY_TOKEN), Object.assign({ signal: AbortSignal.timeout(25000) }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("Apify " + r.status + ((j.error && j.error.message) ? " — " + j.error.message : ""));
  return j.data !== undefined ? j.data : j;
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  async function worker() { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
let GTX = { ok: 0, err: 0, last: "" };
// Known wrong machine translations into Uzbek (hair "bangs" -> "explosions", "duck bill clip" -> "duck ball clip")
const UZ_FIX = [
  [/(soch )?portlash(lar)?(i|ni|ning|ga|da)?\b/gi, "chakka soch"], [/\bsomon(li|ga)?\b/gi, "naycha$1"], [/o['‘’]rdak (tupi|to['‘’]pi|tumshug['‘’]i)( uchun)?( kichik)? (klipi?|qisqich(i)?)/gi, "tekis qisqich"],
];
async function gtx(text, to, from) {
  if (!text) return "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=" + (from || "auto") + "&tl=" + to + "&dt=t&q=" + encodeURIComponent(text), { signal: AbortSignal.timeout(8000) });
      const t = await r.text();
      if (!r.ok || t.charAt(0) !== "[") throw new Error("gtx " + r.status);
      const d = JSON.parse(t);
      GTX.ok++;
      let out = (d && d[0] ? d[0].map((x) => x && x[0]).filter(Boolean).join("") : "") || "";
      if (to === "uz") UZ_FIX.forEach(([re, w]) => { out = out.replace(re, w); });
      return out;
    } catch (e) { GTX.err++; GTX.last = String(e.message || e).slice(0, 60); await new Promise((ok) => setTimeout(ok, 600)); }
  }
  return "";
}
// Common English option words -> Uzbek, so plain colours and sizes need no translation call at all
const EN_UZ = [
  [/\b(dark|deep) ?(grey|gray)\b/, "To'q kulrang"], [/\blight ?(grey|gray)\b/, "Och kulrang"], [/\b(grey|gray)\b/, "Kulrang"],
  [/\bnavy( blue)?\b|\bdark blue\b|\bdeep blue\b/, "To'q ko'k"], [/\b(sky|light) blue\b|\bbaby blue\b/, "Havorang"], [/\bblue\b/, "Ko'k"],
  [/\b(army|olive|dark) green\b|\bkhaki\b|\bolive\b/, "Xaki"], [/\b(light|mint) green\b|\bmint\b/, "Och yashil"], [/\bgreen\b/, "Yashil"],
  [/\bteal\b|\bcyan\b/, "Moviy-yashil"], [/\b(wine|burgundy|wine red|maroon)\b/, "To'q qizil"], [/\bred\b/, "Qizil"],
  [/\b(light pink|pale pink)\b/, "Och pushti"], [/\b(pink|rose)\b/, "Pushti"], [/\b(purple|violet|lavender)\b/, "Binafsha"],
  [/\b(coffee|dark brown|chocolate)\b/, "Qahvarang"], [/\b(brown|camel)\b/, "Jigarrang"], [/\b(beige|apricot|cream|ivory|off[- ]white|champagne)\b/, "Bej"],
  [/\byellow\b/, "Sariq"], [/\borange\b/, "To'q sariq"], [/\bblack\b/, "Qora"], [/\bwhite\b/, "Oq"],
  [/\bsilver\b/, "Kumushrang"], [/\bgold(en)?\b/, "Oltinrang"], [/\b(transparent|clear)\b/, "Shaffof"],
  [/\b(basic|standard|default|regular|normal)( model| version| style)?\b/, "Standart"],
];
const EN_FILLER = /\b(colou?r|the|and|with|in|of|style|model|section|version|ver|classic|basic|standard|solid|matte|glossy|new|upgraded?|plain|single|pure|series)\b|[\/&,+()\-–.:;★●]|\d+$/g;
function enWordsUz(v) {
  // only when the option is nothing but colour words: "Dark Gray", "Black/White", "Navy Blue Color"
  let s = " " + String(v || "").toLowerCase() + " ";
  const found = [];
  for (let guard = 0; guard < 3; guard++) {
    let best = null;
    for (const [re, uz] of EN_UZ) { const m = s.match(re); if (m && (!best || m.index < best.i)) best = { i: m.index, len: m[0].length, uz }; }
    if (!best) break;
    if (!found.includes(best.uz)) found.push(best.uz);
    s = s.slice(0, best.i) + " " + s.slice(best.i + best.len);
  }
  if (!found.length || s.replace(EN_FILLER, " ").trim()) return "";
  return found.length === 1 ? found[0] : found[0] + "-" + found[1].toLowerCase();
}
function soldNum(n, label) {
  const v = parseInt(n); if (v > 0) return v;
  const m = String(label || "").replace(/,/g, "").match(/([\d.]+)\s*(万|w|k|千|M)?/i);
  if (!m) return 0;
  const mult = { "万": 10000, w: 10000, W: 10000, "千": 1000, k: 1000, K: 1000, M: 1000000 }[m[2]] || 1;
  return Math.round(parseFloat(m[1]) * mult) || 0;
}
const httpsU = (u) => { u = String(u || ""); return u.startsWith("//") ? "https:" + u : u; };
const cargo = (w) => Math.round(w * CARGO_PER_KG / 1000) * 1000;

// ---------- rate (yuan -> so'm), same rule as the admin page ----------
let RATE = null;
async function loadRate() {
  if (RATE) return RATE;
  let s = {};
  try { s = ((await sb("settings?id=eq.1&select=cny_rate,cny_auto,cny_markup")) || [])[0] || {}; } catch (e) {}
  let cbu = 0;
  try {
    const r = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/CNY/", { signal: AbortSignal.timeout(8000) });
    const d = await r.json(); const row = Array.isArray(d) ? d.find((x) => x && x.Ccy === "CNY") || d[0] : d;
    cbu = parseFloat(String((row && row.Rate) || "").replace(",", ".")) || 0;
  } catch (e) {}
  const markup = s.cny_markup != null ? parseFloat(s.cny_markup) : 3;
  if (s.cny_auto !== false && cbu > 100) RATE = Math.round(cbu * (1 + markup / 100));
  else RATE = parseFloat(s.cny_rate) || 1874;
  return RATE;
}
const finalPrice = (yuan, w, rate) => Math.round(yuan * rate / 100) * 100 + cargo(w);

// ---------- the plan: what to look for, in which price band (final site price, so'm) ----------
// English keywords: Taobao's English catalogue carries real 30-day sales. Husan's bands: many under 50k and 100k,
// 100–150k only strong sellers, over 150k only tech/home. Clothes stay cheap.
// shipping weight per kind of item (kg, with packaging); the category default is far off for small things
const KW_W = { "desk phone stand": 0.2, "vegetable peeler": 0.15, "baseball cap": 0.25, "type-c fast charging cable": 0.1, "men socks": 0.25, "clear phone case": 0.1,
  "adhesive wall hooks": 0.2, "knitted beanie": 0.2, "led night light": 0.2, "women winter scarf": 0.3, "silent wireless mouse": 0.2, "touchscreen winter gloves": 0.15,
  "fast charger": 0.15, "cotton towel": 0.35, "men wallet": 0.2, "men belt": 0.3, "kids socks": 0.2, "type-c wired earphones": 0.1, "large mouse pad": 0.4,
  "car phone holder": 0.2, "clothes storage bag": 0.4, "hair clip": 0.1, "wireless bluetooth earbuds": 0.2, "selfie stick tripod": 0.4, "electric toothbrush": 0.4 };
// short search words: the English catalogue had no page for the long ones ("men socks", "clear phone case")
const Q = {"men socks": "socks", "men slippers": "slippers", "wireless bluetooth earbuds": "bluetooth earbuds", "men cotton t-shirt": "t-shirt", "clear phone case": "phone case", "adhesive wall hooks": "hooks", "knitted beanie": "beanie", "women clogs": "clogs", "led night light": "night light", "women winter scarf": "scarf", "silent wireless mouse": "wireless mouse", "silicone kitchen utensils": "spatula", "women crossbody bag": "crossbody bag",
  // the catalogue has no page for these longer words; a shorter word finds the same kind of goods
  "throw pillow": "pillow", "men canvas shoes": "canvas shoes", "kids jacket": "jacket", "women hoodie": "hoodie", "women handbag": "handbag", "kids sneakers": "sneakers", "desk phone stand": "phone stand", "vegetable peeler": "peeler", "type-c fast charging cable": "charging cable", "men sweatpants": "sweatpants", "men wallet": "wallet", "selfie stick tripod": "tripod", "led desk lamp": "desk lamp", "men belt": "belt", "kids socks": "socks", "mechanical keyboard": "keyboard", "noise cancelling headphones": "headphones", "men hoodie": "hoodie", "men running shoes": "running shoes", "men jeans": "jeans", "type-c wired earphones": "earphones", "women long sleeve top": "long sleeve", "men windbreaker jacket": "windbreaker", "portable bluetooth speaker": "bluetooth speaker", "women white sneakers": "white sneakers", "women dress": "dress", "fast charger": "charger", "women winter slippers": "winter slippers"};
const P = (cat, kw, min, max, minSold, extra) => Object.assign({ cat, kw, q: Q[kw] || kw, min, max, minSold, w: KW_W[kw] }, extra || {});
const PLAN = [
  P("tech", "desk phone stand", 15000, 49999, 500), P("home", "vegetable peeler", 15000, 49999, 500),
  P("fashion", "baseball cap", 15000, 49999, 500, { needSize: false, head: ["cap", "hat"] }),
  P("tech", "type-c fast charging cable", 15000, 49999, 500, { head: ["cable", "charger", "wire"] }),
  P("home", "desktop storage box", 15000, 49999, 500, { head: ["box", "storage", "organizer", "basket"] }),
  P("fashion", "men socks", 15000, 49999, 500, { needSize: false, head: ["sock"] }),
  P("shoes", "men slippers", 50000, 99999, 300, { head: ["slipper", "sandal"] }),
  P("tech", "wireless bluetooth earbuds", 50000, 99999, 300, { head: ["earbud", "earphone", "headset", "headphone"] }),
  P("home", "stainless steel thermos", 50000, 99999, 300, { head: ["thermos", "cup", "bottle", "flask", "mug"] }),
  P("fashion", "men cotton t-shirt", 50000, 99999, 300, { head: ["t-shirt", "tshirt", "tee", "shirt"] }),
  P("tech", "clear phone case", 15000, 49999, 500, { head: ["case", "cover", "shell"] }),
  P("home", "adhesive wall hooks", 15000, 49999, 500, { head: ["hook"] }),
  P("fashion", "knitted beanie", 15000, 49999, 500, { needSize: false, head: ["beanie", "hat", "cap"] }),
  P("shoes", "women clogs", 50000, 99999, 300, { head: ["clog", "slipper", "sandal", "shoe"] }),
  P("fashion", "student backpack", 50000, 99999, 300, { needSize: false, head: ["backpack", "bag", "schoolbag"] }),
  P("home", "led night light", 15000, 49999, 500, { head: ["light", "lamp"] }),
  P("fashion", "women winter scarf", 15000, 49999, 500, { needSize: false, head: ["scarf", "shawl"] }),
  P("tech", "silent wireless mouse", 50000, 99999, 300, { head: ["mouse"] }),
  P("home", "silicone kitchen utensils", 50000, 99999, 300, { head: ["spatula", "spoon", "utensil", "shovel", "tong", "ladle"] }),
  P("fashion", "women crossbody bag", 50000, 99999, 300, { needSize: false, head: ["bag"] }),
  P("fashion", "touchscreen winter gloves", 15000, 49999, 500, { needSize: false, head: ["glove", "mitten"] }),
  P("tech", "fast charger", 15000, 49999, 500, { head: ["charger", "adapter", "plug"] }),
  P("home", "cotton towel", 15000, 49999, 500, { head: ["towel"] }),
  P("fashion", "women dress", 50000, 99999, 300, { head: ["dress", "skirt"] }),
  P("tech", "portable bluetooth speaker", 100000, 150000, 1000, { head: ["speaker", "audio"] }),
  P("home", "electric kettle", 100000, 150000, 1000, { head: ["kettle"] }),
  P("shoes", "women white sneakers", 100000, 150000, 1000, { head: ["sneaker", "shoe"] }),
  P("fashion", "men sweatpants", 50000, 99999, 300, { head: ["pants", "trousers", "sweatpants", "joggers"] }),
  P("home", "humidifier", 50000, 99999, 300),
  P("fashion", "men wallet", 15000, 49999, 500, { needSize: false, head: ["wallet", "purse", "card holder"] }),
  P("tech", "selfie stick tripod", 50000, 99999, 300, { head: ["tripod", "selfie", "stick"] }),
  P("home", "led desk lamp", 50000, 99999, 300, { head: ["lamp", "light"] }),
  P("shoes", "women winter slippers", 50000, 99999, 300, { head: ["slipper"] }),
  P("fashion", "men belt", 15000, 49999, 500, { needSize: false, head: ["belt"] }),
  P("home", "bathroom shelf", 50000, 99999, 300, { head: ["shelf", "rack", "holder"] }),
  P("fashion", "kids socks", 15000, 49999, 500, { needSize: false, head: ["sock"] }),
  P("tech", "smart watch", 150001, 400000, 200, { head: ["watch", "smartwatch"] }),
  P("tech", "mechanical keyboard", 150001, 400000, 200, { head: ["keyboard"] }),
  P("tech", "game controller", 150001, 400000, 200, { head: ["controller", "gamepad", "joystick"] }),
  P("tech", "noise cancelling headphones", 150001, 400000, 200, { head: ["headphone", "headset", "earphone", "earbud"] }),
  P("home", "hair dryer", 150001, 400000, 200, { head: ["dryer", "blower"] }),
  P("tech", "electric toothbrush", 100000, 150000, 1000, { head: ["toothbrush"] }),
  P("fashion", "men hoodie", 100000, 150000, 1000, { head: ["hoodie", "sweatshirt", "pullover"] }),
  P("shoes", "men running shoes", 100000, 150000, 1000, { head: ["shoe", "sneaker", "runner"] }),
  P("fashion", "men jeans", 100000, 150000, 1000, { head: ["jeans", "pants", "denim", "trousers"] }),
  P("home", "folding umbrella", 50000, 99999, 300, { head: ["umbrella"] }),
  P("tech", "type-c wired earphones", 15000, 49999, 500, { head: ["earphone", "headphone", "earbud", "headset"] }),
  P("fashion", "women long sleeve top", 50000, 99999, 300, { head: ["top", "shirt", "t-shirt", "blouse", "tee"] }),
  P("fashion", "men windbreaker jacket", 100000, 150000, 1000, { head: ["jacket", "windbreaker", "coat"] }),
  P("tech", "large mouse pad", 15000, 49999, 500, { head: ["mouse pad", "mousepad", "desk mat", "pad"] }),
  P("home", "throw pillow", 50000, 99999, 300, { head: ["pillow", "cushion"] }),
  P("shoes", "men canvas shoes", 50000, 99999, 300, { head: ["shoe", "sneaker"] }),
  P("fashion", "kids jacket", 100000, 150000, 1000, { head: ["jacket", "coat"] }),
  P("home", "kitchen rack", 50000, 99999, 300, { head: ["rack", "shelf", "holder", "organizer"] }),
  P("fashion", "women hoodie", 100000, 150000, 1000, { head: ["hoodie", "sweatshirt", "pullover"] }),
  P("tech", "car phone holder", 15000, 49999, 500, { head: ["holder", "mount", "stand", "bracket"] }),
  P("home", "clothes storage bag", 15000, 49999, 500, { head: ["bag", "storage", "organizer"] }),
  P("fashion", "women handbag", 100000, 150000, 1000, { needSize: false, head: ["bag", "handbag", "tote"] }),
  P("fashion", "hair clip", 15000, 49999, 500, { needSize: false, head: ["clip", "claw", "hairpin", "barrette"] }),
  P("shoes", "kids sneakers", 100000, 150000, 1000, { head: ["sneaker", "shoe"] }),
];
// Husan's bands on the final price, by kind of goods (not by search word: the best sellers of a word often sit in the next band)
//   under 100k: fine for everything; 100–150k: only strong sellers; over 150k: only tech/home, strong sellers, up to 400k.
//   Clothes stay cheap (to 100k); shoes to 150k only when they sell very well.
function priceRule(cat, fin, sold, rating) {
  if (fin < 12000) return "no";
  const fashion = cat === "fashion", shoes = cat === "shoes";
  if (fin <= 100000) return "ok";
  if (fashion) return "no";
  const strong = sold >= 1000 || (parseFloat(rating) || 0) >= LIMITS.goodRating;   // sells very well, or a well-rated shop
  if (fin <= 150000) return strong ? "ok" : shoes ? "no" : "over";
  if (shoes) return "no";
  if (fin <= 400000) return strong ? "ok" : "over";
  return "over";
}
function stepOf(kw) { return PLAN.find((s) => s.kw === kw) || null; }
// shop score on a catalogue search row (0-5); 0 when the row has none
function shopScore(x) {
  const v = [x.descriptionScore, x.shopRatingDescription, x.shopRatingService, x.shopRatingLogistics].map((n) => parseFloat(n)).filter((n) => n > 0 && n <= 5);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : 0;
}
// how often a search word's paid details end up on the site; refreshed every 20 minutes
async function loadYield(s) {
  if (s.yield && Date.now() - Date.parse(s.yield.at) < 20 * 60e3) return;
  const rows = (await sb("import_queue?detail->variants=not.is.null&status=neq.new&select=keyword,status&limit=5000").catch(() => null)) || null;
  if (!rows) return;
  const by = {};
  rows.forEach((r) => { const k = r.keyword || ""; by[k] = by[k] || [0, 0]; by[k][0]++; if (r.status === "published") by[k][1]++; });
  const since = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const recent = (await sb("import_queue?source=eq.taobao&created_at=gte." + since + "&select=keyword&limit=20000").catch(() => null)) || [];
  const seen = {}; recent.forEach((r) => { if (r.keyword) seen[r.keyword] = 1; });
  s.yield = { at: new Date().toISOString(), by, seen };
}
// ---------- same product twice (two sellers of one item, same photos) ----------
const DUP_DIST = 4;   // photo hashes this close (of 64 bits) are the same photo (7-9 already matched different items)
// fingerprints of the covers and first photos of every product on the site, kept in the robot state
async function siteHashes(s, untilMs) {
  const rows = (await sb("products?hidden=is.false&select=id,image_url,image_urls&limit=2000").catch(() => null));
  if (!rows) return s.hashes || {};
  const old = s.hashes || {}, out = {};
  Object.keys(old).filter((k) => k[0] === "q").slice(-100).forEach((k) => { out[k] = old[k]; });   // checked lately, maybe not on the site yet
  const todo = [];
  rows.forEach((r) => {
    const urls = [r.image_url].concat((r.image_urls || []).slice(0, 3)).filter(Boolean).filter((u, i, a) => a.indexOf(u) === i).slice(0, 3);
    const o = old[r.id];
    if (o && o.u === urls[0] && o.h && o.h.length) out[r.id] = o; else todo.push([r.id, urls]);
  });
  await mapLimit(todo, 8, async ([id, urls]) => {
    if (Date.now() > untilMs) return;
    const h = (await Promise.all(urls.map((u) => IMG.dhash(u)))).filter(Boolean);
    if (h.length) out[id] = { u: urls[0], h };
  });
  s.hashes = out;
  return out;
}
// the id of a site product that shows the same photo as one of these hashes, or null
function dupOf(map, hs, skip) {
  let best = null, bd = 99;
  for (const k of Object.keys(map || {})) {
    if (k === skip) continue;
    for (const a of map[k].h || []) for (const b of hs) { const d = IMG.hamming(a, b); if (d < bd) { bd = d; best = k; } }
  }
  return bd <= DUP_DIST ? best : null;
}
async function photoHashes(urls) { return (await Promise.all(urls.filter(Boolean).slice(0, 3).map((u) => IMG.dhash(u)))).filter(Boolean); }

function poorKw(s, kw) {
  const y = s.yield && s.yield.by && s.yield.by[kw];
  return !!(y && y[0] >= LIMITS.yieldMin && y[1] / y[0] < LIMITS.yieldRate);
}

// ---------- state (one row in auto_state) ----------
async function loadState() {
  const rows = await sb("auto_state?key=eq.state&select=value");
  const s = (rows && rows[0] && rows[0].value) || {};
  s.plan = s.plan || { idx: 0 };
  s.cand = s.cand || [];          // [{id, ext, kw}] queue rows waiting for details
  s.log = s.log || [];
  s.day = s.day || {};
  s.memo = s.memo || { starts: [] };
  s.pz = s.pz || [];              // [{run, c, at}] pizani detail runs in flight
  s.review = s.review || [];      // over-band tech/home, waiting for Husan
  const today = new Date().toISOString().slice(0, 10);
  if (s.day.date !== today) s.day = { date: today, added: 0, checked: 0, searches: 0, details: 0, rejected: {}, ids: [] };
  if (!s.total) s.total = { added: 0, checked: 0, rejected: {}, ids: [], since: new Date().toISOString() };
  return s;
}
async function saveState(s) {
  s.log = s.log.slice(-80);
  s.review = s.review.slice(-60);
  s.total.ids = s.total.ids.slice(-400);
  await sb("auto_state?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: "state", value: s, updated_at: new Date().toISOString() }) });
}
function log(s, line) { s.log.push(new Date().toISOString().slice(5, 16).replace("T", " ") + " " + line); }
function rej(s, why) { s.day.rejected[why] = (s.day.rejected[why] || 0) + 1; s.total.rejected[why] = (s.total.rejected[why] || 0) + 1; return { reject: why }; }

// A lock row so two ticks (timer + webhook) never work at the same time
async function lock(ms) {
  const now = new Date(), until = new Date(now.getTime() + ms).toISOString();
  const got = await sb("auto_state?key=eq.lock&value->>until=lt." + encodeURIComponent(now.toISOString()), {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ value: { until }, updated_at: now.toISOString() }) });
  return Array.isArray(got) && got.length > 0;
}
async function unlock() {
  await sb("auto_state?key=eq.lock", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ value: { until: "2000-01-01T00:00:00.000Z" } }) }).catch(() => {});
}

// ---------- words ----------
// Listings that are not a whole, useful product
const BAD_EN = /\b(sticker|decal|replacement (?:part|head|pad|tip|strap|cable)|spare part|refill|price difference|postage|shipping fee|deposit|make up the difference|sample|link for|dedicated link|accessor(?:y|ies) only|parts? only|empty box|gift box only|display stand only|wholesale lot|adult|sex|lingerie|underwear|bra\b|condom|cigarette|e-cig|vape|lighter|knife|dagger|crossbow|medicine|tablet pills|supplement|seed|live)\b/i;
const BAD_CN = /补差价|差价|邮费|运费补|定金|订金|配件|替换|贴纸|样品|专拍|链接|不单卖|赠品|成人|情趣|内衣|文胸|烟|电子烟|刀|药/;
function relevant(step, title) {
  const t = String(title || "").toLowerCase();
  const heads = step.head || [step.kw.split(" ").slice(-1)[0]];
  return heads.some((h) => { const w = h.toLowerCase().replace(/s$/, ""); return t.includes(w); });
}

// Chinese colour words -> short Uzbek names (meaning, never sound)
const CN_COLOURS = [
  [/藏青|深蓝|宝蓝|海军蓝|藏蓝|墨蓝/, "To'q ko'k"], [/天蓝|浅蓝|淡蓝|湖蓝|雾霾蓝|冰蓝|水蓝|天空蓝|婴儿蓝/, "Havorang"], [/蓝/, "Ko'k"],
  [/军绿|墨绿|橄榄|深绿|森林绿/, "To'q yashil"], [/浅绿|薄荷|抹茶|牛油果|嫩绿|果绿/, "Och yashil"], [/绿/, "Yashil"],
  [/酒红|枣红|暗红|砖红|勃艮第/, "To'q qizil"], [/玫红|桃红/, "Qizil-pushti"], [/粉/, "Pushti"], [/红/, "Qizil"],
  [/橙|橘/, "To'q sariq"], [/黄/, "Sariq"], [/紫/, "Binafsha"], [/卡其/, "Xaki"],
  [/米白|奶白|奶油|象牙/, "Sutrang"], [/杏|米色|米黄|燕麦|奶茶/, "Bej"],
  [/咖啡|咖色|棕|褐|驼|焦糖|巧克力/, "Jigarrang"],
  [/深灰|炭灰|铁灰|枪灰|烟灰|碳灰/, "To'q kulrang"], [/浅灰|银灰|雾灰/, "Och kulrang"], [/灰/, "Kulrang"],
  [/玫瑰金/, "Pushti oltin"], [/香槟/, "Shampan"], [/金色|土豪金|金$/, "Oltin rang"], [/银/, "Kumush rang"],
  [/黑/, "Qora"], [/白/, "Oq"], [/透明/, "Shaffof"], [/彩色|多色|混色|随机/, "Rang-barang"],
];
const UZ_HEX = [[/to'q ko'k/i, "#1f2a5a"], [/havorang/i, "#7cc4f0"], [/ko'k/i, "#2563eb"], [/to'q yashil/i, "#556b2f"], [/yashil/i, "#22a55a"],
  [/to'q qizil/i, "#7b1e2b"], [/pushti/i, "#f4a6c1"], [/qizil/i, "#e11d48"], [/to'q sariq/i, "#f97316"], [/sariq/i, "#facc15"], [/binafsha/i, "#8b5cf6"],
  [/xaki/i, "#c3b091"], [/sutrang|bej/i, "#efe3cc"], [/jigarrang/i, "#7b5537"], [/kulrang/i, "#9ca3af"], [/kumush/i, "#c0c0c0"], [/oltin/i, "#d4af37"], [/qora/i, "#111111"], [/^oq|\boq\b/i, "#ffffff"]];
function uzHex(n) { for (const [re, h] of UZ_HEX) if (re.test(n)) return h; return null; }
const COLOUR_FILLER = /[色款系的颜色纯经典新简约标准基础亮哑光磨砂浅深\s\-—_·•●★❤♥()（）【】\[\]/\\|,，;；:：+＋&。.、]/g;
// Only colour words in the option name? -> dictionary name. Else null (the AI writes the name).
function colourNameCn(cn) {
  let s = String(cn || ""); const found = [];
  for (let guard = 0; guard < 4; guard++) {
    let best = null;
    for (const [re, uz] of CN_COLOURS) { const m = s.match(re); if (m && (!best || m.index < best.i)) best = { i: m.index, len: m[0].length, uz }; }
    if (!best) break;
    if (!found.includes(best.uz)) found.push(best.uz);
    s = s.slice(0, best.i) + " " + s.slice(best.i + best.len);
  }
  if (!found.length) return null;
  const rest = s.replace(COLOUR_FILLER, "").replace(/[A-Za-z0-9]/g, "");
  if (rest.length) return null;                 // there is more than a colour in it (model, size, pack) — needs a full translation
  return found.length === 1 ? found[0] : found[0] + "-" + found[1].toLowerCase();
}
// Pinyin / transliterated Chinese, e.g. "Nanzhu", "Xiaomi-style" words that mean nothing to a shopper
const PY = /^(?:(?:zh|ch|sh|[bpmfdtnlgkhjqxzcsryw])?(?:iang|iong|uang|ang|eng|ing|ong|uai|ian|iao|uan|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ua|uo|ui|un|ue|a|o|e|i|u|v))+$/i;
const NOT_PY = /^(?:bambuk|banan|mango|sumka|tufli|kepka|qora|oq|ko'k|ana|bola|men|man|go|one|so|he|she|a|i|o|e|u|lan|nano|mini|led|usb|wifi|pro|max|plus|duo|zen|sun|bin|kun|xl|xxl|ml|cm|kg|mm|pa|ha|ma|ne|da|ni|ham|bu|shu|nima|uch|hammasi|in|on|an|en|un|go|long|ping|pong|ding|dong|kaka|lada|nana)$/i;
// Pinyin leaks come from the seller's own text ("Nanzhu"). Uzbek words can look like pinyin too ("uchun", "bilan"),
// so with a source given only words that were copied over from it count.
function hasPinyin(s, src) {
  const from = src == null ? null : new Set(String(src).toLowerCase().split(/[^a-z']+/));
  return String(s || "").split(/[^A-Za-z']+/).some((w) => w.length >= 4 && !/'/.test(w) && PY.test(w) && !NOT_PY.test(w) && (!from || from.has(w.toLowerCase())));
}
// English words left untranslated ("Blue Little Bear ...") read as unclear to an Uzbek shopper
const KEEP_EN = /^(usb|led|wifi|bluetooth|type|mini|max|plus|pro|lite|smart|hdmi|rgb|xiaomi|apple|iphone|android|ipad|samsung|huawei|airpods)$/i;
function enLeft(s, src) {
  if (src == null) return false;
  const from = new Set(String(src).toLowerCase().split(/[^a-z]+/));
  return String(s || "").split(/[^A-Za-z']+/).filter((w) => w.length >= 4 && !/'/.test(w) && !KEEP_EN.test(w) && from.has(w.toLowerCase())).length >= 2;
}
function badText(s, src) { return !s || /[\u4e00-\u9fff]/.test(s) || hasPinyin(s, src) || enLeft(s, src); }
const PROMO_UZ = /chegirma|aksiya|sotuvda|bepul yetkazib|скидк|акци|распродаж|бесплатная доставка|hot sale|discount|\d+\s*%/i;
function tidy(s, n) {
  return String(s || "").replace(/[●★❤♥☆◆■▲▼►]+/g, " ").replace(/\s+/g, " ").replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "").slice(0, n || 60).trim();
}

// ---------- text AI (AnyModel / Anthropic), with free Google translate as the fallback ----------
async function aiText(system, user, maxTokens, timeoutMs) {
  const base = clean(process.env.AI_BASE_URL).replace(/\/+$/, ""), key = clean(process.env.AI_API_KEY), model = clean(process.env.AI_MODEL);
  const ant = clean(process.env.ANTHROPIC_API_KEY);
  const signal = AbortSignal.timeout(timeoutMs || 30000);
  if (base && key && model) {
    const r = await fetch(base + "/chat/completions", { method: "POST", signal, headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }] }) });
    if (!r.ok) throw new Error("AI " + r.status);
    const d = await r.json(); return String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
  }
  if (ant) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal, headers: { "content-type": "application/json", "x-api-key": ant, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }) });
    if (!r.ok) throw new Error("AI " + r.status);
    const d = await r.json(); return (d.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
  }
  throw new Error("AI sozlanmagan");
}
let AI_ERR = "";
const CARD_SYSTEM =
  'You prepare Taobao listings for Savat.uz, an online shop in Uzbekistan. For each numbered product you get its title (Chinese and/or English) and its option names. ' +
  'Reply with ONLY a JSON array, same order and length, no markdown: [{"ok":true,"name_uz":"","name_ru":"","sub_uz":"","sub_ru":"","w":0.4,"opts":["",...]}]. ' +
  'ok=false when it is not a whole useful product a shopper would buy on its own: spare part or refill only, sticker, price-difference or postage link, deposit, sample, empty box, adult item, medicine, food, weapon. ' +
  'name: what the product IS, natural and short (max 45 characters), Uzbek in LATIN script / Russian; no SEO spam, years, "new", "hot", discounts, shop names. ' +
  'sub: one line (max 90 characters), 2-4 real features from the title (material, size, use); never invent specs. ' +
  'w: realistic shipping weight of ONE unit in kg with packaging (round up). ' +
  'opts: every option name, same order, as a short natural Uzbek LATIN name (max 32 characters) that says what it MEANS — translate, never write pinyin or Chinese sounds ' +
  '(楠竹 = "Bambuk", 松木 = "Qarag\'ay", 枪灰 = "To\'q kulrang"); drop promo/shipping words, shop notes and symbols; keep sizes, cm, ml, pieces; ' +
  'give "" when the option cannot be understood.';
function jsonArray(text) { const m = String(text).replace(/```json|```/g, "").match(/\[[\s\S]*\]/); return m ? JSON.parse(m[0]) : []; }
async function writeCards(items) {
  // items: [{title_cn, title_en, opts:[...]}] -> [{ok,name_uz,name_ru,sub_uz,sub_ru,w,opts}]
  const out = new Array(items.length).fill(null);
  if (!LIMITS.useAi) return out;   // Husan: no paid services; names come from free translation + rules
  const chunks = []; for (let i = 0; i < items.length; i += 6) chunks.push(i);
  await Promise.all(chunks.map(async (start) => {
    const part = items.slice(start, start + 6);
    const user = part.map((x, i) => (i + 1) + ". " + JSON.stringify({ title: String(x.title_cn || "").slice(0, 200), title_en: String(x.title_en || "").slice(0, 200), options: x.opts })).join("\n");
    try {
      const arr = jsonArray(await aiText(CARD_SYSTEM, user, 260 * part.length + 40 * part.reduce((a, x) => a + x.opts.length, 0) + 200, 40000));
      part.forEach((_, i) => { out[start + i] = arr[i] || null; });
    } catch (e) { AI_ERR = String(e.message || e).slice(0, 80); /* fallback below */ }
  }));
  return out;
}

// ---------- price per option (same rule as the admin review) ----------
function varFilter(d) {
  let vars = (d && d.variants) || []; const ref = d && (d.price_typ || d.price_max);
  let combos = Array.isArray(d && d.combos) ? d.combos : [];
  if (!(ref > 0)) return { yuan: null, variants: vars, combos };
  const has = vars.some((v) => v.price_max > 0) || combos.some((c) => c[2] > 0);
  const varied = vars.length > 1 && ((d.price_max && d.price_max > ref * 1.1) || (d.price_min && d.price_min < ref * 0.75));
  if (varied && !has) return { reason: "variant narxlari har xil" };
  if (!has) return { yuan: ref, variants: vars, combos };
  const ok = (lo, hi) => !(hi > 0) || (hi <= ref * 1.08 && (lo || hi) >= ref * 0.75);
  const kept = [];
  const pairBased = combos.some((c) => c[2] > 0) && vars.some((v) => v.type === "size");
  combos = combos.filter((c) => { const g = ok(c[2], c[2]); if (g && c[2] > 0) kept.push(c[2]); return g; });
  vars = vars.filter((v) => {
    if (pairBased && (v.type === "color" || v.type === "size")) return true;
    const g = ok(v.price_min, v.price_max); if (g && v.price_max > 0) kept.push(v.price_max); return g;
  });
  return { yuan: kept.length ? Math.max(...kept) : ref, variants: vars, combos };
}

// ---------- photos ----------
const imgCache = new Map();
async function imgCheck(url) {
  if (imgCache.has(url)) return imgCache.get(url);
  const r = await IMG.check(url);
  if (imgCache.size > 600) imgCache.delete(imgCache.keys().next().value);
  imgCache.set(url, r); return r;
}

// ---------- one product: details -> a plan to publish, or a reason why not ----------
// row: import_queue row; d: shaped details; step: plan step (cat, band)
async function evaluate(s, row, d, step, rate) {
  if (!d) return rej(s, "tafsilot kelmadi");
  const cat = step.cat || row.cat || "home";
  const titleAll = String(row.name_cn || "") + " " + String(d.title || "");
  if (BAD_EN.test(titleAll) || BAD_CN.test(titleAll)) return rej(s, "keraksiz mahsulot");
  if (d.rating && d.rating < 4.5) return rej(s, "reyting past");
  const sold = Math.max(parseInt(d.sold) || 0, parseInt(row.sold) || 0);
  if (sold < (step.minSold || 300)) return rej(s, "kam sotilgan");
  const vf = varFilter(d);
  if (vf.reason) return rej(s, vf.reason);
  let colors = (vf.variants || []).filter((v) => v.type === "color");
  let sizes = (vf.variants || []).filter((v) => v.type === "size");
  let models = (vf.variants || []).filter((v) => v.type === "model");
  if (colors.some((c) => !c.image)) return rej(s, "rang rasmsiz");
  // Same photo or same name = one colour
  const alias = {}, byImg = {}, byName = {};
  colors = colors.filter((c) => {
    const keep = byImg[c.image] || byName[String(c.cn || c.value).toLowerCase()];
    if (keep) { alias[c.value] = keep.value; return false; }
    byImg[c.image] = c; byName[String(c.cn || c.value).toLowerCase()] = c; alias[c.value] = c.value; return true;
  });
  let avail = null; const combos = vf.combos || [];
  if (colors.length && sizes.length && combos.length) {
    avail = {};
    combos.forEach((cz) => { const c = alias[cz[0]]; if (!c) return; (avail[c] = avail[c] || []); if (!avail[c].includes(cz[1])) avail[c].push(cz[1]); });
    colors = colors.filter((c) => avail[c.value] && avail[c.value].length);
    if (!colors.length) return rej(s, "omborda yo'q");
  }
  colors = colors.slice(0, 12);
  const yuan = vf.yuan || parseFloat(row.price_cny);
  if (!(yuan > 0)) return rej(s, "narx yo'q");
  return { row, d, step, cat, sold, yuan, colors, sizes: sizes.slice(0, 30), models: colors.length || sizes.length ? [] : models.slice(0, 16), avail };
}

// Photos + names + final price checks for a batch of plans (after evaluate). Returns publish-ready plans.
// Long English option names: drop filler and the words every option of the axis shares, keep what tells them apart
const OPT_FILLER = /\b(new|hot|hot sale|upgraded?|model|version|ver|edition|style|section|type|product|arrival|goods|item|single|holder|bracket|20[12]\d)\b|[★●◆■].*$|\(.*?\)|【.*?】|\[.*?\]/gi;
function shortEn(values) {
  const words = values.map((v) => String(v || "").replace(/\p{Extended_Pictographic}|[\uFE0F\u2606\u2700-\u27BF|]/gu, " ").replace(OPT_FILLER, " ").replace(/\s*[-–,;:/]+\s*/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean));
  if (values.length > 1) {
    let pre = 0; while (words.every((w) => w.length > pre + 1 && w[pre].toLowerCase() === words[0][pre].toLowerCase())) pre++;
    let suf = 0; while (words.every((w) => w.length > pre + suf + 1 && w[w.length - 1 - suf].toLowerCase() === words[0][words[0].length - 1 - suf].toLowerCase())) suf++;
    return words.map((w) => w.slice(pre, w.length - suf).join(" "));
  }
  return words.map((w) => w.join(" "));
}
// Seller notes posing as options: "30-day free trial", "genuine quality guaranteed", "how to choose size", "limited time nationwide"
const OPT_JUNK_EN = /\b(free|trial|guarantee[ds]?|genuine|authentic|original|quality|warranty|limited|nationwide|gift|signature|official|days?|how to|view|contact|customer|service|shop|store|link|deposit|postage|shipping|delivery|refund|replace(ment)?|consult|note|remark|sample|bonus|coupon|discount|percent|vip|exclusive|recommend(ed)?|best ?sell(er|ing)?|popular|worry|buy|today|tomorrow|arrives?|billion|story|bestie|darling|same as|wechat|drank)\b|%/i;
const OPT_JUNK_UZ = /bepul|sinov|kafolat|haqiqiy|asl\b|asl mahsulot|imzo|foiz|cheklangan|mamlakat|ko'rish usuli|usuli|premium|xavotirsiz|sifat|sovg'a|aksiya|do'kon|ishlab chiqaruvchi|original|yetkaz|maslahat|tavsiya|eng ko'p sotil|mashhur|eksklyuziv|kunlik|o'lchamni|tanlash|sotib oling|ertaga|bugun|milliard|hikoya|azizim|asosiy rasm|bir xil|wechat|bo'ydoq|ichdingiz|egasi/i;
function cutWords(t, n) {
  t = String(t || "").trim(); if (t.length <= n) return t;
  const cut = t.slice(0, n + 1).replace(/\s+\S*$/, "").replace(/[\s,.;:+–-]+$/, "");
  return cut.length >= 6 ? cut : "";
}
async function finish(s, plans, rate) {
  // 1. photos: colour photos must show the named colour; the cover must be clean
  await mapLimit(plans, 3, async (p) => {
    const gal = (p.d.images || []).filter(Boolean).slice(0, 10);
    const urls = []; p.colors.forEach((c) => { if (!urls.includes(c.image)) urls.push(c.image); }); gal.forEach((u) => { if (!urls.includes(u)) urls.push(u); });
    const res = await mapLimit(urls.slice(0, 18), 6, imgCheck);
    p.img = {}; urls.slice(0, 18).forEach((u, i) => { p.img[u] = res[i]; });
    p.gal = gal;
  });
  // 2. names for the product and every option (AI; dictionary for pure colours)
  const items = plans.map((p) => {
    const opts = [].concat(p.colors, p.sizes, p.models).map((v) => String(v.cn || v.value || ""));
    return { title_cn: p.d.title || "", title_en: p.row.name_cn || "", opts };
  });
  const cards = await writeCards(items);
  // options the AI did not name: free Google translation of the (English) option name, one call per product
  await mapLimit(plans, 3, async (p, k) => {
    const c = cards[k] || {}, all = [].concat(p.colors, p.sizes, p.models), ai = Array.isArray(c.opts) ? c.opts : [];
    // per axis: strip filler and shared words, so "Children's Socks, Ages 6-10, Navy" -> "Navy"
    p.shortOpts = [];
    [p.colors, p.sizes, p.models].forEach((list) => { const sh = shortEn(list.map((v) => v.value)); list.forEach((v, j) => p.shortOpts.push(sh[j])); });
    const need = all.map((v, i) => (ai[i] || enWordsUz(p.shortOpts[i]) || (v.type === "size" && !/[\u4e00-\u9fff]/.test(v.cn || v.value)) ? "" : String(p.shortOpts[i] || ""))).map((t) => (/[\u4e00-\u9fff]/.test(t) || t.length > 60 ? "" : t));
    p.gtxOpts = [];
    if (!need.some(Boolean)) return;
    const tr = await gtx(need.map((t) => t || "-").join("\n"), "uz", "en");
    const lines = String(tr || "").split("\n");
    p.gtxOpts = need.map((t, i) => (t && lines.length === need.length ? lines[i] : ""));
  });
  const out = [];
  for (let k = 0; k < plans.length; k++) {
    const p = plans[k], c = cards[k] || {};
    if (c.ok === false) { rej(s, "keraksiz mahsulot (AI)"); p.reject = "keraksiz mahsulot (AI)"; continue; }
    const all = [].concat(p.colors, p.sizes, p.models);
    const aiOpts = Array.isArray(c.opts) ? c.opts : [];
    const nameOf = (v, i) => {
      if (v.type === "color") { const dict = colourNameCn(v.cn || ""); if (dict) return dict; }
      if (v.type === "size" && !/[\u4e00-\u9fff]/.test(v.cn || v.value)) return tidy(v.value, 40);   // "XL", "S (40–45 kg)", "39"
      // Chinese seller text (RapidAPI details): api/detail.js shape() has already translated it Chinese -> Uzbek, so use that
      // (the English -> Uzbek path below was made for English option names and drops these)
      const zhSrc = /[\u4e00-\u9fff]/.test(v.cn || "") && v.value && !/[\u4e00-\u9fff]/.test(v.value);
      if (zhSrc) {
        if (v.type === "size" && /^[A-Za-z0-9]/.test(String(v.value).trim()) && !OPT_JUNK_UZ.test(v.value)) return tidy(v.value, 40);
        const zFull = tidy(String(v.value).replace(/\p{Extended_Pictographic}|[\uFE0F\u2700-\u27BF]/gu, " "), 80), z = cutWords(zFull, 40);
        if (z && !(z.length < zFull.length && /(^|\s)(va|bilan|uchun|ham|yoki|\S+(ni|ning|dan|ga))$/i.test(z)) && !/^\d+$/.test(z)
          && !badText(z, v.cn) && !PROMO_UZ.test(z) && !OPT_JUNK_UZ.test(z) && !/[★]/.test(z)) return z.charAt(0).toUpperCase() + z.slice(1);
      }
      const ew = enWordsUz(v.value) || enWordsUz((p.shortOpts || [])[i]); if (ew) return ew;
      const srcTxt = String(v.cn || v.value || "");
      const a = tidy(aiOpts[i], 40);
      if (a && !badText(a, srcTxt) && !PROMO_UZ.test(a)) return a;
      if (OPT_JUNK_EN.test(String(v.value || ""))) return "";
      const gFull = tidy(String((p.gtxOpts || [])[i] || "").replace(/\p{Extended_Pictographic}|[\uFE0F\u2700-\u27BF]/gu, " ").replace(/\bkukun(i)?\b/gi, "pushti"), 80), g = cutWords(gFull, 40);   // 粉 "pink" comes back as "powder"
      if (g.length < gFull.length && /(^|\s)(va|bilan|uchun|ham|yoki|\S+(ni|ning|dan|ga))$/i.test(g)) return "";   // cut in the middle of a phrase
      if (/^(mahsulot|kelish|tovar)\b/i.test(g)) return "";
      if (/^\d+$/.test(g) || /^(brend|iltimos)\b/i.test(g)) return "";   // bare "2", "3"; "Brand ✅ ...", "Please ..."
      if (/\b[A-Z]{0,3}\d*\.?[A-Z]+\d{3,}|\b\d{3,}\b(?!\s*(sm|cm|ml|mm|l|g|kg|w|mah|dona|ta|litr|gramm|vatt)\b)/i.test(g.replace(/\b(304|316|201)\b/g, ""))) return "";   // seller codes like "3.L0119", "806"
      return g && !badText(g, srcTxt) && !PROMO_UZ.test(g) && !OPT_JUNK_UZ.test(g) && !/[★]/.test(g) ? g.charAt(0).toUpperCase() + g.slice(1) : "";
    };
    const names = all.map(nameOf);
    // rename, drop unclear options
    const ren = new Map(); all.forEach((v, i) => ren.set(v, names[i]));
    const unclear = all.filter((v) => !ren.get(v)).length;
    if (all.length && unclear > all.length / 3) { rej(s, "variant nomlari tushunarsiz"); p.reject = "variant nomlari tushunarsiz"; p.dbg = all.slice(0, 12).map((v, i) => v.type + ":" + String(v.value).slice(0, 30) + "=>" + (names[i] || "?") + "|" + String((p.gtxOpts || [])[i] || "").slice(0, 30)); continue; }
    // rename (same name twice -> "Qora", "Qora 2"); options with no clear name are dropped
    const renMap = {};
    const numbered = (list, key) => {
      const seenN = {};
      return list.filter((v) => ren.get(v)).map((v) => {
        let n = ren.get(v); const k2 = n.toLowerCase(); seenN[k2] = (seenN[k2] || 0) + 1;
        if (seenN[k2] > 1) n = n + " " + seenN[k2];
        if (key) renMap[key + "|" + v.value] = n;
        return Object.assign({}, v, { value: n, color_hex: v.color_hex || (v.type === "color" ? uzHex(n) : null) });
      });
    };
    p.colors = numbered(p.colors, "c"); p.sizes = numbered(p.sizes, "z"); p.models = numbered(p.models, "");
    if (p.models.length === 1) p.models = [];   // a single option is no choice at all
    if (p.colors.length === 1 && !p.sizes.length) p.colors = [];
    if (p.sizes.length === 1 && !p.colors.length) p.sizes = [];
    if (p.avail) {
      const a2 = {};
      Object.keys(p.avail).forEach((cv) => {
        const nn = renMap["c|" + cv]; if (!nn) return;
        a2[nn] = (a2[nn] || []).concat(p.avail[cv].map((z) => renMap["z|" + z]).filter(Boolean));
      });
      p.avail = a2;
    }
    // colour photo must fit its name (only clear contradictions are dropped)
    p.colors = p.colors.filter((v) => { const m = p.img[v.image]; return !(m && m.ok && IMG.colourFits(v.value, m) === false); });
    if (p.colors.length === 0 && all.some((v) => v.type === "color")) { rej(s, "rang rasmi mos emas"); p.reject = "rang rasmi mos emas"; continue; }
    if (p.avail) {
      const a3 = {}; p.colors.forEach((v) => { a3[v.value] = Array.from(new Set(p.avail[v.value] || [])); }); p.avail = a3;
      const used = {}; Object.values(a3).forEach((zs) => zs.forEach((z) => { used[z] = 1; }));
      p.sizes = p.sizes.filter((z) => used[z.value]);
      p.colors = p.colors.filter((v) => (a3[v.value] || []).length);
      if (!Object.keys(a3).length) p.avail = null;
    }
    if ((p.cat === "shoes" || p.cat === "fashion") && p.step.needSize !== false && p.sizes.length < 2) { rej(s, "o'lcham yo'q"); p.reject = "o'lcham yo'q"; continue; }
    // cover: first clean colour photo, else first clean gallery photo
    const clean = (u) => p.img[u] && p.img[u].clean;
    const imgs = [];
    // a cover picked by hand after looking at the photos (detail.auto.pick): it goes first, the photos with text go behind it
    const pick = p.row.detail && p.row.detail.auto ? p.row.detail.auto.pick : undefined;   // photo number on the review page
    const forced = Number.isInteger(pick) && pick >= 0 ? (candUrls(p.d)[pick] || "") : "";
    if (forced) imgs.push(forced);
    p.colors.forEach((v) => { if (clean(v.image) && !imgs.includes(v.image)) imgs.push(v.image); });
    p.gal.forEach((u) => { if (clean(u) && !imgs.includes(u)) imgs.push(u); });
    if (!imgs.length) { rej(s, "toza asosiy rasm yo'q"); p.reject = "toza asosiy rasm yo'q"; continue; }
    // the cover must also read clean to the free OCR: Chinese captions laid over lifestyle photos pass the pixel rules
    let cov = forced ? 0 : -1, tried = 0, late = false;
    for (let i = 0; !forced && i < imgs.length && tried < 3; i++) {
      if (Date.now() > OCR_UNTIL) { late = true; break; }
      tried++;
      const r = await OCR.chineseText(imgs[i], { stopAtText: true }).catch(() => null);
      if (r && !r.text) { cov = i; break; }
    }
    if (cov < 0 && late) { p.defer = true; continue; }          // out of time: the next tick checks it again
    if (cov < 0) { rej(s, "muqovada xitoycha yozuv"); p.reject = "muqovada xitoycha yozuv"; continue; }
    if (cov > 0) imgs.unshift(imgs.splice(cov, 1)[0]);
    // the colour of the cover goes first among the colours (it is shown pre-selected)
    const coverColour = p.colors.find((v) => v.image === imgs[0]);
    if (coverColour) p.colors = [coverColour].concat(p.colors.filter((v) => v !== coverColour));
    p.colors.forEach((v) => { if (p.img[v.image] && p.img[v.image].ok && !imgs.includes(v.image)) imgs.push(v.image); });
    p.gal.forEach((u) => { if (p.img[u] && p.img[u].ok && !imgs.includes(u)) imgs.push(u); });
    p.imgs = imgs.slice(0, 10);
    if (p.imgs.length < 3) { rej(s, "rasm kam"); p.reject = "rasm kam"; continue; }
    // already on the site (same item from another seller): skip
    if (s.siteHash) {
      const hs = await photoHashes(p.imgs.slice(0, 3));
      const dup = hs.length ? dupOf(s.siteHash, hs, "q" + p.row.id) : null;
      if (dup) { rej(s, "saytda bor"); p.reject = "saytda bor (" + dup + ")"; continue; }
      if (hs.length) s.siteHash["q" + p.row.id] = { u: p.imgs[0], h: hs };
    }
    // names
    const titleSrc = String(p.d.title || "") + " " + String(p.row.name_cn || "");
    let nu = tidy(c.name_uz, 60), nr = tidy(c.name_ru, 60);
    if (badText(nu, titleSrc) || PROMO_UZ.test(nu)) nu = "";
    if (!nr || /[\u4e00-\u9fff]/.test(nr) || PROMO_UZ.test(nr)) nr = "";
    const cap = (t) => { t = tidy(t, 60); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; };
    if (!nu && /^[\x00-\x7f]+$/.test(p.d.title || "x")) {
      // the English title's first part says what the item is ("Toothbrush holder", "Magnetic phone ring"); the search word can be wrong
      const head = String(p.d.title || "").split(/,\s*/)[0].replace(/\b(new|hot|sale|20\d\d|ins|lazy|cute|internet celebrity|net red|same style)\b/gi, " ").replace(/\s+/g, " ").trim();
      if (head.length >= 4 && head.length <= 70 && !OPT_JUNK_EN.test(head)) {
        const u = cap(await gtx(head, "uz", "en")), r = cap(await gtx(head, "ru", "en"));
        const copied = String(u).split(/[^A-Za-z']+/).some((w) => w.length >= 4 && !/'/.test(w) && !KEEP_EN.test(w) && new Set(head.toLowerCase().split(/[^a-z]+/)).has(w.toLowerCase()));
        if (u && r && u.length <= 48 && r.length <= 60 && !copied && !badText(u, titleSrc) && !PROMO_UZ.test(u) && !OPT_JUNK_UZ.test(u)) { nu = u; nr = r; }
      }
    }
    if (!nu) nu = cap(await gtx(p.step.kw, "uz", "en"));     // "electric toothbrush" -> "Elektr tish cho'tkasi"
    if (!nr) nr = cap(await gtx(p.step.kw, "ru", "en"));
    if (badText(nu, titleSrc) || !nr) { rej(s, "nomi tushunarsiz"); p.reject = "nomi tushunarsiz"; continue; }
    p.name_uz = nu; p.name_ru = nr;
    let su = PROMO_UZ.test(c.sub_uz || "") || badText(c.sub_uz, titleSrc) ? "" : cutWords(tidy(c.sub_uz, 200), 110);
    let sr = PROMO_UZ.test(c.sub_ru || "") || /[\u4e00-\u9fff]/.test(c.sub_ru || "") ? "" : cutWords(tidy(c.sub_ru, 200), 110);
    if (!su && !sr && /^[\x00-\x7f]+$/.test(p.d.title || "x")) {
      // English title: its first 2-3 comma parts are the real features; promo words dropped
      const feat = String(p.d.title || "").split(/,\s*/).slice(1, 4).filter((x) => !/new|hot|sale|free|20\d\d|cute|ins\b/i.test(x)).join(", ").slice(0, 90);
      if (feat) { su = cutWords(tidy(await gtx(feat, "uz", "en"), 200), 110); sr = cutWords(tidy(await gtx(feat, "ru", "en"), 200), 110); if (badText(su, titleSrc) || PROMO_UZ.test(su)) su = ""; if (PROMO_UZ.test(sr)) sr = ""; }
    }
    if (!su || !sr) { su = ""; sr = ""; }                   // one language only would show Russian on the Uzbek page
    p.sub_uz = su; p.sub_ru = sr;
    // weight and final price
    const w0 = parseFloat(c.w); const w = w0 > 0.05 && w0 < 5 ? Math.round(w0 * 100) / 100 : (parseFloat(p.row.weight) || (p.step && p.step.w) || DEF_W[p.cat] || 0.5);
    p.weight = w; p.fin = finalPrice(p.yuan, w, rate);
    const fashion = p.cat === "fashion" || p.cat === "shoes";
    const pr = priceRule(p.cat, p.fin, p.sold || 0, p.d && p.d.rating);
    if (pr === "no") { const why = fashion ? "kiyim chegaradan qimmat" : "narx bandga mos emas"; rej(s, why); p.reject = why; continue; }
    const ceil = p.cat === "tech" ? 800000 : p.cat === "home" ? 500000 : 300000;
    if (p.fin > ceil) { rej(s, "narx juda baland"); p.reject = "narx juda baland"; continue; }
    if (pr === "over") { p.over = true; }
    out.push(p);
  }
  return out;
}

async function publish(s, p, rate) {
  const china = Math.round(p.yuan * rate / 100) * 100;
  const tags = [p.name_uz, p.name_ru, p.sub_uz, p.sub_ru].concat(p.colors.map((c) => c.value)).join(" ").toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").slice(0, 480) + " #" + p.cat;
  const prod = {
    name_uz: p.name_uz, name_ru: p.name_ru, sub_uz: p.sub_uz || "", sub_ru: p.sub_ru || "",
    china, market: Math.round(china * MARKET_MULT / 1000) * 1000, weight: p.weight, cat: p.cat,
    image_url: p.imgs[0], image_urls: p.imgs, tile: "#ede4ff", accent: "#6c2bd9",
    rating: p.d.rating || 4.5, sold: 0, days: 12, hit: false,
    china_sold: p.sold, avail: p.avail || null, img_tags: tags,
  };
  const saved = await sb("products", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(prod) });
  const id = saved && saved[0] && saved[0].id;
  if (!id) throw new Error("mahsulot saqlanmadi");
  const vRows = [].concat(
    p.colors.map((v) => ({ product_id: id, type: "color", value: v.value, color_hex: v.color_hex || null, image_url: v.image || null })),
    p.sizes.map((v) => ({ product_id: id, type: "size", value: v.value, color_hex: null, image_url: null })),
    p.models.map((v) => ({ product_id: id, type: "model", value: v.value, color_hex: null, image_url: v.image || null })));
  if (vRows.length) {
    try { await sb("product_variants", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(vRows) }); }
    catch (e) {   // a product without its pickers is broken: take it back off the site
      await sb("products?id=eq." + id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ hidden: true }) }).catch(() => {});
      throw e;
    }
  }
  return id;
}

async function setRow(id, patch) {
  await sb("import_queue?id=eq." + id, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(patch) });
}

// Evaluate + finish + publish a batch of [row, details]; marks queue rows. dry = only report.
async function processBatch(s, pairs, rate, dry) {
  const report = [];
  const plans = [];
  for (const [row, d] of pairs) {
    const c0 = row.cat || "home";
    const step = stepOf(row.keyword) || { cat: c0, min: 0, max: c0 === "fashion" || c0 === "shoes" ? 150000 : 400000, minSold: 300, kw: row.keyword || "" };
    s.day.checked++; s.total.checked++;
    const e = await evaluate(s, row, d, step, rate);
    if (e.reject) { report.push({ id: row.id, reject: e.reject }); if (!dry) await setRow(row.id, { status: "rejected", detail: Object.assign({}, d || {}, { auto: { reason: e.reject, at: new Date().toISOString() } }) }).catch(() => {}); continue; }
    plans.push(e);
  }
  if (plans.length) s.siteHash = await siteHashes(s, Date.now() + 12000).catch(() => null);
  const ready = plans.length ? await finish(s, plans, rate) : [];
  delete s.siteHash;   // the same object is kept as s.hashes
  for (const p of plans) {
    if (p.defer) { s.day.checked--; s.total.checked--; report.push({ id: p.row.id, later: "vaqt tugadi" }); continue; }
    if (p.reject) { report.push({ id: p.row.id, reject: p.reject, dbg: p.dbg }); if (!dry) await setRow(p.row.id, { status: "rejected", detail: Object.assign({}, p.d, { auto: { reason: p.reject, dbg: p.dbg, at: new Date().toISOString() } }) }).catch(() => {}); }
  }
  for (const p of ready) {
    const brief = { id: p.row.id, name: p.name_uz, fin: p.fin, cover: p.imgs[0], colors: p.colors.map((c) => c.value), sizes: p.sizes.map((z) => z.value), models: p.models.map((m) => m.value), imgs: p.imgs.length, over: !!p.over };
    const approved = !!(p.row.detail && p.row.detail.auto && p.row.detail.auto.approve);   // Husan said yes to this over-band item
    if (p.over && !approved) {   // tech/home above the band: Husan decides (cheaper than in Uzbekistan?)
      report.push(Object.assign({ review: true }, brief));
      if (!dry) { s.review.push({ q: p.row.id, name: p.name_uz, fin: p.fin, cat: p.cat, band: p.step.max }); await setRow(p.row.id, { detail: Object.assign({}, p.d, { auto: { review: "over", fin: p.fin, at: new Date().toISOString() } }) }).catch(() => {}); }
      continue;
    }
    if (dry) { report.push(Object.assign({ ok: true }, brief)); continue; }
    try {
      const id = await publish(s, p, rate);
      await setRow(p.row.id, { status: "published", detail: Object.assign({}, p.d, { auto: { product: id, at: new Date().toISOString() } }) }).catch(() => {});
      s.day.added++; s.total.added++; s.day.ids.push(id); s.total.ids.push(id);
      if (approved) s.review = s.review.filter((r) => r.q !== p.row.id);
      log(s, "✅ #" + id + " " + p.name_uz + " " + p.fin);
      report.push(Object.assign({ ok: true, product: id }, brief));
    } catch (e) { log(s, "❌ saqlash: " + e.message); report.push({ id: p.row.id, error: e.message }); }
  }
  return report;
}

// ---------- search (laptime, English catalogue) -> candidates ----------
async function startSearch(s, rate) {
  // skip kinds that already have enough products, and words the catalogue had no page for
  s.dead = s.dead || {};
  let step = null;
  for (let i = 0; i < PLAN.length; i++) {
    const t = PLAN[s.plan.idx % PLAN.length]; s.plan.idx++;
    if (s.dead[t.q]) continue;
    if (poorKw(s, t.kw)) continue;
    if (priceRule(t.cat, (t.min || 0) + 1, 1e9, 5) === "no") continue;          // band nothing can pass (clothes over 100k)
    if (s.yield && s.yield.seen && s.yield.seen[t.kw]) continue;   // searched this week: the same best sellers would come back (already in the queue)
    if (s.zero && s.zero[t.kw] && Date.now() - Date.parse(s.zero[t.kw]) < 7 * 24 * 3600e3) continue;   // gave no candidate this week
    if (s.kwUsed && (s.kwUsed[t.kw] || 0) >= LIMITS.perKeyword) continue;
    step = t; break;
  }
  if (!step) { log(s, "🔎 qidirish uchun yangi so'z qolmadi"); return; }
  const w = step.w || DEF_W[step.cat] || 0.5;
  const fashion = step.cat === "fashion" || step.cat === "shoes";
  const maxY = Math.max(3, (step.max - cargo(w)) / rate) * (fashion ? 1.0 : 1.15);
  const minY = Math.max(3, ((step.min || 0) - cargo(w)) / rate * 0.8);
  const input = { searchQueries: [step.q], maxItems: 40, sort: "sales", catalogLanguage: "en" };   // price bounds gave 0 rows; price is filtered here
  const run = await apify("/acts/" + SEARCH_ACTOR + "/runs?webhooks=" + hook(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  s.search = { id: run.id, kw: step.kw, at: new Date().toISOString(), minY, maxY };
  s.day.searches++;
  log(s, "🔎 qidiruv «" + step.kw + "» ¥" + Math.floor(minY) + "–" + Math.ceil(maxY));
}
function hook() {
  const h = [{ eventTypes: ["ACTOR.RUN.SUCCEEDED", "ACTOR.RUN.FAILED", "ACTOR.RUN.TIMED_OUT", "ACTOR.RUN.ABORTED"], requestUrl: SELF }];
  return encodeURIComponent(Buffer.from(JSON.stringify(h)).toString("base64"));
}
async function takeSearch(s, run, rate) {
  const kw = s.search.kw, step = stepOf(kw) || PLAN[0];
  const rows = await apify("/datasets/" + run.defaultDatasetId + "/items?clean=true&limit=60");
  const list = (Array.isArray(rows) ? rows : []).filter((x) => x && !x.error && x.title && x.itemId);
  const items = list.map((x) => ({
    source: "taobao", ext_id: String(x.itemId), url: x.url || x.catalogUrl || "", name_cn: String(x.title).slice(0, 300),
    price_cny: parseFloat(x.price) || null, sold: soldNum(x.sold30d, x.sold30dLabel), sold_label: x.sold30dLabel || "",
    images: (Array.isArray(x.images) && x.images.length ? x.images : [x.imageUrl]).filter(Boolean).map(httpsU).slice(0, 8),
    rating: shopScore(x),
  }));
  // pre-filter: price, sales, relevance, odd items — free; then one clean photo — free
  const why = {};
  const no = (r) => { why[r] = (why[r] || 0) + 1; return false; };
  let pass = items.filter((x) => {
    if (!x.images.length) return no("rasm yo'q");
    if (x.sold < 300) return no("kam sotilgan");
    if (x.rating && x.rating < 4.5) return no("reyting past");
    if (priceRule(step.cat, Math.round(x.price_cny * rate / 100) * 100 + cargo(step.w || DEF_W[step.cat] || 0.5), x.sold, x.rating) === "no") return no("narx");
    if (BAD_EN.test(x.name_cn) || BAD_CN.test(x.name_cn)) return no("keraksiz");
    if (!relevant(step, x.name_cn)) return no("mavzuga mos emas");
    return true;
  }).sort((a, b) => b.sold - a.sold).slice(0, LIMITS.takePerStep);
  // free check before paying for details: the search photo already on the site (same item, another seller)
  if (pass.length) {
    const map = await siteHashes(s, Date.now() + 10000).catch(() => null);
    if (map) {
      const hs = await mapLimit(pass, 8, (x) => photoHashes(x.images.slice(0, 1)));
      pass = pass.filter((x, i) => (dupOf(map, hs[i]) ? no("saytda bor") : true));
    }
  }
  // save all (so they are not pulled again), mark only the best as candidates
  const rowsIn = items.map(({ rating, ...x }) => Object.assign({}, x, { keyword: kw, cat: step.cat, weight: null, bulky: false, status: pass.includes(x) ? "new" : "rejected", name_uz: x.name_cn.slice(0, 200), name_ru: x.name_cn.slice(0, 200) }));
  let saved = [];
  if (rowsIn.length) saved = (await sb("import_queue?on_conflict=source,ext_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(rowsIn) })) || [];
  const byExt = new Map(saved.map((r) => [r.ext_id, r]));
  let added = 0;
  pass.forEach((x) => { const r = byExt.get(x.ext_id); if (r && r.status === "new" && !s.cand.some((c) => c.id === r.id)) { s.cand.push({ id: r.id, ext: r.ext_id, kw, r: x.rating || undefined }); added++; } });
  if (!items.length && step.q) { s.dead = s.dead || {}; s.dead[step.q] = 1; }
  if (items.length && !added) { s.zero = s.zero || {}; s.zero[kw] = new Date().toISOString(); }   // paid search with nothing usable: skip this word for a week
  log(s, "🔎 «" + kw + "»: " + items.length + " topildi, " + added + " ta nomzod · " + JSON.stringify(why) + (items.length ? "" : " · " + (Array.isArray(rows) ? rows.length : "?") + " qator, " + String(run.statusMessage || "").slice(0, 90)));
  s.search = null;
}

// How many products of each search word are on the site now. A queue row stays "published" after its product is
// hidden or deleted, so those do not count (rows with no product link, or a failed product read, still count).
async function liveKinds() {
  const rows = (await sb("import_queue?status=eq.published&source=in.(taobao,aliexpress)&select=keyword,product:detail->auto->>product&limit=5000").catch(() => [])) || [];
  const prods = await sb("products?hidden=is.false&select=id&limit=5000").catch(() => null);
  const live = Array.isArray(prods) && prods.length ? new Set(prods.map((p) => String(p.id))) : null;
  const used = {};
  rows.forEach((r) => { if (live && r.product && !live.has(String(r.product))) return; used[r.keyword] = (used[r.keyword] || 0) + 1; });
  return used;
}

// Rows pulled earlier (admin searches) that were never checked: free candidates, no new search needed
async function fillFromQueue(s, rate) {
  // variety: at most LIMITS.perKeyword published products of one kind (6 kitchen racks and 5 umbrellas came from one queue)
  const used = await liveKinds();
  (s.pz || []).forEach((j) => { used[j.c.kw] = (used[j.c.kw] || 0) + 1; });
  s.kwUsed = Object.assign({}, used);
  const before = s.cand.length;
  s.cand = s.cand.filter((c) => { const n = used[c.kw] || 0; if (n >= LIMITS.perKeyword) return false; used[c.kw] = n + 1; return true; });
  if (before !== s.cand.length) log(s, "🎯 bir xil mahsulot ko'p: " + (before - s.cand.length) + " nomzod keyinga qoldi");
  const have = s.cand.map((c) => c.id).concat(s.detail ? s.detail.items.map((c) => c.id) : []);
  const kws = PLAN.map((p) => p.kw).filter((k) => (used[k] || 0) < LIMITS.perKeyword && !poorKw(s, k));
  if (!kws.length) { log(s, "📥 navbat: reja so'zlari tugadi (har biridan " + LIMITS.perKeyword + " ta bor yoki kam natija)"); return 0; }
  const rows = (await sb("import_queue?status=eq.new&detail=is.null&source=eq.taobao&keyword=in.(" + kws.map((k) => '"' + k.replace(/"/g, "") + '"').join(",") + ")" +
    (have.length ? "&id=not.in.(" + have.join(",") + ")" : "") + "&select=id,ext_id,name_cn,price_cny,sold,images,keyword,cat&order=sold.desc&limit=40")) || [];
  if (!rows.length) {   // nothing to take: say why (waiting rows by reason), so an empty queue can be told from a blocked one
    const all = (await sb("import_queue?status=eq.new&detail=is.null&source=eq.taobao&select=keyword&limit=3000").catch(() => [])) || [];
    const planKw = new Set(PLAN.map((p) => p.kw)), r = { kutmoqda: all.length, rejada_yoq: 0, limit: 0, kam_natija: 0 };
    all.forEach((x) => { if (!planKw.has(x.keyword)) r.rejada_yoq++; else if ((used[x.keyword] || 0) >= LIMITS.perKeyword) r.limit++; else if (poorKw(s, x.keyword)) r.kam_natija++; });
    log(s, "📥 navbat bo'sh: " + JSON.stringify(r) + " · so'zlar " + kws.length + "/" + PLAN.length);
    return 0;
  }
  const why = {}; const no = (r) => { why[r] = (why[r] || 0) + 1; return false; };
  const pass = rows.filter((x) => {
    const step = stepOf(x.keyword); if (!step) return no("reja yo'q");
    const w = step.w || DEF_W[step.cat] || 0.5, fashion = step.cat === "fashion" || step.cat === "shoes";
    const maxY = Math.max(3, (step.max - cargo(w)) / rate) * (fashion ? 1.0 : 1.15), minY = Math.max(3, ((step.min || 0) - cargo(w)) / rate * 0.8);
    if ((x.sold || 0) < 300) return no("kam sotilgan");
    if (priceRule(step.cat, Math.round(x.price_cny * rate / 100) * 100 + cargo(w), x.sold || 0) === "no") return no("narx");
    if (BAD_EN.test(x.name_cn) || BAD_CN.test(x.name_cn)) return no("keraksiz");
    if (!relevant(step, x.name_cn)) return no("mavzuga mos emas");
    return true;
  });
  let pass2 = pass;
  if (pass.length) {
    const map = await siteHashes(s, Date.now() + 10000).catch(() => null);
    if (map) {
      const hs = await mapLimit(pass, 8, (x) => photoHashes((x.images || []).slice(0, 1)));
      pass2 = pass.filter((x, i) => (dupOf(map, hs[i]) ? no("saytda bor") : true));
    }
  }
  const ok = [];
  pass2.forEach((x) => { const n = used[x.keyword] || 0; if (n < LIMITS.perKeyword) { used[x.keyword] = n + 1; ok.push(x); } });
  ok.forEach((x) => s.cand.push({ id: x.id, ext: x.ext_id, kw: x.keyword }));
  const dropIds = rows.filter((x) => !pass2.includes(x)).map((x) => x.id);   // checked and not good enough: don't look at them again
  if (dropIds.length) await sb("import_queue?id=in.(" + dropIds.join(",") + ")", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "rejected" }) }).catch(() => {});
  log(s, "📥 navbatdan: " + rows.length + " ko'rildi, " + ok.length + " nomzod · " + JSON.stringify(why));
  return rows.length;
}

// ---------- details (memo23) ----------
function memoAllowed(s) {
  const now = Date.now();
  s.memo.starts = (s.memo.starts || []).filter((t) => now - Date.parse(t) < 24 * 3600e3);
  if (s.memo.blockedUntil && Date.parse(s.memo.blockedUntil) > now) return false;
  return s.memo.starts.length < LIMITS.detailRunsPer24h;
}
async function startDetail(s) {
  const take = s.cand.splice(0, LIMITS.detailPerRun);
  const run = await apify("/acts/" + DETAIL_ACTOR + "/runs?webhooks=" + hook(), { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ startUrls: take.map((c) => c.ext), includeVariants: true, maxItems: 100 }) });
  s.detail = { id: run.id, items: take, at: new Date().toISOString(), offset: 0 };
  s.memo.starts.push(new Date().toISOString());
  s.day.details += take.length;
  log(s, "📦 tafsilot: " + take.length + " ta");
}
async function takeDetail(s, run, deadline) {
  const rows = await apify("/datasets/" + run.defaultDatasetId + "/items?clean=true");
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r.itemId && r.type !== "review");
  const msg = String(run.statusMessage || "");
  if (/free Apify plan|upgrade|limit/i.test(msg) && list.length < s.detail.items.length && !s.detail.limitNoted) {
    s.memo.blockedUntil = new Date(Date.now() + 24 * 3600e3).toISOString(); s.detail.limitNoted = true;
    log(s, "⛔ memo23 chegarasi: " + msg.slice(0, 140));
  }
  const byExt = new Map(list.map((r) => [String(r.itemId), r]));
  const ids = s.detail.items.map((c) => c.id);
  const qrows = ids.length ? await sb("import_queue?id=in.(" + ids.join(",") + ")&select=id,ext_id,status,detail") : [];
  const qById = new Map((qrows || []).map((r) => [r.id, r]));
  const left = []; let n = 0;
  for (const c of s.detail.items) {
    const row = qById.get(c.id);
    if (!row || row.status !== "new" || row.detail) continue;          // already shaped (checked by step 2) or gone
    const raw = byExt.get(String(c.ext));
    if (!raw) { c.tries = (c.tries || 0) + 1; if (c.tries <= 2) s.cand.unshift(c); continue; }   // not returned: try again later
    if (Date.now() > deadline - 22000) { left.push(c); continue; }
    const d = await shape(raw); d.title = String(raw.title || "").slice(0, 200);
    await setRow(c.id, { detail: d }).catch(() => {});
    n++;
  }
  s.detail = left.length ? Object.assign({}, s.detail, { items: left }) : null;
  return n;
}

// ---------- details (pizani: one product per run, English names, no run limit) ----------
const SIZE_RX = /^(?:x{0,4}[sml]|xs|xxl|xxxl|[2-6]xl|free ?size|one ?size|average size|f|\d{2,3}(?:\.5)?(?:\s*(?:cm|码|yards?|size|#))?|(?:eu|us|uk|size)\s*\d{1,3}(?:\.5)?)(?:\s*[(（\[].*[)）\]])?$/i;
const EN_COLOUR = /\b(black|white|grey|gray|silver|gold(en)?|red|pink|rose|purple|violet|blue|navy|sky|teal|green|olive|army|khaki|beige|cream|apricot|brown|coffee|camel|yellow|orange|ivory|transparent|clear|wine|burgundy|mint|lavender|champagne|dark|light)\b/i;
function pzRow(x) {
  const p = (x && x.productInfo) || x || {};
  const opts = Array.isArray(p.options) ? p.options : [];
  const enClean = (t) => t.replace(/[★☆●◆♥❤].*$/, "").replace(/\s*\+\s*(?:free|includes?|gift|bonus|comes with|send)\b.*$/i, "")
    .replace(/^(?:new|hot|upgraded?)\s+/i, "").replace(/[;:]/g, " ").replace(/\s+/g, " ").replace(/[\s,+\-–]+$/, "").trim();
  const parts = opts.map((o) => String(o.name || "").split(/\s+\/\s+/).map(enClean));
  const cnt = {}; parts.forEach((a) => { cnt[a.length] = (cnt[a.length] || 0) + 1; });
  const k = parseInt(Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]) || 1;
  const axes = [];
  for (let i = 0; i < k; i++) {
    const vals = [...new Set(parts.filter((a) => a.length === k).map((a) => a[i]))];
    const n = Math.max(1, vals.length);
    const sz = vals.filter((v) => SIZE_RX.test(v)).length / n, col = vals.filter((v) => EN_COLOUR.test(v)).length / n;
    axes.push(sz >= 0.6 ? "尺码" : col >= 0.5 && !axes.includes("颜色") ? "颜色" : "型号");
  }
  const variants = [];
  opts.forEach((o, j) => {
    const a = parts[j]; if (a.length !== k) return;
    variants.push({ name: a.map((v, i) => axes[i] + ":" + v).join(";"), price: o.priceCNY || o.price_cny || null, imageUrl: o.imgUrl || null, stock: o.stock });
  });
  return { itemId: p.itemId, title: p.title || p.titleCN || "", images: p.imgList || [], descriptionImages: p.descriptionImages || [], price: p.priceCNY, variants };
}
async function startPz(s, n) {
  const nb = s.cand.length; s.cand = s.cand.filter((c) => !poorKw(s, c.kw));
  if (nb !== s.cand.length) log(s, "📉 o'tishi past so'zlar: " + (nb - s.cand.length) + " nomzod tashlandi");
  const take = s.cand.splice(0, n);
  for (const c of take) {
    try {
      const run = await apify("/acts/" + PZ_ACTOR + "/runs?webhooks=" + hook(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ product_url: "https://item.taobao.com/item.htm?id=" + c.ext }) });
      s.pz.push({ run: run.id, c, at: new Date().toISOString() });
      s.day.details++;
    } catch (e) { s.cand.unshift(c); log(s, "❌ pizani: " + e.message.slice(0, 120)); break; }
  }
}
async function takePz(s, deadline) {
  let n = 0; const keep = [];
  await mapLimit(s.pz.slice(), 4, async (j) => {
    if (Date.now() > deadline - 20000) { keep.push(j); return; }
    try {
      const run = await apify("/actor-runs/" + j.run);
      if (["READY", "RUNNING"].includes(run.status)) { if (Date.now() - Date.parse(j.at) < 15 * 60e3) keep.push(j); else log(s, "⚠️ pizani uzoq: " + j.c.ext); return; }
      const rows = run.status === "SUCCEEDED" ? await apify("/datasets/" + run.defaultDatasetId + "/items?clean=true") : [];
      const x = (Array.isArray(rows) ? rows : []).find((r) => r && !r.error && (r.productInfo || r.options));
      if (!x) {
        j.c.tries = (j.c.tries || 0) + 1;
        const err = (Array.isArray(rows) && rows[0] && (rows[0].error || rows[0].message)) || run.statusMessage || run.status;
        await setRow(j.c.id, { status: "rejected", detail: { auto: { reason: "tafsilot kelmadi" } } }).catch(() => {});   // no retry: these ids fail again
        log(s, "⚠️ pizani " + j.c.ext + ": " + String(err).slice(0, 90));
        return;
      }
      const d = await detailMod._test.shape(pzRow(x)); d.title = String(pzRow(x).title || "").slice(0, 200); d.src = "pz";
      if (j.c.r && !d.rating) d.rating = j.c.r;   // pizani gives no score: use the shop score from the search row
      await setRow(j.c.id, { detail: d });
      n++;
    } catch (e) { keep.push(j); }
  });
  s.pz = keep;
  return n;
}

// ---------- free sources (RapidAPI Taobao x2, AliExpress): on when their key is in Vercel env, cost nothing ----------
// Taobao rows already found by searches get their details here instead of from paid Apify; same rules after that.
async function freeDetails(s, rate, deadline) {
  const fe = FREE.enabled();
  if (!fe.rapid1 && !fe.rapid2) return 0;
  if (!FREE.canCall(s, "rapid1") && !FREE.canCall(s, "rapid2")) return 0;
  if (!s.cand.length && (!s.queueDone || Date.now() - Number(s.queueDone) > 20 * 60e3) && Date.now() < deadline - 30000) {
    const n = await fillFromQueue(s, rate).catch(() => 0); s.queueDone = n ? 0 : Date.now();
  }
  let n = 0;
  for (let i = 0; i < 3 && s.cand.length && Date.now() < deadline - 30000; i++) {
    const src = FREE.canCall(s, "rapid1") ? "rapid1" : FREE.canCall(s, "rapid2") ? "rapid2" : null;
    if (!src) break;
    const c = s.cand.shift();
    const res = await FREE.rapidDetail(s, src, c.ext);
    if (res.quota) { s.cand.unshift(c); i--; continue; }   // that source is used up for today: the other one tries
    if (res.gone) { await setRow(c.id, { status: "rejected", detail: { auto: { reason: "tafsilot kelmadi", src } } }).catch(() => {}); continue; }
    if (res.error) { c.tries = (c.tries || 0) + 1; if (c.tries <= 2) s.cand.push(c); else await setRow(c.id, { status: "rejected", detail: { auto: { reason: "tafsilot kelmadi", src } } }).catch(() => {}); log(s, "⚠️ " + src + " " + c.ext + ": " + res.error); continue; }
    const d = await shape(res.raw); d.title = String(res.raw.title || "").slice(0, 200); d.src = src;
    if (c.r && !d.rating) d.rating = c.r;
    await setRow(c.id, { detail: d }).catch(() => {});
    s.day.details++; n++;
  }
  return n;
}

// One short line per checked row for the tick answer: reject reason, review, or the new product id
function repLine(rep) {
  return rep.map((r) => "#q" + r.id + " " + (r.ok ? "qo'shildi #" + r.product + " " + (r.fin || "") : r.review ? "Husan ko'rsin " + (r.fin || "") : (r.reject ? r.reject + (r.dbg ? " [" + r.dbg.slice(0, 4).join(" , ") + "]" : "") : "") || r.later || (r.error ? "xato" : "?"))).join("; ").slice(0, 900);
}

// Why the free step did nothing (short, no keys): shown in the tick answer so a run can be checked without the admin page
function freeWhy(s) {
  const fe = FREE.enabled();
  if (!fe.rapid1 && !fe.rapid2) return "kalit yo'q";
  const f = FREE.book(s), parts = ["qoldi " + JSON.stringify(FREE.left(s)), "nomzod " + s.cand.length];
  if (s.queueDone) parts.push("navbat " + Math.round((Date.now() - Number(s.queueDone)) / 60e3) + " daq oldin bo'sh");
  if (f.lastStop) parts.push("to'xtadi " + f.lastStop);
  const last = (s.log || []).slice(-30).reverse().find((l) => /rapid|navbat|bepul/.test(l));
  if (last) parts.push(last.slice(0, 160));
  return parts.join(" · ");
}

// AliExpress: its own search (30-day sales + positive-review share), same price/sales/relevance rules, photo check against the site.
// Without the dropshipping token there are no colour/size lists, so clothes and shoes are skipped.
async function aliexpressStep(s, rate, deadline) {
  const fe = FREE.enabled();
  if (!fe.ae || !FREE.canCall(s, "ae")) return 0;
  const f = FREE.book(s);
  if (f.aeAt && Date.now() - Date.parse(f.aeAt) < 30 * 60e3) return 0;   // one search every 30 minutes is plenty
  f.aeAt = new Date().toISOString();
  const used = await liveKinds();
  const plan = PLAN.filter((p) => (fe.aeds || (p.cat !== "fashion" && p.cat !== "shoes")) && (used[p.kw] || 0) < LIMITS.perKeyword);
  if (!plan.length) return 0;
  f.aeIdx = ((f.aeIdx || 0) + 1) % plan.length;
  const step = plan[f.aeIdx], kw = step.kw;
  const res = await FREE.aeSearch(s, step.q || kw);
  if (!res.items) { log(s, "⚠️ AliExpress: " + (res.error || "limit")); return 0; }
  const w = step.w || DEF_W[step.cat] || 0.5;
  const why = {}; const no = (r) => { why[r] = (why[r] || 0) + 1; return false; };
  let pass = res.items.filter((x) => {
    if (x.sold < 300) return no("kam sotilgan");
    if (x.rating && x.rating < 4.5) return no("reyting past");
    if (!(x.price_cny > 0)) return no("narx yo'q");
    if (priceRule(step.cat, Math.round(x.price_cny * rate / 100) * 100 + cargo(w), x.sold, x.rating) === "no") return no("narx");
    if (BAD_EN.test(x.title)) return no("keraksiz");
    if (!relevant(step, x.title)) return no("mavzuga mos emas");
    return true;
  }).sort((a, b) => b.sold - a.sold).slice(0, 4);
  if (pass.length) {   // the same item from Taobao or AliExpress already on the site: skip
    const map = await siteHashes(s, Date.now() + 10000).catch(() => null);
    if (map) { const hs = await mapLimit(pass, 6, (x) => photoHashes(x.images.slice(0, 1))); pass = pass.filter((x, i) => (dupOf(map, hs[i]) ? no("saytda bor") : true)); }
  }
  let made = 0;
  const rowsIn = [];
  for (const x of res.items) {
    const good = pass.includes(x);
    const row = { source: "aliexpress", ext_id: x.ext_id, url: x.url, name_cn: x.title, price_cny: x.price_cny, sold: x.sold, sold_label: "",
      images: x.images.slice(0, 8), keyword: kw, cat: step.cat, weight: null, bulky: false, status: good ? "new" : "rejected",
      name_uz: x.title.slice(0, 200), name_ru: x.title.slice(0, 200) };
    if (good && Date.now() < deadline - 25000) {
      let raw = { itemId: x.product_id, title: x.title, images: x.images, descriptionImages: [], price: x.price_cny, sold: x.sold, rating: x.rating, variants: [] };
      if (fe.aeds) { const v = await FREE.aeVariants(s, x.product_id); if (v.variants) { raw.variants = v.variants; if (v.images.length) raw.images = [...new Set(x.images.concat(v.images))].slice(0, 12); } }
      else if (step.cat === "fashion" || step.cat === "shoes") { row.status = "rejected"; rowsIn.push(row); continue; }
      const d = await shape(raw); d.title = x.title.slice(0, 200); d.src = "ae"; if (x.rating && !d.rating) d.rating = x.rating;
      row.detail = d; made++;
    } else if (good) row.status = "rejected";   // no time left: it comes back in a later search
    rowsIn.push(row);
  }
  if (rowsIn.length) {
    try { await sb("import_queue?on_conflict=source,ext_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(rowsIn) }); }
    catch (e) { log(s, "❌ AliExpress saqlash: " + e.message.slice(0, 120)); return 0; }
  }
  log(s, "🅰️ AliExpress «" + kw + "»: " + res.items.length + " topildi, " + made + " ta tekshiruvga · " + JSON.stringify(why));
  return made;
}

// ---------- the tick ----------
async function tick(opts) {
  opts = opts || {};
  const started = Date.now(), deadline = started + 52000;
  OCR_UNTIL = deadline - 14000;
  const fe = FREE.enabled();
  if (!SERVICE || (!APIFY_TOKEN && !fe.rapid1 && !fe.ae)) return { error: "SUPABASE_SERVICE_KEY / APIFY_TOKEN yo'q" };
  if (!(await lock(65000))) return { busy: true };
  const s = await loadState();
  const did = [];
  try {
    const freeOnly = (s.paused && !opts.force) || !APIFY_TOKEN;   // paused: no Apify money (free sources still run)
    if (freeOnly) did.push("pauza");
    const rate = await loadRate();
    // 1. detail run finished?
    if (!freeOnly && s.detail && s.detail.id) {
      const run = await apify("/actor-runs/" + s.detail.id);
      if (run.status === "SUCCEEDED") {
        const n = await takeDetail(s, run, deadline);
        did.push("tafsilot olindi " + n);
      } else if (!["READY", "RUNNING"].includes(run.status)) {
        log(s, "⚠️ tafsilot run " + run.status); s.detail.items.forEach((c) => { c.tries = (c.tries || 0) + 1; if (c.tries <= 2) s.cand.unshift(c); }); s.detail = null;
      } else if (Date.now() - Date.parse(s.detail.at) > 40 * 60e3) {
        log(s, "⚠️ tafsilot run juda uzoq, keyingisi"); s.detail = null;
      }
    }
    if (!freeOnly && s.pz.length) { const n = await takePz(s, deadline); if (n) did.push("pizani olindi " + n); }
    // 1f. free sources (no money): Taobao details via RapidAPI, AliExpress search
    try { const n = await freeDetails(s, rate, deadline); did.push(n ? "bepul tafsilot " + n : "bepul 0 · " + freeWhy(s)); } catch (e) { log(s, "❌ bepul: " + e.message.slice(0, 120)); did.push("bepul xato: " + e.message.slice(0, 80)); }
    try { const n = await aliexpressStep(s, rate, deadline); if (n) did.push("AliExpress " + n); } catch (e) { log(s, "❌ AliExpress: " + e.message.slice(0, 120)); }
    // 2. queue rows that already have details (from the admin page or an earlier tick) and were not checked yet
    for (let round = 0; round < 4 && Date.now() < deadline - 28000; round++) {
      const ready = await sb("import_queue?status=eq.new&detail=not.is.null&detail->auto=is.null&source=in.(taobao,aliexpress)&select=*&order=sold.desc&limit=4");
      const pairs = (ready || []).filter((r) => r.detail && r.detail.variants).map((r) => [r, r.detail]);
      if (!pairs.length) break;
      const rep = await processBatch(s, pairs, rate, false); did.push("tekshirildi " + rep.length + " · " + repLine(rep));
    }
    // 2b. over-band rows that Husan approved (detail.auto.approve = true, set in the database)
    if (Date.now() < deadline - 28000) {
      const ok = await sb("import_queue?status=eq.new&detail->auto->>approve=eq.true&select=*&order=sold.desc&limit=4");
      const pairs = (ok || []).filter((r) => r.detail && r.detail.variants).map((r) => [r, r.detail]);
      if (pairs.length) { const rep = await processBatch(s, pairs, rate, false); did.push("tasdiqlangan " + rep.length); }
    }
    // 2c. rows whose cover was picked by hand (detail.auto.pick)
    for (let round = 0; round < 3 && Date.now() < deadline - 28000; round++) {
      const hc = await sb("import_queue?status=eq.new&detail->auto->>pick=not.is.null&select=*&order=sold.desc&limit=3");
      const pairs = (hc || []).filter((r) => r.detail && r.detail.variants).map((r) => [r, r.detail]);
      if (!pairs.length) break;
      const rep = await processBatch(s, pairs, rate, false); did.push("muqova tanlangan " + rep.length);
    }
    if (freeOnly) return { paused: true, did };
    // 3. search run finished?
    if (s.search && s.search.id && Date.now() < deadline - 15000) {
      const run = await apify("/actor-runs/" + s.search.id);
      if (run.status === "SUCCEEDED") { await takeSearch(s, run, rate); did.push("qidiruv olindi"); }
      else if (!["READY", "RUNNING"].includes(run.status) || Date.now() - Date.parse(s.search.at) > 20 * 60e3) { log(s, "⚠️ qidiruv " + run.status); s.search = null; }
    }
    // 4. start new runs (budget first)
    await loadYield(s);
    let usage = s.usage || {};
    if (!usage.at || Date.now() - Date.parse(usage.at) > 10 * 60e3) {
      try { const lim = await apify("/users/me/limits"); usage = { used: (lim.current || {}).monthlyUsageUsd, max: (lim.limits || {}).maxMonthlyUsageUsd, at: new Date().toISOString() }; s.usage = usage; } catch (e) {}
    }
    const budgetOk = !(usage.used >= LIMITS.apifyMonthUsd);
    if (!budgetOk) did.push("Apify byudjeti tugadi");
    if (budgetOk && !s.detail && s.cand.length && memoAllowed(s) && !LIMITS.pzOnly && (s.cand.length >= 12 || !s.search)) { await startDetail(s); did.push("tafsilot boshlandi"); }
    else if (budgetOk && s.cand.length && s.pz.length < LIMITS.pzParallel && Date.now() < deadline - 15000) { const k = LIMITS.pzParallel - s.pz.length; await startPz(s, k); did.push("pizani boshlandi " + k); }
    // an empty queue is looked at again after 20 minutes (rows come back from searches and manual re-queues)
    if (budgetOk && (!s.queueDone || Date.now() - Number(s.queueDone) > 20 * 60e3) && s.cand.length < 40 && Date.now() < deadline - 20000) { const n = await fillFromQueue(s, rate); s.queueDone = n ? 0 : Date.now(); did.push("navbat"); }
    if (budgetOk && !s.search && s.cand.length < LIMITS.candMax && s.day.searches < LIMITS.searchesPerDay && (memoAllowed(s) || s.cand.length < 20)) { await startSearch(s, rate); did.push("qidiruv boshlandi"); }
    return { ok: true, did };
  } catch (e) {
    log(s, "❌ " + e.message); return { error: e.message, did };
  } finally {
    s.lastTick = { at: new Date().toISOString(), ms: Date.now() - started, did, ai: AI_ERR || undefined, gtx: GTX };
    await saveState(s).catch(() => {});
    await unlock();
  }
}

// Dry run on queue rows that already have details: what would the robot do? Nothing is written.
async function test(ids) {
  if (!(await lock(40000))) return { busy: true };
  try { return await test0(ids); } finally { await unlock(); }
}
async function test0(ids) {
  const rate = await loadRate();
  OCR_UNTIL = Date.now() + 40000;
  const rows = await sb("import_queue?id=in.(" + ids.join(",") + ")&select=*");
  const s = { day: { rejected: {}, checked: 0 }, total: { rejected: {}, checked: 0 }, log: [], review: [] };
  const pairs = (rows || []).filter((r) => r.detail).map((r) => [r, r.detail]);
  const rep = await processBatch(s, pairs, rate, true);
  return { rate, report: rep, rejected: s.day.rejected };
}

// Calibration page: photos of top queue rows with the code's verdict next to each (no writes)
function candUrls(d) {
  const us = []; (d.images || []).forEach((u) => { if (!us.includes(u) && us.length < 8) us.push(u); });
  (d.variants || []).forEach((v) => { if (v.image && !us.includes(v.image) && us.length < 12) us.push(v.image); });
  return us;
}

async function gallery(offset, n, det) {
  const rows = (await sb("import_queue?" + (det ? "detail=not.is.null" : "status=eq.new") + "&source=eq.taobao&select=id,images,name_cn,sold" + (det ? ",detail" : "") + "&order=id.desc&limit=" + (n || 10) + "&offset=" + (offset || 0))) || [];
  const jobs = [];
  rows.forEach((r) => {
    if (det && r.detail) {
      const us = []; (r.detail.variants || []).forEach((v) => { if (v.image && !us.includes(v.image) && us.length < 3) us.push(v.image); });
      (r.detail.images || []).forEach((u) => { if (!us.includes(u) && us.length < 7) us.push(u); });
      us.forEach((u) => jobs.push({ id: r.id, u }));
    } else (r.images || []).slice(0, 4).forEach((u) => jobs.push({ id: r.id, u }));
  });
  const res = await mapLimit(jobs, 8, (j) => imgCheck(j.u));
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let h = "<!doctype html><meta charset=utf-8><style>body{font:11px sans-serif;margin:4px}div.c{display:inline-block;width:160px;margin:2px;vertical-align:top}img{width:160px;height:160px;object-fit:contain;background:#eee}b.ok{background:#0c0;color:#fff}b.no{background:#d00;color:#fff}</style>";
  jobs.forEach((j, i) => {
    const m = res[i] || {};
    h += "<div class=c><img src='" + esc(IMG.thumb(j.u)) + "'><br><b class=" + (m.clean ? "ok>OK" : "no>NO") + "</b> " + i + " q" + j.id +
      " wb" + m.whiteBorder + " sd" + m.borderStd + " t" + m.topText + "/" + m.botText + "/" + m.midText + " s" + m.sideText + " p" + m.topPromo + "/" + m.botPromo + " c" + (m.corners || []).join(",") +
      " " + (m.text ? "TXT " : "") + (m.banner ? "BAN " : "") + (m.logo ? "LOGO " : "") + (m.plain ? "" : "BG ") + (m.error || "") + "</div>";
  });
  return h;
}

// Cover fix list (read-only): for visible robot products, does the cover read as Chinese text, and which later photo is clean?
async function coverfix(offset, n) {
  const until = Date.now() + 48000;
  const rows = (await sb("products?id=gte.65&hidden=is.false&select=id,name_uz,image_urls&order=id&limit=" + (n || 6) + "&offset=" + (offset || 0))) || [];
  const out = [];
  for (const r of rows) {
    if (Date.now() > until) { out.push({ id: r.id, later: true }); continue; }
    const urls = (r.image_urls || []).slice(0, 10);
    const c0 = await OCR.chineseText(urls[0], { stopAtText: true }).catch((e) => ({ err: String(e.message || e).slice(0, 60) }));
    const row = { id: r.id, name: r.name_uz, n: urls.length, cover: c0.err ? "ERR " + c0.err : c0.text ? "MATN" : "toza", w: (c0.words || []).slice(0, 6).join(" ") };
    if (c0.text) {
      row.pick = -1;
      const checks = await mapLimit(urls.slice(1), 6, imgCheck);
      for (let k = 1; k < urls.length && Date.now() < until; k++) {
        if (!(checks[k - 1] && checks[k - 1].clean)) continue;
        const z = await OCR.chineseText(urls[k], { stopAtText: true }).catch(() => null);
        if (z && !z.text) { row.pick = k; row.url = urls[k]; break; }
      }
    }
    out.push(row);
  }
  return out;
}

// Cover check page: every photo of the shop's visible robot products with the code's verdict (read-only)
async function covers(offset, n, ids) {
  const rows = (await sb("products?" + (ids && ids.length ? "id=in.(" + ids.join(",") + ")" : "id=gte.65&hidden=is.false") + "&select=id,name_uz,image_urls&order=id&limit=" + (n || 8) + "&offset=" + (offset || 0))) || [];
  const jobs = [];
  rows.forEach((r) => (r.image_urls || []).slice(0, 8).forEach((u, k) => jobs.push({ id: r.id, k, u, name: r.name_uz })));
  const res = await mapLimit(jobs, 8, (j) => imgCheck(j.u));
  const zh = await mapLimit(jobs, 2, (j) => (j.k < (ids && ids.length ? 0 : 3) ? OCR.chineseText(j.u).catch((e) => ({ err: String(e.message || e).slice(0, 60) })) : null));
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let h = "<!doctype html><meta charset=utf-8><style>body{font:11px sans-serif;margin:4px}div.r{border-top:2px solid #888;padding:2px 0}div.c{display:inline-block;width:150px;margin:2px;vertical-align:top}img{width:150px;height:150px;object-fit:contain;background:#eee}b.ok{background:#0c0;color:#fff}b.no{background:#d00;color:#fff}</style>";
  let last = null;
  jobs.forEach((j, i) => {
    const m = res[i] || {};
    if (j.id !== last) { h += (last ? "</div>" : "") + "<div class=r><b>#" + j.id + "</b> " + esc(j.name) + "<br>"; last = j.id; }
    h += "<div class=c><img src='" + esc(IMG.thumb(j.u)) + "'><br><b class=" + (m.clean ? "ok>OK" : "no>NO") + "</b> k" + j.k +
      " wb" + m.whiteBorder + " sd" + m.borderStd + " t" + m.topText + "/" + m.botText + "/" + m.midText + " s" + m.sideText + " ts" + m.topSoft + " p" + m.topPromo + "/" + m.botPromo +
      " " + (m.text ? "TXT " : "") + (m.banner ? "BAN " : "") + (m.logo ? "LOGO " : "") + (m.plain ? "" : "BG ") + (m.error || "") +
      (zh[i] ? " <b>" + (zh[i].err ? "ERR " + esc(zh[i].err) + "</b>" : (zh[i].text ? "MATN " + esc(zh[i].hit) : "toza") + " r" + zh[i].real + " s" + zh[i].strong + "</b> " + esc(JSON.stringify(zh[i].by || {})) + " " + esc((zh[i].words || []).slice(0, 8).join(" "))) : "") + "</div>";
  });
  return h + (last ? "</div>" : "");
}

// Read-only: pairs of site products that show the same photo (HTML, for a person to look at). Writes nothing.
async function dups(byName) {
  const rows = (await sb("products?hidden=is.false&select=id,name_uz,china,china_sold,image_url,image_urls&order=id&limit=2000")) || [];
  const s = { hashes: {} };
  const map = await siteHashes(s, Date.now() + 45000);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const pairs = [];
  const ids = Object.keys(map).filter((k) => byId.has(k));
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    let bd = 99; for (const a of map[ids[i]].h) for (const b of map[ids[j]].h) bd = Math.min(bd, IMG.hamming(a, b));
    if (bd <= 14) pairs.push([ids[i], ids[j], bd]);
  }
  pairs.sort((a, b) => a[2] - b[2]);
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cell = (r) => "<div class=c><img src='" + esc(IMG.thumb(r.image_url)) + "'><br>#" + r.id + " " + esc(r.name_uz) + "<br>sotilgan " + r.china_sold + " · ¥/so'm " + r.china + "</div>";
  let h = "<!doctype html><meta charset=utf-8><style>body{font:11px sans-serif;margin:4px}div.r{border-top:2px solid #888;padding:2px 0}div.c{display:inline-block;width:160px;margin:2px;vertical-align:top}img{width:160px;height:160px;object-fit:contain;background:#eee}</style>";
  h += "<p>" + ids.length + " ta mahsulot, " + pairs.length + " juft</p>";
  if (byName) {
    const g = {}; rows.forEach((r) => { (g[r.name_uz] = g[r.name_uz] || []).push(r); });
    Object.keys(g).filter((k) => g[k].length > 1).forEach((k) => { h += "<div class=r><b>" + esc(k) + "</b><br>" + g[k].map(cell).join("") + "</div>"; });
    return h;
  }
  pairs.forEach(([a, b, d]) => { h += "<div class=r>masofa " + d + "<br>" + cell(byId.get(a)) + cell(byId.get(b)) + "</div>"; });
  return h;
}

// Read-only: hidden robot products with every photo, names, price and options, so a person can decide what to fix (writes nothing, spends nothing)
async function hiddenReview(offset, n) {
  const rows = (await sb("products?hidden=is.true&id=gte.60&select=id,name_uz,name_ru,sub_uz,sub_ru,china,china_sold,cat,weight,image_url,image_urls,product_variants(id,type,value,image_url)&order=id&limit=" + (n || 6) + "&offset=" + (offset || 0))) || [];
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let h = "<!doctype html><meta charset=utf-8><style>body{font:11px sans-serif;margin:4px}div.r{border-top:3px solid #555;padding:3px 0}span.c{display:inline-block;width:118px;margin:1px;vertical-align:top}img{width:118px;height:118px;object-fit:contain;background:#eee}span.v{display:inline-block;width:90px;margin:1px;vertical-align:top}span.v img{width:90px;height:90px}</style>";
  rows.forEach((r) => {
    h += "<div class=r><b>#" + r.id + " " + esc(r.name_uz) + "</b> | " + esc(r.name_ru) + " | <i>" + esc(r.sub_uz) + "</i> | " + r.china + " so'm | sotilgan " + r.china_sold + " | " + esc(r.cat) + "<br>";
    (r.image_urls || []).forEach((u, k) => { h += "<span class=c><img src='" + esc(IMG.thumb(u)) + "'><br>k" + k + (u === r.image_url ? " MUQOVA" : "") + "</span>"; });
    h += "<br>";
    (r.product_variants || []).sort((a, b) => a.id - b.id).forEach((v) => { h += "<span class=v>" + (v.image_url ? "<img src='" + esc(IMG.thumb(v.image_url)) + "'><br>" : "") + "v" + v.id + " " + esc(v.type) + ": " + esc(v.value) + "</span>"; });
    h += "</div>";
  });
  return h;
}

async function status(withProducts) {
  const s = await loadState();
  let products;
  if (withProducts && s.total.ids.length) {
    // public data only (what the shop already shows): names, price, options of the robot's products
    products = await sb("products?id=in.(" + s.total.ids.slice(-40).join(",") + ")&select=id,name_uz,name_ru,sub_uz,china,weight,cat,hidden,product_variants(type,value)&order=id").catch((e) => String(e.message || e));
  }
  return { paused: !!s.paused, day: s.day, total: { added: s.total.added, checked: s.total.checked, rejected: s.total.rejected, since: s.total.since, ids: s.total.ids.slice(-60) },
    cand: s.cand.length, pz: s.pz.length, search: s.search, detail: s.detail && { id: s.detail.id, n: s.detail.items.length, at: s.detail.at },
    memo: { startsLast24h: (s.memo.starts || []).length, blockedUntil: s.memo.blockedUntil || null }, usage: s.usage || null,
    plan: { idx: s.plan.idx, of: PLAN.length, next: PLAN[s.plan.idx % PLAN.length].kw }, poorKw: s.yield ? Object.keys(s.yield.by).filter((k) => poorKw(s, k)) : null, review: s.review, lastTick: s.lastTick, log: s.log.slice(-40), products };
}
// Where the Apify money went this month: platform usage by service, and our runs grouped by actor (reads only, spends nothing)
async function costs() {
  const out = {};
  try {
    const u = await apify("/users/me/usage/monthly");
    const svc = (u && u.monthlyServiceUsage) || {};
    out.month = { from: u.usageCycle && u.usageCycle.startAt, total: u.totalUsageCreditsUsdAfterVolumeDiscount || u.totalUsageCreditsUsdBeforeVolumeDiscount };
    out.services = Object.fromEntries(Object.entries(svc).map(([k, v]) => [k, { qty: Math.round((v.quantity || 0) * 1000) / 1000, usd: Math.round((v.amountAfterVolumeDiscountUsd || v.baseAmountUsd || 0) * 10000) / 10000 }]));
  } catch (e) { out.usageErr = e.message; }
  const byAct = {};
  for (let off = 0; off < 3000; off += 1000) {
    let rows;
    try { rows = await apify("/actor-runs?limit=1000&desc=1&offset=" + off); } catch (e) { out.runsErr = e.message; break; }
    const items = (rows && rows.items) || [];
    for (const r of items) {
      const k = r.actId || "?"; const a = byAct[k] = byAct[k] || { runs: 0, usd: 0, status: {}, first: r.startedAt };
      a.runs++; a.usd += r.usageTotalUsd || 0; a.status[r.status] = (a.status[r.status] || 0) + 1; a.first = r.startedAt;
    }
    if (items.length < 1000) break;
  }
  const names = {};
  for (const k of Object.keys(byAct)) { try { const act = await apify("/acts/" + k); names[k] = (act.username || "") + "/" + (act.name || ""); } catch (e) { names[k] = k; } }
  out.actors = Object.keys(byAct).map((k) => Object.assign({ actor: names[k] }, byAct[k], { usd: Math.round(byAct[k].usd * 10000) / 10000 }));
  return out;
}

async function setPaused(p) { const s = await loadState(); s.paused = !!p; log(s, p ? "⏸ pauza" : "▶ davom"); await saveState(s); return { paused: s.paused }; }

// Read-only look at what each actor returns (field names + rating-like values) and why pizani runs fail. Spends nothing.
async function peek() {
  const out = {};
  const keysOf = (o, pre, acc, depth) => {
    if (!o || typeof o !== "object" || depth > 3) return acc;
    for (const k of Object.keys(o)) {
      const v = o[k], key = pre ? pre + "." + k : k;
      if (v && typeof v === "object" && !Array.isArray(v)) keysOf(v, key, acc, depth + 1);
      else acc[key] = /rat|score|star|review|comment|good|credit|level|sold|sale|shop|seller/i.test(k) ? String(Array.isArray(v) ? JSON.stringify(v).slice(0, 160) : v).slice(0, 160) : (Array.isArray(v) ? "[" + v.length + "]" : typeof v);
    }
    return acc;
  };
  for (const [name, act] of [["search", SEARCH_ACTOR], ["pizani", PZ_ACTOR], ["memo23", "memo23~taobao-scraper"]]) {
    try {
      const runs = await apify("/acts/" + act + "/runs?desc=1&limit=40&status=SUCCEEDED");
      const list = (runs && runs.items) || [];
      for (const r of list) {
        const rows = await apify("/datasets/" + r.defaultDatasetId + "/items?clean=true&limit=2");
        const x = (Array.isArray(rows) ? rows : []).find((y) => y && !y.error && (y.title || y.productInfo || y.itemId));
        if (x) { out[name] = { run: r.id, keys: keysOf(x, "", {}, 0) }; break; }
      }
    } catch (e) { out[name] = { err: e.message }; }
  }
  try {
    const runs = await apify("/acts/" + PZ_ACTOR + "/runs?desc=1&limit=30&status=FAILED");
    out.pzFailed = [];
    for (const r of ((runs && runs.items) || []).slice(0, 12)) {
      const run = await apify("/actor-runs/" + r.id);
      out.pzFailed.push({ msg: String(run.statusMessage || "").slice(0, 140), usd: run.usageTotalUsd, secs: run.stats && run.stats.runTimeSecs });
    }
    const ok = await apify("/acts/" + PZ_ACTOR + "/runs?desc=1&limit=10&status=SUCCEEDED");
    out.pzOk = ((ok && ok.items) || []).map((r) => r.usageTotalUsd);
    const sr = await apify("/acts/" + SEARCH_ACTOR + "/runs?desc=1&limit=6&status=SUCCEEDED");
    const dist = {};
    for (const r of ((sr && sr.items) || [])) {
      const rows = await apify("/datasets/" + r.defaultDatasetId + "/items?clean=true&limit=60");
      (Array.isArray(rows) ? rows : []).forEach((x) => { if (x && x.itemId) { const v = shopScore(x) || "none"; dist[v] = (dist[v] || 0) + 1; } });
    }
    out.scoreDist = dist;
  } catch (e) { out.pzErr = e.message; }
  return out;
}

module.exports = { tick, test, status, costs, peek, dups, hiddenReview, gallery, covers, coverfix, setPaused, colourNameCn, hasPinyin, relevant, PLAN, _evaluate: evaluate, _varFilter: varFilter, _pzRow: pzRow };
