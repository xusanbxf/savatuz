// Reports every sign-in code a user types to Prelude (POST /v2/verification/check).
//
// Supabase Auth checks the code itself (the send-sms hook only delivers it), but
// Prelude asks every sender of custom codes to call /v2/verification/check each
// time the user enters a code, right or wrong, for its delivery routing and
// fraud statistics. The site calls this on every code entry, before it asks
// Supabase to verify the code.
//
// Deploy with JWT verification ON: the site's public anon key satisfies it,
// so random callers without the key are turned away by Supabase.
//
// The answer never says whether the code was right ({ok:true} only), so this
// endpoint can't be used to guess codes. Supabase stays the only judge of the
// code, and Prelude's own limits on checks per verification still apply.
//
// Secrets: PRELUDE_API_KEY (Prelude dashboard).

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const key = (Deno.env.get("PRELUDE_API_KEY") || "").trim();
  if (!key) return json(200, { ok: true });

  const body = await req.json().catch(() => ({}));
  const phone = String(body?.phone || "").replace(/\D/g, "");
  const code = String(body?.code || "").replace(/\D/g, "");
  if (!/^998\d{9}$/.test(phone) || !/^\d{4,8}$/.test(code)) return json(400, { error: "bad request" });

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch("https://api.prelude.dev/v2/verification/check", {
      method: "POST",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ target: { type: "phone_number", value: "+" + phone }, code }),
      signal: ctl.signal,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) console.log("prelude check failed", r.status, d?.code || "");
  } catch (e) {
    console.log("prelude check error", String(e));
  } finally {
    clearTimeout(timer);
  }
  return json(200, { ok: true });
});
