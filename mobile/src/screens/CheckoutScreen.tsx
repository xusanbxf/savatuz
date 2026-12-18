/* Rasmiylashtirish — saytdagi Checkout (index.html) ilovaga o'tkazilgan.
   Buyurtma bazaga haqiqatan yozilgandan keyingina savat tozalanadi va "qabul qilindi" sahifasi ochiladi. */
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, F, R, shadow1 } from '../theme';
import { Icons } from '../lib/icons';
import { Btn, ProductImage, TopBar, Txt } from '../components/ui';
import { PhoneLoginForm } from '../components/PhoneLoginForm';
import { REGIONS, breakdown, cartTotals, fmt, serviceRuleText, weightLabel } from '../lib/pricing';
import { currentUser, saveOrder } from '../lib/api';
import { CargoPicker, QtyStepper } from './CartScreen';

/* Saytdagi maskPhone / phoneValid bilan bir xil */
export function maskPhone(raw: string) {
  let d = (raw || '').replace(/\D/g, '');
  if (d.startsWith('998')) d = d.slice(3);
  d = d.slice(0, 9);
  let out = '+998';
  if (d.length) out += ' ' + d.slice(0, 2);
  if (d.length > 2) out += ' ' + d.slice(2, 5);
  if (d.length > 5) out += ' ' + d.slice(5, 7);
  if (d.length > 7) out += ' ' + d.slice(7, 9);
  return out;
}
export function phoneValid(p: string) {
  return (p || '').replace(/\D/g, '').length === 12;
}

type PayId = 'cash' | 'payme' | 'click';

export default function CheckoutScreen() {
  const { t, lang, user, cart, changeQty, removeItem, cargoType, setCargoType, clearCart } = useStore();
  const { goBack, replace, openLogin } = useNav();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [phone, setPhone] = useState('+998 ');
  // Hozircha faqat naqd ishlaydi. Payme/Click ko'rinadi, lekin "Tez orada" va tanlab bo'lmaydi (sayt kabi).
  const [pay, setPay] = useState<PayId>('cash');
  const [err, setErr] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [kb, setKb] = useState(false);
  const sendingRef = useRef(false);

  useEffect(() => {
    if (user && user.phone && phone.replace(/\D/g, '').length <= 3) setPhone(maskPhone(user.phone));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);

  const totals = cartTotals(cart, cargoType);
  const total = totals.total;
  const count = cart.reduce((s, it) => s + it.q, 0);

  const methods: { id: PayId; label: string; sub: string; tint: string; color: string; soon?: boolean }[] = [
    { id: 'cash', label: t.pay_cash, sub: t.pay_cash_d, tint: '#e7f7ee', color: '#12a150' },
    { id: 'payme', label: 'Payme', sub: t.pay_payme_d, tint: '#e6f6fb', color: '#00b8d4', soon: true },
    { id: 'click', label: 'Click', sub: t.pay_click_d, tint: '#eef0ff', color: '#3461ff', soon: true },
  ];

  /* ---- Kirmagan mijoz: shu yerning o'zida telefon bilan kirish (sayt kabi) ---- */
  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <TopBar title={t.checkout} onBack={goBack} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
            <View style={st.loginReq}>
              <View style={st.loginIc}><Icons.lock size={30} color={C.brand} /></View>
              <Txt style={st.loginH}>{t.co_login_req_t}</Txt>
              <Txt style={st.loginP}>{t.co_login_req_d}</Txt>
              <View style={{ alignSelf: 'stretch' }}>
                <PhoneLoginForm />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  const bad = {
    region: err && !region,
    city: err && city.trim().length < 2,
    phone: err && !phoneValid(phone),
    address: err && address.trim().length < 3,
  };

  const place = async () => {
    if (!region || !phoneValid(phone) || city.trim().length < 2 || address.trim().length < 3) {
      setErr(true);
      Keyboard.dismiss();
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (sendingRef.current || cart.length === 0) return;
    setErr(false);
    const num = 'SV-' + Math.floor(100000 + Math.random() * 900000);
    const orderItems = cart.map((it) => {
      const b = breakdown(it.p, cargoType);
      const imgs = it.p.image_urls && it.p.image_urls.length ? it.p.image_urls : it.p.image_url ? [it.p.image_url] : [];
      // price = mahsulot + kargo (xizmat haqi butun buyurtmaga alohida qo'shiladi)
      return { id: it.p.id, name_uz: it.p.name.uz, name_ru: it.p.name.ru, qty: it.q, price: b.price, variant: it.variant || '', image_url: it.selectedImg || imgs[0] || null };
    });
    const order = { num, total, count, items: orderItems, region, city, address, phone, comment, pay, cargo_type: cargoType };
    sendingRef.current = true;
    setSending(true); setSendErr(false);
    Keyboard.dismiss();
    let r: { ok: boolean; status: number; text?: string };
    try {
      r = await saveOrder(order);
    } catch {
      r = { ok: false, status: 0 };
    }
    if (r.ok) {
      clearCart();
      replace({ name: 'success', params: { order } });
      return;
    }
    sendingRef.current = false;
    setSending(false);
    setSendErr(true);
    // Sessiya eskirgan — qayta kirish so'raymiz, savat va kiritilganlar saqlanadi
    // (agar mijoz umuman chiqib ketgan bo'lsa, sahifaning o'zida kirish formasi chiqadi)
    if (r.status === 401 && currentUser()) openLogin();
  };

  const regionName = region ? (REGIONS.find((x) => x.id === region) as any)?.[lang] : '';
  const disabled = cart.length === 0 || sending;

  return (
    <View style={{ flex: 1, backgroundColor: C.surface2 }}>
      <TopBar title={t.checkout} onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 14, paddingBottom: 24, gap: 14 }}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>

          {/* 1. Manzil */}
          <View style={st.card}>
            <SectionH n={1} title={t.co_delivery} />
            <Field label={t.co_region} bad={bad.region}>
              <Pressable style={st.selectRow} onPress={() => { Keyboard.dismiss(); setRegionOpen(true); }} accessibilityRole="button">
                <Icons.pin size={18} color={region ? C.brand : C.ink3} />
                <Txt weight="medium" numberOfLines={1} style={{ flex: 1, fontSize: 14.5, color: region ? C.ink : C.ink3 }}>{regionName || t.co_region_ph}</Txt>
                <Icons.chevron size={18} color={C.ink3} />
              </Pressable>
            </Field>
            <Field label={t.co_city} bad={bad.city}>
              <Input value={city} onChangeText={setCity} placeholder={t.co_city} returnKeyType="next" maxLength={80} />
            </Field>
            <Field label={t.auth_phone} bad={bad.phone} icon={<Icons.phone size={18} color={C.ink3} />}>
              <Input value={phone} onChangeText={(v) => setPhone(maskPhone(v))} placeholder="+998 90 123 45 67"
                keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" maxLength={17} />
            </Field>
            <Field label={t.co_address} bad={bad.address}>
              <Input value={address} onChangeText={setAddress} placeholder={t.co_address} maxLength={200} />
            </Field>
            <Field label={t.co_comment}>
              <Input value={comment} onChangeText={setComment} placeholder={t.co_comment} maxLength={500} />
            </Field>
          </View>

          {/* 2. To'lov */}
          <View style={st.card}>
            <SectionH n={2} title={t.co_payment} />
            <View style={{ gap: 10 }}>
              {methods.map((m) => <PaymentCard key={m.id} m={m} selected={pay === m.id} onSelect={setPay} soonLabel={t.soon} />)}
            </View>
          </View>

          {/* Buyurtma */}
          <View style={st.card}>
            <Txt style={[st.h, { marginBottom: 10 }]}>{t.co_summary}</Txt>
            <CargoPicker value={cargoType} onChange={setCargoType} aviaDiff={totals.aviaDiff} />
            <View style={{ gap: 12, marginTop: 4, marginBottom: 12 }}>
              {cart.map((it) => {
                const b = breakdown(it.p, cargoType);
                const imgs = it.p.image_urls && it.p.image_urls.length ? it.p.image_urls : it.p.image_url ? [it.p.image_url] : [];
                return (
                  <View key={it.p.id + '::' + (it.variant || '')} style={st.item}>
                    <ProductImage p={it.p} uri={it.selectedImg || imgs[0] || null} style={st.itemMedia} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Txt weight="medium" numberOfLines={1} style={{ fontSize: 13 }}>
                        {it.p.name[lang]}{it.variant ? <Txt style={{ color: C.ink3 }}> · {it.variant}</Txt> : null}
                      </Txt>
                      <View style={{ flexDirection: 'row', marginTop: 6 }}>
                        <QtyStepper q={it.q} onMinus={() => changeQty(it.p.id, it.variant, -1)} onPlus={() => changeQty(it.p.id, it.variant, 1)} />
                      </View>
                    </View>
                    <Txt style={st.itemSum}>{fmt(b.price * it.q)}</Txt>
                    <Pressable onPress={() => removeItem(it.p.id, it.variant)} hitSlop={8} style={st.itemRm} accessibilityLabel="O'chirish">
                      <Icons.x size={15} color={C.ink3} />
                    </Pressable>
                  </View>
                );
              })}
              {cart.length === 0 ? <Txt style={{ color: C.ink3, fontSize: 14, paddingVertical: 8 }}>{t.cart_empty}</Txt> : null}
            </View>
            <Line label={`${t.co_items} (${count})`} value={`${fmt(totals.goods)} ${t.unit}`} />
            {totals.extra > 0 ? <Line label={t.cargo_avia_extra} value={`+${fmt(totals.extra)} ${t.unit}`} /> : null}
            <Line label={`${t.pc_service} · ${weightLabel(totals.weight)}`} value={`${fmt(totals.service)} ${t.unit}`} />
            <Txt style={st.rule}>{serviceRuleText(t)}</Txt>
            {totals.saved > 0 ? (
              <View style={st.saved}><Txt weight="bold" style={{ color: C.save, fontSize: 12.5, textAlign: 'center' }}>{t.co_saved} {fmt(totals.saved)} {t.unit}</Txt></View>
            ) : null}
            <Line label={t.co_delivery_fee} value={t.co_free} valueColor={C.save} />
            <View style={st.totalRow}>
              <Txt weight="semibold" style={{ fontSize: 15 }}>{t.co_total}</Txt>
              <Txt style={st.totalV} numberOfLines={1} adjustsFontSizeToFit>{fmt(total)} <Txt weight="medium" style={{ fontSize: 13, color: C.ink3 }}>{t.unit}</Txt></Txt>
            </View>
          </View>
        </ScrollView>

        {/* Pastki panel: jami + tasdiqlash (klaviatura ochiqligida yashiriladi) */}
        {!kb ? (
          <View style={[st.foot, { paddingBottom: Math.max(insets.bottom, 10) + 2 }]}>
            {err ? <Txt weight="semibold" style={st.err}>{t.co_err}</Txt> : null}
            {sendErr ? <Txt weight="semibold" style={st.err}>{t.co_send_err}</Txt> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flexShrink: 1, minWidth: 0 }}>
                <Txt style={{ fontSize: 11.5, color: C.ink3 }} numberOfLines={1}>{t.co_total}</Txt>
                <Txt style={st.footTotal} numberOfLines={1} adjustsFontSizeToFit>{fmt(total)} <Txt style={{ fontSize: 12, color: C.ink3 }}>{t.unit}</Txt></Txt>
              </View>
              <Btn title={t.co_place} onPress={place} disabled={disabled} loading={sending}
                iconRight={<Icons.check size={18} color="#fff" />} style={{ flex: 1, paddingHorizontal: 14 }} />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <RegionSheet open={regionOpen} value={region} onClose={() => setRegionOpen(false)}
        onPick={(id) => { setRegion(id); setRegionOpen(false); }} />
    </View>
  );
}

/* ---- kichik bo'laklar ---- */

function SectionH({ n, title }: { n: number; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
      <View style={st.num}><Txt weight="bold" style={{ color: '#fff', fontSize: 13 }}>{n}</Txt></View>
      <Txt style={[st.h, { flex: 1 }]}>{title}</Txt>
    </View>
  );
}

function Field({ label, bad, icon, children }: { label: string; bad?: boolean; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Txt weight="semibold" style={{ fontSize: 12.5, color: C.ink3, marginBottom: 6 }}>{label}</Txt>
      <View style={[st.fieldIn, bad && st.fieldBad]}>
        {icon}
        {children}
      </View>
    </View>
  );
}

function Input(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput placeholderTextColor={C.ink3} {...props}
      style={{ flex: 1, minWidth: 0, fontFamily: F.medium, fontSize: 14.5, color: C.ink, paddingVertical: 0, height: '100%' }} />
  );
}

function Line({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={st.line}>
      <Txt style={{ color: C.ink3, fontSize: 14, flex: 1 }}>{label}</Txt>
      <Txt weight="semibold" style={{ fontSize: 14, color: valueColor || C.ink }}>{value}</Txt>
    </View>
  );
}

function PaymentCard({ m, selected, onSelect, soonLabel }: {
  m: { id: PayId; label: string; sub: string; tint: string; color: string; soon?: boolean };
  selected: boolean; onSelect: (id: PayId) => void; soonLabel: string;
}) {
  const Ic = m.id === 'cash' ? Icons.truck : m.id === 'payme' ? Icons.card : Icons.spark;
  return (
    <Pressable onPress={() => !m.soon && onSelect(m.id)} disabled={m.soon}
      accessibilityRole="radio" accessibilityState={{ selected, disabled: !!m.soon }}
      style={[st.pay, selected && st.payOn, m.soon && { opacity: 0.5 }]}>
      <View style={[st.payIc, { backgroundColor: m.tint }]}><Ic size={20} color={m.color} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt weight="semibold" style={{ fontSize: 14.5 }}>{m.label}</Txt>
        <Txt style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{m.sub}</Txt>
      </View>
      {m.soon ? (
        <View style={st.soon}><Icons.lock size={12} color={C.ink3} /><Txt weight="semibold" style={{ fontSize: 11.5, color: C.ink3 }}>{soonLabel}</Txt></View>
      ) : (
        <View style={[st.radio, selected && { borderColor: C.brand }]}>{selected ? <View style={st.radioDot} /> : null}</View>
      )}
    </Pressable>
  );
}

function RegionSheet({ open, value, onClose, onPick }: { open: boolean; value: string; onClose: () => void; onPick: (id: string) => void }) {
  const { t, lang } = useStore();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={st.scrim} onPress={onClose} />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={st.grab} />
        <Txt style={[st.h, { paddingHorizontal: 18, marginBottom: 6 }]}>{t.co_region_ph}</Txt>
        <FlatList
          data={REGIONS}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => {
            const on = item.id === value;
            return (
              <Pressable onPress={() => onPick(item.id)} style={({ pressed }) => [st.regionRow, (on || pressed) && { backgroundColor: C.brandSoft }]}>
                <Txt weight={on ? 'bold' : 'medium'} style={{ flex: 1, fontSize: 15, color: on ? C.brandInk : C.ink }}>{(item as any)[lang]}</Txt>
                {on ? <Icons.check size={18} color={C.brand} /> : null}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: 14 },
  h: { fontFamily: F.display, fontSize: 17, color: C.ink },
  num: { width: 26, height: 26, borderRadius: 7, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' },
  fieldIn: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 48, paddingHorizontal: 13, borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.surface2 },
  fieldBad: { borderColor: C.hot, backgroundColor: 'rgba(255,69,69,0.05)' },
  selectRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'stretch' },
  pay: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.surface2 },
  payOn: { borderColor: C.brand, backgroundColor: C.brandSoft },
  payIc: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  soon: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.surface3, paddingHorizontal: 9, paddingVertical: 4, borderRadius: R.pill },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.brand },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemMedia: { width: 52, height: 52, borderRadius: 9 },
  itemSum: { fontFamily: F.display, fontSize: 14, color: C.ink },
  itemRm: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface2 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line },
  rule: { fontSize: 11.5, lineHeight: 16, color: C.ink3, marginTop: 2, marginBottom: 6 },
  saved: { backgroundColor: C.saveSoft, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 9, marginVertical: 6 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 14, marginTop: 4, borderTopWidth: 1, borderTopColor: C.line2 },
  totalV: { fontFamily: F.display, fontSize: 22, letterSpacing: -0.6, color: C.ink, flexShrink: 1 },
  foot: { paddingHorizontal: 14, paddingTop: 10, backgroundColor: C.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, ...shadow1 },
  footTotal: { fontFamily: F.displayX, fontSize: 19, letterSpacing: -0.4, color: C.ink },
  err: { color: C.hot, fontSize: 12.5, textAlign: 'center', marginBottom: 8 },
  loginReq: { alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.lg, paddingVertical: 28, paddingHorizontal: 18, marginTop: 12 },
  loginIc: { width: 68, height: 68, borderRadius: 18, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  loginH: { fontFamily: F.display, fontSize: 22, color: C.ink, textAlign: 'center', marginBottom: 8 },
  loginP: { color: C.ink3, fontSize: 14.5, lineHeight: 22, textAlign: 'center', marginBottom: 20 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(16,12,32,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '75%', backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 12 },
  regionRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14 },
});
