/* Qidiruv — saytdagi App() filtri (nomi va tavsifi, uz + ru) va SearchBox.
   Hech narsa topilmasa (3+ harf) — saytdagidek "Global qidiruv (Taobao)" (faqat kirgan mijoz, kuniga 3 marta). */
import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, TextInput, TextInputInstance, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, fmt, Product } from '../lib/pricing';
import { Icons } from '../lib/icons';
import { getToken } from '../lib/api';
import { imgUrl, SITE_URL } from '../lib/config';
import { EmptyState, Txt } from '../components/ui';
import ProductCard, { SearchIcon } from '../components/ProductCard';
import { C, F, R } from '../theme';

const PAD = 14;
const GAP = 10;

/** Saytdagi App() filtri: nomi yoki tavsifi (uz/ru) so'rovni o'z ichiga olsa */
export function filterProducts(products: Product[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter((p) =>
    p.name.uz.toLowerCase().includes(q) || p.name.ru.toLowerCase().includes(q) ||
    (p.sub && ((p.sub.uz || '').toLowerCase().includes(q) || (p.sub.ru || '').toLowerCase().includes(q))));
}

export default function SearchScreen({ initialQuery }: { initialQuery?: string }) {
  const { t, lang, products, productsLoading } = useStore();
  const { goBack, navigate } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardW = Math.floor((width - PAD * 2 - GAP) / 2);
  const [query, setQuery] = useState(initialQuery || '');
  const inputRef = useRef<TextInputInstance>(null);
  const dq = useDeferredValue(query);
  const q = dq.trim();
  const results = useMemo(() => (q ? filterProducts(products, q) : []), [products, q]);
  const ru = lang === 'ru';

  const header = q ? (
    <View style={{ paddingTop: 14, paddingBottom: 12 }}>
      <Txt style={st.secTitle} numberOfLines={2}>"{q}"</Txt>
      {results.length ? <Txt style={st.secSub}>{t.search_results_prefix}{results.length}{t.search_results_suffix}</Txt> : null}
    </View>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.top, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={goBack} hitSlop={10} style={st.iconBtn} accessibilityLabel={t.back}>
          <Icons.back size={22} color={C.ink} />
        </Pressable>
        <View style={st.search}>
          <SearchIcon size={17} color={C.ink3} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder={t.search}
            placeholderTextColor={C.ink3}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
            style={st.input}
            selectionColor={C.brand}
            accessibilityLabel={t.search}
          />
          {query ? (
            <Pressable onPress={() => { setQuery(''); inputRef.current?.focus(); }} hitSlop={8} style={st.clear} accessibilityLabel="×">
              <Icons.x size={12} color="#fff" strokeWidth={2.6} />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => navigate({ name: 'photoSearch' })} hitSlop={6} style={st.camBtn}
          accessibilityLabel={ru ? 'Поиск по фото' : 'Rasm orqali qidirish'}>
          <Icons.camera size={20} color={C.brand} />
        </Pressable>
      </View>

      {!q ? (
        <View style={{ flex: 1 }}>
          {productsLoading && !products.length ? (
            <ActivityIndicator color={C.brand} style={{ marginTop: 40 }} />
          ) : (
            <EmptyState icon={<SearchIcon size={30} color={C.brand} />} title={t.search.replace(/\.+$/, '')} />
          )}
        </View>
      ) : results.length === 0 ? (
        <FlatList
          key="empty"
          data={[] as Product[]}
          renderItem={() => null}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }}
          ListHeaderComponent={
            <View>
              <EmptyState icon={<SearchIcon size={30} color={C.brand} />} title={t.not_found}
                text={'"' + q + '" ' + t.no_products_for_query} />
              {q.length >= 3 ? <GlobalSearch key={q} words={q.split(/\s+/).slice(0, 4)} /> : null}
            </View>
          }
        />
      ) : (
        <FlatList
          key="grid"
          data={results}
          keyExtractor={(p) => String(p.id)}
          numColumns={2}
          columnWrapperStyle={{ justifyContent: 'space-between' }}
          contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={header || undefined}
          renderItem={({ item }) => <View style={{ width: cardW, marginBottom: GAP }}><ProductCard p={item} /></View>}
          initialNumToRender={8}
          windowSize={7}
        />
      )}
    </View>
  );
}

/* ---- 🌏 Global qidiruv (Taobao) — sayt bilan bir xil: /api/global-search, mijoz tokeni bilan ---- */
type GItem = { id: string | number; url?: string; img?: string; name_uz?: string; name_ru?: string; yuan?: number; china: number; sold_label?: string };
type GState = null | { loading: true } | { items: GItem[]; cached?: boolean; left?: number } | { error: string; login?: boolean };

// Taxminiy vazn (kargo uchun), sayt bilan bir xil
const DEF_W: Record<string, number> = { tech: 0.3, shoes: 0.9, fashion: 0.3, home: 0.6 };

export function GlobalSearch({ words, cat }: { words: string[]; cat?: string }) {
  const { t, lang } = useStore();
  const { openLogin } = useNav();
  const { width } = useWindowDimensions();
  const [st0, setSt] = useState<GState>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<'sold' | 'cheap'>('sold');
  const ru = lang === 'ru';
  const L = ru
    ? { btn: 'Глобальный поиск (Taobao)', sub: 'Не нашли? Поищем в Китае — 20–40 сек.', load: 'Ищем на Taobao... 20–40 секунд', tag: 'Под заказ · 15–20 дней', order: 'Заказать это', sentT: '✓ Запрос отправлен', login: 'Войдите в аккаунт, чтобы искать в Китае', lim: 'Лимит глобального поиска на сегодня исчерпан (3 раза)', none: 'На Taobao тоже не нашли', err: 'Ошибка поиска', done: 'Ответ придёт в чат (раздел «Помощь»)', signin: 'Войти', pop: 'Популярные', cheap: 'Дешевле', cargo: 'карго' }
    : { btn: 'Global qidiruv (Taobao)', sub: 'Topilmadimi? Xitoydan qidiramiz — 20–40 soniya', load: "Taobao'dan qidirilmoqda... 20–40 soniya", tag: 'Buyurtma asosida · 15–20 kun', order: 'Shuni buyurtma qilish', sentT: '✓ So\'rov yuborildi', login: 'Xitoydan qidirish uchun akkauntga kiring', lim: 'Bugungi global qidiruv limiti tugadi (3 marta)', none: "Taobao'da ham topilmadi", err: 'Qidiruvda xato', done: 'Javob chatga keladi (Yordam bo\'limi)', signin: 'Kirish', pop: "Ko'p sotilgan", cheap: 'Arzonlari', cargo: 'kargo' };
  const w = (cat && DEF_W[cat]) || 0.5;
  const itemW = Math.floor((width - PAD * 2 - GAP) / 2);

  const run = useCallback(async () => {
    const tk = await getToken(); // kirishdan so'ng ham yangi tokenni o'qiydi
    if (!tk) { setSt({ error: L.login, login: true }); return; }
    setSt({ loading: true });
    try {
      const r = await fetch(SITE_URL + '/api/global-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk },
        body: JSON.stringify({ words }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { setSt({ error: L.login, login: true }); return; }
      if (r.status === 429) { setSt({ error: L.lim }); return; }
      if (!r.ok) { setSt({ error: L.err + (j && j.error ? ' (' + j.error + ')' : '') }); return; }
      setSt({ items: Array.isArray(j.items) ? j.items : [], cached: j.cached, left: j.left });
    } catch {
      setSt({ error: L.err });
    }
  }, [words, L.login, L.lim, L.err]);

  const order = async (it: GItem) => {
    const tk = await getToken(); // kirishdan so'ng ham yangi tokenni o'qiydi
    if (!tk) { setSt({ error: L.login, login: true }); return; }
    const key = String(it.id);
    setSent((p) => ({ ...p, [key]: '…' }));
    const r = await fetch(SITE_URL + '/api/global-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk },
      body: JSON.stringify({ action: 'request', item: it }),
    }).catch(() => null);
    setSent((p) => ({ ...p, [key]: r && r.ok ? 'ok' : 'err' }));
  };

  if (!words || !words.length) return null;

  if (!st0) {
    return (
      <Pressable style={({ pressed }) => [gs.btn, pressed && { borderColor: C.brand }]} onPress={run} accessibilityRole="button">
        <View style={gs.btnIc}><Icons.globe size={20} color={C.brand} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt weight="bold" style={{ fontSize: 14 }}>{L.btn}</Txt>
          <Txt style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{L.sub}</Txt>
        </View>
      </Pressable>
    );
  }

  return (
    <View style={{ marginTop: 10 }}>
      {'loading' in st0 ? (
        <View style={gs.msgRow}><ActivityIndicator color={C.brand} size="small" /><Txt style={gs.msg}>{L.load}</Txt></View>
      ) : null}
      {'error' in st0 ? (
        <View style={gs.msgRow}>
          <Icons.alert size={15} color={C.ink3} />
          <Txt style={[gs.msg, { flexShrink: 1 }]}>
            {st0.error}
            {st0.login ? <Txt weight="bold" style={{ color: C.brand, fontSize: 13 }} onPress={() => openLogin(() => { run(); })}>{'  ' + L.signin}</Txt> : null}
          </Txt>
        </View>
      ) : null}
      {'items' in st0 ? (
        st0.items.length === 0 ? <Txt style={gs.msg}>{L.none}</Txt> : (
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              <View style={gs.tag}><Txt weight="bold" style={{ fontSize: 11, color: '#b45309' }}>{L.tag}</Txt></View>
              <View style={{ flexDirection: 'row', gap: 4, marginLeft: 'auto' }}>
                {([['sold', L.pop], ['cheap', L.cheap]] as const).map(([k, lbl]) => (
                  <Pressable key={k} onPress={() => setSort(k)} style={[gs.sortChip, sort === k && { backgroundColor: C.brand, borderColor: C.brand }]}>
                    <Txt weight="bold" style={{ fontSize: 12, color: sort === k ? '#fff' : C.ink2 }}>{lbl}</Txt>
                  </Pressable>
                ))}
              </View>
            </View>
            {Object.values(sent).includes('ok') ? <Txt style={[gs.msg, { marginBottom: 6 }]}>✅ {L.done}</Txt> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              {(sort === 'cheap' ? st0.items.slice().sort((a, b) => (a.yuan || 1e9) - (b.yuan || 1e9)) : st0.items).map((it) => {
                const p: any = { china: it.china, weight: w, market: Math.round((it.china * 4.5) / 1000) * 1000 };
                const s = sent[String(it.id)];
                const uri = imgUrl(it.img);
                return (
                  <View key={String(it.id)} style={[gs.item, { width: itemW }]}>
                    {uri ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1 }} contentFit="cover" transition={120} />
                      : <View style={{ width: '100%', aspectRatio: 1, backgroundColor: C.surface3 }} />}
                    <Txt weight="semibold" numberOfLines={2} style={gs.itemName}>{(ru ? it.name_ru : it.name_uz) || it.name_uz || it.name_ru || ''}</Txt>
                    <Txt weight="bold" style={gs.itemPrice}>≈ {fmt(breakdown(p).price)} {t.unit}</Txt>
                    <Txt numberOfLines={2} style={gs.itemSold}>¥{it.yuan} → {fmt(it.china)} + {L.cargo}{it.sold_label ? ' · ' + it.sold_label : ''}</Txt>
                    <Pressable disabled={s === 'ok' || s === '…'} onPress={() => order(it)}
                      style={[gs.orderBtn, s === 'ok' && { backgroundColor: '#12a150' }]}>
                      <Txt weight="bold" numberOfLines={1} style={{ color: '#fff', fontSize: 12 }}>{s === 'ok' ? L.sentT : s === '…' ? '…' : L.order}</Txt>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        )
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  top: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingBottom: 10, backgroundColor: C.bg,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  search: {
    flex: 1, height: 44, borderRadius: R.pill, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.brand,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, paddingRight: 10,
  },
  input: { flex: 1, height: 44, fontFamily: F.regular, fontSize: 15, color: C.ink, paddingVertical: 0 },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.ink3, alignItems: 'center', justifyContent: 'center' },
  camBtn: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(123,79,255,0.2)',
  },
  secTitle: { fontFamily: 'Manrope_700Bold', fontSize: 21, letterSpacing: -0.6, color: C.ink },
  secSub: { color: C.ink3, fontSize: 13, marginTop: 3 },
});

const gs = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, padding: 12, borderRadius: 12,
    borderWidth: 1.5, borderColor: C.line, backgroundColor: C.surface2,
  },
  btnIc: { width: 38, height: 38, borderRadius: 11, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' },
  msgRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  msg: { fontSize: 13, color: C.ink3, lineHeight: 18 },
  tag: { backgroundColor: '#fef3c7', borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 },
  sortChip: { borderWidth: 1, borderColor: C.line, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: C.surface },
  item: { borderRadius: 12, overflow: 'hidden', backgroundColor: C.surface2, marginBottom: GAP },
  itemName: { paddingHorizontal: 8, paddingTop: 6, fontSize: 12, lineHeight: 15, minHeight: 36, color: C.ink },
  itemPrice: { paddingHorizontal: 8, fontSize: 13, color: C.brand },
  itemSold: { paddingHorizontal: 8, paddingTop: 2, paddingBottom: 6, fontSize: 11, color: C.ink3 },
  orderBtn: { marginHorizontal: 8, marginBottom: 8, height: 32, borderRadius: 8, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
