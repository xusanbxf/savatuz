/* Supabase bilan ishlash — sayt qanday so'rov yuborsa, ilova ham xuddi shunday yuboradi.
   Buyurtma va chat faqat mijozning o'z tokeni bilan o'qiladi/yoziladi (baza har kimga faqat o'zinikini beradi). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SB_URL, SB_PUBLISHABLE, SB_ANON_JWT, PRELUDE_CONFIRM } from './config';
import { applySettings, Product } from './pricing';

export type User = {
  name: string;
  email: string; // telefon foydalanuvchida bu raqam (998...) — buyurtma va chatlarda kalit
  phone: string;
  token: string;
  refresh?: string;
  exp?: number;
};

const USER_KEY = 'savat_user';
let memUser: User | null = null;
let refreshing: Promise<string | null> | null = null;
const listeners = new Set<(u: User | null) => void>();

export function onUserChange(fn: (u: User | null) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export async function loadUser(): Promise<User | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    memUser = raw ? JSON.parse(raw) : null;
  } catch {
    memUser = null;
  }
  return memUser;
}

export async function saveUser(u: User | null) {
  memUser = u;
  if (u) await AsyncStorage.setItem(USER_KEY, JSON.stringify(u));
  else await AsyncStorage.removeItem(USER_KEY);
  listeners.forEach((fn) => fn(u));
}

function jwtExp(token: string): number | undefined {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(part) : '';
    return JSON.parse(json).exp;
  } catch {
    return undefined;
  }
}

let sessionExpired = false;
/** Sessiya server tomonidan tugatilganmi (bir marta o'qiladi) — "Sessiya tugadi" xabarini ko'rsatish uchun. */
export function consumeSessionExpired() { const v = sessionExpired; sessionExpired = false; return v; }

/** Mijozning amaldagi tokeni. Token 1 soatda eskiradi — refresh_token bilan yangilaymiz. */
export async function getToken(): Promise<string | null> {
  const u = memUser;
  if (!u || !u.token) return null;
  const exp = u.exp || jwtExp(u.token);
  if (exp && Date.now() / 1000 < exp - 60) return u.token;
  if (!u.refresh) { sessionExpired = true; await saveUser(null); return null; }
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const r = await fetch(SB_URL + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { apikey: SB_PUBLISHABLE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: u.refresh }),
      });
      if (!r.ok) {
        // refresh token yaroqsiz (masalan, boshqa qurilmada chiqib ketilgan) — qayta kirish kerak
        if ([400, 401, 403, 404].includes(r.status)) { sessionExpired = true; await saveUser(null); }
        return null;
      }
      const d = await r.json();
      const nu: User = {
        ...u,
        token: d.access_token,
        refresh: d.refresh_token || u.refresh,
        exp: Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
      };
      await saveUser(nu);
      return nu.token;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

const anonHeaders = { apikey: SB_PUBLISHABLE, Authorization: 'Bearer ' + SB_PUBLISHABLE };

async function getJson(path: string, headers: Record<string, string> = anonHeaders) {
  const r = await fetch(SB_URL + path, { headers });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

export async function fetchSettings() {
  try {
    const rows = await getJson('/rest/v1/settings?id=eq.1&select=*');
    if (Array.isArray(rows) && rows[0]) applySettings(rows[0]);
  } catch {
    /* zaxira qiymatlar bilan davom etamiz */
  }
}

function mapProduct(r: any): Product {
  const v = r.product_variants;
  const varCount = Array.isArray(v) && v[0] ? Number(v[0].count) || 0 : 0;
  return {
    id: r.id,
    cat: r.cat,
    tile: r.tile,
    accent: r.accent,
    name: { uz: r.name_uz || r.name_ru || '', ru: r.name_ru || r.name_uz || '' },
    sub: { uz: r.sub_uz || r.sub_ru || '', ru: r.sub_ru || r.sub_uz || '' },
    china: Number(r.china) || 0,
    market: Number(r.market) || 0,
    weight: Number(r.weight) || 0,
    // 4.5 — import paytida qo'yiladigan sun'iy qiymat; haqiqiy reyting bo'lmasa ko'rsatmaymiz
    rating: r.rating && Number(r.rating) !== 4.5 ? Number(r.rating) : null,
    sold: r.sold || 0,
    china_sold: r.china_sold || 0,
    source: r.source || '',
    img_tags: r.img_tags || '',
    days: r.days,
    hit: r.hit,
    image_url: r.image_url || null,
    image_urls: r.image_urls || (r.image_url ? [r.image_url] : []),
    avail: r.avail && typeof r.avail === 'object' ? r.avail : null,
    _hasVariants: varCount > 0,
  };
}

/** Mahsulotlar (yashirilganlarsiz), sayt kabi aralashtirilgan tartibda. */
export async function fetchProducts(): Promise<Product[]> {
  const [, rows] = await Promise.all([
    fetchSettings(),
    getJson('/rest/v1/products?select=*,product_variants(count)&order=id&or=(hidden.is.null,hidden.is.false)'),
  ]);
  if (!Array.isArray(rows)) return [];
  const mapped = rows.map(mapProduct);
  for (let i = mapped.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mapped[i], mapped[j]] = [mapped[j], mapped[i]];
  }
  return mapped;
}

export type Variant = { id: number; product_id: number; type: string; value: string; image_url?: string | null; [k: string]: any };

export async function fetchVariants(productId: number): Promise<Variant[]> {
  const rows = await getJson('/rest/v1/product_variants?product_id=eq.' + productId + '&order=id', { apikey: SB_ANON_JWT });
  return Array.isArray(rows) ? rows : [];
}

/* ---------- Kirish: telefon + kod (Prelude orqali Telegram yoki SMS) ---------- */

async function authPost(path: string, body: any) {
  const r = await fetch(SB_URL + path, {
    method: 'POST',
    headers: { apikey: SB_ANON_JWT, Authorization: 'Bearer ' + SB_ANON_JWT, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let d: any = null;
  try { d = await r.json(); } catch { d = null; }
  return { ok: r.ok, d };
}

export function sendOtp(phoneDigits: string, name?: string) {
  return authPost('/auth/v1/otp', {
    phone: '+' + phoneDigits,
    create_user: true,
    data: name && name.trim() ? { name: name.trim() } : undefined,
  });
}

/** Prelude shartlari: kiritilgan HAR BIR kodni Prelude'ga bildiramiz. Kodni baribir Supabase tekshiradi. */
export function preludeConfirm(phoneDigits: string, code: string) {
  if (!PRELUDE_CONFIRM) return;
  fetch(SB_URL + '/functions/v1/prelude-confirm', {
    method: 'POST',
    headers: { apikey: SB_ANON_JWT, Authorization: 'Bearer ' + SB_ANON_JWT, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phoneDigits, code }),
  }).catch(() => {});
}

export function verifyOtp(phoneDigits: string, code: string) {
  return authPost('/auth/v1/verify', { type: 'sms', phone: '+' + phoneDigits, token: code });
}

/** Chiqish: serverdagi sessiyani ham yopamiz (xato bo'lsa ham mahalliy chiqamiz). */
export async function signOut() {
  const tk = memUser?.token;
  await saveUser(null);
  if (tk) {
    fetch(SB_URL + '/auth/v1/logout', {
      method: 'POST',
      headers: { apikey: SB_ANON_JWT, Authorization: 'Bearer ' + tk },
    }).catch(() => {});
  }
}

/** Mijoz o'z akkauntini o'chiradi (Apple talabi; saytdagi tugma bilan bir xil server yo'li).
 *  Server tokenni tekshiradi: kirish, chat va qidiruv tarixi o'chiriladi, buyurtmalardan telefon/manzil olib tashlanadi. */
export async function deleteAccount(): Promise<'ok' | 'login' | 'err'> {
  const tk = await getToken();
  if (!tk) return 'login';
  try {
    const { SITE_URL } = await import('./config');
    const r = await fetch(SITE_URL + '/api/detail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk },
      body: JSON.stringify({ action: 'delete_account', confirm: 'DELETE' }),
    });
    if (r.status === 401) return 'login';
    const j = r.ok ? await r.json().catch(() => null) : null;
    if (!j || !j.ok) return 'err';
    await saveUser(null);
    return 'ok';
  } catch {
    return 'err';
  }
}

/* ---------- Buyurtmalar ---------- */

export type OrderPayload = {
  num: string;
  items: any[];
  region: string;
  city: string;
  address: string;
  phone: string;
  comment: string;
  pay: string;
  cargo_type: string;
  total: number;
  count: number;
};

/** Yangi buyurtmani "orders" jadvaliga yozadi. Faqat kirgan mijoz (o'z tokeni bilan). */
export async function saveOrder(o: OrderPayload): Promise<{ ok: boolean; status: number; text?: string }> {
  const tk = await getToken();
  if (!tk || !memUser) return { ok: false, status: 401 };
  const r = await fetch(SB_URL + '/rest/v1/orders', {
    method: 'POST',
    headers: {
      apikey: SB_PUBLISHABLE,
      Authorization: 'Bearer ' + tk,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      order_num: o.num,
      items: o.items,
      region: o.region,
      city: o.city,
      address: o.address,
      phone: o.phone,
      comment: o.comment,
      pay_method: o.pay,
      cargo_type: o.cargo_type || 'avto',
      total: Math.round(o.total || 0),
      count: o.count,
      user_email: memUser.email || null,
    }),
  });
  let text: string | undefined;
  if (!r.ok) { try { text = await r.text(); } catch {} }
  return { ok: r.ok, status: r.status, text };
}

/** Mijozning o'z buyurtmalari (baza qoidasi faqat o'zinikini beradi). */
export async function fetchMyOrders(): Promise<any[] | null> {
  const tk = await getToken();
  if (!tk || !memUser) return null;
  const r = await fetch(
    SB_URL + '/rest/v1/orders?user_email=eq.' + encodeURIComponent(memUser.email) + '&order=created_at.desc',
    { headers: { apikey: SB_PUBLISHABLE, Authorization: 'Bearer ' + tk } },
  );
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rows = await r.json();
  return Array.isArray(rows) ? rows : [];
}

/* ---------- Yordam chati ---------- */

export async function fetchChat(): Promise<any[] | null> {
  const tk = await getToken();
  if (!tk || !memUser) return null;
  const r = await fetch(
    SB_URL + '/rest/v1/chats?user_email=eq.' + encodeURIComponent(memUser.email) + '&order=created_at.asc',
    { headers: { apikey: SB_PUBLISHABLE, Authorization: 'Bearer ' + tk } },
  );
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rows = await r.json();
  return Array.isArray(rows) ? rows : [];
}

export async function sendChat(message: string): Promise<boolean> {
  const tk = await getToken();
  if (!tk || !memUser) return false;
  const r = await fetch(SB_URL + '/rest/v1/chats', {
    method: 'POST',
    headers: { apikey: SB_PUBLISHABLE, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ user_email: memUser.email, sender: 'user', message }),
  });
  return r.ok;
}

export function currentUser() {
  return memUser;
}

/** Rasm bo'yicha qidiruv: saytdagi /api/image-search (server tomonda AI). */
export async function imageSearch(dataUrl: string, extra: Record<string, any> = {}) {
  const { SITE_URL } = await import('./config');
  const r = await fetch(SITE_URL + '/api/image-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: dataUrl, ...extra }),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
