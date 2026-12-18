// /api/amazon?url=<amazon product link>
// ScraperAPI "Amazon Product" structured endpoint orqali mahsulot ma'lumotini oladi.
// Vercel -> Settings -> Environment Variables ichida SCRAPER_API_KEY bo'lishi kerak.

function parsePrice(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v > 0 ? v : null;
  var m = String(v).match(/\d[\d.,]*/);
  if (!m) return null;
  var s = m[0];
  var lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // oxirgi uchragan belgi - kasr ajratgich
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = (s.length - lastComma - 1) <= 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  var n = parseFloat(s);
  return n > 0 ? n : null;
}

function toKg(text) {
  var m = String(text || '').replace(/,/g, '').match(/([\d.]+)\s*(kilograms?|kgs?|grams?|g|pounds?|lbs?|ounces?|oz)\b/i);
  if (!m) return null;
  var n = parseFloat(m[1]);
  if (!(n > 0)) return null;
  var u = m[2].toLowerCase();
  var kg;
  if (u[0] === 'k') kg = n;
  else if (u === 'g' || u.indexOf('gram') === 0) kg = n / 1000;
  else if (u[0] === 'p' || u[0] === 'l') kg = n * 0.45359237;
  else kg = n * 0.0283495;
  return Math.round(kg * 100) / 100;
}

function findWeight(d) {
  var info = d.product_information || {};
  var keys = Object.keys(info);
  var order = [
    keys.filter(function (k) { return /item.?weight/i.test(k); }),
    keys.filter(function (k) { return /weight/i.test(k); })
  ];
  for (var i = 0; i < order.length; i++) {
    for (var j = 0; j < order[i].length; j++) {
      var kg = toKg(info[order[i][j]]);
      if (kg) return kg;
    }
  }
  return null;
}

function bigImage(u) {
  // ._SX38_SY50_CR,0,0,38,50_. kabi kichraytirish qismini olib tashlaydi
  return String(u).replace(/\._[^/]*_\.(jpg|jpeg|png|webp)$/i, '.$1');
}

function cleanImages(d) {
  var src = [];
  if (Array.isArray(d.high_res_images) && d.high_res_images.length) src = d.high_res_images;
  else if (Array.isArray(d.images)) src = d.images;
  var seen = {}, out = [];
  src.forEach(function (u) {
    if (typeof u !== 'string' || !/^https?:\/\//.test(u)) return;
    u = bigImage(u);
    if (!seen[u] && out.length < 8) { seen[u] = 1; out.push(u); }
  });
  return out;
}

function buildDescription(d) {
  var parts = [];
  if (Array.isArray(d.feature_bullets)) parts.push(d.feature_bullets.join(' • '));
  else if (d.small_description) parts.push(String(d.small_description));
  if (!parts.length && d.full_description) parts.push(String(d.full_description));
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 800);
}

const { isAdminReq } = require('../lib/admin-auth');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!(await isAdminReq(req))) return res.status(401).json({ error: 'Faqat admin' });
  try {
    var key = process.env.SCRAPER_API_KEY;
    if (!key) return res.status(500).json({ error: 'SCRAPER_API_KEY Vercel da sozlanmagan' });

    var url = String((req.query && req.query.url) || '').trim();
    if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: "Link noto'g'ri" });

    var host = new URL(url).hostname.toLowerCase();

    // Qisqa linklar (amzn.to, a.co, amzn.eu) -> to'liq linkka
    if (/^(amzn\.to|amzn\.eu|a\.co)$/.test(host)) {
      var rr = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' } });
      url = rr.url;
      host = new URL(url).hostname.toLowerCase();
    }

    // Faqat Amazon (ochiq proksi bo'lib qolmasligi uchun)
    var hm = host.match(/(?:^|\.)amazon\.([a-z.]+)$/);
    if (!hm) return res.status(400).json({ error: "Bu Amazon linki emas" });
    if (hm[1] !== 'com') return res.status(400).json({ error: "Hozircha faqat amazon.com linklari qo'llanadi (narx USD da)" });

    var am = url.match(/\/(?:dp|gp\/product|gp\/aw\/d|gp\/offer-listing|exec\/obidos\/ASIN)\/([A-Z0-9]{10})/i)
          || url.match(/[?&]asin=([A-Z0-9]{10})/i);
    if (!am) return res.status(400).json({ error: "Linkdan ASIN topilmadi (…/dp/XXXXXXXXXX ko'rinishida bo'lishi kerak)" });
    var asin = am[1].toUpperCase();

    var api = 'https://api.scraperapi.com/structured/amazon/product?' + new URLSearchParams({
      api_key: key, asin: asin, tld: 'com', country_code: 'us'
    }).toString();

    var r = await fetch(api);
    if (!r.ok) return res.status(502).json({ error: 'ScraperAPI xato: ' + r.status });
    var d = await r.json();

    // VAQTINCHA: ?debug=1 — variant (rang/o'lcham) ma'lumotlari qanday kelishini ko'rish uchun
    if (req.query && req.query.debug) {
      var out = { keys: Object.keys(d || {}) };
      Object.keys(d || {}).forEach(function (k) {
        if (/variant|customiz|option|color|colour|size|style|twister|dimension|asin|pricing|price/i.test(k)) {
          var js = JSON.stringify(d[k]);
          out[k] = (js && js.length > 2500) ? js.slice(0, 2500) + '…' : d[k];
        }
      });
      return res.status(200).json(out);
    }

    var name = d && d.name ? String(d.name).trim() : '';
    if (!name) return res.status(404).json({ error: 'Nom topilmadi (mahsulot yo\'q yoki Amazon blokladi)' });

    var price = parsePrice(d.pricing) || parsePrice(d.price) || parsePrice(d.sale_price) || parsePrice(d.list_price);

    return res.status(200).json({
      name: name,
      price: price ? String(price) : '',
      currency: 'USD',
      images: cleanImages(d),
      description: buildDescription(d),
      weight: findWeight(d),
      asin: asin
    });
  } catch (e) {
    return res.status(500).json({ error: (e && e.message) || 'Server xatosi' });
  }
};

// testlar uchun
module.exports._test = { parsePrice: parsePrice, toKg: toKg, bigImage: bigImage, findWeight: findWeight };
