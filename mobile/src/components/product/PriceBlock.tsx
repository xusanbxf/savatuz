/* Narx bloki — saytdagi .calc / .calc-total: bozor narxi (chizilgan, faqat chegirma bo'lsa),
   katta narx, tejash; ostida "Narx qanday shakllanadi" — Xitoy narxi, avto/avia kargo, xizmat haqi. */
import React, { useState } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, View } from 'react-native';
import { C, R, shadow1 } from '../../theme';
import { Breakdown, cargoDays, fmt } from '../../lib/pricing';
import { Icons } from '../../lib/icons';
import { Txt } from '../ui';

export function PriceBlock({ b, t }: { b: Breakdown; t: Record<string, any> }) {
  return (
    <View style={st.total}>
      {b.pct > 0 ? (
        <Txt style={{ fontSize: 13, color: C.ink3 }}>
          {t.pc_market}: <Txt style={st.strike}>{fmt(b.market)} {t.unit}</Txt>
        </Txt>
      ) : null}
      <View style={st.nowRow}>
        <Txt weight="semibold" style={{ fontSize: 14.5, color: C.ink3 }}>{t.pc_price}</Txt>
        <Txt weight="display" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={st.now}>
          {fmt(b.price)} <Txt weight="semibold" style={{ fontSize: 14, color: C.ink3 }}>{t.unit}</Txt>
        </Txt>
      </View>
      {b.save > 0 ? (
        <View style={st.save}>
          <Icons.flame size={15} color={C.save} />
          <Txt weight="bold" style={{ color: C.save, fontSize: 13, flexShrink: 1 }}>{t.pc_save} {fmt(b.save)} {t.unit}</Txt>
        </View>
      ) : null}
    </View>
  );
}

export function PriceBreakdown({ b, t }: { b: Breakdown; t: Record<string, any> }) {
  const [open, setOpen] = useState(true);
  const rows = [
    { ic: <Icons.factory size={15} color={C.ink2} />, lbl: t.pc_china, val: b.china },
    { ic: <Icons.truck size={15} color={C.ink2} />, lbl: t.cargo_avto + ' · ' + cargoDays('avto') + ' ' + t.cargo_days_suffix, val: b.cargoAvto },
    { ic: <Icons.plane size={15} color={C.ink2} />, lbl: t.cargo_avia + ' · ' + cargoDays('avia') + ' ' + t.cargo_days_suffix, val: b.cargoAvia },
    { ic: <Icons.shield size={15} color={C.ink2} />, lbl: t.pc_service, val: b.service },
  ];
  return (
    <View style={st.card}>
      <Pressable style={st.head} accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setOpen((o) => !o); }}>
        <Txt weight="display" style={{ fontSize: 15, flex: 1 }}>{t.pc_title}</Txt>
        <Icons.chevron size={18} color={C.ink3} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
          {rows.map((r, i) => (
            <View key={i} style={[st.row, i === rows.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={st.ic}>{r.ic}</View>
              <Txt style={{ flex: 1, color: C.ink3, fontSize: 13.5 }}>{r.lbl}</Txt>
              <Txt weight="semibold" style={{ fontSize: 14 }}>{fmt(r.val)} {t.unit}</Txt>
            </View>
          ))}
          <Txt style={{ color: C.ink3, fontSize: 12.5, lineHeight: 18, marginTop: 6 }}>{t.pc_cart_note}</Txt>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  total: {
    backgroundColor: 'rgba(123,79,255,0.06)', borderWidth: 1, borderColor: 'rgba(123,79,255,0.2)',
    borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14,
  },
  strike: { fontSize: 13, color: C.ink3, textDecorationLine: 'line-through', opacity: 0.8 },
  nowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 },
  now: { fontSize: 30, letterSpacing: -1, color: C.ink, flexShrink: 1, textAlign: 'right' },
  save: {
    flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.saveSoft, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9, marginTop: 12, borderWidth: 1, borderColor: 'rgba(15,157,88,0.2)',
  },
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, ...shadow1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line,
  },
  ic: { width: 28, height: 28, borderRadius: 8, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
});
