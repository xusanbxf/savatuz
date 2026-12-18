/* Rasm orqali qidirish — saytdagi PhotoSearch (index.html) bilan bir xil:
   1) rasm 448 px gacha kichraytiriladi, JPEG 0.8 (saytdagi shrinkImage);
   2) /api/image-search ga { image } — AI rasmdan so'zlar (uz/ru), kategoriya va xitoycha so'z qaytaradi;
   3) mahsulotlar rankByKeywords bilan tanlanadi;
   4) ikkinchi so'rov { image, pick } — bir nechta rasmli mahsulotlarning qaysi rasmi eng o'xshash. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { breakdown, fmt, Product } from '../lib/pricing';
import { Icons } from '../lib/icons';
import { imageSearch } from '../lib/api';
import { imgUrl } from '../lib/config';
import { Btn, Skeleton, TopBar, Txt } from '../components/ui';
import { GlobalSearch } from './SearchScreen';
import { C, R } from '../theme';

const PAD = 14;
const GAP = 10;
const MAX_SIDE = 448; // sayt: shrinkImage — eng uzun tomoni 448 px
const JPEG_Q = 0.8;

/** Saytdagi shrinkImage: eng uzun tomoni 448 px, JPEG 0.8, base64 data URL */
async function shrinkImage(uri: string): Promise<string> {
  const toRelease: { release?: () => void }[] = [];
  try {
    // Katta kamera suratini xotiraga to'liq yuklamaslik uchun dekodlashda kichraytiramiz
    const c0 = ImageManipulator.manipulate(uri, { maxWidth: MAX_SIDE * 3, maxHeight: MAX_SIDE * 3 });
    toRelease.push(c0 as any);
    let ref = await c0.renderAsync();
    toRelease.push(ref as any);
    const s = Math.min(1, MAX_SIDE / Math.max(ref.width, ref.height));
    if (s < 1) {
      const c1 = ImageManipulator.manipulate(ref);
      toRelease.push(c1 as any);
      c1.resize(ref.width >= ref.height ? { width: Math.round(ref.width * s) } : { height: Math.round(ref.height * s) });
      ref = await c1.renderAsync();
      toRelease.push(ref as any);
    }
    const out = await ref.saveAsync({ base64: true, compress: JPEG_Q, format: SaveFormat.JPEG });
    if (!out.base64) throw new Error('base64');
    return 'data:image/jpeg;base64,' + out.base64;
  } finally {
    toRelease.forEach((o) => { try { o.release && o.release(); } catch {} });
  }
}

/** Saytdagi rankByKeywords: birinchi so'z — mahsulot turi, albatta mos kelishi kerak; so'z boshi (5 harf) yetarli */
export function rankByKeywords(products: Product[], uz: string[], ru: string[], cat?: string): Product[] {
  const stem = (w: string) => String(w || '').toLowerCase().trim().slice(0, 5);
  const typeStems = [uz[0], ru[0]].filter(Boolean).map(stem).filter((w) => w.length >= 3);
  const other = [...new Set([...uz.slice(1), ...ru.slice(1)].flatMap((w) => String(w || '').split(/\s+/)).filter((w) => w.length >= 3).map(stem))];
  if (!typeStems.length) return [];
  return products
    .map((p) => {
      const tags = (p.img_tags || '').toLowerCase();
      const text = tags || (p.name.uz + ' ' + p.name.ru).toLowerCase();
      let score = typeStems.some((s) => text.includes(s)) ? 4 : 0;
      if (!score) return { p, score: 0 };
      other.forEach((s) => { if (text.includes(s)) score += 1; });
      if (cat && (p.cat === cat || tags.includes('#' + cat))) score += 1;
      if (tags) score += 1; // rasmi bo'yicha tekshirilgan — ishonchliroq
      return { p, score };
    })
    .filter((x) => x.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.p);
}

type Res =
  | { loading: true; preview: string | null }
  | { error: string; why?: string; preview: string | null; perm?: boolean }
  | { items: Product[]; words: string[]; uz: string[]; ru: string[]; zh: string; cat: string; preview: string; match: Record<number, number>; picking: number[] | null };

export default function PhotoSearchScreen() {
  const { lang, products, t } = useStore();
  const { goBack, navigate } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const itemW = Math.floor((width - PAD * 2 - 26 - GAP) / 2); // panelning padding (12) va chegarasi (1)
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const runId = useRef(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const ru = lang === 'ru';
  const L = ru
    ? { t: 'Поиск по фото', s: 'Загрузите фото товара — найдём похожие', load: 'Ищем похожие товары...', none: 'Похожих товаров не нашли', err: 'Не удалось распознать фото', lim: 'Лимит поиска на сегодня исчерпан', cam: 'Сфотографировать', gal: 'Выбрать из галереи', again: 'Другое фото', prep: 'Готовим фото...', camDenied: 'Нет доступа к камере. Разрешите его в настройках телефона или выберите фото из галереи.', galDenied: 'Нет доступа к фото. Разрешите его в настройках телефона.', settings: 'Открыть настройки', pickErr: 'Не удалось открыть фото' }
    : { t: 'Rasm orqali qidirish', s: "Mahsulot suratini yuklang — o'xshashlarini topamiz", load: "O'xshash mahsulotlar qidirilmoqda...", none: "O'xshash mahsulot topilmadi", err: "Rasmni aniqlab bo'lmadi", lim: 'Bugungi qidiruv limiti tugadi', cam: 'Suratga olish', gal: 'Galereyadan tanlash', again: 'Boshqa rasm', prep: 'Rasm tayyorlanmoqda...', camDenied: "Kameraga ruxsat yo'q. Telefon sozlamalarida ruxsat bering yoki galereyadan rasm tanlang.", galDenied: "Rasmlarga ruxsat yo'q. Telefon sozlamalarida ruxsat bering.", settings: 'Sozlamalarni ochish', pickErr: "Rasmni ochib bo'lmadi" };

  const search = useCallback(async (uri: string) => {
    const id = ++runId.current;
    const live = () => alive.current && id === runId.current;
    let preview: string | null = null;
    setRes({ loading: true, preview: null });
    try {
      preview = await shrinkImage(uri);
      if (!live()) return;
      setRes({ loading: true, preview });
      let j: any;
      try {
        j = await imageSearch(preview);
      } catch (e: any) {
        if (!live()) return;
        const msg = String((e && e.message) || e);
        setRes({ error: / 429\b/.test(msg) ? L.lim : L.err, why: msg.replace(/^HTTP\s*/, ''), preview });
        return;
      }
      if (!live()) return;
      const jz = j || {};
      const items = rankByKeywords(products, jz.uz || [], jz.ru || [], jz.cat);
      // Ikkinchi qadam: har mahsulotning qaysi rasmi mijoz rasmiga eng o'xshash — kartada o'sha rasm chiqadi.
      // Shu vaqtda bu kartalarda boshqa rasm emas, yuklanish ko'rinadi (rasm almashib qolmasin).
      const multi = items.filter((p) => p.image_urls && p.image_urls.length > 1).slice(0, 3).map((p) => p.id);
      const pv = preview;
      setRes({
        items, words: (ru ? jz.ru : jz.uz) || [], uz: jz.uz || [], ru: jz.ru || [], zh: jz.zh || '', cat: jz.cat || '',
        preview: pv, match: {}, picking: multi.length ? multi : null,
      });
      if (multi.length) {
        const done = (pick: Record<number, number> | null) => {
          if (!live()) return;
          setRes((prev) => (prev && 'items' in prev && prev.preview === pv && prev.picking ? { ...prev, match: pick || prev.match, picking: null } : prev));
        };
        const guard = setTimeout(() => done(null), 12000);
        imageSearch(pv, { pick: multi })
          .then(async (m: any) => {
            const pick = (m && m.pick) || null;
            // tanlangan rasmlarni oldindan yuklab, keyin ko'rsatamiz
            const urls = pick
              ? items.filter((p) => pick[p.id] != null && p.image_urls).map((p) => imgUrl(p.image_urls[pick[p.id]])).filter((u): u is string => !!u)
              : [];
            if (urls.length) { try { await Image.prefetch(urls); } catch {} }
            clearTimeout(guard);
            done(pick);
          })
          .catch(() => { clearTimeout(guard); done(null); });
      }
    } catch (e: any) {
      if (!live()) return;
      setRes({ error: L.err, why: String((e && e.message) || e), preview });
    }
  }, [products, ru, L.err, L.lim]);

  const pick = useCallback(async (from: 'camera' | 'gallery') => {
    if (busy) return;
    setBusy(true);
    try {
      if (from === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setRes({ error: L.camDenied, preview: null, perm: !perm.canAskAgain });
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
      let r: ImagePicker.ImagePickerResult;
      try {
        r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      } catch (e) {
        // Eski Android/iOS'da galereya ruxsat so'rashi mumkin
        if (from === 'gallery') {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) { setRes({ error: L.galDenied, preview: null, perm: !perm.canAskAgain }); return; }
          r = await ImagePicker.launchImageLibraryAsync(opts);
        } else throw e;
      }
      if (r.canceled || !r.assets || !r.assets[0]) return;
      await search(r.assets[0].uri);
    } catch (e: any) {
      setRes({ error: L.pickErr, why: String((e && e.message) || e), preview: null });
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [busy, search, L.camDenied, L.galDenied, L.pickErr]);

  const loading = !!res && 'loading' in res;
  const items = res && 'items' in res ? res : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar title={L.t} onBack={goBack} />
      <ScrollView contentContainerStyle={{ padding: PAD, paddingBottom: insets.bottom + 90 }} keyboardShouldPersistTaps="handled">
        {/* Rasm tanlash (sayt: .photo-search) */}
        <View style={st.pickCard}>
          <View style={st.pickHead}>
            <View style={st.psIco}><Icons.camera size={24} color={C.brand} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt weight="xbold" style={{ fontSize: 15 }}>{L.t}</Txt>
              <Txt style={{ fontSize: 12.5, color: C.ink3, marginTop: 2 }}>{L.s}</Txt>
            </View>
          </View>
          <View style={st.pickBtns}>
            <Btn title={L.cam} small onPress={() => pick('camera')} disabled={busy || loading}
              icon={<Icons.camera size={17} color="#fff" />} style={{ flex: 1, paddingHorizontal: 10 }} />
            <Btn title={L.gal} kind="soft" small onPress={() => pick('gallery')} disabled={busy || loading}
              icon={<Icons.grid size={17} color={C.brandInk} />} style={{ flex: 1, paddingHorizontal: 10 }} />
          </View>
        </View>

        {res ? (
          <View style={st.panel}>
            <View style={st.head}>
              {res.preview ? <Image source={{ uri: res.preview }} style={st.preview} contentFit="cover" /> :
                loading ? <Skeleton style={st.preview} /> : null}
              <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {loading ? <ActivityIndicator size="small" color={C.brand} /> : 'error' in res ? <Icons.alert size={15} color={C.ink3} /> : null}
                <Txt style={st.msg}>
                  {'loading' in res ? (res.preview ? L.load : L.prep)
                    : 'error' in res ? <>{res.error}{res.why ? <Txt style={[st.msg, { opacity: 0.6 }]}> ({res.why})</Txt> : null}</>
                    : res.items.length ? res.words.slice(0, 4).join(' · ')
                    : L.none + (res.words.length ? ' (' + res.words.slice(0, 3).join(', ') + ')' : '')}
                </Txt>
              </View>
              <Pressable onPress={() => { runId.current++; setRes(null); }} hitSlop={8} style={st.close} accessibilityLabel="×">
                <Icons.x size={14} color={C.ink2} strokeWidth={2.4} />
              </Pressable>
            </View>

            {'error' in res && res.perm ? (
              <Btn title={L.settings} kind="ghost" small onPress={() => Linking.openSettings().catch(() => {})} style={{ marginTop: 4 }} />
            ) : null}

            {items && items.items.length > 0 ? (
              <View style={st.grid}>
                {items.items.map((p) => {
                  const mi = items.match ? items.match[p.id] : undefined;
                  const hit = (mi != null && p.image_urls && p.image_urls[mi]) || null;
                  const img = hit || (p.image_urls && p.image_urls[0]) || p.image_url;
                  const wait = !!items.picking && items.picking.indexOf(p.id) >= 0;
                  const uri = imgUrl(img);
                  return (
                    <Pressable key={p.id} style={({ pressed }) => [st.item, { width: itemW }, pressed && { opacity: 0.85 }]}
                      onPress={() => navigate({ name: 'product', params: { id: p.id, startImg: hit } })}
                      accessibilityRole="button" accessibilityLabel={p.name[lang]}>
                      {wait ? <Skeleton style={{ width: '100%', aspectRatio: 1, borderRadius: 0 }} />
                        : uri ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1 }} contentFit="cover" transition={150} cachePolicy="memory-disk" />
                        : <View style={{ width: '100%', aspectRatio: 1, backgroundColor: p.tile || '#ede9ff' }} />}
                      <Txt weight="semibold" numberOfLines={2} style={st.itemName}>{p.name[lang]}</Txt>
                      <Txt weight="bold" style={st.itemPrice}>{fmt(breakdown(p).price)} {t.unit}</Txt>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {items && items.items.length <= 2 ? (
              <GlobalSearch key={items.zh || items.words.join(',')}
                words={items.zh ? [items.zh] : ((ru ? items.ru : items.uz) || items.words)} cat={items.cat} />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  pickCard: {
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(123,79,255,0.45)', borderRadius: 16,
    backgroundColor: 'rgba(123,79,255,0.04)', padding: 14, gap: 14,
  },
  pickHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  psIco: { width: 46, height: 46, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' },
  pickBtns: { flexDirection: 'row', gap: 8 },
  panel: { marginTop: 12, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, padding: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  preview: { width: 48, height: 48, borderRadius: 10, backgroundColor: C.surface2 },
  msg: { fontSize: 13, color: C.ink3, lineHeight: 18, flexShrink: 1 },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  item: { borderRadius: 12, overflow: 'hidden', backgroundColor: C.surface2, marginBottom: GAP },
  itemName: { paddingHorizontal: 8, paddingTop: 6, fontSize: 12, lineHeight: 15, minHeight: 36, color: C.ink },
  itemPrice: { paddingHorizontal: 8, paddingBottom: 8, paddingTop: 2, fontSize: 13, color: C.brand },
});

