// Supabase "Send SMS" auth hook for Savat.uz.
//
// Supabase Auth calls this function whenever a customer asks for a phone
// sign-in code. We deliver the code the cheapest way that works:
//   1. Telegram Gateway through i-digital (i-dgtl.ru, paid in rubles, no $100 minimum).
//   2. Telegram Gateway directly (~$0.01 per delivered code; needs a topped-up balance).
//   3. SMS through Eskiz.uz, only for numbers that have no Telegram.
// Each channel turns on only when its secrets are set, so the function can go
// live with Telegram alone and get SMS later.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   SEND_SMS_HOOK_SECRET      the secret Supabase shows when you enable the hook ("v1,whsec_...")
//   I_DIGITAL_API_KEY         API key from the i-digital cabinet, as issued (optional)
//   I_DIGITAL_SENDER          sender name shown in Telegram, default "Savat.uz" (optional)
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

// ---- Telegram Gateway through i-digital ----
// Docs: https://api.docs.direct.i-dgtl.ru/messages/otpravka-telegram-gateway/
// The key i-digital issues is already base64("key_id:password") and goes after
// "Basic" as is; a raw "key_id:password" pair is encoded here instead.
async function viaIDigital(phone: string, code: string): Promise<boolean> {
  const key = (Deno.env.get("I_DIGITAL_API_KEY") || "").trim();
  if (!key) return false;
  const auth = key.includes(":") ? btoa(key) : key;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4500); // Supabase waits ~5 s for the hook
  try {
    const r = await fetch("https://direct.i-dgtl.ru/api/v1/message", {
      method: "POST",
      headers: { "Authorization": "Basic " + auth, "Content-Type": "application/json" },
      body: JSON.stringify([{
        channelType: "TELEGRAM_GATEWAY",
        senderName: Deno.env.get("I_DIGITAL_SENDER") || "Savat.uz",
        destination: phone,
        content: code,
        ttl: 300,
      }]),
      signal: ctl.signal,
    });
    const d = await r.json().catch(() => ({}));
    const ok = r.ok && d?.errors === false && d?.items?.[0]?.code === 201;
    if (!ok) console.log("i-digital: send failed", r.status, JSON.stringify(d).slice(0, 300));
    return ok;
  } catch (e) {
    console.log("i-digital: error", String(e));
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

  if (await viaIDigital(phone, code)) return json(200, {});
  if (await viaTelegram(phone, code)) return json(200, {});
  if (await viaEskiz(phone, code)) return json(200, {});
  return fail("Kodni yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
});
