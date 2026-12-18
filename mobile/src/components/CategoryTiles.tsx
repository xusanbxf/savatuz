/* Katta kategoriya plitkalari (saytdagi bilan bir xil): chapda 3D uslubdagi rasm, o'ngda nom, och kulrang fon,
   gorizontal aylantiriladi. Katalogda tanlangani binafsha bo'ladi. Rasmlar: assets/cat (saytning img/cat bilan bir xil). */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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

export function CategoryTiles({ selected, onPick, padding, bleed }: { selected?: string; onPick: (id: string) => void; padding: number; bleed?: boolean }) {
  const { lang } = useStore();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: padding, gap: 10 }} style={bleed ? { marginHorizontal: -padding } : undefined}>
      {CATS.map((c) => {
        const on = selected === c.id;
        return (
          <Pressable key={c.id} onPress={() => onPick(c.id)} accessibilityRole="button" accessibilityLabel={c[lang]}
            accessibilityState={selected !== undefined ? { selected: on } : undefined}
            style={({ pressed }) => [st.tile, on && st.tileOn, pressed && { transform: [{ scale: 0.97 }] }]}>
            <View style={st.pic}>
              {PICS[c.id] ? <Image source={PICS[c.id]} style={st.img} contentFit="contain" /> : null}
            </View>
            <Txt weight="bold" numberOfLines={2} style={[st.name, on && { color: '#fff' }]}>{c[lang]}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  tile: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 140, height: 66, paddingLeft: 8, paddingRight: 18,
    borderRadius: 18, backgroundColor: '#F2F1F6',
  },
  tileOn: {
    backgroundColor: C.brand,
    shadowColor: C.brand, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 5,
  },
  pic: { width: 50, height: 50 },
  img: { width: 50, height: 50 },
  name: { fontSize: 14.5, lineHeight: 18, color: C.ink },
});
