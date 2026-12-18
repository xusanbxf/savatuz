/* Mahsulot kartasi — saytdagi ProductCard (index.html) bilan bir xil mantiq:
   chegirma belgisi faqat pct > 0 bo'lsa, bozor narxi ham faqat shunda chiziladi,
   sotilganlar soni saytdagidek, reyting faqat haqiqiy bo'lsa (4.5 sun'iy qiymat api.ts da olib tashlangan). */
import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, fmt, Product } from '../lib/pricing';
import { Icons, IconProps } from '../lib/icons';
import { ProductImage, Skeleton, Txt } from './ui';
import { C, R } from '../theme';

/** Qidiruv ikoni (sayt: lucide "search"). Icons.search bo'lsa o'shani ishlatamiz. */
export function SearchIcon({ size = 18, color = C.ink3, strokeWidth = 2 }: IconProps) {
  const Ext = (Icons as any).search as ((p: IconProps) => React.ReactElement) | undefined;
  if (Ext) return <Ext size={size} color={color} strokeWidth={strokeWidth} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={strokeWidth as any} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx="11" cy="11" r="8" />
      <Path d="m21 21-4.3-4.3" />
    </Svg>
  );
}

/** Sotilganlar matni — saytdagidek: Xitoyda sotilgan bo'lsa "N+ sotilgan", bo'lmasa bizdagi soni */
export function soldText(p: Product, t: Record<string, any>) {
  if (p.china_sold > 0) return fmt(p.china_sold) + '+ ' + t.china_sold;
  if (p.sold > 0) return fmt(p.sold) + ' ' + t.sold;
  return '';
}

type Props = { p: Product; style?: ViewStyle | ViewStyle[] };

function ProductCardBase({ p, style }: Props) {
  const { t, lang, cartQty, addToCart, decItem } = useStore();
  const { navigate } = useNav();
  const b = breakdown(p);
  const qty = cartQty(p.id);
  const sold = soldText(p, t);
  const open = () => navigate({ name: 'product', params: { id: p.id } });
  // Saytdagi App(): variantli mahsulot — avval sahifasini ochamiz (rang/o'lcham tanlash uchun)
  const onAdd = () => { if (p._hasVariants) open(); else addToCart(p); };

  return (
    <Pressable onPress={open} style={({ pressed }) => [st.card, pressed && { opacity: 0.92 }, style as any]}
      accessibilityRole="button" accessibilityLabel={p.name[lang]}>
      <View style={st.media}>
        <ProductImage p={p} style={StyleSheet.absoluteFill} />
        {b.pct > 0 ? (
          <View style={st.disc}><Txt weight="bold" style={st.discTxt}>−{b.pct}%</Txt></View>
        ) : null}
        {qty > 0 ? (
          <View style={st.inCart}>
            <Icons.check size={11} color={C.save} strokeWidth={2.8} />
            <Txt weight="bold" style={{ fontSize: 10.5, color: C.save }}>{qty} {t.qty}</Txt>
          </View>
        ) : p.hit ? (
          <View style={st.hit}>
            <Icons.flame size={11} color={C.gold} />
            <Txt weight="bold" style={{ fontSize: 10.5, color: C.gold }}>HIT</Txt>
          </View>
        ) : null}
      </View>

      <View style={st.body}>
        <Txt weight="semibold" numberOfLines={2} style={st.name}>{p.name[lang]}</Txt>
        <View style={st.rate}>
          {p.rating ? (
            <>
              <Icons.star size={11} color={C.gold} />
              <Txt style={st.rateTxt}>{p.rating}</Txt>
              {sold ? <Txt style={st.rateTxt}>·</Txt> : null}
            </>
          ) : null}
          {sold ? <Txt numberOfLines={1} style={[st.rateTxt, { flexShrink: 1 }]}>{sold}</Txt> : null}
        </View>

        <View style={st.foot}>
          <View style={st.priceRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {b.pct > 0 ? <Txt numberOfLines={1} style={st.was}>{fmt(b.market)}</Txt> : null}
              <Txt weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={st.price}>
                {fmt(b.price)} <Txt style={st.unit}>{t.unit}</Txt>
              </Txt>
            </View>
            {qty === 0 ? (
              <Pressable onPress={onAdd} hitSlop={6} style={({ pressed }) => [st.add, pressed && { backgroundColor: C.brand }]}
                accessibilityRole="button" accessibilityLabel={t.add}>
                {({ pressed }) => <Icons.plus size={18} color={pressed ? '#fff' : C.brand} strokeWidth={2.2} />}
              </Pressable>
            ) : null}
          </View>
          {qty > 0 ? (
            <View style={st.stepper}>
              <Pressable onPress={() => decItem(p.id, '')} hitSlop={4} style={st.stepBtn} accessibilityLabel="-">
                <Icons.minus size={15} color={C.brand} strokeWidth={2.4} />
              </Pressable>
              <Txt weight="bold" style={{ fontSize: 14, minWidth: 22, textAlign: 'center' }}>{qty}</Txt>
              <Pressable onPress={() => addToCart(p)} hitSlop={4} style={st.stepBtn} accessibilityLabel="+">
                <Icons.plus size={15} color={C.brand} strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export const ProductCard = React.memo(ProductCardBase);
export default ProductCard;

/** Yuklanayotgan karta (saytdagi sk-card) */
export function ProductCardSkeleton({ style }: { style?: ViewStyle | ViewStyle[] }) {
  return (
    <View style={[st.card, style as any]}>
      <Skeleton style={{ width: '100%', aspectRatio: 1, borderRadius: 0 }} />
      <View style={{ padding: 11, gap: 8 }}>
        <Skeleton style={{ height: 13, width: '100%' }} />
        <Skeleton style={{ height: 13, width: '60%' }} />
        <Skeleton style={{ height: 11, width: '40%' }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
          <Skeleton style={{ height: 18, width: '45%' }} />
          <Skeleton style={{ width: 36, height: 36, borderRadius: 10 }} />
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    flex: 1, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 12, overflow: 'hidden',
  },
  media: { width: '100%', aspectRatio: 1, backgroundColor: C.surface2, overflow: 'hidden' },
  disc: {
    position: 'absolute', top: 8, left: 8, backgroundColor: C.hot, borderRadius: R.pill,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  discTxt: { color: '#fff', fontSize: 11.5 },
  hit: {
    position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(255,250,240,0.95)', borderWidth: 1, borderColor: 'rgba(245,182,56,0.35)',
    borderRadius: R.pill, paddingHorizontal: 7, paddingVertical: 3,
  },
  inCart: {
    position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(240,250,245,0.96)', borderWidth: 1, borderColor: 'rgba(15,157,88,0.3)',
    borderRadius: R.pill, paddingHorizontal: 7, paddingVertical: 3,
  },
  body: { flex: 1, paddingHorizontal: 11, paddingTop: 10, paddingBottom: 11 },
  name: { fontSize: 13, lineHeight: 17, minHeight: 34, marginBottom: 6, letterSpacing: -0.1 },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 16, marginBottom: 8 },
  rateTxt: { fontSize: 11.5, color: C.ink3 },
  foot: { marginTop: 'auto', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  was: { fontSize: 11, color: C.ink3, textDecorationLine: 'line-through' },
  price: { fontFamily: 'Manrope_700Bold', fontSize: 17, letterSpacing: -0.4, color: C.ink },
  unit: { fontSize: 11, color: C.ink3, fontFamily: 'PlusJakartaSans_500Medium', letterSpacing: 0 },
  add: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: C.brandSoft, borderWidth: 1,
    borderColor: 'rgba(123,79,255,0.2)', alignItems: 'center', justifyContent: 'center',
  },
  stepper: {
    height: 36, borderRadius: R.pill, borderWidth: 1, borderColor: C.brand, backgroundColor: C.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4,
  },
  stepBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brandSoft },
});
