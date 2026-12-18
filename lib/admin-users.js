// Admin → "Foydalanuvchilar": list of registered customers. Needs the Supabase secret key,
// so it runs on the server (the key used to sit inside admin.html where anyone could read it).
// GET /api/detail?users=1   Authorization: Bearer <admin token>
// Vercel env: SUPABASE_SERVICE_KEY (sb_secret_... or legacy service_role), ADMIN_EMAILS

const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";
const SERVICE = String(process.env.SUPABASE_SERVICE_KEY || "").trim().replace(/^["']+|["']+$/g, "");

async function isAdmin(token) {
  if (!token) return false;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (!r.ok) return false;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (allow.length === 0) return !!u.id;
    return allow.includes((u.email || "").toLowerCase());
  } catch (e) { return false; }
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!SERVICE) { res.status(500).json({ error: "SUPABASE_SERVICE_KEY o'rnatilmagan" }); return; }
  const token = (req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!(await isAdmin(token))) { res.status(401).json({ error: "Ruxsat yo'q" }); return; }

  const url = SUPABASE_URL + "/auth/v1/admin/users?per_page=1000";
  // New secret keys go in "apikey"; legacy JWT keys also as Bearer. Try the lighter form first.
  let r = await fetch(url, { headers: { apikey: SERVICE } });
  if (r.status === 401 || r.status === 403) r = await fetch(url, { headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE } });
  if (!r.ok) { res.status(502).json({ error: "Auth " + r.status }); return; }
  const d = await r.json();
  // Only what the admin page shows — no tokens or internal fields
  const users = (d.users || []).map((u) => ({
    id: u.id, email: u.email, phone: u.phone, created_at: u.created_at,
    email_confirmed_at: u.email_confirmed_at, last_sign_in_at: u.last_sign_in_at,
    user_metadata: { name: u.user_metadata && u.user_metadata.name, phone: u.user_metadata && u.user_metadata.phone },
  }));
  res.status(200).json({ users });
}

module.exports = handler;
