/* To'liq ekranli rasm ko'rish (saytdagi img-zoom-overlay): surib o'tish, hisoblagich, yopish.
   iPhone'da ikki barmoq bilan kattalashtirsa bo'ladi (ScrollView zoom). */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { imgUrl } from '../../lib/config';
import { Icons } from '../../lib/icons';
import { Txt } from '../ui';

type Props = {
  visible: boolean;
  imgs: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
};

export function ImageViewer({ visible, imgs, index, onIndexChange, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const total = imgs.length;
  const [cur, setCur] = useState(index);
  const listRef = useRef<FlatList<string>>(null);

  // Har safar ochilganda — galereyadagi rasmdan boshlanadi
  useEffect(() => { if (visible) setCur(index); }, [visible, index]);

  const onMomentumEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i < 0 || i >= total) return;
    setCur(i);
    onIndexChange(i);
  }, [width, total, onIndexChange]);

  const step = (d: number) => {
    if (total <= 1) return;
    const i = (cur + d + total) % total; // saytdagidek: oxiridan boshiga aylanadi
    setCur(i);
    onIndexChange(i);
    try { listRef.current?.scrollToIndex({ index: i, animated: true }); } catch {}
  };

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={st.root}>
        {visible ? (
          <FlatList
            ref={listRef}
            data={imgs}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(u, i) => 'z' + i + '|' + u}
            initialScrollIndex={Math.min(Math.max(index, 0), Math.max(total - 1, 0))}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={onMomentumEnd}
            initialNumToRender={1}
            windowSize={3}
            renderItem={({ item }) => (
              <ScrollView
                style={{ width, height }}
                contentContainerStyle={{ width, height, alignItems: 'center', justifyContent: 'center' }}
                maximumZoomScale={Platform.OS === 'ios' ? 3 : 1}
                minimumZoomScale={1}
                centerContent
                bouncesZoom
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
              >
                <Image source={{ uri: imgUrl(item) }} style={{ width, height: height - insets.top - insets.bottom - 40 }}
                  contentFit="contain" cachePolicy="memory-disk" transition={120} />
              </ScrollView>
            )}
          />
        ) : null}

        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Yopish"
          style={[st.round, { top: insets.top + 10, right: 14 }]}>
          <Icons.x size={20} color="#fff" strokeWidth={2.2} />
        </Pressable>

        {total > 1 ? (
          <>
            <Pressable onPress={() => step(-1)} hitSlop={8} accessibilityLabel="Oldingi" style={[st.nav, { left: 10, top: height / 2 - 22 }]}>
              <Icons.back size={20} color="#fff" strokeWidth={2.2} />
            </Pressable>
            <Pressable onPress={() => step(1)} hitSlop={8} accessibilityLabel="Keyingi" style={[st.nav, { right: 10, top: height / 2 - 22 }]}>
              <Icons.arrow size={20} color="#fff" strokeWidth={2.2} />
            </Pressable>
            <View pointerEvents="none" style={[st.counter, { bottom: insets.bottom + 20 }]}>
              <Txt weight="semibold" style={{ color: '#fff', fontSize: 13 }}>{cur + 1} / {total}</Txt>
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(10,10,15,0.96)' },
  round: {
    position: 'absolute', width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center', justifyContent: 'center',
  },
  nav: {
    position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  counter: {
    position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999,
  },
});
