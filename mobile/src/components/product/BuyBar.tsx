/* Pastdagi doimiy panel (saytdagi .pd-sticky): narx, "Savatga" (yoki soni), "Buyurtma berish". */
import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, shadowBrand } from '../../theme';
import { Breakdown, fmt } from '../../lib/pricing';
import { Icons } from '../../lib/icons';
import { Txt } from '../ui';

export const BUY_BAR_H = 68;

type Props = {
  b: Breakdown;
  t: Record<string, any>;
  qty: number;
  canOrder: boolean;
  onAdd: () => void;
  onOrder: () => void;
  onInc: () => void;
  onDec: () => void;
};

export function BuyBar({ b, t, qty, canOrder, onAdd, onOrder, onInc, onDec }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 400; // kichik telefonda "Savatga" faqat ikonka bilan
  return (
    <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={st.price}>
        {b.pct > 0 ? (
          <Txt numberOfLines={1} style={{ fontSize: 11.5, color: C.ink3, textDecorationLine: 'line-through' }}>{fmt(b.market)}</Txt>
        ) : null}
        <Txt weight="xbold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 18 }}>
          {fmt(b.price)} <Txt weight="semibold" style={{ fontSize: 11, color: C.ink3 }}>{t.unit}</Txt>
        </Txt>
      </View>

      {qty > 0 ? (
        <View style={st.stepper}>
          <Pressable onPress={onDec} hitSlop={6} style={st.stepBtn} accessibilityRole="button" accessibilityLabel="-">
            <Icons.minus size={16} color={C.brand} strokeWidth={2.4} />
          </Pressable>
          <Txt weight="bold" style={{ minWidth: 24, textAlign: 'center', fontSize: 15 }}>{qty}</Txt>
          <Pressable onPress={onInc} hitSlop={6} style={st.stepBtn} accessibilityRole="button" accessibilityLabel="+">
            <Icons.plus size={16} color={C.brand} strokeWidth={2.4} />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={t.detail_add}
          style={({ pressed }) => [st.add, wide && { paddingHorizontal: 14, width: undefined }, { opacity: !canOrder ? 0.6 : pressed ? 0.8 : 1 }]}>
          <Icons.cart size={20} color={C.brand} />
          {wide ? <Txt weight="bold" style={{ color: C.brand, fontSize: 14 }}>{t.add}</Txt> : null}
        </Pressable>
      )}

      <Pressable onPress={onOrder} accessibilityRole="button" accessibilityLabel={t.detail_order}
        style={({ pressed }) => [st.order, canOrder && shadowBrand, { opacity: !canOrder ? 0.6 : pressed ? 0.85 : 1 }]}>
        <Txt weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: '#fff', fontSize: 14.5 }}>
          {t.detail_order}
        </Txt>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10,
    backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line,
    shadowColor: '#141428', shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: -6 }, elevation: 12,
  },
  price: { flex: 1, minWidth: 0, justifyContent: 'center' },
  add: {
    width: 46, height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.brand, backgroundColor: C.brandSoft,
    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
  },
  stepper: {
    flexDirection: 'row', alignItems: 'center', height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.brand,
    paddingHorizontal: 3, backgroundColor: C.surface,
  },
  stepBtn: { width: 34, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  order: {
    height: 46, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.brand,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, maxWidth: 190,
  },
});
