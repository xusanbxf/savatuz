/* Mahsulot rasmlari galereyasi — saytdagi ImageSwiper (index.html) bilan bir xil mantiq:
   - suring yoki kichik rasmni bosing — shu rasm "tanlangan ko'rinish" bo'ladi (onSelect)
   - tashqaridan (rang tanlagichdan) selectedImg o'zgarsa, galereya shu rasmga o'tadi
   - rasmni bossangiz — to'liq ekranli ko'rish (ImageViewer) */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { C, R } from '../../theme';
import { Product } from '../../lib/pricing';
import { ProductImage, Txt } from '../ui';
import { Icons } from '../../lib/icons';
import { ImageViewer } from './ImageViewer';

type Props = {
  p: Product;
  imgs: string[];
  startIndex: number;
  selectedImg: string | null;
  onSelect: (url: string, i: number) => void;
  pct: number;
  title: string;
};

const THUMB = 64;
const THUMB_GAP = 8;

export function ImageGallery({ p, imgs, startIndex, selectedImg, onSelect, pct, title }: Props) {
  const { width } = useWindowDimensions();
  const total = imgs.length;
  const [idx, setIdx] = useState(startIndex > 0 && startIndex < total ? startIndex : 0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const selRef = useRef(selectedImg);
  selRef.current = selectedImg;
  const listRef = useRef<FlatList<string>>(null);
  const thumbsRef = useRef<FlatList<string>>(null);

  const scrollMain = useCallback((i: number, animated: boolean) => {
    try { listRef.current?.scrollToIndex({ index: i, animated }); } catch { /* ro'yxat hali chizilmagan */ }
  }, []);

  // Tashqaridan (rang/ko'rinish tanlagichidan) rasm tanlansa — galereya shu rasmga o'tadi
  useEffect(() => {
    if (!selectedImg) return;
    const i = imgs.indexOf(selectedImg);
    if (i >= 0 && i !== idxRef.current) {
      setIdx(i);
      scrollMain(i, true);
    }
  }, [selectedImg, imgs, scrollMain]);

  // Faol kichik rasm ko'rinib tursin
  useEffect(() => {
    if (total <= 1) return;
    try { thumbsRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 }); } catch {}
  }, [idx, total]);

  const goTo = useCallback((i: number, scroll: boolean) => {
    if (i < 0 || i >= total) return;
    setIdx(i);
    if (scroll) scrollMain(i, true);
    if (imgs[i] !== selRef.current) onSelect(imgs[i], i);
  }, [total, imgs, onSelect, scrollMain]);

  // Surish paytida nuqtalar darhol yangilansin
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i >= 0 && i < total && i !== idxRef.current) setIdx(i);
  }, [width, total]);

  // Surish tugaganda — shu rasm tanlanadi (saytdagi goTo kabi)
  const onMomentumEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i < 0 || i >= total) return;
    setIdx(i);
    if (imgs[i] !== selRef.current) onSelect(imgs[i], i);
  }, [width, total, imgs, onSelect]);

  const onViewerIndex = useCallback((i: number) => {
    goTo(i, false);
    scrollMain(i, false);
  }, [goTo, scrollMain]);

  return (
    <View>
      <View style={{ width, height: width, backgroundColor: C.surface2 }}>
        {total === 0 ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: p.tile || C.surface2, alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
            <Txt weight="display" style={{ fontSize: 22, color: p.accent || C.brand, textAlign: 'center' }}>{title.toLowerCase()}</Txt>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={imgs}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(u, i) => i + '|' + u}
            initialScrollIndex={idx}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onScroll={onScroll}
            scrollEventThrottle={32}
            onMomentumScrollEnd={onMomentumEnd}
            initialNumToRender={2}
            windowSize={3}
            maxToRenderPerBatch={2}
            removeClippedSubviews
            renderItem={({ item }) => (
              <Pressable onPress={() => setZoomOpen(true)} accessibilityRole="imagebutton" accessibilityLabel={title}>
                <ProductImage p={p} uri={item} style={{ width, height: width }} />
              </Pressable>
            )}
          />
        )}

        {pct > 0 ? (
          <View style={st.badge} pointerEvents="none">
            <Txt weight="bold" style={{ color: '#fff', fontSize: 14 }}>−{pct}%</Txt>
          </View>
        ) : null}

        {total > 1 ? (
          <View style={st.counter} pointerEvents="none">
            <Txt weight="semibold" style={{ color: '#fff', fontSize: 12 }}>{idx + 1} / {total}</Txt>
          </View>
        ) : null}
      </View>

      {total > 1 ? (
        <>
          <View style={st.dots}>
            {imgs.length <= 12 ? imgs.map((_, i) => (
              <Pressable key={i} hitSlop={6} onPress={() => goTo(i, true)}>
                <View style={[st.dot, i === idx && st.dotOn]} />
              </Pressable>
            )) : null}
          </View>
          <FlatList
            ref={thumbsRef}
            data={imgs}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyExtractor={(u, i) => 't' + i + '|' + u}
            contentContainerStyle={{ paddingHorizontal: 16, gap: THUMB_GAP }}
            getItemLayout={(_, i) => ({ length: THUMB + THUMB_GAP, offset: 16 + (THUMB + THUMB_GAP) * i, index: i })}
            style={{ marginTop: 10, flexGrow: 0 }}
            renderItem={({ item, index }) => {
              const isSel = selectedImg === item;
              return (
                <Pressable onPress={() => goTo(index, true)} accessibilityLabel={String(index + 1)}
                  style={[st.thumb, index === idx && st.thumbOn, isSel && st.thumbSel]}>
                  <ProductImage p={p} uri={item} style={StyleSheet.absoluteFill} />
                  {isSel ? (
                    <View style={st.thumbSelOverlay}><Icons.check size={18} color="#12a150" strokeWidth={3} /></View>
                  ) : null}
                </Pressable>
              );
            }}
          />
        </>
      ) : null}

      {total > 0 ? (
        <ImageViewer visible={zoomOpen} imgs={imgs} index={idx} onIndexChange={onViewerIndex} onClose={() => setZoomOpen(false)} />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  badge: {
    position: 'absolute', top: 12, left: 12, backgroundColor: C.hot,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: R.pill,
  },
  counter: {
    position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(20,20,30,0.55)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, marginTop: 10, minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.line },
  dotOn: { width: 18, backgroundColor: C.brand },
  thumb: {
    width: THUMB, height: THUMB, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: C.line,
    backgroundColor: C.surface2,
  },
  thumbOn: { borderColor: C.brand },
  thumbSel: { borderColor: '#12a150', borderWidth: 2.5 },
  thumbSelOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(18,161,80,0.18)', alignItems: 'center', justifyContent: 'center',
  },
});
