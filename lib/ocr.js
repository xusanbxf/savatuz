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
      await w.setParameters({ tessedit_pageseg_mode: "11" });   // sparse text: captions anywhere on the photo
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
const MIN_CONF = 60;
async function chineseText(url, timeoutMs) {
  if (!sharp) throw new Error("sharp yo'q");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 8000);
  let buf;
  try {
    const r = await fetch(big(url), { signal: controller.signal, headers: { "user-agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error("img " + r.status);
    buf = Buffer.from(await r.arrayBuffer());
  } finally { clearTimeout(timer); }
  const png = await sharp(buf).resize(800, 800, { fit: "inside" }).greyscale().png().toBuffer();
  const w = await worker();
  const r = await w.recognize(png, {}, { blocks: true });
  const words = [];
  let han = 0;
  (r.data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => (l.words || []).forEach((wd) => {
    const h = (String(wd.text).match(/[\u4e00-\u9fff]/g) || []).length;
    if (h && wd.confidence >= MIN_CONF) { han += h; words.push(wd.text + ":" + Math.round(wd.confidence)); }
  }))));
  return { han, words };
}

module.exports = { chineseText };
