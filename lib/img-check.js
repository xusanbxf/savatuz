// Photo checks in code (no AI, no paid service): is a product photo "clean" enough to be the cover?
// Taobao sellers stamp promo text, price banners and shop logos on most gallery photos. A clean cover is:
//   - a plain (usually white) background around the product,
//   - no text bands at the top or bottom, no coloured promo banner, no logo in a corner.
// Also: the main colour of a colour-option photo, to catch "black" options whose photo shows a white item.
// Images are read as small thumbnails from alicdn (_200x200.jpg, usually sent as WebP) and decoded with sharp (jpeg-js as a fallback).
const jpeg = require("jpeg-js");
let sharp = null; try { sharp = require("sharp"); sharp.cache(false); sharp.concurrency(1); } catch (e) { sharp = null; }

const SIZE = 200;
function thumb(url) {
  let u = String(url || "");
  if (u.startsWith("//")) u = "https:" + u;
  if (!/alicdn\.com|taobaocdn\.com|tbcdn\.cn/i.test(u)) return u;
  u = u.replace(/_(\d+x\d+)(q\d+)?\.(jpg|jpeg|png|webp)(_\.webp)?$/i, "");   // drop an existing size suffix
  return u + "_" + SIZE + "x" + SIZE + ".jpg";
}

async function load(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
  try {
    const r = await fetch(thumb(url), { signal: controller.signal, headers: { "user-agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("img " + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    // alicdn sends WebP even for ".jpg" addresses: sharp reads WebP, JPEG and PNG
    if (sharp) {
      const { data, info } = await sharp(buf).resize(SIZE, SIZE, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, data };
    }
    if (!(buf[0] === 0xff && buf[1] === 0xd8)) throw new Error("not jpeg: " + (r.headers.get("content-type") || "?"));
    return jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 64, formatAsRGBA: true });
  } finally { clearTimeout(timer); }
}

function lum(d, i) { return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }
function sat(d, i) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); return mx ? (mx - mn) / mx : 0; }
function hueOf(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (!c) return 0;
  let h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  h *= 60; return h < 0 ? h + 360 : h;
}

// Measures on one decoded image
function measure(img) {
  const W = img.width, H = img.height, d = img.data;
  const at = (x, y) => (y * W + x) * 4;
  // 1. Border: the outer 5% frame
  const bw = Math.max(3, Math.round(Math.min(W, H) * 0.05));
  let bn = 0, bWhite = 0, bSum = 0, bSq = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x >= bw && x < W - bw && y >= bw && y < H - bw) continue;
    const i = at(x, y), l = lum(d, i);
    bn++; bSum += l; bSq += l * l;
    if (l > 228 && sat(d, i) < 0.12) bWhite++;
  }
  const bMean = bSum / bn, bStd = Math.sqrt(Math.max(0, bSq / bn - bMean * bMean));
  // 2. Text-like rows: many sharp light/dark switches along a row (characters), measured per band
  const rowHits = new Array(H).fill(0), rowSoft = new Array(H).fill(0);
  for (let y = 1; y < H - 1; y++) {
    let flips = 0, last = 0, sf = 0, sl = 0;
    for (let x = 1; x < W - 1; x++) {
      const g = lum(d, at(x + 1, y)) - lum(d, at(x - 1, y));
      const s = g > 60 ? 1 : g < -60 ? -1 : 0;
      if (s && s !== last) { flips++; last = s; }
      const t = g > 20 ? 1 : g < -20 ? -1 : 0;   // pale text (light blue title on white) never reaches 60
      if (t && t !== sl) { sf++; sl = t; }
    }
    rowHits[y] = flips; rowSoft[y] = sf;
  }
  // 2b. Text blocks beside the product: rows inside the left or right third that switch light/dark often on a light background
  //     (labels like "黑色 默认..." next to a bag; full-width rows above miss them because the rest of the row is calm)
  const side = (x0, x1) => {
    let n = 0, hits = 0;
    for (let y = Math.round(H * 0.08); y < H * 0.92; y++) {
      n++; let flips = 0, last = 0, light = 0, k = 0;
      for (let x = Math.max(1, x0); x < Math.min(W - 1, x1); x++) {
        const i = at(x, y); k++; if (lum(d, i) > 200) light++;
        const g = lum(d, at(x + 1, y)) - lum(d, at(x - 1, y));
        const s = g > 60 ? 1 : g < -60 ? -1 : 0;
        if (s && s !== last) { flips++; last = s; }
      }
      if (flips >= 8 && light / Math.max(1, k) >= 0.55) hits++;
    }
    return hits / Math.max(1, n);
  };
  const sideText = Math.max(side(0, Math.round(W * 0.34)), side(Math.round(W * 0.66), W));
  const band = (y0, y1) => { let n = 0; for (let y = y0; y < y1; y++) if (rowHits[y] >= 14) n++; return n / Math.max(1, y1 - y0); };
  const topSoft = (() => { let n = 0; const y1 = Math.round(H * 0.24); for (let y = 1; y < y1; y++) if (rowSoft[y] >= 14) n++; return n / Math.max(1, y1 - 1); })();
  const topText = band(1, Math.round(H * 0.24)), botText = band(Math.round(H * 0.76), H - 1), midText = band(Math.round(H * 0.3), Math.round(H * 0.7));
  // 3. Promo banners: wide strips of strong red / orange / yellow at the top or bottom
  const promo = (y0, y1) => {
    let n = 0, p = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x += 2) {
      const i = at(x, y); n++;
      if (sat(d, i) > 0.55 && Math.max(d[i], d[i + 1], d[i + 2]) > 120) { const h = hueOf(d[i], d[i + 1], d[i + 2]); if (h < 55 || h > 330) p++; }
    }
    return p / n;
  };
  const topPromo = promo(0, Math.round(H * 0.2)), botPromo = promo(Math.round(H * 0.8), H);
  // 4. Corner logos: busy edges inside a corner box while the frame around is calm
  const corner = (x0, y0) => {
    const cw = Math.round(W * 0.26), ch = Math.round(H * 0.17); let e = 0, n = 0;
    for (let y = y0 + 1; y < y0 + ch - 1; y++) for (let x = x0 + 1; x < x0 + cw - 1; x++) {
      n++; if (Math.abs(lum(d, at(x + 1, y)) - lum(d, at(x - 1, y))) > 50 || Math.abs(lum(d, at(x, y + 1)) - lum(d, at(x, y - 1))) > 50) e++;
    }
    return e / n;
  };
  const corners = [corner(0, 0), corner(W - Math.round(W * 0.26), 0), corner(0, H - Math.round(H * 0.17)), corner(W - Math.round(W * 0.26), H - Math.round(H * 0.17))];
  // 5. Main colour of the product (pixels that are not background)
  const bg = [0, 0, 0]; { let k = 0; for (const [x, y] of [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]]) { const i = at(x, y); bg[0] += d[i]; bg[1] += d[i + 1]; bg[2] += d[i + 2]; k++; } bg[0] /= 4; bg[1] /= 4; bg[2] /= 4; }
  const hist = new Map(); let fg = 0;
  for (let y = Math.round(H * 0.15); y < H * 0.85; y += 2) for (let x = Math.round(W * 0.15); x < W * 0.85; x += 2) {
    const i = at(x, y);
    if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 45) continue;
    fg++;
    const name = colourName(d[i], d[i + 1], d[i + 2]);
    hist.set(name, (hist.get(name) || 0) + 1);
  }
  const colours = [...hist.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => [n, Math.round(c / Math.max(1, fg) * 100) / 100]);
  return {
    whiteBorder: Math.round(bWhite / bn * 100) / 100, borderStd: Math.round(bStd), topText: r2(topText), botText: r2(botText), midText: r2(midText), sideText: r2(sideText), topSoft: r2(topSoft),
    topPromo: r2(topPromo), botPromo: r2(botPromo), corners: corners.map(r2), colours: colours.slice(0, 4),
  };
}
function r2(v) { return Math.round(v * 100) / 100; }

// Basic colour words a customer understands
function colourName(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = mx ? (mx - mn) / mx : 0, h = hueOf(r, g, b);
  if (mx < 55) return "black";
  if (s < 0.14) return l > 200 ? "white" : "grey";
  if (s < 0.3 && l > 170) return h < 70 ? "beige" : "grey";
  if (h < 15 || h >= 340) return l < 110 && s > 0.4 ? "red" : (s < 0.45 && l > 150 ? "pink" : "red");
  if (h < 40) return mx < 150 ? "brown" : "orange";
  if (h < 68) return mx < 140 ? "brown" : "yellow";
  if (h < 165) return "green";
  if (h < 255) return "blue";
  if (h < 290) return "purple";
  return "pink";
}

// Clean enough for a cover. Tuned on 45 real Taobao photos (17.12): a lifestyle background is fine (Husan only asked for
// no text on the cover), so the deciding signals are text rows in the top/bottom quarter and red/orange promo strips.
// Clean photos had at most 2 text-like rows of 48 in those bands; labels like "大号【北欧灰】" gave 6+.
function verdict(m) {
  const plain = m.whiteBorder >= 0.8 || m.borderStd <= 10;
  // on a plain background, a label block beside the product (sideText, 17.12: 0.05 on a bag with "黑色 默认..." vs 0–0.01 on clean ones)
  // pale title on a plain cover (17.12: light-blue Chinese title over a white game pad, topSoft 0.32; clean plain covers 0–0.13)
  const text = m.topText > 0.07 || m.botText > 0.07 || (plain && (m.midText > 0.25 || (m.sideText || 0) >= 0.04 || (m.topSoft || 0) >= 0.25));
  const banner = m.topPromo > 0.15 || m.botPromo > 0.15;
  const logo = plain && m.corners.some((c) => c > 0.16);
  return { clean: !text && !banner && !logo, plain, text, banner, logo };
}

async function check(url) {
  try { const m = measure(await load(url)); return Object.assign({ url, ok: true }, m, verdict(m)); }
  catch (e) { return { url, ok: false, clean: false, error: e.message }; }
}

// Colour words in a variant name (Chinese, Uzbek, Russian, English) -> basic colour
const NAME_COLOURS = [
  ["black", /黑|qora|чёрн|черн|black/i], ["white", /白|oq\b|бел|white/i], ["grey", /灰|kulrang|сер|gr[ae]y/i],
  ["blue", /蓝|藏青|ko'?k|ko‘k|havorang|син|голуб|blue|navy/i], ["green", /绿|yashil|зел|green/i], ["red", /红|qizil|крас|red\b/i],
  ["pink", /粉|pushti|розов|pink/i], ["yellow", /黄|sariq|жёлт|желт|yellow/i], ["purple", /紫|binafsha|фиол|purple/i],
  ["brown", /棕|咖|褐|驼|jigarrang|коричн|brown/i], ["beige", /米|杏|卡其|bej|беж|khaki|beige/i], ["orange", /橙|橘|оранж|orange/i],
];
function colourOfName(s) { for (const [n, re] of NAME_COLOURS) if (re.test(s)) return n; return null; }
// Near colours that photos mix up easily
const NEAR = { black: ["grey", "blue", "brown"], white: ["grey", "beige"], grey: ["black", "white", "blue", "beige"], blue: ["grey", "black", "purple", "green"],
  beige: ["white", "brown", "yellow", "grey", "orange"], brown: ["black", "beige", "orange", "red"], pink: ["red", "purple", "white"], red: ["pink", "orange", "brown"],
  orange: ["red", "yellow", "brown"], yellow: ["beige", "orange", "green"], green: ["blue", "grey", "yellow"], purple: ["blue", "pink"] };
// Does the photo's main colour fit the colour in the option name? null = can't tell (keep)
function colourFits(name, m) {
  const want = colourOfName(name);
  if (!want || !m || !m.colours || !m.colours.length) return null;
  const top = m.colours.filter(([, share]) => share >= 0.12).map(([n]) => n);
  if (!top.length) return null;
  if (top.includes(want)) return true;
  if (top.slice(0, 2).some((n) => (NEAR[want] || []).includes(n))) return true;
  return false;
}

// Photo fingerprint (difference hash, 64 bits as 16 hex digits): the same photo from two sellers gives (almost) the same hash
async function dhash(url, timeoutMs) {
  if (!sharp) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
  try {
    const r = await fetch(thumb(url), { signal: controller.signal, headers: { "user-agent": "Mozilla/5.0" } });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    const px = await sharp(buf).flatten({ background: "#ffffff" }).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let h = "";
    for (let n = 0; n < 64; n += 4) {
      let v = 0;
      for (let b = 0; b < 4; b++) { const k = n + b, y = k >> 3, x = k & 7; v = (v << 1) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1 : 0); }
      h += v.toString(16);
    }
    return h;
  } catch (e) { return null; } finally { clearTimeout(timer); }
}
function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { d += x & 1; x >>= 1; } }
  return d;
}
module.exports = { check, measure, verdict, colourOfName, colourFits, thumb, dhash, hamming };
