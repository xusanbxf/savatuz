/* Katalog — saytdagi Cats + Bestsellers: kategoriya, saralash (Tavsiya / Arzonroq / Qimmatroq / Chegirma katta),
   20 tadan ko'rsatish va "Yana ko'rsatish". */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, CATS, Product } from '../lib/pricing';
import { Icons } from '../lib/icons';
import { Btn, EmptyState, Txt } from '../components/ui';
import ProductCard, { ProductCardSkeleton, SearchIcon } from '../components/ProductCard';
import { CAT_ICON, CAT_TINT } from './HomeScreen';
import { C, R, shadowBrand } from '../theme';

const PAD = 14;
const GAP = 10;
const PAGE_SIZE = 20;
type Sort = 'rec' | 'cheap' | 'exp' | 'disc';

const ERR_TXT = {
  uz: { t: "Mahsulotlarni yuklab bo'lmadi", d: "Internetni tekshirib, qayta urinib ko'ring.", retry: "Qayta urinish" },
  ru: { t: 'Не удалось загрузить товары', d: 'Проверьте интернет и попробуйте ещё раз.', retry: 'Повторить' },
};

export default function CatalogScreen() {
  const { t, lang, products, productsLoading, productsError, reloadProducts } = useStore();
  const { navigate, catalogCat, setCatalogCat, scrollTopSignal } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardW = Math.floor((width - PAD * 2 - GAP) / 2);
  const listRef = useRef<FlatList<Product>>(null);
  const [sort, setSort] = useState<Sort>('rec');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [refreshing, setRefreshing] = useState(false);

  const cat = CATS.some((c) => c.id === catalogCat) ? catalogCat : 'all';
  const list = useMemo(() => products.filter((p) => cat === 'all' || p.cat === cat), [products, cat]);
  const sorted = useMemo(() => {
    if (sort === 'rec') return list;
    return list.slice().sort((a, b) => {
      const A = breakdown(a), B = breakdown(b);
      if (sort === 'cheap') return A.price - B.price;
      if (sort === 'exp') return B.price - A.price;
      return (B.pct || 0) - (A.pct || 0);
    });
  }, [list, sort]);
  const shown = useMemo(() => sorted.slice(0, limit), [sorted, limit]);
  const left = sorted.length - shown.length;

  // Kategoriya yoki saralash o'zgarsa — boshidan 20 ta va tepaga
  useEffect(() => {
    setLimit(PAGE_SIZE);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [cat, sort, products]);
  useEffect(() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); }, [scrollTopSignal]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await reloadProducts(); } finally { setRefreshing(false); }
  }, [reloadProducts]);

  const loading = productsLoading && !products.length;
  const failed = !productsLoading && productsError && !products.length;
  const E = ERR_TXT[lang] || ERR_TXT.uz;
  const sorts: [Sort, string][] = [['rec', t.sort_rec], ['cheap', t.sort_cheap], ['exp', t.sort_exp], ['disc', t.sort_disc]];
  const catLabel = (CATS.find((c) => c.id === cat) || CATS[0])[lang];

  const header = (
    <View style={{ paddingTop: 14, paddingBottom: 12 }}>
      <Txt style={st.secTitle} numberOfLines={1}>{cat === 'all' ? t.best_title : catLabel}</Txt>
      <Txt style={st.secSub}>{loading ? ' ' : list.length + ' ' + t.best_sub}</Txt>
      {list.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -PAD }}
          contentContainerStyle={{ paddingHorizontal: PAD, gap: 6 }} accessibilityLabel={t.sort_lbl}>
          {sorts.map(([id, lbl]) => {
            const on = sort === id;
            return (
              <Pressable key={id} onPress={() => setSort(id)} style={[st.sortChip, on && st.sortChipOn]}
                accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Txt weight="semibold" style={{ fontSize: 13, color: on ? '#fff' : C.ink2 }}>{lbl}</Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.top, { paddingTop: insets.top + 8 }]}>
        <View style={st.titleRow}>
          <Txt style={st.pageTitle}>{t.nav_catalog}</Txt>
          <Pressable onPress={() => navigate({ name: 'search' })} hitSlop={8} style={st.searchBtn}
            accessibilityRole="search" accessibilityLabel={t.search}>
            <SearchIcon size={20} color={C.ink} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 8 }}>
          {CATS.map((c) => {
            const on = cat === c.id;
            const Ic = Icons[CAT_ICON[c.id] || 'box'];
            const tint = CAT_TINT[c.id] || C.brand;
            return (
              <Pressable key={c.id} onPress={() => setCatalogCat(c.id)} style={[st.cat, on && st.catOn]}
                accessibilityRole="button" accessibilityState={{ selected: on }}>
                <View style={[st.catIc, { backgroundColor: on ? 'rgba(255,255,255,0.2)' : tint + '21' }]}>
                  <Ic size={17} color={on ? '#fff' : tint} strokeWidth={1.8} />
                </View>
                <Txt weight="semibold" style={{ fontSize: 13.5, color: on ? '#fff' : C.ink2 }}>{c[lang]}</Txt>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {failed ? (
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.brand} colors={[C.brand]} />}>
          <EmptyState icon={<Icons.alert size={28} color={C.brand} />} title={E.t} text={E.d}
            action={<Btn title={E.retry} onPress={onRefresh} small style={{ marginTop: 8 }} />} />
        </ScrollView>
      ) : loading ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: PAD }} scrollEnabled={false}>
          {header}
          {[0, 1, 2].map((r) => (
            <View key={r} style={[st.row, { marginBottom: GAP }]}>
              <ProductCardSkeleton style={{ width: cardW, flex: 0 }} />
              <ProductCardSkeleton style={{ width: cardW, flex: 0 }} />
            </View>
          ))}
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={shown}
          keyExtractor={(p) => String(p.id)}
          numColumns={2}
          columnWrapperStyle={st.row}
          contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }}
          ListHeaderComponent={header}
          renderItem={({ item }) => <View style={{ width: cardW, marginBottom: GAP }}><ProductCard p={item} /></View>}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.brand} colors={[C.brand]} />}
          ListEmptyComponent={
            <EmptyState icon={<SearchIcon size={30} color={C.brand} />} title={t.not_found} text={catLabel + ' — 0 ' + t.best_sub} />
          }
          ListFooterComponent={left > 0 ? (
            <Pressable style={({ pressed }) => [st.moreBtn, pressed && { backgroundColor: C.brand }]}
              onPress={() => setLimit((l) => l + PAGE_SIZE)} accessibilityRole="button">
              {({ pressed }) => (
                <Txt weight="bold" style={{ color: pressed ? '#fff' : C.brand, fontSize: 14.5 }}>
                  {t.more_btn} <Txt weight="medium" style={{ color: pressed ? '#fff' : C.brand, opacity: 0.8, fontSize: 14 }}>· {left} {t.more_left}</Txt>
                </Txt>
              )}
            </Pressable>
          ) : undefined}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  top: { backgroundColor: C.bg, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: PAD, marginBottom: 10 },
  pageTitle: { fontFamily: 'Manrope_800ExtraBold', fontSize: 24, letterSpacing: -0.6, color: C.ink },
  searchBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  cat: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 14, height: 40,
    borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface,
  },
  catOn: { backgroundColor: C.brand, borderColor: C.brand, ...shadowBrand, shadowOpacity: 0.25, elevation: 3 },
  catIc: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  secTitle: { fontFamily: 'Manrope_700Bold', fontSize: 21, letterSpacing: -0.6, color: C.ink },
  secSub: { color: C.ink3, fontSize: 13, marginTop: 3 },
  sortChip: {
    height: 36, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center',
  },
  sortChipOn: { backgroundColor: C.ink, borderColor: C.ink },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  moreBtn: {
    height: 48, borderRadius: R.pill, borderWidth: 1, borderColor: C.brand, backgroundColor: C.brandSoft,
    alignItems: 'center', justifyContent: 'center', marginTop: 6, paddingHorizontal: 20,
  },
});
