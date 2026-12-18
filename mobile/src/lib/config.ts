/* Ilova sozlamalari. Hammasi sayt bilan bir xil (index.html).
   Supabase'ga to'g'ridan-to'g'ri emas, saytdagi proksi orqali ulanamiz:
   O'zbekistondagi ba'zi tarmoqlarda *.supabase.co ochilmaydi (api/sb-proxy.js ga qarang). */

export const SITE_URL = 'https://www.savatmarket.uz';
export const SB_URL = SITE_URL + '/api/sb';

// Saytdagi ochiq (publishable) kalitlar. Ular maxfiy emas: brauzerda ham ko'rinadi,
// ma'lumotlarni baza qoidalari (RLS) himoya qiladi.
export const SB_PUBLISHABLE = 'sb_publishable_ckKVB9tWH-dXgHh_dtgapQ_Htl3IACg';
export const SB_ANON_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdqc2FlbHFxdWJtbHdubWZ5dXNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE0NDY5MzAsImV4cCI6MjA5NzAyMjkzMH0.zLx1yBAUdMqtTW61zibbhQts3zVk-aRQTmTjn0L1U9Y';

export const CONTACT_PHONE = { tel: '+998935617822', show: '+998 93 561 78 22' };

export const OTP_COOLDOWN = 60; // qayta yuborishdan oldin kutish, soniya
export const OTP_MAX_SENDS = 3; // bir raqamga bir seansda nechta kod
export const OTP_MAX_TRIES = 5; // bitta kodga nechta noto'g'ri urinish
export const PRELUDE_CONFIRM = true;

/** Rasm manzili: bazada nisbiy ("/api/sb/storage/...") yoki to'liq bo'lishi mumkin. */
export function imgUrl(u?: string | null): string | undefined {
  if (!u) return undefined;
  if (/^https?:\/\//i.test(u)) {
    // supabase.co havolalari ham proksi orqali (sayt shunday qiladi)
    return u.replace(/^https:\/\/[a-z0-9]+\.supabase\.co/i, SB_URL);
  }
  if (u.startsWith('//')) return 'https:' + u;
  if (u.startsWith('/')) return SITE_URL + u;
  return SITE_URL + '/' + u;
}
