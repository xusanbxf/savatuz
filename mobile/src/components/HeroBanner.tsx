/* Bosh sahifa banneri (saytdagi yangi banner bilan bir xil): avval sovg'a slaydi, keyin Savat slaydi,
   keyin mahsulotlar (qishki narsalar oldinda). Har 5 soniyada keyingisiga o'tadi, oxiridan birinchisiga aylanadi,
   barmoq bilan surilayotganda, boshqa sahifa ochiq yoki ilova fonda bo'lsa to'xtaydi. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, AppState, FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, StyleSheet,
  useWindowDimensions, View,
} from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, CATS, fmt, Product } from '../lib/pricing';
import { Icons } from '../lib/icons';
import { ProductImage, Txt } from './ui';

export type Slide = { kind: 'gift'; key: string } | { kind: 'brand'; key: string; pics: Product[] } | { kind: 'product'; key: string; p: Product };

const GIFT = require('../../assets/cat/gift.webp');
const AUTO_MS = 5000;
const H = 200;

// Saytdagi BANNER_BG ranglari (125° gradient)
const BG: [string, string, string][] = [
  ['#0b1a4a', '#23338f', '#5a49d6'],
  ['#0a2e4f', '#145a8c', '#3f9ad6'],
  ['#2a1466', '#4b2bb8', '#7d6cf0'],
  ['#062f3a', '#0d6270', '#36a6b0'],
  ['#5a0f2a', '#a3203f', '#e0485a'],
  ['#101e3c', '#27427e', '#5d83c8'],
  ['#1e1452', '#3b2d9a', '#6e8cf0'],
];
const GIFT_BG: [string, string, string] = ['#4a0a1f', '#a01a3a', '#e0485a'];

const WINTER = /qish|sharf|qo'lqop|kurtka|shapka|issiq|jun|palto|termo|ugg|etik/i;

/** Banner slaydlari: sovg'a, Savat, keyin mahsulotlar (qishkilar oldinda) */
export function makeSlides(items: Product[]): Slide[] {
  const sorted = items.filter((p) => WINTER.test(p.name.uz || '')).concat(items.filter((p) => !WINTER.test(p.name.uz || '')));
  const out: Slide[] = [{ kind: 'gift', key: 'gift' }];
  if (sorted.length >= 3) out.push({ kind: 'brand', key: 'brand', pics: sorted.slice(0, 3) });
  return out.concat(sorted.map((p) => ({ kind: 'product' as const, key: 'p' + p.id, p })));
}

const FLAKE = 'M12 12L12 2M12 5.8l1.67-2M12 5.8l-1.67-2M12 8.6l1.16-1.38M12 8.6l-1.16-1.38M12 12L3.34 7M6.63 8.9l-.89-2.44M6.63 8.9l-2.56.45M9.06 10.3l-.62-1.69M9.06 10.3l-1.78.31M12 12l-8.66 5M6.63 15.1l-2.56-.45M6.63 15.1l-.89 2.44M9.06 13.7l-1.78-.31M9.06 13.7l-.62 1.69M12 12v10M12 18.2l-1.67 1.99M12 18.2l1.67 1.99M12 15.4l-1.16 1.38M12 15.4l1.16 1.38M12 12l8.66 5M17.37 15.1l.89 2.44M17.37 15.1l2.56-.45M14.94 13.7l.62 1.69M14.94 13.7l1.78-.31M12 12l8.66-5M17.37 8.9l2.56.45M17.37 8.9l.89-2.44M14.94 10.3l1.78.31M14.94 10.3l.62-1.69';
const SNOW = [[18, 26, 1.3], [64, 120, 1], [104, 52, 1.5], [150, 160, 1], [196, 30, 1.2], [232, 96, 1.6], [280, 150, 1.1], [312, 40, 1], [346, 118, 1.4], [40, 176, 1.2], [176, 86, 0.9], [262, 186, 1]];

/** Fon: gradient, ikki yumshoq doira, qor parchalari, katta qor yulduzi va pastda qor uyumi */
function Backdrop({ w, colors, id }: { w: number; colors: [string, string, string]; id: string }) {
  return (
    <Svg width={w} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.75">
          <Stop offset="0" stopColor={colors[0]} />
          <Stop offset="0.52" stopColor={colors[1]} />
          <Stop offset="1" stopColor={colors[2]} />
        </LinearGradient>
      </Defs>
      <Rect width={w} height={H} fill={`url(#${id})`} />
      <Circle cx={w - 10} cy={-20} r={130} fill="#fff" fillOpacity={0.08} />
      <Circle cx={w * 0.62} cy={H + 50} r={80} fill="#fff" fillOpacity={0.06} />
      {SNOW.map(([x, y, r], i) => <Circle key={i} cx={(x / 360) * w} cy={y} r={r} fill="#fff" fillOpacity={0.75} />)}
      <G transform={`translate(${w * 0.4} ${-22}) scale(3.7)`} opacity={0.14}>
        <Path d={FLAKE} stroke="#fff" strokeWidth={0.45} strokeLinecap="round" fill="none" />
      </G>
      <Path d={`M0 ${H - 18} C ${w * 0.1} ${H - 30}, ${w * 0.18} ${H - 12}, ${w * 0.28} ${H - 20} S ${w * 0.47} ${H - 30}, ${w * 0.58} ${H - 19} S ${w * 0.78} ${H - 8}, ${w * 0.88} ${H - 22} S ${w * 0.97} ${H - 24}, ${w} ${H - 19} V ${H} H 0 Z`} fill="#fff" fillOpacity={0.16} />
    </Svg>
  );
}

function Tag({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <View style={st.tag}>
      {icon}
      <Txt weight="bold" style={st.tagTxt} numberOfLines={1}>{children}</Txt>
    </View>
  );
}

function Cta({ label }: { label: string }) {
  return (
    <View style={st.cta}>
      <Txt weight="bold" numberOfLines={1} style={{ color: '#1d1240', fontSize: 12.5, flexShrink: 1 }}>{label}</Txt>
      <Icons.arrow size={15} color="#1d1240" strokeWidth={2.2} />
    </View>
  );
}

const Sparkle = ({ size, style }: { size: number; style: any }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" style={style} pointerEvents="none">
    <Path d="M12 1.5 13.6 10.4 22.5 12 13.6 13.6 12 22.5 10.4 13.6 1.5 12 10.4 10.4z" fill="#fff" />
  </Svg>
);

const SmallFlake = () => (
  <Svg width={11} height={11} viewBox="0 0 24 24"><Path d={FLAKE} stroke="#fff" strokeWidth={2} strokeLinecap="round" fill="none" /></Svg>
);

function SlideView({ s, k, w, onPress }: { s: Slide; k: number; w: number; onPress: (s: Slide) => void }) {
  const { t, lang } = useStore();
  const T = t as any;
  let body: React.ReactNode; let colors = BG[0]; let label = '';
  if (s.kind === 'gift') {
    colors = GIFT_BG; label = T.bonus_t;
    body = (
      <>
        <View style={st.text}>
          <Tag icon={<SmallFlake />}>{T.bonus_tag}</Tag>
          <Txt weight="displayX" style={st.h} numberOfLines={3}>{T.bonus_t}</Txt>
          <Cta label={T.bonus_btn} />
        </View>
        <View style={st.pics}>
          {/* Sovg'a orqasida iliq yorug'lik (saytdagi bn-gift-1) */}
          <Svg width={150} height={150} style={{ position: 'absolute', left: -19, top: -19 }} pointerEvents="none">
            <Defs>
              <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#ffecc8" stopOpacity={0.55} />
                <Stop offset="0.55" stopColor="#ffc8a0" stopOpacity={0.18} />
                <Stop offset="1" stopColor="#ffc8a0" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={75} cy={75} r={75} fill="url(#glow)" />
          </Svg>
          <Image source={GIFT} style={st.gift} contentFit="contain" />
          <Sparkle style={{ position: 'absolute', top: 6, left: 22 }} size={16} />
          <Sparkle style={{ position: 'absolute', top: 0, right: 14 }} size={11} />
        </View>
      </>
    );
  } else if (s.kind === 'brand') {
    const [a, b] = String(t.hero_title || '').split('\n').map((x) => x.trim());
    label = a + ' ' + (b || '');
    body = (
      <>
        <View style={st.text}>
          <Tag icon={<SmallFlake />}>SAVAT.UZ</Tag>
          <Txt weight="displayX" style={[st.h, { fontSize: 20 }]} numberOfLines={3}>{a}{b ? '\n' + b : ''}</Txt>
          <Cta label={T.cat_go} />
        </View>
        <View style={st.pics}>
          {s.pics.map((q, i) => (
            <View key={q.id} style={[st.pic, TRIO[i]]}>
              <ProductImage p={q} style={st.picImg} />
            </View>
          ))}
        </View>
      </>
    );
  } else {
    const p = s.p; const b = breakdown(p);
    const cat = CATS.find((c) => c.id === p.cat);
    colors = BG[1 + (Math.max(k, 0) % (BG.length - 1))]; label = p.name[lang];
    body = (
      <>
        <View style={st.text}>
          {p.hit ? <Tag icon={<Icons.flame size={11} color="#fff" />}>{t.hero_kicker}</Tag> : cat ? <Tag>{cat[lang]}</Tag> : null}
          <Txt weight="displayX" style={[st.h, { fontSize: 17.5, lineHeight: 21 }]} numberOfLines={3}>{p.name[lang]}</Txt>
          <Txt weight="displayX" style={st.price} numberOfLines={1}>{fmt(b.price)}<Txt weight="bold" style={st.unit}> {t.unit}</Txt></Txt>
          <Cta label={T.view_btn} />
        </View>
        <View style={st.pics}>
          <View style={[st.pic, st.solo]}><ProductImage p={p} style={st.picImg} /></View>
        </View>
      </>
    );
  }
  return (
    <Pressable style={[st.slide, { width: w }]} onPress={() => onPress(s)} accessibilityRole="button" accessibilityLabel={label}>
      <Backdrop w={w} colors={colors} id={'g' + s.key} />
      {body}
    </Pressable>
  );
}

const TRIO = [
  { width: 72, height: 72, left: 0, top: 2, transform: [{ rotate: '-7deg' }], zIndex: 2 },
  { width: 66, height: 66, right: 0, top: 0, transform: [{ rotate: '6deg' }], zIndex: 1 },
  { width: 66, height: 66, left: 28, bottom: 0, transform: [{ rotate: '2deg' }], zIndex: 3 },
] as const;

export function HeroBanner({ slides, pad, onOpen }: { slides: Slide[]; pad: number; onOpen: (s: Slide) => void }) {
  const { route } = useNav();
  const { width } = useWindowDimensions();
  const slideW = width - pad * 2;
  const n = slides.length;
  const listRef = useRef<FlatList<Slide>>(null);
  const [idx, setIdx] = useState(0);
  const idxRef = useRef(0); idxRef.current = idx;
  const [dragging, setDragging] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const a = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const b = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => { a.remove(); b.remove(); };
  }, []);

  // Cheksiz aylanish: oxiriga birinchisining, boshiga oxirgisining nusxasi qo'yiladi
  const loop = n > 1;
  const data = useMemo(() => (loop ? [{ ...slides[n - 1], key: slides[n - 1].key + '-c0' } as Slide, ...slides, { ...slides[0], key: slides[0].key + '-c1' } as Slide] : slides), [slides, n, loop]);
  const base = loop ? 1 : 0;
  const jumpTo = useCallback((pos: number) => listRef.current?.scrollToOffset({ offset: pos * slideW, animated: false }), [slideW]);

  // Ro'yxat o'zgarsa — doim sovg'a slaydidan boshlaymiz
  const ready = useRef(false);
  const sig = slides.map((s) => s.key).join(',');
  useEffect(() => {
    ready.current = false;
    setIdx(0);
    jumpTo(base);
    const id = setTimeout(() => { jumpTo(base); ready.current = true; }, 250);
    return () => clearTimeout(id);
  }, [sig, base, jumpTo]);

  const go = useCallback((k: number) => {
    if (!n) return;
    const next = ((k % n) + n) % n;
    setIdx(next);
    const pos = loop ? Math.max(-1, Math.min(n, k)) + 1 : next;
    listRef.current?.scrollToOffset({ offset: pos * slideW, animated: true });
  }, [n, slideW, loop]);

  // Har 5 soniyada keyingisi; surilayotganda, boshqa sahifa ochiq yoki ilova fonda bo'lsa to'xtaydi.
  // idx o'zgarganda taymer qaytadan boshlanadi — qo'lda surgandan keyin ham to'liq 5 soniya turadi
  useEffect(() => {
    if (n < 2 || dragging || reduceMotion || !active || route) return;
    const id = setTimeout(() => go(idxRef.current + 1), AUTO_MS);
    return () => clearTimeout(id);
  }, [n, dragging, reduceMotion, active, route, go, idx]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!loop || !ready.current) return;
    const x = e.nativeEvent.contentOffset.x;
    if (x >= (n + 1) * slideW - 1) { jumpTo(1); setIdx(0); }
    else if (x <= 1 && x >= -50) { jumpTo(n); setIdx(n - 1); }
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const pos = Math.round(e.nativeEvent.contentOffset.x / slideW);
    if (!loop) { if (pos >= 0 && pos < n) setIdx(pos); return; }
    if (pos >= n + 1) { jumpTo(1); setIdx(0); }
    else if (pos <= 0) { jumpTo(n); setIdx(n - 1); }
    else setIdx(pos - 1);
  };

  return (
    <View style={{ paddingHorizontal: pad, marginTop: 12 }}>
      <View style={st.card}>
        <FlatList
          ref={listRef}
          data={data}
          keyExtractor={(s) => s.key}
          horizontal
          initialScrollIndex={base}
          contentOffset={{ x: base * slideW, y: 0 }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          getItemLayout={(_, i) => ({ length: slideW, offset: slideW * i, index: i })}
          onScrollBeginDrag={() => setDragging(true)}
          onScrollEndDrag={() => setDragging(false)}
          onMomentumScrollEnd={onEnd}
          renderItem={({ item, index }) => <SlideView s={item} k={index - base} w={slideW} onPress={onOpen} />}
        />
        {n > 1 ? (
          <View style={st.dots} pointerEvents="box-none">
            {slides.map((s, k) => (
              <Pressable key={s.key} onPress={() => go(k)} hitSlop={6} accessibilityLabel={String(k + 1)}>
                <View style={[st.dot, k === idx && st.dotOn]} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function HeroBannerSkeleton({ pad }: { pad: number }) {
  return <View style={{ marginHorizontal: pad, marginTop: 12, height: H, borderRadius: 20, backgroundColor: '#ECEAF2' }} />;
}

const st = StyleSheet.create({
  card: {
    height: H, borderRadius: 20, overflow: 'hidden', backgroundColor: '#0b1a4a',
    shadowColor: '#0b1a4a', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 12 }, elevation: 6,
  },
  slide: { height: H, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 14, gap: 10, overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, paddingBottom: 6 },
  tag: {
    flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', marginBottom: 8,
  },
  tagTxt: { color: '#fff', fontSize: 9.5, letterSpacing: 0.9, textTransform: 'uppercase' },
  h: { color: '#fff', fontSize: 21, lineHeight: 25, letterSpacing: -0.6, marginBottom: 12 },
  price: { color: '#fff', fontSize: 20, marginTop: -4, marginBottom: 10 },
  unit: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', height: 34, paddingHorizontal: 14, borderRadius: 17,
    backgroundColor: '#fff',
  },
  pics: { width: 112, height: 112 },
  gift: { position: 'absolute', width: 128, height: 128, left: -6, top: -8 },
  pic: { position: 'absolute', backgroundColor: '#fff', borderRadius: 14, padding: 3, shadowColor: '#000014', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 10 }, elevation: 5 },
  solo: { left: 4, top: 4, right: 4, bottom: 4, transform: [{ rotate: '3deg' }] },
  picImg: { flex: 1, borderRadius: 11, overflow: 'hidden' },
  dots: { position: 'absolute', left: 0, right: 0, bottom: 9, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { width: 18, backgroundColor: '#fff' },
});
