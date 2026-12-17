// Free text check for cover photos: Tesseract (open source, runs inside the function, no paid service).
// The pixel rules in img-check.js catch text bands on plain covers, but miss Chinese captions laid over
// lifestyle photos (17.12: humidifier, kettle, gloves, slippers covers all passed). Here we read the photo
// with Chinese OCR and count Chinese characters it reads with good confidence.
const path = require("path");
let sharp = null; try { sharp = require("sharp"); } catch (e) { sharp = null; }

let workerP = null;
function langDir() {
  try { return path.join(path.dirname(require.resolve("@tesseract.js-data/chi_sim/package.json")), "4.0.0_best_int"); }
  catch (e) { return null; }
}
async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = require("tesseract.js");
      const w = await createWorker("chi_sim", 1, { langPath: langDir(), gzip: true, cachePath: "/tmp/tess-cache" });
      await w.setParameters({ tessedit_pageseg_mode: "11", user_defined_dpi: "300" });   // sparse text: captions anywhere on the photo
      return w;
    })().catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

function big(url, size) {
  let u = String(url || "");
  if (u.startsWith("//")) u = "https:" + u;
  if (!/alicdn\.com|taobaocdn\.com|tbcdn\.cn/i.test(u)) return u;
  u = u.replace(/_(\d+x\d+)(q\d+)?\.(jpg|jpeg|png|webp)(_\.webp)?$/i, "");
  return u + "_" + (size || 800) + "x" + (size || 800) + ".jpg";
}

// Characters Tesseract invents from lines, edges and textures (a fold, a stick, a shadow). One of these alone
// says nothing; real captions read as words like 特价, 防晒, 升级款.
const TRIVIAL = new Set("一丨二三十人八入下上大小口日中工土王干了乙丁厂刀力又川儿几乃匕卜冂冖亠丿丶亅冫凵匚刁卄廾彡彳丷乂丫个丁区门口目田白山".split(""));
const MIN_CONF = 60;
async function read(w, png) {
  const r = await w.recognize(png, {}, { blocks: true });
  const words = [];
  (r.data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => (l.words || []).forEach((wd) => {
    const hz = String(wd.text).match(/[\u4e00-\u9fff]/g) || [];
    if (hz.length && wd.confidence >= MIN_CONF) words.push({ t: hz.join(""), c: Math.round(wd.confidence) });
  }))));
  return words;
}
// Score of one pass: real (non-trivial) Chinese characters. Strong = read at conf>=80, or part of a 2+ character word.
function score(words) {
  let real = 0, strong = 0;
  words.forEach((w) => {
    const n = w.t.split("").filter((ch) => !TRIVIAL.has(ch)).length;
    real += n;
    if (w.c >= 80 || n >= 2) strong += n;
  });
  return { real, strong };
}
// Text on the photo = 3+ real characters in one pass, or 2+ strong ones.
function isText(sc) { return sc.real >= 3 || sc.strong >= 2; }

async function fetchImg(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
  try {
    const r = await fetch(big(url), { signal: controller.signal, headers: { "user-agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("img " + r.status);
    return Buffer.from(await r.arrayBuffer());
  } finally { clearTimeout(timer); }
}

// -> { text: bool, real, strong, by: {pass: real}, words: ["all:特价:92", ...] }
// Passes on the 800px photo: grey, inverted, bright-only (white captions over photos), dark-only, colour-strong
// (white text on coloured tags), then the four quarters enlarged (small corner tags).
async function chineseText(url, opts) {
  if (!sharp) throw new Error("sharp yo'q");
  opts = opts || {};
  const buf = await fetchImg(url, opts.timeoutMs);
  const rgb = await sharp(buf).resize(800, 800, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = rgb.info.width, H = rgb.info.height, C = rgb.info.channels;
  const grey = Buffer.alloc(W * H), bright = Buffer.alloc(W * H), dark = Buffer.alloc(W * H), sat = Buffer.alloc(W * H);
  for (let i = 0, j = 0; i < W * H; i++, j += C) {
    const r = rgb.data[j], g = rgb.data[j + 1], b = rgb.data[j + 2];
    const y = (r * 299 + g * 587 + b * 114) / 1000;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    grey[i] = y;
    bright[i] = (mn >= 200) ? 0 : 255;          // white letters -> black on white
    dark[i] = (mx <= 70) ? 0 : 255;             // black letters only
    sat[i] = 255 - (mx - mn);                    // coloured areas dark, white/grey letters light
  }
  const raw = (b) => sharp(b, { raw: { width: W, height: H, channels: 1 } });
  const mk = (img) => img.png().toBuffer();
  const passes = [
    ["all", () => mk(raw(grey))],
    ["inv", () => mk(raw(grey).negate())],
    ["wht", () => mk(raw(bright))],
    ["blk", () => mk(raw(dark))],
    ["sat", () => mk(raw(sat).normalise())],
  ];
  if (opts.quarters !== false) {
    const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
    [[0, 0, "tl"], [hw, 0, "tr"], [0, hh, "bl"], [hw, hh, "br"]].forEach(([x, y, n]) =>
      passes.push([n, () => mk(raw(grey).extract({ left: x, top: y, width: hw, height: hh }).resize(1000, 1000, { fit: "inside" }))]));
  }
  const w = await worker();
  const out = { text: false, real: 0, strong: 0, by: {}, words: [] };
  for (const [name, make] of passes) {
    const words = await read(w, await make());
    const sc = score(words);
    out.by[name] = sc.real;
    out.real = Math.max(out.real, sc.real); out.strong = Math.max(out.strong, sc.strong);
    words.forEach((x) => out.words.push(name + ":" + x.t + ":" + x.c));
    if (isText(sc)) { out.text = true; out.hit = name; if (opts.stopAtText) break; }
  }
  out.han = out.real;
  return out;
}

module.exports = { chineseText };
