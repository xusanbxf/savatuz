// Shared helper: ask the AI to look at ONE picture and describe the product in search words.
// Used by /api/image-search (customer photo) and /api/tag-products (product photos), so both
// sides are described the same way and can be compared.
// Lives in /lib (not /api) so Vercel does not turn it into a public endpoint.

function clean(v) { return String(v || "").trim().replace(/^["']+|["']+$/g, "").trim(); }

const SYSTEM =
  'You describe the main product shown in the photo(s) — several photos are the same product from different angles. You describe it for an online store in Uzbekistan, so photos of similar products get similar words. ' +
  'Reply with ONLY JSON, no markdown: {"uz":[...],"ru":[...],"zh":"...","cat":"tech|shoes|fashion|home"}. ' +
  '"uz": 5-8 lowercase words in Uzbek LATIN script, most important first: 1) exact product type (krossovka, kurtka, futbolka, sumka, quloqchin...), ' +
  '2) main colour, 3) who it is for (erkaklar, ayollar, bolalar) if visible, 4) material/style/details (charm, paxta, sport, kapyushonli, uzun yengli...). ' +
  '"ru": the same words in Russian. ' +
  '"zh": ONE precise Taobao search query in Simplified Chinese, 4-12 characters, the way Chinese shoppers type it: gender/age + colour + material + sleeve/cut + exact type, ' +
  'e.g. "男士白色纯棉短袖T恤", "女童粉色羽绒服", "黑色真皮男士运动鞋". Be specific about short vs long sleeves, adult vs child. ' +
  'Ignore text, logos, prices and the background. ' +
  'If there is no product in the image, reply {"uz":[],"ru":[],"zh":"","cat":""}.';

// Product photos rarely change: keep them in memory while the server stays warm,
// so a second photo search does not download them again.
const imgCache = new Map();
async function toDataUrlCached(image) {
  if (imgCache.has(image)) return imgCache.get(image);
  const d = await toDataUrl(image);
  if (imgCache.size > 150) imgCache.delete(imgCache.keys().next().value);
  imgCache.set(image, d);
  return d;
}

async function toDataUrl(image) {
  if (/^data:image\//.test(image)) return image;
  // Product photos saved through the site's own proxy are relative ("/api/sb/storage/...")
  if (/^\/api\/sb\//.test(image)) image = "https://gjsaelqqubmlwnmfyuso.supabase.co/" + image.slice(8);
  else if (/^\/\//.test(image)) image = "https:" + image;
  else if (/^\//.test(image)) image = "https://www.savatmarket.uz" + image;
  if (!/^https?:\/\//.test(image)) throw new Error("image " + String(image).slice(0, 40));
  // Fetch it ourselves (smaller, and the AI provider may be blocked by the image host)
  let u = image;
  if (/alicdn\.com/.test(u) && !/_\d+x\d+\.jpg$/.test(u)) u += "_400x400.jpg";   // Taobao CDN resizes on the fly
  const r = await fetch(u);
  if (!r.ok) throw new Error("rasm " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 1500000) throw new Error("rasm juda katta");
  const type = (r.headers.get("content-type") || "image/jpeg").split(";")[0];
  return "data:" + (/^image\//.test(type) ? type : "image/jpeg") + ";base64," + buf.toString("base64");
}

// Calls the configured vision model. blocks: [{img: "data:..."} | {text: "..."}] in order.
async function callModel(system, blocks, timeoutMs, maxTokens, lowDetail) {
  const altBase = clean(process.env.AI_BASE_URL).replace(/\/+$/, "");
  const altKey = clean(process.env.AI_API_KEY);
  const altModel = clean(process.env.AI_VISION_MODEL) || clean(process.env.AI_MODEL);
  const antKey = clean(process.env.ANTHROPIC_API_KEY);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 25000);
  async function bad(r, who) {
    let msg = "";
    try { const j = await r.json(); msg = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) {}
    return new Error(who + " " + r.status + (msg ? ": " + String(msg).slice(0, 120) : ""));
  }
  try {
    let text = "", altErr = null;
    if (altBase && altKey && altModel) {
      const r = await fetch(altBase + "/chat/completions", {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + altKey },
        body: JSON.stringify({
          model: altModel, max_tokens: maxTokens || 200,
          messages: [
            { role: "system", content: system },
            { role: "user", content: blocks.map((b) => (b.img ? { type: "image_url", image_url: lowDetail ? { url: b.img, detail: "low" } : { url: b.img } } : { type: "text", text: b.text })) },
          ],
        }),
      });
      if (r.ok) {
        const d = await r.json();
        text = String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
      } else altErr = await bad(r, "AnyModel");
    }
    if (!text && antKey) {
      const content = blocks.map((b) => {
        if (!b.img) return { type: "text", text: b.text };
        const m = b.img.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
        return m ? { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } } : null;
      }).filter(Boolean);
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", "x-api-key": antKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: maxTokens || 200, system, messages: [{ role: "user", content }] }),
      });
      if (!r.ok) throw altErr || (await bad(r, "Claude"));
      const d = await r.json();
      text = (d.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    }
    if (!text) throw altErr || new Error("AI sozlanmagan (AI_BASE_URL / AI_API_KEY / AI_MODEL)");
    return JSON.parse((text.replace(/```json|```/g, "").match(/\{[\s\S]*\}/) || ["{}"])[0]);
  } catch (e) {
    if (e.name === "AbortError") throw new Error("AI javob bermadi (vaqt tugadi)");
    throw e;
  } finally { clearTimeout(timer); }
}

// images: one or more data URLs / https URLs of the SAME product (max 4 used)
async function describe(images, timeoutMs) {
  const list0 = (Array.isArray(images) ? images : [images]).filter(Boolean).slice(0, 4);
  const urls = (await Promise.all(list0.map((u) => toDataUrl(u).catch(() => null)))).filter(Boolean);
  if (!urls.length) throw new Error("rasm ochilmadi");
  const j = await callModel(SYSTEM, urls.map((u) => ({ img: u })).concat([{ text: "Describe this product." }]), timeoutMs, 200);
  const list = (a) => (Array.isArray(a) ? a : []).map((x) => String(x).toLowerCase().trim().slice(0, 30)).filter(Boolean).slice(0, 10);
  const zh = String(j.zh || "").replace(/[^\u4e00-\u9fffA-Za-z0-9 ]/g, "").trim().slice(0, 30);
  return { uz: list(j.uz), ru: list(j.ru), zh, cat: ["tech", "shoes", "fashion", "home"].includes(j.cat) ? j.cat : "" };
}

const PICK_SYSTEM =
  "You compare a customer's photo with the photos of a few store products. Each product has several numbered photos " +
  "(often different colours or prints of the same item). For EACH product, choose the photo number that looks most like the " +
  "customer's photo: same colour, same print or pattern, same style. Reply with ONLY JSON, no markdown, mapping product id to " +
  'photo number, e.g. {"12":3,"40":1}.';

// customer: data URL; groups: [{ id, imgs: [url, ...] }] -> { [id]: index (0-based in imgs) }
async function pickPhotos(customer, groups, timeoutMs) {
  const cust = await toDataUrl(customer);
  const loaded = await Promise.all(groups.map(async (g) => ({
    id: g.id,
    imgs: await Promise.all(g.imgs.map((u, i) => toDataUrlCached(u).then((d) => ({ i, d })).catch(() => null))),
  })));
  const blocks = [{ text: "Customer's photo:" }, { img: cust }];
  const known = {};
  loaded.forEach((g) => {
    const ok = g.imgs.filter(Boolean);
    if (ok.length < 2) return;
    known[g.id] = ok.map((x) => x.i);
    blocks.push({ text: "Product " + g.id + ":" });
    ok.forEach((x, k) => { blocks.push({ text: "photo " + (k + 1) }); blocks.push({ img: x.d }); });
  });
  if (!Object.keys(known).length) return {};
  blocks.push({ text: "For each product, which photo number is most like the customer's photo?" });
  // Low detail is enough to tell colours and prints apart, and is much faster
  const j = await callModel(PICK_SYSTEM, blocks, timeoutMs, 80, true);
  const out = {};
  Object.keys(known).forEach((id) => {
    const n = parseInt(j[id]);
    if (n >= 1 && n <= known[id].length) out[id] = known[id][n - 1];
  });
  return out;
}

const VET_TEXT =
  "You look at ONE product photo from a Chinese online store. Answer with ONLY JSON: {\"overlay\":true} or {\"overlay\":false}. " +
  "overlay = true if ANYTHING was added on top of the photo: Chinese or other characters, a seal/stamp (often a small red box with " +
  "characters in a corner), a store or brand logo placed in a corner (e.g. a red logo), banners, badges, price tags, watermarks, size charts, " +
  "arrows, captions or several photos combined into a collage. Inspect all four corners and the edges carefully: even a tiny stamp or logo means true. " +
  "Writing or logos printed on the product itself (on the shoe, box or label) do not count. A clean photo of only the product is false.";
const VET_COLOR =
  "You check colour options of one product in an online store. You get photos of the product (P1, P2, ...) and its colour options " +
  "(C1, C2, ...), each with its colour name (Uzbek or Russian) and its photo. Reply with ONLY JSON: {\"bad\":[...]} listing the numbers of " +
  "colour options whose photo shows a different kind of product than the P photos, or whose visible main colour clearly does not match its " +
  "colour name (e.g. named white but the item is blue). Multi-colour or patterned items match if the named colour is clearly present. Empty list if all fit.";

async function mapLimitV(arr, n, fn) {
  const out = new Array(arr.length); let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, arr.length) }, async () => { while (k < arr.length) { const i = k++; out[i] = await fn(arr[i], i); } }));
  return out;
}

// item: { images: [url] (max 8), colors: [{ value, image }] (max 12) }
// -> { text: [i of images], bad: [i of colors] } (0-based). A photo that would not load counts as text/bad.
async function vet(item, timeoutMs) {
  const imgs = (item.images || []).slice(0, 8), cols = (item.colors || []).slice(0, 12);
  const g = await Promise.all(imgs.map((u) => toDataUrlCached(u).catch(() => null)));
  if (!g.some(Boolean)) throw new Error("rasm ochilmadi");
  // 1) Each photo on its own: a model looking at one photo notices a small corner stamp far better than in a batch
  const over = await mapLimitV(g, 4, async (d) => {
    if (!d) return true;
    const j = await callModel(VET_TEXT, [{ img: d }, { text: "Is there an overlay?" }], timeoutMs, 20, false);
    return j.overlay !== false;   // unclear answer = treat as not clean
  });
  // 2) Colour options against the product photos and their names
  let bad = [];
  if (cols.length) {
    const blocks = [], unread = [];
    g.slice(0, 4).forEach((d, i) => { if (d) { blocks.push({ text: "P" + (i + 1) }); blocks.push({ img: d }); } });
    for (let i = 0; i < cols.length; i++) {
      const d = cols[i].image ? await toDataUrlCached(cols[i].image).catch(() => null) : null;
      if (!d) { unread.push(i); continue; }
      blocks.push({ text: "C" + (i + 1) + " colour name: " + String(cols[i].value).slice(0, 60) }); blocks.push({ img: d });
    }
    blocks.push({ text: "Which colour options are wrong?" });
    const j = await callModel(VET_COLOR, blocks, timeoutMs, 80, true);
    bad = (Array.isArray(j.bad) ? j.bad : []).map((x) => parseInt(x) - 1).filter((x) => x >= 0 && x < cols.length).concat(unread);
  }
  return { text: over.map((o, i) => (o ? i : -1)).filter((i) => i >= 0), bad: [...new Set(bad)] };
}

module.exports = { describe, pickPhotos, vet };
