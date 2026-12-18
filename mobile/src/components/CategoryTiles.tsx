/* Katta kategoriya plitkalari: chapda rasm (o'z mahsulotlarimizdan), o'ngda nom, och kulrang fon, gorizontal aylantiriladi */
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useStore } from '../state/store';
import { C } from '../theme';
import { Icons } from '../lib/icons';
import { CATS, Product } from '../lib/pricing';
import { ProductImage, Txt } from './ui';

const TINT: Record<string, string> = { all: '#7b4fff', tech: '#2f7bf5', shoes: '#f27a1a', fashion: '#e0457b', home: '#14a06b' };
const ICON: Record<string, keyof typeof Icons> = { all: 'cat_all', tech: 'cat_tech', shoes: 'cat_shoes', fashion: 'cat_fashion', home: 'cat_home' };

const hasPhoto = (p: Product) => !!(p.image_url || (p.image_urls && p.image_urls[0]));

/** Har kategoriya uchun eng ko'p sotilgan, rasmi bor mahsulot */
function usePictures(products: Product[]) {
  return useMemo(() => {
    const best: Record<string, Product> = {};
    for (const p of products) {
      if (!hasPhoto(p)) continue;
      const cur = best[p.cat];
      if (!cur || (p.hit && !cur.hit) || ((!!p.hit === !!cur.hit) && (p.sold || 0) > (cur.sold || 0))) best[p.cat] = p;
    }
    return best;
  }, [products]);
}

export function CategoryTiles({ selected, onPick, padding, bleed }: { selected?: string; onPick: (id: string) => void; padding: number; bleed?: boolean }) {
  const { lang, products } = useStore();
  const pics = usePictures(products);
  const mix = ['tech', 'fashion', 'shoes', 'home'].map((id) => pics[id]).filter(Boolean) as Product[];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: padding, gap: 10 }} style={bleed ? { marginHorizontal: -padding } : undefined}>
      {CATS.map((c) => {
        const on = selected === c.id;
        const tint = TINT[c.id] || C.brand;
        const Ic = Icons[ICON[c.id] || 'box'];
        const pic = c.id === 'all' ? null : pics[c.id];
        return (
          <Pressable key={c.id} onPress={() => onPick(c.id)} accessibilityRole="button" accessibilityLabel={c[lang]}
            accessibilityState={selected !== undefined ? { selected: on } : undefined}
            style={({ pressed }) => [st.tile, on && st.tileOn, pressed && { transform: [{ scale: 0.97 }] }]}>
            <View style={st.pic}>
              {c.id === 'all' && mix.length >= 4 ? (
                <View style={st.grid}>
                  {mix.slice(0, 4).map((p) => <ProductImage key={p.id} p={p} style={st.gridImg} />)}
                </View>
              ) : pic ? (
                <ProductImage p={pic} style={StyleSheet.absoluteFill} />
              ) : (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: tint + '21', alignItems: 'center', justifyContent: 'center' }]}>
                  <Ic size={24} color={tint} strokeWidth={1.8} />
                </View>
              )}
            </View>
            <Txt weight="semibold" numberOfLines={2} style={[st.name, on && { color: C.brand }]}>{c[lang]}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  tile: {
    flexDirection: 'row', alignItems: 'center', gap: 12, width: 152, height: 66, paddingLeft: 8, paddingRight: 12,
    borderRadius: 18, backgroundColor: '#EFEEF0', borderWidth: 2, borderColor: 'transparent',
  },
  tileOn: { borderColor: C.brand, backgroundColor: '#F1ECFF' },
  pic: { width: 50, height: 50, borderRadius: 13, overflow: 'hidden', backgroundColor: '#fff' },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  gridImg: { width: '50%', height: '50%' },
  name: { flex: 1, minWidth: 0, fontSize: 14.5, lineHeight: 18, color: C.ink },
});
