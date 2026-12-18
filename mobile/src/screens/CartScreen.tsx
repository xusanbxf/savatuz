/* Savat — saytdagi CartDrawer (+ CargoPicker) ilovaga o'tkazilgan.
   Kargo turi va jami hisob shu yerning o'zida ko'rinadi; rasmiylashtirish alohida sahifada. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, F, R } from '../theme';
import { Icons } from '../lib/icons';
import { Btn, EmptyState, ProductImage, Txt } from '../components/ui';
import { CargoType, CartItem, breakdown, cargoDays, cartTotals, fmt, serviceRuleText, weightLabel } from '../lib/pricing';

/* ---- Kargo turi tanlash (savat va rasmiylashtirishda) — saytdagi CargoPicker ---- */
export function CargoPicker({ value, onChange, aviaDiff }: { value: CargoType; onChange: (c: CargoType) => void; aviaDiff: number }) {
  const { t } = useStore();
  const opts: { id: CargoType; label: string; hint: string; Ic: (p: any) => React.ReactElement }[] = [
    { id: 'avto', label: t.cargo_avto, hint: t.cargo_avto_hint, Ic: Icons.truck },
    { id: 'avia', label: t.cargo_avia, hint: t.cargo_avia_hint, Ic: Icons.plane },
  ];
  return (
    <View style={{ marginVertical: 4 }}>
      <Txt weight="bold" style={cs.pickH}>{t.cargo_title}</Txt>
      {opts.map((o) => {
        const on = value === o.id;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={({ pressed }) => [cs.opt, on && cs.optOn, pressed && !on && { borderColor: C.brand }]}>
            <o.Ic size={19} color={C.brand} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt weight="bold" style={{ fontSize: 14 }}>{o.label}</Txt>
              <Txt style={{ fontSize: 11.5, color: C.ink3 }}>{cargoDays(o.id)} {t.cargo_days_suffix} · {o.hint}</Txt>
            </View>
            {o.id === 'avto' ? (
              <Txt weight="bold" style={{ fontSize: 11.5, color: '#12a150' }}>{t.cargo_included}</Txt>
            ) : (
              <Txt weight="xbold" style={{ fontSize: 14 }} numberOfLines={1}>+{fmt(aviaDiff)} <Txt style={{ fontSize: 11.5, color: C.ink3 }}>{t.unit}</Txt></Txt>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---- Soni: − n + ---- */
export function QtyStepper({ q, onMinus, onPlus }: { q: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={cs.qty}>
      <Pressable onPress={onMinus} hitSlop={6} style={cs.qtyBtn} accessibilityLabel="−" disabled={q <= 1}>
        <Icons.minus size={14} color={q <= 1 ? C.line : C.ink2} />
      </Pressable>
      <Txt weight="bold" style={{ minWidth: 24, textAlign: 'center', fontSize: 13.5 }}>{q}</Txt>
      <Pressable onPress={onPlus} hitSlop={6} style={cs.qtyBtn} accessibilityLabel="+">
        <Icons.plus size={14} color={C.ink2} />
      </Pressable>
    </View>
  );
}

function itemImg(it: CartItem) {
  const imgs = it.p.image_urls && it.p.image_urls.length ? it.p.image_urls : it.p.image_url ? [it.p.image_url] : [];
  return it.selectedImg || imgs[0] || null;
}

export default function CartScreen({ sheet }: { sheet?: boolean } = {}) {
  const { t, lang, cart, cartCount, changeQty, removeItem, cargoType, setCargoType } = useStore();
  const { navigate, setTab, setCartOpen } = useNav();
  const insets = useSafeAreaInsets();
  const totals = cartTotals(cart, cargoType);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[cs.header, { paddingTop: insets.top + 10 }, sheet && cs.headerSheet]}>
        <Txt style={[cs.h1, sheet && { fontSize: 21 }]}>{t.cart_title}{cartCount > 0 ? ` · ${cartCount}` : ''}</Txt>
        {sheet ? (
          <Pressable onPress={() => setCartOpen(false)} hitSlop={10} style={cs.x} accessibilityLabel="Yopish">
            <Icons.x size={20} color={C.ink} />
          </Pressable>
        ) : null}
      </View>

      {cart.length === 0 ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingBottom: 40 }}>
          <EmptyState
            icon={<Icons.cart size={30} color={C.brand} />}
            title={t.cart_empty}
            action={<Btn title={t.myorders_go} onPress={() => setTab('catalog')} style={{ marginTop: 8, alignSelf: 'stretch' }} />}
          />
        </ScrollView>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 12 }} showsVerticalScrollIndicator={false}>
            {cart.map((it) => {
              const b = breakdown(it.p, 'avto');
              return (
                <View key={it.p.id + '::' + (it.variant || '')} style={cs.ci}>
                  <Pressable onPress={() => navigate({ name: 'product', params: { id: it.p.id, startImg: it.selectedImg } })}>
                    <ProductImage p={it.p} uri={itemImg(it)} style={cs.ciMedia} />
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt weight="semibold" numberOfLines={2} style={{ fontSize: 14, lineHeight: 19 }}>
                      {it.p.name[lang]}
                      {it.variant ? <Txt weight="medium" style={{ color: C.ink3 }}> · {it.variant}</Txt> : null}
                    </Txt>
                    <Txt style={cs.ciPrice}>{fmt(b.price * it.q)} <Txt style={{ fontSize: 12, color: C.ink3 }}>{t.unit}</Txt></Txt>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                      <QtyStepper q={it.q} onMinus={() => changeQty(it.p.id, it.variant, -1)} onPlus={() => changeQty(it.p.id, it.variant, 1)} />
                      {it.q > 1 ? <Txt style={{ fontSize: 11.5, color: C.ink3 }}>{fmt(b.price)} × {it.q}</Txt> : null}
                    </View>
                  </View>
                  <Pressable onPress={() => removeItem(it.p.id, it.variant)} hitSlop={10} style={cs.rm} accessibilityLabel="O'chirish">
                    <Icons.x size={16} color={C.ink3} />
                  </Pressable>
                </View>
              );
            })}

            <View style={cs.card}>
              <CargoPicker value={cargoType} onChange={setCargoType} aviaDiff={totals.aviaDiff} />
              <Line label={`${t.co_goods} (${cartCount})`} value={`${fmt(totals.goods)} ${t.unit}`} />
              {totals.extra > 0 ? <Line label={t.cargo_avia_extra} value={`+${fmt(totals.extra)} ${t.unit}`} /> : null}
              <Line label={`${t.pc_service} · ${weightLabel(totals.weight)}`} value={`${fmt(totals.service)} ${t.unit}`} />
              <Txt style={cs.rule}>{serviceRuleText(t)}</Txt>
              {totals.saved > 0 ? (
                <View style={cs.saved}><Txt weight="bold" style={{ color: C.save, fontSize: 12.5, textAlign: 'center' }}>{t.co_saved} {fmt(totals.saved)} {t.unit}</Txt></View>
              ) : null}
              <Txt style={cs.rule}>{t.service_cart_note}</Txt>
            </View>
          </ScrollView>

          <View style={[cs.foot, sheet && { paddingBottom: insets.bottom + 14 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 10, gap: 10 }}>
              <Txt weight="semibold" style={{ color: C.ink2, fontSize: 14 }}>{t.cart_total}</Txt>
              <Txt style={cs.total} numberOfLines={1} adjustsFontSizeToFit>{fmt(totals.total)} <Txt weight="medium" style={{ fontSize: 14, color: C.ink3 }}>{t.unit}</Txt></Txt>
            </View>
            <Btn title={t.cart_checkout} onPress={() => navigate({ name: 'checkout' })} iconRight={<Icons.arrow size={18} color="#fff" />} />
          </View>
        </>
      )}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={cs.line}>
      <Txt style={{ color: C.ink3, fontSize: 14, flex: 1 }}>{label}</Txt>
      <Txt weight="semibold" style={{ fontSize: 14 }}>{value}</Txt>
    </View>
  );
}

export const cs = StyleSheet.create({
  header: { paddingHorizontal: 18, paddingBottom: 10, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  h1: { fontFamily: F.displayX, fontSize: 24, letterSpacing: -0.5, color: C.ink },
  headerSheet: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  x: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface2 },
  ci: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface },
  ciMedia: { width: 76, height: 76, borderRadius: 10 },
  ciPrice: { fontFamily: F.display, fontSize: 15.5, color: C.ink, marginTop: 4 },
  rm: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface2 },
  qty: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line, borderRadius: R.pill },
  qtyBtn: { width: 32, height: 30, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: 14, backgroundColor: C.surface, marginTop: 4 },
  pickH: { fontSize: 12, color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: C.line, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 13, marginBottom: 8, backgroundColor: C.surface },
  optOn: { borderColor: C.brand, backgroundColor: C.brandSoft },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.line },
  rule: { fontSize: 11.5, lineHeight: 16, color: C.ink3, marginTop: 2, marginBottom: 6 },
  saved: { backgroundColor: C.saveSoft, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 9, marginVertical: 6 },
  foot: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, backgroundColor: C.bg },
  total: { fontFamily: F.displayX, fontSize: 22, letterSpacing: -0.5, color: C.ink, flexShrink: 1 },
});
