/* Katta kategoriya plitkalari (saytdagi bilan bir xil): chapda 3D uslubdagi rasm, o'ngda nom, och kulrang fon,
   gorizontal aylantiriladi. Katalogda tanlangani binafsha bo'ladi. Rasmlar: assets/cat (saytning img/cat bilan bir xil). */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useStore } from '../state/store';
import { C } from '../theme';
import { CATS } from '../lib/pricing';
import { Txt } from './ui';

const PICS: Record<string, any> = {
  all: require('../../assets/cat/all.webp'),
  tech: require('../../assets/cat/tech.webp'),
  fashion: require('../../assets/cat/fashion.webp'),
  shoes: require('../../assets/cat/shoes.webp'),
  home: require('../../assets/cat/home.webp'),
};

export function CategoryTiles({ selected, onPick, padding }: { selected?: string; onPick: (id: string) => void; padding: number; bleed?: boolean }) {
  const { lang } = useStore();
  // Husan: yonga surilishi g'alati — 5 tasi bir qatorda, hammasi to'liq ko'rinadi (rasm tepada, nom pastda)
  return (
    <View style={[st.row, { paddingHorizontal: padding }]}>
      {CATS.map((c) => {
        const on = selected === c.id;
        return (
          <Pressable key={c.id} onPress={() => onPick(c.id)} accessibilityRole="button" accessibilityLabel={c[lang]}
            accessibilityState={selected !== undefined ? { selected: on } : undefined}
            style={({ pressed }) => [st.tile, on && st.tileOn, pressed && { transform: [{ scale: 0.96 }] }]}>
            {PICS[c.id] ? <Image source={PICS[c.id]} style={st.img} contentFit="contain" /> : <View style={st.img} />}
            <Txt weight="bold" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[st.name, on && { color: '#fff' }]}>{c[lang]}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 7 },
  tile: {
    flex: 1, minWidth: 0, alignItems: 'center', paddingTop: 8, paddingBottom: 7, paddingHorizontal: 2,
    borderRadius: 16, backgroundColor: '#F2F1F6',
  },
  tileOn: {
    backgroundColor: C.brand,
    shadowColor: C.brand, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 5,
  },
  img: { width: 44, height: 44, marginBottom: 4 },
  name: { fontSize: 11.5, lineHeight: 14, color: C.ink, textAlign: 'center', minHeight: 28 },
});
