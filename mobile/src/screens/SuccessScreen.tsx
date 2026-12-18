/* Buyurtma qabul qilindi — saytdagi OrderSuccess */
import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, F, R } from '../theme';
import { Icons } from '../lib/icons';
import { Btn, Txt } from '../components/ui';
import { fmt } from '../lib/pricing';

export default function SuccessScreen({ order }: { order: any }) {
  const { t } = useStore();
  const { resetTo } = useNav();
  const insets = useSafeAreaInsets();
  const pop = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
  }, [pop]);

  const o = order || {};
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16, paddingTop: insets.top + 24, paddingBottom: 24 }}>
      <View style={st.card}>
        <Animated.View style={[st.ic, { transform: [{ scale: pop }] }]}>
          <Icons.check size={38} color="#fff" strokeWidth={2.6} />
        </Animated.View>
        <Txt style={st.h1}>{t.ok_t}</Txt>
        <Txt style={st.p}>{t.ok_d}</Txt>
        <View style={st.order}>
          <View>
            <Txt weight="medium" style={st.lbl}>{t.ok_num}</Txt>
            <Txt style={st.num} selectable>{o.num || '—'}</Txt>
          </View>
          <View>
            <Txt weight="medium" style={st.lbl}>{t.co_total}</Txt>
            <Txt style={st.num}>{fmt(o.total || 0)} {t.unit}</Txt>
          </View>
          {o.count ? (
            <Txt style={{ fontSize: 12.5, color: C.ink3 }}>{o.count} {t.ok_items}</Txt>
          ) : null}
        </View>
        <Btn title={t.ok_home} onPress={() => resetTo('home')} style={{ alignSelf: 'stretch' }} />
        <Btn title={t.myorders_title} kind="ghost" onPress={() => resetTo('orders')} style={{ alignSelf: 'stretch', marginTop: 10 }}
          icon={<Icons.box size={18} color={C.ink} />} />
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  card: { alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.lg, paddingVertical: 28, paddingHorizontal: 16 },
  ic: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: C.save, alignItems: 'center', justifyContent: 'center', marginBottom: 20,
    shadowColor: '#00d97e', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 12 }, elevation: 6,
  },
  h1: { fontFamily: F.display, fontSize: 26, color: C.ink, textAlign: 'center', marginBottom: 10 },
  p: { color: C.ink3, fontSize: 15, lineHeight: 23, textAlign: 'center', marginBottom: 22 },
  order: { alignSelf: 'stretch', gap: 10, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingVertical: 16, paddingHorizontal: 18, marginBottom: 22 },
  lbl: { color: C.ink3, fontSize: 12, marginBottom: 4 },
  num: { fontFamily: F.display, fontSize: 17, color: C.ink },
});
