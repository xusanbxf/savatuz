// Supabase "Send SMS" auth hook for Savat.uz.
//
// Supabase Auth calls this function whenever a customer asks for a phone
// sign-in code. We deliver the code the cheapest way that works:
//   1. Prelude (prelude.so): sends Supabase's own code ("custom code", which Prelude
//      support must enable for the account), Telegram preferred. On the current plan
//      Prelude may still fall back to SMS; Telegram-only needs a licence plan.
//      Prelude's terms for custom codes, both met here:
//      - a different code for every request and every resend: Supabase Auth makes a
//        fresh random code on every /auth/v1/otp call (the site's "send again" button
//        makes a new call), and this hook only delivers it, never reuses one;
//      - /v2/verification/check on every code the user types: the site calls the
//        prelude-confirm function on each entry, right or wrong.
//   2. Telegram Gateway directly (~$0.01 per delivered code; needs a topped-up balance).
//   3. SMS through Eskiz.uz, only for numbers that have no Telegram.
// Each channel turns on only when its secrets are set, so the function can go
// live with Telegram alone and get SMS later.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   SEND_SMS_HOOK_SECRET      the secret Supabase shows when you enable the hook ("v1,whsec_...")
//   PRELUDE_API_KEY           API key from the Prelude dashboard (optional)
//   TELEGRAM_GATEWAY_TOKEN    token from gateway.telegram.org (optional)
//   ESKIZ_EMAIL, ESKIZ_PASSWORD   Eskiz.uz cabinet login (optional)
//   ESKIZ_FROM                sender id, default "4546"
//   ESKIZ_TEMPLATE            approved SMS text with {code}, default below
//
// Only Uzbek numbers (+998) get codes, so nobody can run up the bill by
// requesting codes to expensive foreign numbers.
//
// Deploy with JWT verification OFF: Supabase signs hook calls with the hook
// secret instead of a user token.

import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (message: string, http_code = 500) => json(http_code, { error: { http_code, message } });

// ---- Prelude ----
// Docs: https://docs.prelude.so/verify/v2/documentation/custom-codes
async function viaPrelude(phone: string, code: string): Promise<boolean> {
  const key = (Deno.env.get("PRELUDE_API_KEY") || "").trim();
  if (!key) return false;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4500); // Supabase waits ~5 s for the hook
  try {
    const r = await fetch("https://api.prelude.dev/v2/verification", {
      method: "POST",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        target: { type: "phone_number", value: "+" + phone },
        options: { custom_code: code, preferred_channel: "telegram" },
      }),
      signal: ctl.signal,
    });
    const d = await r.json().catch(() => ({}));
    const ok = r.ok && (d?.status === "success" || d?.status === "retry");
    if (!ok) console.log("prelude: send failed", r.status, d?.code || d?.status || "", d?.message || d?.reason || "");
    return ok;
  } catch (e) {
    console.log("prelude: error", String(e));
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// ---- Telegram Gateway ----
async function viaTelegram(phone: string, code: string): Promise<boolean> {
  const token = Deno.env.get("TELEGRAM_GATEWAY_TOKEN");
  if (!token) return false;
  const call = async (method: string, body: Record<string, unknown>) => {
    const r = await fetch("https://gatewayapi.telegram.org/" + method, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return await r.json().catch(() => ({ ok: false, error: "BAD_JSON" }));
  };
  // Free when the number can't receive Telegram messages; when it can, the send below is free.
  const check = await call("checkSendAbility", { phone_number: "+" + phone });
  if (!check.ok || !check.result?.request_id) {
    console.log("telegram: cannot send", check.error || "");
    return false;
  }
  const sent = await call("sendVerificationMessage", {
    phone_number: "+" + phone,
    request_id: check.result.request_id,
    code,
    ttl: 300,
  });
  if (!sent.ok) console.log("telegram: send failed", sent.error || "");
  return !!sent.ok;
}

// ---- Eskiz.uz SMS ----
let eskizToken: string | null = null;
async function eskizLogin(): Promise<string | null> {
  const email = Deno.env.get("ESKIZ_EMAIL"), password = Deno.env.get("ESKIZ_PASSWORD");
  if (!email || !password) return null;
  const fd = new FormData();
  fd.append("email", email);
  fd.append("password", password);
  const r = await fetch("https://notify.eskiz.uz/api/auth/login", { method: "POST", body: fd });
  const d = await r.json().catch(() => ({}));
  eskizToken = d?.data?.token || null;
  return eskizToken;
}
async function viaEskiz(phone: string, code: string): Promise<boolean> {
  if (!Deno.env.get("ESKIZ_EMAIL")) return false;
  const template = Deno.env.get("ESKIZ_TEMPLATE") ||
    "Savat.uz: tasdiqlash kodingiz {code}. Kodni hech kimga bermang.";
  const send = async () => {
    const fd = new FormData();
    fd.append("mobile_phone", phone);
    fd.append("message", template.replace("{code}", code));
    fd.append("from", Deno.env.get("ESKIZ_FROM") || "4546");
    return await fetch("https://notify.eskiz.uz/api/message/sms/send", {
      method: "POST",
      headers: { "Authorization": "Bearer " + eskizToken },
      body: fd,
    });
  };
  if (!eskizToken && !(await eskizLogin())) return false;
  let r = await send();
  if (r.status === 401 && (await eskizLogin())) r = await send(); // token expired (lasts ~30 days)
  if (!r.ok) console.log("eskiz: send failed", r.status, await r.text().catch(() => ""));
  return r.ok;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return fail("method not allowed", 405);
  const raw = await req.text();
  const secret = (Deno.env.get("SEND_SMS_HOOK_SECRET") || "").replace("v1,whsec_", "");
  if (!secret) return fail("hook secret not set");

  let payload: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    payload = new Webhook(secret).verify(raw, Object.fromEntries(req.headers)) as typeof payload;
  } catch (_e) {
    return fail("bad signature", 401);
  }

  const phone = String(payload.user?.phone || "").replace(/\D/g, "");
  const code = String(payload.sms?.otp || "");
  if (!/^998\d{9}$/.test(phone)) return fail("Faqat O'zbekiston raqamlari (+998) qabul qilinadi", 400);
  if (!/^\d{4,8}$/.test(code)) return fail("bad code", 400);

  if (await viaPrelude(phone, code)) return json(200, {});
  if (await viaTelegram(phone, code)) return json(200, {});
  if (await viaEskiz(phone, code)) return json(200, {});
  return fail("Kod faqat Telegram orqali yuboriladi. Bu raqamda Telegram ochilganini tekshiring yoki birozdan keyin qayta urinib ko'ring.");
});
