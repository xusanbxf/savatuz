/* Mening buyurtmalarim — saytdagi MyOrders */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, F, R } from '../theme';
import { Icons } from '../lib/icons';
import { Btn, Skeleton, Txt } from '../components/ui';
import { PhoneLoginForm } from '../components/PhoneLoginForm';
import { deleteAccount, fetchMyOrders } from '../lib/api';
import { fmt } from '../lib/pricing';

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  yangi: { bg: C.brandSoft, fg: C.brand },
  tasdiqlangan: { bg: '#e8f1ff', fg: '#2f6fd6' },
  yetkazilmoqda: { bg: '#e8f1ff', fg: '#2f6fd6' },
  yakunlangan: { bg: '#e6f7ee', fg: '#12a150' },
  bekor: { bg: '#fdecec', fg: '#dd3333' },
};

function fmtDate(s: string) {
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear();
}

export default function OrdersScreen() {
  const { t, lang, user, showToast } = useStore();
  const { setTab, scrollTopSignal } = useNav();
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(async (pull?: boolean) => {
    if (!user) { setLoading(false); return; }
    if (pull) setRefreshing(true); else setLoading(true);
    setError(false);
    try {
      const rows = await fetchMyOrders();
      if (!alive.current) return;
      setOrders(rows || []);
    } catch {
      if (alive.current) setError(true);
    } finally {
      if (alive.current) { setLoading(false); setRefreshing(false); }
    }
  }, [user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: true }); }, [scrollTopSignal]);

  const header = (
    <View style={[st.header, { paddingTop: insets.top + 10 }]}>
      <Txt style={st.h1}>{t.myorders_title}</Txt>
    </View>
  );

  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {header}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
            <View style={st.loginReq}>
              <View style={st.loginIc}><Icons.box size={30} color={C.brand} /></View>
              <Txt style={st.loginH}>{t.myorders_login_t}</Txt>
              <Txt style={st.loginP}>{t.myorders_login_d}</Txt>
              <View style={{ alignSelf: 'stretch' }}><PhoneLoginForm /></View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {header}
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 12, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[C.brand]} tintColor={C.brand} />}>
        {loading ? (
          <>
            <Skeleton style={st.skel} />
            <Skeleton style={st.skel} />
          </>
        ) : error ? (
          <View style={st.loginReq}>
            <View style={[st.loginIc, { backgroundColor: C.hotSoft }]}><Icons.alert size={30} color={C.hot} /></View>
            <Txt style={st.loginP}>{t.load_err || (lang === 'ru' ? 'Не удалось загрузить. Проверьте интернет.' : "Yuklab bo'lmadi. Internetni tekshiring.")}</Txt>
            <Btn title={t.retry || (lang === 'ru' ? 'Повторить' : 'Qayta urinish')} onPress={() => load()} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : orders.length === 0 ? (
          <View style={st.loginReq}>
            <View style={st.loginIc}><Icons.box size={30} color={C.brand} /></View>
            <Txt style={st.loginH}>{t.myorders_empty}</Txt>
            <Txt style={st.loginP}>{t.myorders_empty_d}</Txt>
            <Btn title={t.myorders_go} onPress={() => setTab('catalog')} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          orders.map((o) => {
            const tone = STATUS_TONE[o.status] || STATUS_TONE.yangi;
            const label = t['status_' + o.status] || o.status || t.status_yangi;
            return (
              <View key={o.id ?? o.order_num} style={st.card}>
                <View style={st.top}>
                  <Txt style={st.num} selectable numberOfLines={1}>{o.order_num}</Txt>
                  <Txt style={{ fontSize: 13, color: C.ink3 }}>{fmtDate(o.created_at)}</Txt>
                </View>
                <View style={st.items}>
                  {(o.items || []).map((it: any, i: number) => (
                    <View key={i} style={st.item}>
                      <Txt numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 14, color: C.ink2 }}>
                        {it.qty}× {(lang === 'ru' ? it.name_ru : it.name_uz) || it.name_uz || it.name_ru}
                        {it.variant ? <Txt style={{ color: C.ink3 }}> · {it.variant}</Txt> : null}
                      </Txt>
                      <Txt weight="semibold" style={{ fontSize: 14, color: C.ink2 }}>{fmt((Number(it.price) || 0) * (Number(it.qty) || 0))} {t.unit}</Txt>
                    </View>
                  ))}
                </View>
                <View style={st.bot}>
                  <Txt style={st.total} numberOfLines={1}>{fmt(Number(o.total) || 0)} <Txt weight="semibold" style={{ fontSize: 12.5, color: C.ink3 }}>{t.unit}</Txt></Txt>
                  <View style={[st.badge, { backgroundColor: tone.bg }]}>
                    <Txt weight="bold" style={{ fontSize: 12.5, color: tone.fg }} numberOfLines={1}>{label}</Txt>
                  </View>
                </View>
              </View>
            );
          })
        )}
        {!loading && <DeleteAccount onDone={() => showToast(t.del_done)} />}
      </ScrollView>
    </View>
  );
}


/* Akkauntni o'chirish — saytdagi kabi: avval havola, bosilsa tasdiqlash kartasi */
function DeleteAccount({ onDone }: { onDone: () => void }) {
  const { t } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const run = async () => {
    setBusy(true); setErr(false);
    const r = await deleteAccount();
    setBusy(false);
    if (r === 'ok') onDone();
    else setErr(true);
  };
  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={st.delLink} hitSlop={10}>
        <Txt style={{ fontSize: 13, color: C.ink3, textDecorationLine: 'underline' }}>{t.del_link}</Txt>
      </Pressable>
    );
  }
  return (
    <View style={st.delCard}>
      <Txt weight="bold" style={{ fontSize: 16, color: C.ink }}>{t.del_t}</Txt>
      <Txt style={{ fontSize: 13.5, color: C.ink2, lineHeight: 20 }}>{t.del_d}</Txt>
      {err ? <Txt style={{ fontSize: 13, color: C.hot }}>{t.del_err}</Txt> : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <Btn kind="danger" title={t.del_yes} loading={busy} onPress={run} style={{ flex: 1 }} />
        <Btn kind="ghost" title={t.del_no} disabled={busy} onPress={() => { setOpen(false); setErr(false); }} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  delLink: { alignSelf: 'center', marginTop: 'auto', paddingTop: 24, paddingBottom: 6 },
  delCard: { marginTop: 'auto', backgroundColor: C.surface, borderWidth: 1, borderColor: '#f3c2c2', borderRadius: R.md, padding: 16, gap: 8 },
  header: { paddingHorizontal: 18, paddingBottom: 10, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  h1: { fontFamily: F.displayX, fontSize: 24, letterSpacing: -0.5, color: C.ink },
  skel: { height: 128, borderRadius: R.md },
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingVertical: 16, paddingHorizontal: 16 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 },
  num: { fontFamily: F.displayX, fontSize: 16, color: C.ink, flexShrink: 1 },
  items: { gap: 6, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  item: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  bot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 12 },
  total: { fontFamily: F.displayX, fontSize: 18, color: C.ink, flexShrink: 1 },
  badge: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: R.pill, flexShrink: 0, maxWidth: '60%' },
  loginReq: { alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.lg, paddingVertical: 28, paddingHorizontal: 18, marginTop: 12 },
  loginIc: { width: 68, height: 68, borderRadius: 18, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  loginH: { fontFamily: F.display, fontSize: 21, color: C.ink, textAlign: 'center', marginBottom: 8 },
  loginP: { color: C.ink3, fontSize: 14.5, lineHeight: 22, textAlign: 'center', marginBottom: 20 },
});
