// Automatic import (see lib/auto-import.js). Runs by itself: Supabase pg_cron calls ?tick=1 every 10 minutes,
// and Apify calls the same URL when one of our runs ends. Nothing else is needed; the admin page only shows the state.
//   GET  /api/auto?tick=1                 -> one small step (safe to call by anyone: a lock and daily/Apify budgets limit it)
//   GET  /api/auto?status=1               -> what the robot did today (public summary, no secrets)
//   GET  /api/auto?probe=<url>,<url>      -> photo check numbers for Taobao photos (to tune the rules)
//   GET  /api/auto?test=<queue ids>       -> admin: dry run on queue rows that have details (nothing is written)
//   POST /api/auto {action:"pause"|"resume"|"tick"}  -> admin
const auto = require("../lib/auto-import");
const IMG = require("../lib/img-check");

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
async function isAdmin(req) {
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (!r.ok) return false;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    return allow.length ? allow.includes((u.email || "").toLowerCase()) : !!u.id;
  } catch (e) { return false; }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  const q = req.query || {};
  try {
    // Review/debug pages read hidden data and cost server time: admin only.
    if (["probe","hiddenrev","gallery","coverfix","covers","dups","peek","costs","status","test"].some((k) => q[k] !== undefined) && !(await isAdmin(req))) {
      res.status(401).json({ error: "Ruxsat yo'q" }); return;
    }
    if (q.probe) {
      const urls = String(q.probe).split(",").map((u) => u.trim()).filter((u) => /^(https?:)?\/\/[a-z0-9.-]*(alicdn\.com|taobaocdn\.com)\//i.test(u)).slice(0, 8);
      const out = await Promise.all(urls.map((u) => IMG.check(u)));
      res.status(200).json({ results: out });
      return;
    }
    if (q.candrev !== undefined) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.status(200).send(await auto.candrev(parseInt(q.candrev) || 0, Math.min(8, parseInt(q.n) || 6))); return; }
    if (q.hiddenrev) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.status(200).send(await auto.hiddenReview(parseInt(q.offset) || 0, Math.min(12, parseInt(q.n) || 6))); return; }
    if (q.gallery) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.status(200).send(await auto.gallery(parseInt(q.offset) || 0, Math.min(14, parseInt(q.n) || 10), !!q.d)); return; }
    if (q.coverfix) { res.status(200).json(await auto.coverfix(parseInt(q.offset) || 0, Math.min(10, parseInt(q.n) || 6))); return; }
    if (q.covers) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.status(200).send(await auto.covers(parseInt(q.offset) || 0, Math.min(10, parseInt(q.n) || 8), String(q.ids || "").split(",").map((x) => parseInt(x)).filter((x) => x > 0).slice(0, 4))); return; }
    if (q.dups) { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.status(200).send(await auto.dups(q.dups === 'name')); return; }
    if (q.peek) { res.status(200).json(await auto.peek()); return; }
    if (q.costs) { res.status(200).json(await auto.costs()); return; }
    if (q.status) { res.status(200).json(await auto.status(q.status === "p")); return; }
    if (q.test) {
      // dry run: writes nothing; shares the tick lock, so it cannot be called often
      const ids = String(q.test).split(",").map((x) => parseInt(x)).filter((x) => x > 0).slice(0, 12);
      res.status(200).json(await auto.test(ids));
      return;
    }
    let body = req.body; if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    const a = body && body.action;
    if (req.method === "POST" && a) {
      if (!(await isAdmin(req))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }
      if (a === "pause" || a === "resume") { res.status(200).json(await auto.setPaused(a === "pause")); return; }
      if (a === "tick") { res.status(200).json(await auto.tick({ force: true })); return; }
      res.status(400).json({ error: "action?" }); return;
    }
    // tick: from the timer (GET) or from Apify's webhook (POST with the run in the body)
    res.status(200).json(await auto.tick({}));
  } catch (e) {
    res.status(500).json({ error: e.message || "xato" });
  }
};
