// Today's CNY -> UZS rate from the Central Bank of Uzbekistan (cbu.uz). Public, no key.
// GET /api/rate -> { rate: 1784.12, date: "12.12.2026", source: "cbu.uz" }
// Cached by Vercel's CDN for 6 hours, so cbu.uz is asked a few times a day at most.

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const r = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/CNY/", { signal: controller.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error("cbu.uz " + r.status);
    const d = await r.json();
    const row = Array.isArray(d) ? d.find((x) => x && x.Ccy === "CNY") || d[0] : d;
    const rate = parseFloat(String((row && row.Rate) || "").replace(",", "."));
    if (!(rate > 100 && rate < 10000)) throw new Error("kurs topilmadi");
    res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
    res.status(200).json({ rate, date: (row && row.Date) || null, source: "cbu.uz" });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: e.name === "AbortError" ? "cbu.uz javob bermadi" : e.message });
  }
}

module.exports = handler;
