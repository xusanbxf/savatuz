/* Bosh sahifa — saytdagi bosh sahifa (Header, Hero/HeroShowcase "Haftaning hiti", Cats, mahsulotlar, Why). */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, AppState, FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, RefreshControl,
  ScrollView, ScrollViewInstance, StyleSheet, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, CATS, fmt, Product } from '../lib/pricing';
import { Icons } from '../lib/icons';
import { Btn, EmptyState, ProductImage, Skeleton, Txt } from '../components/ui';
import ProductCard, { ProductCardSkeleton, SearchIcon } from '../components/ProductCard';
import { C, R, shadow1, shadowBrand } from '../theme';

const PAD = 14;
const GAP = 10;
const REC_COUNT = 10;

// Saytdagi Cats: har kategoriyaning o'z rangi
export const CAT_TINT: Record<string, string> = { all: '#7b4fff', tech: '#2f7bf5', shoes: '#f27a1a', fashion: '#e0457b', home: '#14a06b' };
export const CAT_ICON: Record<string, keyof typeof Icons> = { all: 'cat_all', tech: 'cat_tech', shoes: 'cat_shoes', fashion: 'cat_fashion', home: 'cat_home' };

// Sayt tarjimalarida yo'q matnlar (xato holati)
const ERR_TXT = {
  uz: { t: "Mahsulotlarni yuklab bo'lmadi", d: "Internetni tekshirib, qayta urinib ko'ring.", retry: "Qayta urinish" },
  ru: { t: 'Не удалось загрузить товары', d: 'Проверьте интернет и попробуйте ещё раз.', retry: 'Повторить' },
};

/** Sayt logotipi: binafsha gradientli kvadrat ichida savat belgisi */
export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size * 0.29, overflow: 'hidden' }, shadowBrand]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="bm" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#7B4FFF" />
            <Stop offset="1" stopColor="#a855f7" />
          </LinearGradient>
        </Defs>
        <Rect width={size} height={size} rx={size * 0.29} fill="url(#bm)" />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Icons.basket size={size * 0.71} />
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const { t, lang, products, productsLoading, productsError, reloadProducts } = useStore();
  const { navigate, setTab, setMenuOpen, scrollTopSignal } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: true }); }, [scrollTopSignal]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await reloadProducts(); } finally { setRefreshing(false); }
  }, [reloadProducts]);

  // Saytdagi App(): featured — "hit" lardan tasodifiy bittasi; heroList — rasmli hitlar + eng katta chegirmalilar, 6 ta
  const featured = useMemo(() => {
    if (!products.length) return null;
    const pool = products.filter((p) => p.hit);
    const src = pool.length ? pool : products;
    return src[Math.floor(Math.random() * src.length)];
  }, [products]);
  const heroList = useMemo(() => {
    const withImg = products.filter((p) => p.image_url || (p.image_urls && p.image_urls.length));
    const hits = withImg.filter((p) => p.hit);
    const rest = withImg.filter((p) => !p.hit).sort((a, b) => breakdown(b).pct - breakdown(a).pct);
    const out = hits.concat(rest).slice(0, 6);
    if (featured && out.indexOf(featured) > 0) { out.splice(out.indexOf(featured), 1); out.unshift(featured); }
    return out.length ? out : featured ? [featured] : [];
  }, [products, featured]);

  const rec = useMemo(() => products.slice(0, REC_COUNT), [products]);
  const cardW = Math.floor((width - PAD * 2 - GAP) / 2);
  const loading = productsLoading && !products.length;
  const failed = !productsLoading && productsError && !products.length;
  const E = ERR_TXT[lang] || ERR_TXT.uz;
  const openProduct = (p: Product) => navigate({ name: 'product', params: { id: p.id } });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Sarlavha: logo, menyu, qidiruv */}
      <View style={[st.header, { paddingTop: insets.top + 8 }]}>
        <View style={st.brandRow}>
          <Pressable style={st.brand} onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })} accessibilityRole="header">
            <BrandMark />
            <View style={{ flexShrink: 1 }}>
              <Txt style={st.brandName} numberOfLines={1}>SAVAT<Txt style={[st.brandName, { color: C.brand }]}>.UZ</Txt></Txt>
              <Txt weight="medium" numberOfLines={1} style={st.brandTag}>{t.tag}</Txt>
            </View>
          </Pressable>
          <Pressable onPress={() => setMenuOpen(true)} hitSlop={8} style={st.menuBtn} accessibilityRole="button" accessibilityLabel={t.menu}>
            <Icons.menu size={22} color={C.ink} />
          </Pressable>
        </View>
        <View style={st.searchRow}>
          <Pressable style={st.search} onPress={() => navigate({ name: 'search' })} accessibilityRole="search" accessibilityLabel={t.search}>
            <SearchIcon size={18} color={C.ink3} />
            <Txt numberOfLines={1} style={{ color: C.ink3, fontSize: 14, flex: 1 }}>{t.search}</Txt>
          </Pressable>
          <Pressable style={st.camBtn} onPress={() => navigate({ name: 'photoSearch' })} accessibilityRole="button"
            accessibilityLabel={lang === 'ru' ? 'Поиск по фото' : 'Rasm orqali qidirish'}>
            <Icons.camera size={21} color={C.brand} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.brand} colors={[C.brand]} />}
        showsVerticalScrollIndicator={false}
      >
        {failed ? (
          <EmptyState
            icon={<Icons.alert size={28} color={C.brand} />}
            title={E.t}
            text={E.d}
            action={<Btn title={E.retry} onPress={onRefresh} small style={{ marginTop: 8 }} />}
          />
        ) : null}

        {/* Haftaning hiti */}
        {loading ? <HeroSkeleton /> : heroList.length ? <HeroShowcase items={heroList} onView={openProduct} /> : null}

        {/* Kategoriyalar */}
        {!failed ? (
          <View style={{ paddingHorizontal: PAD, marginTop: 22 }}>
            <Txt style={st.secTitle}>{t.cats_title}</Txt>
            <View style={st.cats}>
              {CATS.map((c) => {
                const Ic = Icons[CAT_ICON[c.id] || 'box'];
                const tint = CAT_TINT[c.id] || C.brand;
                return (
                  <Pressable key={c.id} style={({ pressed }) => [st.cat, pressed && { borderColor: tint, transform: [{ scale: 0.97 }] }]}
                    onPress={() => setTab('catalog', { cat: c.id })} accessibilityRole="button" accessibilityLabel={c[lang]}>
                    <View style={[st.catIc, { backgroundColor: tint + '21' }]}><Ic size={21} color={tint} strokeWidth={1.8} /></View>
                    <Txt weight="semibold" numberOfLines={2} style={st.catTxt}>{c[lang]}</Txt>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Mahsulotlar */}
        {loading ? (
          <View style={{ paddingHorizontal: PAD, marginTop: 26 }}>
            <Skeleton style={{ height: 20, width: 180, marginBottom: 8 }} />
            <Skeleton style={{ height: 13, width: 110, marginBottom: 16 }} />
            {[0, 1].map((r) => (
              <View key={r} style={[st.row, { marginBottom: GAP }]}>
                <ProductCardSkeleton style={{ width: cardW, flex: 0 }} />
                <ProductCardSkeleton style={{ width: cardW, flex: 0 }} />
              </View>
            ))}
          </View>
        ) : rec.length ? (
          <View style={{ paddingHorizontal: PAD, marginTop: 26 }}>
            <View style={st.secHead}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt style={st.secTitle} numberOfLines={1}>{t.best_title}</Txt>
                <Txt style={st.secSub}>{products.length} {t.best_sub}</Txt>
              </View>
              <Pressable onPress={() => setTab('catalog', { cat: 'all' })} hitSlop={8} style={st.seeAll} accessibilityRole="link">
                <Txt weight="bold" style={{ color: C.brand, fontSize: 13.5 }}>{CATS[0][lang]}</Txt>
                <Icons.arrow size={16} color={C.brand} strokeWidth={2.2} />
              </Pressable>
            </View>
            {chunk(rec, 2).map((pair, i) => (
              <View key={i} style={[st.row, { marginBottom: GAP }]}>
                {pair.map((p) => <View key={p.id} style={{ width: cardW }}><ProductCard p={p} /></View>)}
                {pair.length < 2 ? <View style={{ width: cardW }} /> : null}
              </View>
            ))}
            {products.length > rec.length ? (
              <Pressable style={({ pressed }) => [st.moreBtn, pressed && { backgroundColor: C.brand }]}
                onPress={() => setTab('catalog', { cat: 'all' })} accessibilityRole="button">
                {({ pressed }) => (
                  <Txt weight="bold" style={{ color: pressed ? '#fff' : C.brand, fontSize: 14.5 }}>
                    {t.more_btn} <Txt weight="medium" style={{ color: pressed ? '#fff' : C.brand, opacity: 0.8, fontSize: 14 }}>· {products.length - rec.length} {t.more_left}</Txt>
                  </Txt>
                )}
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Nega SAVAT.UZ? */}
        <Why />
      </ScrollView>
    </View>
  );
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

/* ---- Haftaning hiti: avtomatik aylanadigan slayder (sayt: HeroShowcase) ---- */
function HeroShowcase({ items, onView }: { items: Product[]; onView: (p: Product) => void }) {
  const { t, lang } = useStore();
  const { route } = useNav();
  const { width } = useWindowDimensions();
  const slideW = width - PAD * 2 - 2; // kartaning 1px chegarasi ikki tomondan
  const n = items.length;
  const listRef = useRef<FlatList<Product>>(null);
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

  // Cheksiz aylanish: oxiriga birinchisining, boshiga oxirgisining nusxasi qo'yiladi.
  // Nusxaga yetganda ko'rinmas sakrash bilan haqiqiy slaydga o'tamiz — oxiridan birinchisiga to'g'ridan-to'g'ri o'tadi.
  const loop = n > 1;
  const data = useMemo(() => (loop ? [items[n - 1], ...items, items[0]] : items), [items, n, loop]);
  const base = loop ? 1 : 0; // haqiqiy 0-slayd qaysi o'rinda
  const jumpTo = useCallback((pos: number) => listRef.current?.scrollToOffset({ offset: pos * slideW, animated: false }), [slideW]);

  // Ro'yxat o'zgarsa (yangilash) — boshiga. Joylashuv tugamaguncha nusxaga sakrashni tekshirmaymiz
  const ready = useRef(false);
  useEffect(() => {
    ready.current = false;
    setIdx(0);
    jumpTo(base);
    const id = setTimeout(() => { jumpTo(base); ready.current = true; }, 250);
    return () => clearTimeout(id);
  }, [items, base, jumpTo]);

  const go = useCallback((k: number) => {
    if (!n) return;
    const next = ((k % n) + n) % n;
    setIdx(next);
    // k = n (oxiridan keyin) -> oxirgi nusxa; k = -1 -> boshdagi nusxa; keyin onScroll haqiqiysiga sakraydi
    const pos = loop ? Math.max(-1, Math.min(n, k)) + 1 : next;
    listRef.current?.scrollToOffset({ offset: pos * slideW, animated: true });
  }, [n, slideW, loop]);

  // Har 4 soniyada keyingisi (sayt kabi). Barmoq bilan surilayotganda, boshqa sahifa ochiq yoki ilova fonda bo'lsa — to'xtaydi
  useEffect(() => {
    if (n < 2 || dragging || reduceMotion || !active || route) return;
    const id = setInterval(() => go(idxRef.current + 1), 4000);
    return () => clearInterval(id);
  }, [n, dragging, reduceMotion, active, route, go]);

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
    <View style={{ paddingHorizontal: PAD, marginTop: 14 }}>
      <View style={st.kicker}>
        <View style={st.kickerDot} />
        <Txt weight="semibold" style={st.kickerTxt}>{t.hero_kicker}</Txt>
      </View>
      <View style={[st.heroCard, shadow1]}>
        <FlatList
          ref={listRef}
          data={data}
          keyExtractor={(p, i) => String(p.id) + '-' + i}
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
          renderItem={({ item: p }) => {
            const b = breakdown(p);
            return (
              <Pressable style={[st.slide, { width: slideW }]} onPress={() => onView(p)} accessibilityRole="button" accessibilityLabel={p.name[lang]}>
                <View style={st.heroMedia}>
                  <ProductImage p={p} style={StyleSheet.absoluteFill} />
                  {b.pct > 0 ? <View style={st.heroDisc}><Txt weight="bold" style={{ color: '#fff', fontSize: 11 }}>−{b.pct}%</Txt></View> : null}
                </View>
                <View style={st.heroBody}>
                  <Txt weight="semibold" numberOfLines={2} style={st.heroName}>{p.name[lang]}</Txt>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 6 }}>
                    {b.pct > 0 ? <Txt style={st.heroWas}>{fmt(b.market)}</Txt> : null}
                    <Txt numberOfLines={1} style={st.heroPrice}>{fmt(b.price)}<Txt weight="semibold" style={st.heroUnit}> {t.unit}</Txt></Txt>
                  </View>
                  {b.save > 0 ? (
                    <Txt weight="semibold" numberOfLines={1} style={st.heroSave}>{t.hero_save}: {fmt(b.save)} {t.unit}</Txt>
                  ) : null}
                  <View style={st.heroCta}>
                    <Txt weight="bold" numberOfLines={1} style={{ color: '#fff', fontSize: 12.5, flexShrink: 1 }}>{t.hero_cta}</Txt>
                    <Icons.arrow size={15} color="#fff" strokeWidth={2.2} />
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
      {n > 1 ? (
        <View style={st.dots}>
          {items.map((p, k) => (
            <Pressable key={p.id} onPress={() => go(k)} hitSlop={6} accessibilityLabel={String(k + 1)}>
              <View style={[st.dot, k === idx && st.dotOn]} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function HeroSkeleton() {
  return (
    <View style={{ paddingHorizontal: PAD, marginTop: 14 }}>
      <Skeleton style={{ height: 26, width: 150, borderRadius: R.pill, marginBottom: 10 }} />
      <View style={[st.heroCard, { flexDirection: 'row', padding: 10, gap: 12 }]}>
        <Skeleton style={{ width: 118, height: 118, borderRadius: 12 }} />
        <View style={{ flex: 1, gap: 9, justifyContent: 'center' }}>
          <Skeleton style={{ height: 14, width: '90%' }} />
          <Skeleton style={{ height: 14, width: '60%' }} />
          <Skeleton style={{ height: 20, width: '50%' }} />
          <Skeleton style={{ height: 30, width: '70%', borderRadius: R.pill }} />
        </View>
      </View>
    </View>
  );
}

/* ---- Nega SAVAT.UZ? (sayt: Why) ---- */
function Why() {
  const { t } = useStore();
  const items: { ic: keyof typeof Icons; tint: string; tk: string; dk: string }[] = [
    { ic: 'why_factory', tint: '#2f7bf5', tk: 'why1_t', dk: 'why1_d' },
    { ic: 'why_tag', tint: '#f27a1a', tk: 'why2_t', dk: 'why2_d' },
    { ic: 'why_truck', tint: '#14a06b', tk: 'why3_t', dk: 'why3_d' },
  ];
  return (
    <View style={{ paddingHorizontal: PAD, marginTop: 30 }}>
      <Txt style={[st.secTitle, { marginBottom: 12 }]}>{t.why_title}</Txt>
      <View style={{ gap: 10 }}>
        {items.map((it) => {
          const Ic = Icons[it.ic];
          return (
            <View key={it.tk} style={[st.why, shadow1]}>
              <View style={[st.whyIc, { backgroundColor: it.tint + '21' }]}><Ic size={24} color={it.tint} strokeWidth={1.8} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt style={st.whyT}>{t[it.tk]}</Txt>
                <Txt style={st.whyD}>{t[it.dk]}</Txt>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  header: {
    paddingHorizontal: PAD, paddingBottom: 10, backgroundColor: C.bg,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  brandName: { fontFamily: 'Manrope_700Bold', fontSize: 19, letterSpacing: -0.6, color: C.ink, lineHeight: 22 },
  brandTag: { fontSize: 9.5, color: C.ink3, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 1 },
  menuBtn: {
    width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.surface2,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: {
    flex: 1, height: 44, borderRadius: R.pill, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line,
    flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 15,
  },
  camBtn: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(123,79,255,0.2)',
  },
  kicker: {
    flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start',
    backgroundColor: 'rgba(245,182,56,0.1)', borderWidth: 1, borderColor: 'rgba(245,182,56,0.3)',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: R.pill, marginBottom: 10,
  },
  kickerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.gold },
  kickerTxt: { color: C.gold, fontSize: 11, letterSpacing: 1.1 },
  heroCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 18, overflow: 'hidden' },
  slide: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  heroMedia: { width: 118, height: 118, borderRadius: 12, overflow: 'hidden', backgroundColor: '#f1ecff' },
  heroDisc: { position: 'absolute', top: 6, left: 6, backgroundColor: C.hot, borderRadius: R.pill, paddingHorizontal: 6, paddingVertical: 2 },
  heroBody: { flex: 1, minWidth: 0, gap: 4 },
  heroName: { fontSize: 13.5, lineHeight: 18, color: C.ink },
  heroWas: { fontSize: 12, color: C.ink3, textDecorationLine: 'line-through' },
  heroPrice: { fontFamily: 'Manrope_700Bold', fontSize: 18, letterSpacing: -0.4, color: C.ink },
  heroUnit: { fontSize: 11.5, color: C.ink3, letterSpacing: 0 },
  heroSave: { fontSize: 11.5, color: C.save },
  heroCta: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%',
    backgroundColor: C.brand, borderRadius: R.pill, paddingHorizontal: 12, height: 32, marginTop: 4, ...shadowBrand,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(123,79,255,0.25)' },
  dotOn: { width: 20, backgroundColor: C.brand },
  secHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 14 },
  secTitle: { fontFamily: 'Manrope_700Bold', fontSize: 21, letterSpacing: -0.6, color: C.ink },
  secSub: { color: C.ink3, fontSize: 13, marginTop: 3 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  cats: { flexDirection: 'row', gap: 6, marginTop: 12 },
  cat: {
    flex: 1, minWidth: 0, alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 2,
    borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface,
  },
  catIc: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  catTxt: { fontSize: 11, lineHeight: 14, textAlign: 'center', color: C.ink2 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  moreBtn: {
    height: 48, borderRadius: R.pill, borderWidth: 1, borderColor: C.brand, backgroundColor: C.brandSoft,
    alignItems: 'center', justifyContent: 'center', marginTop: 6, paddingHorizontal: 20,
  },
  why: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: R.md,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.line,
  },
  whyIc: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  whyT: { fontFamily: 'Manrope_700Bold', fontSize: 15.5, color: C.ink, marginBottom: 3 },
  whyD: { color: C.ink3, fontSize: 13, lineHeight: 19 },
});
