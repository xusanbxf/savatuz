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

function big(url) {
  let u = String(url || "");
  if (u.startsWith("//")) u = "https:" + u;
  if (!/alicdn\.com|taobaocdn\.com|tbcdn\.cn/i.test(u)) return u;
  u = u.replace(/_(\d+x\d+)(q\d+)?\.(jpg|jpeg|png|webp)(_\.webp)?$/i, "");
  return u + "_400x400.jpg";
}

// -> { han, words: ["保:91", ...] }  han = Chinese characters read with confidence >= MIN_CONF
// Passes: the whole photo, the photo inverted (white captions), and the four quarters enlarged (small corner tags).
const MIN_CONF = 60;
async function read(w, png) {
  const r = await w.recognize(png, {}, { blocks: true });
  const words = []; let han = 0;
  (r.data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => (l.words || []).forEach((wd) => {
    const h = (String(wd.text).match(/[\u4e00-\u9fff]/g) || []).length;
    if (h && wd.confidence >= MIN_CONF) { han += h; words.push(wd.text + ":" + Math.round(wd.confidence)); }
  }))));
  return { han, words };
}
async function fetchImg(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
  try {
    const r = await fetch(big(url), { signal: controller.signal, headers: { "user-agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("img " + r.status);
    return Buffer.from(await r.arrayBuffer());
  } finally { clearTimeout(timer); }
}
async function chineseText(url, opts) {
  if (!sharp) throw new Error("sharp yo'q");
  opts = opts || {};
  const buf = await fetchImg(url, opts.timeoutMs);
  const g = await sharp(buf).resize(400, 400, { fit: "inside" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const W = g.info.width, H = g.info.height;
  const mk = (img) => img.png().toBuffer();
  const base = () => sharp(g.data, { raw: { width: W, height: H, channels: 1 } });
  const passes = [["all", () => mk(base().resize(800, 800, { fit: "inside" }))], ["inv", () => mk(base().negate().resize(800, 800, { fit: "inside" }))]];
  if (opts.quarters !== false) {
    const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
    [[0, 0, "tl"], [hw, 0, "tr"], [0, hh, "bl"], [hw, hh, "br"]].forEach(([x, y, n]) => passes.push([n, () => mk(base().extract({ left: x, top: y, width: hw, height: hh }).resize(800, 800, { fit: "inside" }))]));
  }
  const w = await worker();
  const out = { han: 0, words: [], by: {} };
  for (const [name, make] of passes) {
    const r = await read(w, await make());
    out.by[name] = r.han;
    if (r.han) { out.han = Math.max(out.han, r.han); out.words.push(...r.words.map((x) => name + ":" + x)); }
    if (opts.stopAt && out.han >= opts.stopAt) break;
  }
  return out;
}

module.exports = { chineseText };
