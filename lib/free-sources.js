// Free product sources for the robot. Each one turns itself on when its key is set in Vercel env, and off when it is not.
//   RAPIDAPI_KEY             one key for both RapidAPI sources:
//     rapid1  "Taobao Tmall 1688" (thecity2538)  Basic plan: 10 calls a day, hard limit (no charge past it)
//     rapid2  "OPEN Taobao 1688" (apichinagroup) Basic plan: 20 free calls a day, then billed -> we never go past 18
//   ALIEXPRESS_APP_KEY + ALIEXPRESS_APP_SECRET + ALIEXPRESS_TRACKING_ID   AliExpress affiliate API (free): search + photos + sales
//   ALIEXPRESS_ACCESS_TOKEN  (optional) AliExpress dropshipping API session: adds colours/sizes to AliExpress items
// Limits are counted over any 24 hours (not per calendar day), so no day in any time zone can go past them.
// A 429 / quota answer stops that source for 24 hours.
const crypto = require("crypto");

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }
const RAPID_KEY = clean(process.env.RAPIDAPI_KEY);
const AE = {
  key: clean(process.env.ALIEXPRESS_APP_KEY),
  secret: clean(process.env.ALIEXPRESS_APP_SECRET),
  tracking: clean(process.env.ALIEXPRESS_TRACKING_ID),
  token: clean(process.env.ALIEXPRESS_ACCESS_TOKEN),
};
const CAPS = { rapid1: 9, rapid2: 18, ae: 400, aeds: 200 };   // calls per rolling 24 h (rapid2 free part is 20: two spare)
const USD_CNY = 7.1;   // AliExpress gives USD; our price rules work in yuan

function enabled() {
  return { rapid1: !!RAPID_KEY, rapid2: !!RAPID_KEY, ae: !!(AE.key && AE.secret && AE.tracking), aeds: !!(AE.key && AE.secret && AE.token) };
}

// ---------- rolling 24 h counters (kept in the robot state) ----------
function book(s) {
  s.free = s.free || {};
  s.free.calls = s.free.calls || {};
  s.free.stop = s.free.stop || {};
  const now = Date.now();
  for (const k of Object.keys(s.free.calls)) s.free.calls[k] = (s.free.calls[k] || []).filter((t) => now - t < 24 * 3600e3);
  return s.free;
}
function canCall(s, src) {
  const f = book(s);
  if (!enabled()[src]) return false;
  if (f.stop[src] && Date.parse(f.stop[src]) > Date.now()) return false;
  return (f.calls[src] || []).length < CAPS[src];
}
function count(s, src) { const f = book(s); (f.calls[src] = f.calls[src] || []).push(Date.now()); }   // counted BEFORE the call
function stop(s, src, why) { book(s).stop[src] = new Date(Date.now() + 24 * 3600e3).toISOString(); s.free.lastStop = src + ": " + String(why).slice(0, 80); }
function left(s) { const f = book(s); const e = enabled(); const o = {}; for (const k of Object.keys(CAPS)) if (e[k]) o[k] = CAPS[k] - (f.calls[k] || []).length; return o; }

// ---------- RapidAPI ----------
const HOSTS = { rapid1: "taobao-tmall-16881.p.rapidapi.com", rapid2: "open-taobao-1688.p.rapidapi.com" };
function rapidUrl(src, id) {
  return src === "rapid1"
    ? "https://" + HOSTS.rapid1 + "/api/tkl/v2/item/detail?provider=taobao&id=" + encodeURIComponent(id)
    : "https://" + HOSTS.rapid2 + "/v1/taobao/products/" + encodeURIComponent(id) + "";
}
// One item's details. Returns { raw } or { gone: true } (item not found) or { quota: true } / { error }.
async function rapidDetail(s, src, id) {
  if (!canCall(s, src)) return { quota: true };
  count(s, src);
  let r;
  try {
    r = await fetch(rapidUrl(src, id), { headers: { "x-rapidapi-key": RAPID_KEY, "x-rapidapi-host": HOSTS[src] }, signal: AbortSignal.timeout(20000) });
  } catch (e) { return { error: "tarmoq: " + e.message }; }
  const remaining = parseInt(r.headers.get("x-ratelimit-requests-remaining"), 10);
  if (!isNaN(remaining) && remaining <= (src === "rapid2" ? 2 : 0)) stop(s, src, "kunlik bepul so'rov tugadi");   // never into the paid part
  if (r.status === 429 || r.status === 403 || r.status === 401) { stop(s, src, "HTTP " + r.status); return { quota: true }; }
  const text = await r.text();
  if (/exceeded|quota|rate limit|not subscribed/i.test(text.slice(0, 400)) && r.status >= 400) { stop(s, src, text.slice(0, 80)); return { quota: true }; }
  if (r.status === 404) return { gone: true };
  if (!r.ok) return { error: "HTTP " + r.status + " " + text.slice(0, 80) };
  let j; try { j = JSON.parse(text); } catch (e) { return { error: "JSON emas" }; }
  const raw = normTaobao(j);
  if (!raw || (!raw.title && !raw.images.length)) return /not.?found|不存在|下架|delisted/i.test(text.slice(0, 600)) ? { gone: true } : { error: "bo'sh javob" };
  return { raw };
}

// Both RapidAPI sources (and other Taobao relays) answer in one of a few shapes; read them all into the
// format of api/detail.js shape(): { itemId, title, images, descriptionImages, price, sold, variants:[{name:"颜色:红;尺码:M", price, imageUrl, stock}] }
const https = (u) => { u = String(u || ""); return u.startsWith("//") ? "https:" + u : u; };
function num(v) { const n = parseFloat(String(v == null ? "" : v).replace(/[^\d.]/g, "")); return n > 0 ? n : 0; }
function normTaobao(j) {
  const it = (j && (j.item || (j.data && (j.data.item || j.data.result || j.data)) || (j.result && (j.result.item || j.result)))) || j || {};
  if (typeof it !== "object") return null;
  const imgs = (it.item_imgs || it.images || it.imgs || it.pic_urls || []).map((x) => https(typeof x === "string" ? x : x && (x.url || x.src))).filter(Boolean);
  if (!imgs.length && it.pic_url) imgs.push(https(it.pic_url));
  const desc = (it.desc_img || it.desc_imgs || it.description_images || []).map((x) => https(typeof x === "string" ? x : x && x.url))
    .filter((u) => u && !/spaceball|\.gif(\?|$)/i.test(u));
  const price = num(it.price) || num(it.promotion_price) || num(it.orginal_price) || num(it.original_price);
  const variants = [];
  // a) v2 shape: item_prop_list (names + photos) and item_sku_list (prop_value is a JSON string, price in fen)
  const propImg = {};
  (it.item_prop_list || []).forEach((p) => (p.prop_value || p.prop_value_list || []).forEach((v) => { if (v && v.image) propImg[(p.name || "") + "\u0001" + v.value] = https(v.image); }));
  if (Array.isArray(it.item_sku_list) && it.item_sku_list.length) {
    const fen = it.item_sku_list.some((k) => price && num(k.price_real || k.price) > price * 20);
    it.item_sku_list.forEach((k) => {
      let pv = k.prop_value; if (typeof pv === "string") { try { pv = JSON.parse(pv); } catch (e) { pv = null; } }
      if (!pv || typeof pv !== "object") return;
      const pairs = Object.entries(pv).filter(([, v]) => v);
      let p = num(k.price_real || k.price); if (fen) p = p / 100;
      const img = pairs.map(([n, v]) => propImg[n + "\u0001" + v]).find(Boolean) || (k.img_url ? https(k.img_url) : null);
      variants.push({ name: pairs.map(([n, v]) => n + ":" + v).join(";"), price: p || price, imageUrl: img, stock: k.storage != null ? k.storage : k.quantity });
    });
  }
  // b) classic shape: skus.sku[].properties_name "1627207:28320:颜色分类:黑色;20509:28314:尺码:S", props_img {"1627207:28320": url}
  const skuArr = !variants.length && ((it.skus && (it.skus.sku || it.skus)) || it.sku_list || it.skuList);
  if (Array.isArray(skuArr)) {
    const pimg = it.props_img || it.propsImg || {};
    skuArr.forEach((k) => {
      const pn = String(k.properties_name || k.propertiesName || k.props_name || "");
      const parts = pn.split(";").map((x) => x.split(":")).filter((a) => a.length >= 2);
      if (!parts.length) return;
      const name = parts.map((a) => (a.length >= 4 ? a[2] + ":" + a.slice(3).join(":") : a[0] + ":" + a.slice(1).join(":"))).join(";");
      const img = parts.map((a) => (a.length >= 4 ? pimg[a[0] + ":" + a[1]] : null)).find(Boolean);
      variants.push({ name, price: num(k.price || k.promotion_price) || price, imageUrl: img ? https(img) : null, stock: k.quantity != null ? k.quantity : k.stock });
    });
  }
  return {
    itemId: String(it.num_iid || it.item_id || it.itemId || it.id || ""),
    title: String(it.title || it.name || "").slice(0, 300),
    images: imgs.slice(0, 12), descriptionImages: desc.slice(0, 20), price,
    sold: num(it.sales) || num(it.total_sold) || num(it.sold) || num(it.sales_volume) || 0,
    variants,
  };
}

// ---------- AliExpress (IOP gateway, MD5 signed) ----------
async function aeCall(s, src, method, params) {
  if (!canCall(s, src)) return { quota: true };
  count(s, src);
  const p = Object.assign({ app_key: AE.key, method, timestamp: String(Date.now()), sign_method: "md5", format: "json", v: "2.0" }, params);
  Object.keys(p).forEach((k) => { if (p[k] == null || p[k] === "") delete p[k]; });
  const base = Object.keys(p).sort().map((k) => k + p[k]).join("");
  p.sign = crypto.createHash("md5").update(AE.secret + base + AE.secret, "utf8").digest("hex").toUpperCase();
  let r;
  try {
    r = await fetch("https://api-sg.aliexpress.com/sync", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body: new URLSearchParams(p), signal: AbortSignal.timeout(20000) });
  } catch (e) { return { error: "tarmoq: " + e.message }; }
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch (e) { return { error: "HTTP " + r.status + " " + text.slice(0, 80) }; }
  const err = j.error_response || (j.code && j.code !== "0" && j.code !== 0 ? j : null);
  if (err) {
    const msg = String(err.msg || err.message || err.code || "").slice(0, 120);
    if (/limit|frequency|throttl|ban/i.test(msg)) stop(s, src, msg);
    if (/session|token|auth/i.test(msg) && src === "aeds") stop(s, src, msg);
    return { error: msg };
  }
  return { json: j };
}
// The list of products inside any AliExpress answer, wherever it is nested
function findProducts(o, depth) {
  if (!o || typeof o !== "object" || depth > 7) return null;
  if (Array.isArray(o.product) && o.product.length && o.product[0] && o.product[0].product_id) return o.product;
  for (const k of Object.keys(o)) { const f = findProducts(o[k], (depth || 0) + 1); if (f) return f; }
  return null;
}
async function aeSearch(s, q) {
  const res = await aeCall(s, "ae", "aliexpress.affiliate.product.query", {
    keywords: q, sort: "LAST_VOLUME_DESC", page_size: "30", page_no: "1",
    target_currency: "USD", target_language: "EN", tracking_id: AE.tracking,
  });
  if (!res.json) return res;
  const list = findProducts(res.json, 0) || [];
  return {
    items: list.map((x) => {
      const small = (x.product_small_image_urls && (x.product_small_image_urls.string || x.product_small_image_urls)) || [];
      const imgs = [x.product_main_image_url].concat(Array.isArray(small) ? small : []).filter(Boolean).map(https);
      const usd = num(x.target_sale_price) || num(x.sale_price) || num(x.target_app_sale_price);
      const pct = num(x.evaluate_rate);   // "97.5%" = share of positive reviews
      return {
        ext_id: "ae" + x.product_id, product_id: String(x.product_id), title: String(x.product_title || "").slice(0, 300),
        images: [...new Set(imgs)].slice(0, 10), price_cny: usd ? Math.round(usd * USD_CNY * 100) / 100 : null,
        sold: parseInt(x.lastest_volume, 10) || 0, rating: pct ? Math.round(pct / 20 * 10) / 10 : null,
        url: "https://www.aliexpress.com/item/" + x.product_id + ".html",
      };
    }).filter((x) => x.product_id && x.title && x.images.length),
  };
}
// Colours/sizes of one AliExpress item (dropshipping API; needs ALIEXPRESS_ACCESS_TOKEN). English names, like pizani.
async function aeVariants(s, productId) {
  const res = await aeCall(s, "aeds", "aliexpress.ds.product.get", { product_id: productId, ship_to_country: "UZ", target_currency: "USD", target_language: "EN", session: AE.token });
  if (!res.json) return res;
  const r = (res.json.aliexpress_ds_product_get_response || {}).result || {};
  const skus = ((r.ae_item_sku_info_dtos || {}).ae_item_sku_info_d_t_o) || [];
  const axis = (n) => (/size/i.test(n) ? "尺码" : /colou?r/i.test(n) ? "颜色" : "型号");
  const variants = skus.map((k) => {
    const props = ((k.ae_sku_property_dtos || {}).ae_sku_property_d_t_o) || [];
    const name = props.filter((p) => !/ships? from/i.test(p.sku_property_name || "")).map((p) => axis(p.sku_property_name || "") + ":" + String(p.property_value_definition_name || p.sku_property_value || "").replace(/[;:]/g, " ")).join(";");
    const img = props.map((p) => p.sku_image).find(Boolean);
    const usd = num(k.offer_sale_price) || num(k.sku_price);
    return { name, price: usd ? Math.round(usd * USD_CNY * 100) / 100 : null, imageUrl: img ? https(img) : null, stock: k.sku_available_stock };
  }).filter((v) => v.name);
  const mm = (r.ae_multimedia_info_dto || {}).image_urls;
  return { variants, images: mm ? String(mm).split(";").filter(Boolean).map(https) : [] };
}

module.exports = { enabled, canCall, left, rapidDetail, normTaobao, aeSearch, aeVariants, book, USD_CNY };
