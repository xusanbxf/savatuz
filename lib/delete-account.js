// Customer deletes their own account (Apple App Store rule; same button on the site and in the app).
// POST /api/detail { action: "delete_account", confirm: "DELETE" }   Authorization: Bearer <customer token>
//  - the token is checked with Supabase first, so a person can only ever delete themselves;
//  - admin accounts (ADMIN_EMAILS) are refused here, so the shop owner can't lock himself out by mistake;
//  - removed: chat messages, global-search log, the login (auth user);
//  - orders are kept for the shop's records but anonymised (phone, address, comment and owner removed);
//  - customer requests in the admin's hidden list lose the customer's phone/email.
// Vercel env: SUPABASE_SERVICE_KEY, ADMIN_EMAILS

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const SERVICE = String(process.env.SUPABASE_SERVICE_KEY || "").trim().replace(/^["']+|["']+$/g, "");
const svc = (extra) => Object.assign(/^sb_/.test(SERVICE)
  ? { apikey: SERVICE, "Content-Type": "application/json" }
  : { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" }, extra || {});

// Owner keys used by the site and the app: phone users are stored by their digits (998…), older users by email.
function ownerKeys(u) {
  const keys = [];
  if (u.email) keys.push(String(u.email).toLowerCase());
  const digits = String(u.phone || "").replace(/\D/g, "");
  if (digits) keys.push(digits);
  return Array.from(new Set(keys)).filter((k) => k.length >= 5);
}

async function check(r, what) {
  if (!r.ok) throw new Error(what + " " + r.status + " " + (await r.text().catch(() => "")).slice(0, 160));
}

async function handler(req, res, body) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (!SERVICE) { res.status(500).json({ error: "SUPABASE_SERVICE_KEY o'rnatilmagan" }); return; }
  if (!body || body.confirm !== "DELETE") { res.status(400).json({ error: "confirm" }); return; }

  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  let user = null;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (r.ok) user = await r.json();
  } catch (e) {}
  if (!token || !user || !user.id) { res.status(401).json({ error: "login" }); return; }

  const admins = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (user.email && admins.includes(String(user.email).toLowerCase())) { res.status(403).json({ error: "admin" }); return; }

  const keys = ownerKeys(user);
  const inList = "in.(" + keys.map((k) => '"' + k.replace(/"/g, "") + '"').join(",") + ")";
  try {
    if (keys.length) {
      // 1) orders: keep for records, remove everything that points to the person
      let r = await fetch(SUPABASE_URL + "/rest/v1/orders?user_email=" + encodeURIComponent(inList), {
        method: "PATCH", headers: svc({ Prefer: "return=minimal" }),
        body: JSON.stringify({ user_email: null, phone: "", address: "", comment: "" }),
      });
      if (r.status === 400) {
        // columns that can't be empty/null: fall back to a plain marker
        r = await fetch(SUPABASE_URL + "/rest/v1/orders?user_email=" + encodeURIComponent(inList), {
          method: "PATCH", headers: svc({ Prefer: "return=minimal" }),
          body: JSON.stringify({ user_email: "deleted", phone: "-", address: "-", comment: "-" }),
        });
      }
      await check(r, "orders");
      // 2) chat messages
      r = await fetch(SUPABASE_URL + "/rest/v1/chats?user_email=" + encodeURIComponent(inList), { method: "DELETE", headers: svc({ Prefer: "return=minimal" }) });
      await check(r, "chats");
      // 3) customer requests in the admin's hidden list ("🙋 <who>")
      for (const k of keys) {
        r = await fetch(SUPABASE_URL + "/rest/v1/import_queue?keyword=eq." + encodeURIComponent("🙋 " + k), {
          method: "PATCH", headers: svc({ Prefer: "return=minimal" }), body: JSON.stringify({ keyword: "🙋" }),
        });
        if (!r.ok) console.warn("delete_account import_queue", r.status); // not fatal
      }
    }
    // 4) global search log (by user id)
    let r = await fetch(SUPABASE_URL + "/rest/v1/global_search_log?user_id=eq." + encodeURIComponent(user.id), { method: "DELETE", headers: svc({ Prefer: "return=minimal" }) });
    if (!r.ok) console.warn("delete_account global_search_log", r.status); // not fatal
    // 5) the login itself
    r = await fetch(SUPABASE_URL + "/auth/v1/admin/users/" + encodeURIComponent(user.id), { method: "DELETE", headers: svc() });
    if (r.status === 401 || r.status === 403) {
      r = await fetch(SUPABASE_URL + "/auth/v1/admin/users/" + encodeURIComponent(user.id), { method: "DELETE", headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE } });
    }
    await check(r, "auth");
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: e.message || "xato" });
  }
}

module.exports = handler;
