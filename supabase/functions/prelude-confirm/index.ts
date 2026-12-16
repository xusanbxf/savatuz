// Tells Prelude that a sign-in code it delivered was entered correctly.
//
// Supabase Auth checks the code itself (the send-sms hook only delivers it), but
// Prelude asks every sender of custom codes to call POST /v2/verification/check
// when the user enters the code, for its delivery routing and statistics.
// The site calls this right after a successful phone sign-in.
//
// Deploy with JWT verification ON: only a signed-in user can call it, and the
// phone number comes from that user's own account, never from the request.
//
// Secrets: PRELUDE_API_KEY (Prelude dashboard). SUPABASE_URL and
// SUPABASE_ANON_KEY are provided by Supabase.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const key = (Deno.env.get("PRELUDE_API_KEY") || "").trim();
  if (!key) return json(200, { skipped: true });

  const auth = req.headers.get("Authorization") || "";
  const u = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
    headers: { "Authorization": auth, "apikey": Deno.env.get("SUPABASE_ANON_KEY") || "" },
  });
  if (!u.ok) return json(401, { error: "not signed in" });
  const user = await u.json().catch(() => ({}));
  const phone = String(user?.phone || "").replace(/\D/g, "");
  if (!/^998\d{9}$/.test(phone)) return json(200, { skipped: true });

  const body = await req.json().catch(() => ({}));
  const code = String(body?.code || "").replace(/\D/g, "");
  if (!/^\d{4,8}$/.test(code)) return json(400, { error: "bad code" });

  const r = await fetch("https://api.prelude.dev/v2/verification/check", {
    method: "POST",
    headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ target: { type: "phone_number", value: "+" + phone }, code }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) console.log("prelude check failed", r.status, d?.code || "");
  return json(200, { status: d?.status || null });
});
