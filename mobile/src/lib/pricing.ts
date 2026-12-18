/* Narx qoidalari — saytdagi (index.html) bilan bir xil. Sayt o'zgarsa, shu yerni ham yangilang. */

export type CargoType = 'avto' | 'avia';

export type Product = {
  id: number;
  cat: string;
  tile?: string;
  accent?: string;
  name: { uz: string; ru: string };
  sub: { uz: string; ru: string };
  china: number;
  market: number;
  weight: number;
  rating: number | null;
  sold: number;
  china_sold: number;
  source: string;
  img_tags: string;
  days?: number;
  hit?: boolean;
  image_url: string | null;
  image_urls: string[];
  avail: Record<string, any> | null;
  _hasVariants: boolean;
};

export const SETTINGS = {
  cargo_avto: 83000, // avto kargo: 1 kg uchun so'm
  cargo_avia: 112000, // avia kargo: 1 kg uchun so'm
  cargo_avto_days: '10-20',
  cargo_avia_days: '10',
  service_under: 20000, // 1 kg gacha — sobit xizmat haqi
  service_per_kg: 15000, // 1 kg dan ortiq — har kg uchun
};

export function applySettings(st: any) {
  if (!st) return;
  if (st.cargo_avto > 0) SETTINGS.cargo_avto = st.cargo_avto;
  if (st.cargo_avia > 0) SETTINGS.cargo_avia = st.cargo_avia;
  if (st.cargo_avto_days) SETTINGS.cargo_avto_days = st.cargo_avto_days;
  if (st.cargo_avia_days) SETTINGS.cargo_avia_days = st.cargo_avia_days;
  if (st.service_under > 0) SETTINGS.service_under = st.service_under;
  if (st.service_per_kg > 0) SETTINGS.service_per_kg = st.service_per_kg;
}

export const CARGO_TYPES: CargoType[] = ['avto', 'avia'];

export function cargoPerKg(type: CargoType) {
  return type === 'avia' ? SETTINGS.cargo_avia : SETTINGS.cargo_avto;
}
export function cargoDays(type: CargoType) {
  return type === 'avia' ? SETTINGS.cargo_avia_days : SETTINGS.cargo_avto_days;
}
export function serviceFee(weight: number) {
  if (weight < 1) return SETTINGS.service_under;
  return Math.ceil(weight) * SETTINGS.service_per_kg;
}
export function cargoFee(weight: number, type: CargoType) {
  return Math.round((weight * cargoPerKg(type)) / 1000) * 1000;
}

export function fmt(n: number) {
  const v = Math.round(Number(n) || 0);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (v < 0 ? '-' : '') + s;
}

export function serviceRuleText(t: Record<string, any>) {
  return (
    t.service_rule_a + ' ' + fmt(SETTINGS.service_under) + ' ' + t.unit + ' · ' +
    t.service_rule_b + ' ' + fmt(SETTINGS.service_per_kg) + ' ' + t.unit
  );
}

export type Breakdown = {
  china: number; cargo: number; service: number; total: number; price: number;
  market: number; save: number; pct: number; cargoAvto: number; cargoAvia: number;
};

/** Mahsulot uchun to'liq narx tahlili */
export function breakdown(p: Product | null | undefined, type: CargoType = 'avto'): Breakdown {
  if (!p) return { china: 0, cargo: 0, service: 0, total: 0, price: 0, market: 0, save: 0, pct: 0, cargoAvto: 0, cargoAvia: 0 };
  const cargo = cargoFee(p.weight, type);
  const service = serviceFee(p.weight);
  const total = p.china + cargo + service;
  // Ko'rsatiladigan narx: mahsulot + avto kargo. Xizmat haqi — savatda, bir marta.
  const price = p.china + cargoFee(p.weight, 'avto');
  // Husan (18.12), sayt bilan bir xil: taxminiy "O'zbek bozorida" narxi va −% chegirma ko'rsatilmaydi —
  // faqat haqiqiy Savat narxi. Shuning uchun market/save/pct doim 0.
  return {
    china: p.china, cargo, service, total, price, market: 0, save: 0, pct: 0,
    cargoAvto: cargoFee(p.weight, 'avto'), cargoAvia: cargoFee(p.weight, 'avia'),
  };
}

export function weightLabel(kg: number) {
  return kg < 1 ? Math.round(kg * 1000) + ' g' : Math.round(kg * 10) / 10 + ' kg';
}

export type CartItem = { p: Product; q: number; variant: string; selectedImg: string | null };

/** Xizmat haqi butun savatga BIR MARTA olinadi — savatning umumiy og'irligi bo'yicha. */
export function cartTotals(items: CartItem[], type: CargoType) {
  let goods = 0, weight = 0, perItemService = 0, aviaDiff = 0;
  (items || []).forEach((it) => {
    const b = breakdown(it.p, 'avto');
    goods += b.price * it.q;
    weight += it.p.weight * it.q;
    perItemService += b.service * it.q;
    aviaDiff += (b.cargoAvia - b.cargoAvto) * it.q;
  });
  const service = items && items.length ? serviceFee(weight) : 0;
  const extra = type === 'avia' ? aviaDiff : 0;
  return {
    goods, weight, service, aviaDiff, extra,
    total: goods + extra + service,
    saved: Math.max(0, perItemService - service),
  };
}

export const REGIONS = [
  { id: 'tsh-c', uz: 'Toshkent shahri', ru: 'город Ташкент' },
  { id: 'tsh-v', uz: 'Toshkent viloyati', ru: 'Ташкентская обл.' },
  { id: 'sam', uz: 'Samarqand', ru: 'Самарканд' },
  { id: 'bux', uz: 'Buxoro', ru: 'Бухара' },
  { id: 'and', uz: 'Andijon', ru: 'Андижан' },
  { id: 'far', uz: "Farg'ona", ru: 'Фергана' },
  { id: 'nam', uz: 'Namangan', ru: 'Наманган' },
  { id: 'qash', uz: 'Qashqadaryo', ru: 'Кашкадарья' },
  { id: 'surx', uz: 'Surxondaryo', ru: 'Сурхандарья' },
  { id: 'xor', uz: 'Xorazm', ru: 'Хорезм' },
  { id: 'nav', uz: 'Navoiy', ru: 'Навои' },
  { id: 'jiz', uz: 'Jizzax', ru: 'Джизак' },
  { id: 'sir', uz: 'Sirdaryo', ru: 'Сырдарья' },
  { id: 'qor', uz: "Qoraqalpog'iston", ru: 'Каракалпакстан' },
];

export const CATS = [
  { id: 'all', uz: 'Hammasi', ru: 'Всё' },
  { id: 'tech', uz: 'Texnika', ru: 'Техника' },
  { id: 'fashion', uz: 'Kiyim', ru: 'Одежда' },
  { id: 'shoes', uz: 'Oyoq kiyim', ru: 'Обувь' },
  { id: 'home', uz: "Uy-ro'zg'or", ru: 'Для дома' },
];
