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

async function toDataUrl(image) {
  if (/^data:image\//.test(image)) return image;
  if (!/^https?:\/\//.test(image)) throw new Error("image");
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

// images: one or more data URLs / https URLs of the SAME product (max 4 used)
async function describe(images, timeoutMs) {
  const altBase = clean(process.env.AI_BASE_URL).replace(/\/+$/, "");
  const altKey = clean(process.env.AI_API_KEY);
  const altModel = clean(process.env.AI_VISION_MODEL) || clean(process.env.AI_MODEL);
  const antKey = clean(process.env.ANTHROPIC_API_KEY);

  const list0 = (Array.isArray(images) ? images : [images]).filter(Boolean).slice(0, 4);
  const urls = (await Promise.all(list0.map((u) => toDataUrl(u).catch(() => null)))).filter(Boolean);
  if (!urls.length) throw new Error("rasm ochilmadi");
  const parts = urls.map((u) => u.match(/^data:(image\/[a-z+]+);base64,(.+)$/)).filter(Boolean);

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
          model: altModel, max_tokens: 200,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: urls.map((u) => ({ type: "image_url", image_url: { url: u } })).concat([{ type: "text", text: "Describe this product." }]) },
          ],
        }),
      });
      if (r.ok) {
        const d = await r.json();
        text = String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
      } else altErr = await bad(r, "AnyModel");
    }
    if (!text && antKey) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json", "x-api-key": antKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 200, system: SYSTEM,
          messages: [{ role: "user", content: parts.map((m) => ({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } })).concat([{ type: "text", text: "Describe this product." }]) }],
        }),
      });
      if (!r.ok) throw altErr || (await bad(r, "Claude"));
      const d = await r.json();
      text = (d.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    }
    if (!text) throw altErr || new Error("AI sozlanmagan (AI_BASE_URL / AI_API_KEY / AI_MODEL)");
    const j = JSON.parse((text.replace(/```json|```/g, "").match(/\{[\s\S]*\}/) || ["{}"])[0]);
    const list = (a) => (Array.isArray(a) ? a : []).map((x) => String(x).toLowerCase().trim().slice(0, 30)).filter(Boolean).slice(0, 10);
    const zh = String(j.zh || "").replace(/[^\u4e00-\u9fffA-Za-z0-9 ]/g, "").trim().slice(0, 30);
    return { uz: list(j.uz), ru: list(j.ru), zh, cat: ["tech", "shoes", "fashion", "home"].includes(j.cat) ? j.cat : "" };
  } catch (e) {
    if (e.name === "AbortError") throw new Error("AI javob bermadi (vaqt tugadi)");
    throw e;
  } finally { clearTimeout(timer); }
}

module.exports = { describe };
