// Shared admin check for server endpoints. Fails CLOSED: only emails in
// ADMIN_EMAILS (Vercel env) are admins; if it is not set, only the owner.
const SUPABASE_URL = "https://gjsaelqqubmlwnmfyuso.supabase.co";
const SB_PUBLISHABLE = "sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg";

async function isAdminReq(req) {
  const token = String((req.headers && req.headers["authorization"]) || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/user", { headers: { apikey: SB_PUBLISHABLE, Authorization: "Bearer " + token } });
    if (!r.ok) return false;
    const u = await r.json();
    const allow = (process.env.ADMIN_EMAILS || "khusanov16@gmail.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    return !!u.email && allow.includes(String(u.email).toLowerCase());
  } catch (e) { return false; }
}
module.exports = { isAdminReq };
