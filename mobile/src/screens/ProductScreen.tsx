/* Mahsulot sahifasi — saytdagi ProductDetail (index.html) ko'chirmasi:
   galereya, manba/nom/tavsif, reyting va sotilganlar, narx, variantlar, narx tarkibi, pastda doimiy xarid paneli. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, R } from '../theme';
import { breakdown, cargoDays, fmt, Product, weightLabel } from '../lib/pricing';
import { fetchVariants, Variant } from '../lib/api';
import { Icons } from '../lib/icons';
import { Btn, EmptyState, Skeleton, TopBar, Txt } from '../components/ui';
import { ImageGallery } from '../components/product/ImageGallery';
import { LookPicker, PickWarn, SelVars, VariantPicker } from '../components/product/VariantPicker';
import { PriceBlock, PriceBreakdown } from '../components/product/PriceBlock';
import { BUY_BAR_H, BuyBar } from '../components/product/BuyBar';

const VAR_ORDER = ['color', 'size', 'model'];

export default function ProductScreen({ id, startImg }: { id: number; startImg?: string | null }) {
  const { products, productsLoading, t } = useStore();
  const { goBack } = useNav();
  const p = useMemo(() => products.find((x) => x.id === id), [products, id]);

  if (p) return <ProductBody key={p.id} p={p} startImg={startImg || null} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar onBack={goBack} right={<CartButton />} />
      {productsLoading ? (
        <ProductSkeleton />
      ) : (
        <EmptyState
          icon={<Icons.box size={28} color={C.brand} />}
          title={t.not_found}
          action={
            <Btn title={t.back} onPress={goBack} style={{ marginTop: 8, alignSelf: 'stretch' }} />
          }
        />
      )}
    </View>
  );
}

function CartButton() {
  const { cartCount, t } = useStore();
  const { setTab } = useNav();
  return (
    <Pressable onPress={() => setTab('cart')} hitSlop={8} style={st.cartBtn} accessibilityRole="button" accessibilityLabel={t.cart_title}>
      <Icons.cart size={22} color={C.ink} />
      {cartCount > 0 ? (
        <View style={st.cartBadge}>
          <Txt weight="bold" style={{ color: '#fff', fontSize: 10 }}>{cartCount > 99 ? '99+' : cartCount}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

function ProductSkeleton() {
  return (
    <View>
      <Skeleton style={{ width: '100%', aspectRatio: 1, borderRadius: 0 }} />
      <View style={{ padding: 16, gap: 12 }}>
        <Skeleton style={{ width: 90, height: 26, borderRadius: R.pill }} />
        <Skeleton style={{ width: '85%', height: 24 }} />
        <Skeleton style={{ width: '60%', height: 16 }} />
        <Skeleton style={{ width: '100%', height: 96, borderRadius: 14, marginTop: 8 }} />
        <Skeleton style={{ width: '70%', height: 40, borderRadius: R.pill }} />
      </View>
    </View>
  );
}

function ProductBody({ p, startImg }: { p: Product; startImg: string | null }) {
  const { t, lang, cartQty, addToCart, decItem } = useStore();
  const { goBack, navigate } = useNav();
  const insets = useSafeAreaInsets();
  const b = useMemo(() => breakdown(p), [p]);

  const pdImgs = useMemo(
    () => (p.image_urls && p.image_urls.length > 0 ? p.image_urls : p.image_url ? [p.image_url] : []),
    [p.image_urls, p.image_url],
  );
  const startIdx = startImg ? pdImgs.indexOf(startImg) : -1;
  const [selImg, setSelImg] = useState<string | null>(startIdx >= 0 ? startImg : null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [varsLoaded, setVarsLoaded] = useState(!p._hasVariants);
  const [selVars, setSelVars] = useState<SelVars>({});

  const scrollRef = useRef<ScrollViewInstance>(null);
  const pickY = useRef(0);
  const flash = useRef(new Animated.Value(0)).current;

  // Variantlar — bir marta (mahsulot o'zgarganda) yuklanadi
  useEffect(() => {
    let alive = true;
    fetchVariants(p.id)
      .then((rows) => {
        if (!alive) return;
        setVariants(rows);
        // Oldindan tanlangan rang — asosiy rasmda ko'rinayotgan rang (yoki qidiruvda topilgan rasm rangi)
        const main = startImg || (p.image_urls && p.image_urls[0]) || p.image_url;
        const c = rows.find((v) => v.type === 'color' && v.image_url && v.image_url === main);
        if (c) setSelVars((prev) => (prev.color ? prev : { ...prev, color: c }));
      })
      .catch(() => {})
      .finally(() => { if (alive) setVarsLoaded(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);

  const types = useMemo(() => [...new Set(variants.map((v) => v.type))], [variants]);
  const allSelected = types.length === 0 || types.every((tp) => !!selVars[tp]);
  // Saytdagi tartib: rang, o'lcham, model (savatdagi yozuv sayt bilan bir xil chiqishi uchun)
  const varLabel = Object.keys(selVars)
    .sort((a, b) => ((VAR_ORDER.indexOf(a) + 1) || 9) - ((VAR_ORDER.indexOf(b) + 1) || 9))
    .map((k) => selVars[k].value).join(', ');
  const qty = cartQty(p.id, varLabel);
  // Rang tanlansa, rasm alohida so'ralmaydi — rangning o'z rasmi buyurtmaga yoziladi
  const imgRequired = varsLoaded && pdImgs.length > 1 && !types.includes('color');
  const colorImg = selVars.color && selVars.color.image_url ? selVars.color.image_url : null;
  const canOrder = varsLoaded && allSelected && (!imgRequired || selImg !== null);
  const orderImg = (types.includes('color') && colorImg) || selImg || pdImgs[0] || null;

  // Tanlanmagan bo'lsa tugma jim turmaydi: tanlagichga olib boradi va ko'rsatadi (saytdagi askPick)
  const askPick = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    scrollRef.current?.scrollTo({ y: Math.max(0, pickY.current - 120), animated: true });
    flash.stopAnimation();
    flash.setValue(0);
    Animated.sequence([
      Animated.timing(flash, { toValue: 1, duration: 180, useNativeDriver: false }),
      Animated.delay(1100),
      Animated.timing(flash, { toValue: 0, duration: 320, useNativeDriver: false }),
    ]).start();
  }, [flash]);

  const doAdd = () => {
    if (!canOrder) { askPick(); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    addToCart(p, varLabel, orderImg);
  };
  const doOrder = () => {
    if (!canOrder) { askPick(); return; }
    if (cartQty(p.id, varLabel) === 0) addToCart(p, varLabel, orderImg);
    navigate({ name: 'checkout' });
  };
  // Saytda "+" rasmni birinchi rasmga qaytarib yuborardi; bu yerda tanlangan rasm saqlanadi
  const onInc = () => addToCart(p, varLabel, orderImg);
  const onDec = () => decItem(p.id, varLabel);

  const onSelectVar = useCallback((type: string, v: Variant) => {
    setSelVars((prev) => {
      const next: SelVars = { ...prev, [type]: v };
      if (type === 'color') {
        // Rang o'zgarsa: shu rangda yo'q o'lcham bekor qilinadi
        const ok = p.avail && Array.isArray(p.avail[v.value]) ? (p.avail[v.value] as string[]) : null;
        if (ok && next.size && ok.indexOf(next.size.value) < 0) delete next.size;
      }
      return next;
    });
    // ...va galereya rang rasmiga o'tadi
    if (type === 'color' && v.image_url && pdImgs.indexOf(v.image_url) >= 0) setSelImg(v.image_url);
    Haptics.selectionAsync().catch(() => {});
  }, [p.avail, pdImgs]);

  const onGallerySelect = useCallback((url: string) => setSelImg(url), []);

  const name = p.name[lang] || p.name.uz;
  const sub = p.sub[lang] || '';
  const srcLabel = p.source === 'taobao' ? 'Taobao' : p.source === 'pdd' ? 'Pinduoduo' : lang === 'ru' ? 'Из Китая' : 'Xitoydan';
  const days = p.days ? String(p.days) : cargoDays('avto');

  const meta: React.ReactNode[] = [];
  if (p.rating) {
    meta.push(
      <View key="r" style={st.metaItem}>
        <Txt style={{ color: C.gold, fontSize: 14, letterSpacing: -1 }}>{'★'.repeat(Math.round(p.rating))}</Txt>
        <Txt weight="bold" style={st.metaB}>{p.rating}</Txt>
      </View>,
    );
  }
  if (p.sold > 0) meta.push(<Txt key="s" style={st.metaT}>{fmt(p.sold)} {t.sold}</Txt>);
  if (p.china_sold > 0) meta.push(<Txt key="cs" style={st.metaT}><Txt weight="bold" style={st.metaB}>{fmt(p.china_sold)}+</Txt> {t.china_sold}</Txt>);
  meta.push(<Txt key="d" style={st.metaT}><Txt weight="bold" style={st.metaB}>{days}</Txt> {t.delivery_days}</Txt>);
  meta.push(<Txt key="w" style={st.metaT}>{t.weight}: <Txt weight="bold" style={st.metaB}>{weightLabel(p.weight)}</Txt></Txt>);

  const nudgeBg = flash.interpolate({ inputRange: [0, 1], outputRange: ['rgba(224,92,0,0)', 'rgba(224,92,0,0.06)'] });
  const nudgeBorder = flash.interpolate({ inputRange: [0, 1], outputRange: ['rgba(224,92,0,0)', 'rgba(224,92,0,0.4)'] });
  const showPicker = !varsLoaded || variants.length > 0 || imgRequired;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar onBack={goBack} right={<CartButton />} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: BUY_BAR_H + insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <ImageGallery p={p} imgs={pdImgs} startIndex={startIdx} selectedImg={selImg} onSelect={onGallerySelect} pct={b.pct} title={name} />

        <View style={st.info}>
          <View style={st.src}>
            <Icons.globe size={14} color={C.hot} />
            <Txt weight="semibold" style={{ color: C.hot, fontSize: 12.5 }}>{srcLabel}</Txt>
          </View>
          <Txt weight="display" style={st.title}>{name}</Txt>
          {sub ? <Txt style={st.sub}>{sub}</Txt> : null}
          <View style={st.meta}>
            {meta.map((m, i) => (
              <React.Fragment key={i}>
                {i > 0 ? <View style={st.sep} /> : null}
                {m}
              </React.Fragment>
            ))}
          </View>
          <PriceBlock b={b} t={t} />
        </View>

        {showPicker ? (
          <Animated.View
            onLayout={(e) => { pickY.current = e.nativeEvent.layout.y; }}
            style={[st.pick, { backgroundColor: nudgeBg, borderColor: nudgeBorder }]}
          >
            {!varsLoaded ? (
              <View style={{ gap: 10, paddingVertical: 8 }}>
                <Skeleton style={{ width: 110, height: 12 }} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[0, 1, 2, 3].map((i) => <Skeleton key={i} style={{ width: 56, height: 56, borderRadius: 10 }} />)}
                </View>
              </View>
            ) : (
              <>
                <VariantPicker variants={variants} selected={selVars} onSelect={onSelectVar} avail={p.avail} t={t} />
                {imgRequired ? (
                  <LookPicker imgs={pdImgs} selImg={selImg} onPick={(url) => setSelImg(url)} t={t} />
                ) : null}
                {variants.length > 0 && !allSelected ? <PickWarn text={t.var_pick} /> : null}
                {imgRequired && selImg === null ? <PickWarn text={t.var_pick_look} /> : null}
              </>
            )}
          </Animated.View>
        ) : null}

        <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
          <PriceBreakdown b={b} t={t} />
        </View>
      </ScrollView>

      <BuyBar b={b} t={t} qty={qty} canOrder={canOrder} onAdd={doAdd} onOrder={doOrder} onInc={onInc} onDec={onDec} />
    </View>
  );
}

const st = StyleSheet.create({
  cartBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cartBadge: {
    position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: C.hot, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff',
  },
  info: { paddingHorizontal: 16, paddingTop: 16 },
  src: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,69,69,0.08)', borderWidth: 1, borderColor: 'rgba(255,69,69,0.2)',
    paddingHorizontal: 11, paddingVertical: 5, borderRadius: R.pill, marginBottom: 12,
  },
  title: { fontSize: 22, lineHeight: 27, letterSpacing: -0.5, color: C.ink, marginBottom: 6 },
  sub: { color: C.ink3, fontSize: 14.5, lineHeight: 21, marginBottom: 12 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6, marginBottom: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaT: { fontSize: 13, color: C.ink3 },
  metaB: { fontSize: 13, color: C.ink },
  sep: { width: 3, height: 3, borderRadius: 2, backgroundColor: C.ink3 },
  pick: { marginHorizontal: 10, marginTop: 8, paddingHorizontal: 6, paddingTop: 4, borderRadius: 14, borderWidth: 2 },
});
