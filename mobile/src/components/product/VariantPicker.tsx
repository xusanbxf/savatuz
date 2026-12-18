/* Variant tanlagich — saytdagi VariantPicker (index.html) bilan bir xil:
   rang — kichik rasmli kartochkalar (rasm bo'lmasa color_hex doira), o'lcham/model — chip tugmalar.
   Tanlangan rangda yo'q o'lcham (p.avail) o'chirilgan va chizilgan holda ko'rinadi. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { C, R } from '../../theme';
import { Variant } from '../../lib/api';
import { Icons } from '../../lib/icons';
import { ProductImage, Txt } from '../ui';

export type SelVars = Record<string, Variant>;

/** Variantlarni turi bo'yicha guruhlash (kelgan tartibda, saytdagidek) */
export function groupVariants(variants: Variant[]) {
  const groups: [string, Variant[]][] = [];
  const map: Record<string, Variant[]> = {};
  variants.forEach((v) => {
    if (!map[v.type]) { map[v.type] = []; groups.push([v.type, map[v.type]]); }
    map[v.type].push(v);
  });
  return groups;
}

export function VariantPicker({ variants, selected, onSelect, avail, t }: {
  variants: Variant[];
  selected: SelVars;
  onSelect: (type: string, v: Variant) => void;
  avail: Record<string, any> | null;
  t: Record<string, any>;
}) {
  if (!variants || variants.length === 0) return null;
  const groups = groupVariants(variants);
  const typeLabels: Record<string, string> = {
    color: t.var_color || 'Rangi', size: t.var_size || "O'lchami", model: t.var_model || 'Modeli',
  };

  return (
    <View style={{ marginVertical: 8 }}>
      {groups.map(([type, items]) => {
        const sel = selected[type];
        return (
          <View key={type} style={{ marginBottom: 16 }}>
            <VarLabel label={typeLabels[type] || type} value={sel ? sel.value : null} />
            {type === 'color' ? (
              <View style={st.wrap}>
                {items.map((v) => {
                  const isOn = !!sel && sel.id === v.id;
                  const imgSrc = v.image_url || null;
                  const sz = imgSrc ? 56 : 40;
                  return (
                    <Pressable key={v.id} onPress={() => onSelect(type, v)} accessibilityRole="radio"
                      accessibilityState={{ selected: isOn }} accessibilityLabel={v.value}
                      style={[st.colorOpt, { width: sz, height: sz }, isOn && st.colorOn]}>
                      {imgSrc ? (
                        <ProductImage uri={imgSrc} style={StyleSheet.absoluteFill} />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, { backgroundColor: v.color_hex || '#ccc' }]} />
                      )}
                      {isOn ? (
                        <View style={[st.colorCheck, !imgSrc && { backgroundColor: 'transparent' }]}>
                          <Icons.check size={18} color={imgSrc ? C.brand : '#fff'} strokeWidth={3} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={st.wrap}>
                {items.map((v) => {
                  const isOn = !!sel && sel.id === v.id;
                  // Taobao'da bu rangda shu o'lcham yo'q bo'lsa — tanlab bo'lmaydi
                  const colSel = selected.color;
                  const okList = type === 'size' && colSel && avail && Array.isArray(avail[colSel.value]) ? (avail[colSel.value] as string[]) : null;
                  const off = okList ? okList.indexOf(v.value) < 0 : false;
                  return (
                    <Pressable key={v.id} disabled={off} onPress={() => onSelect(type, v)} accessibilityRole="radio"
                      accessibilityState={{ selected: isOn, disabled: off }}
                      style={[st.chip, isOn && st.chipOn, off && { opacity: 0.35 }]}>
                      <Txt weight={isOn ? 'semibold' : 'medium'}
                        style={[{ fontSize: 13, color: isOn ? C.brand : C.ink2 }, off && { textDecorationLine: 'line-through' }]}>
                        {v.value}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Rang variantlari bo'lmagan, lekin bir nechta rasmli mahsulot: ko'rinishni rasm bo'yicha tanlash (saytdagi look-pick) */
export function LookPicker({ imgs, selImg, onPick, t }: {
  imgs: string[]; selImg: string | null; onPick: (url: string, i: number) => void; t: Record<string, any>;
}) {
  const selIdx = selImg ? imgs.indexOf(selImg) : -1;
  return (
    <View style={{ marginVertical: 8, marginBottom: 16 }}>
      <VarLabel label={t.var_look} value={selImg !== null && selIdx >= 0 ? t.var_chosen + ' ' + (selIdx + 1) : null} />
      <View style={st.wrap}>
        {imgs.map((url, i) => {
          const on = selImg === url;
          return (
            <Pressable key={i + '|' + url} onPress={() => onPick(url, i)} accessibilityRole="radio"
              accessibilityState={{ selected: on }} accessibilityLabel={String(i + 1)}
              style={[st.colorOpt, { width: 58, height: 58 }, on && st.colorOn]}>
              <ProductImage uri={url} style={StyleSheet.absoluteFill} />
              {on ? <View style={st.lookOk}><Icons.check size={20} color={C.brand} strokeWidth={3} /></View> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function VarLabel({ label, value }: { label: string; value: string | null }) {
  return (
    <Txt style={st.label}>
      <Txt weight="semibold" style={st.labelCaps}>{String(label || '').toUpperCase()}</Txt>
      {value ? <Txt weight="bold" style={{ fontSize: 13, color: C.ink }}> — {value}</Txt> : null}
    </Txt>
  );
}

export function PickWarn({ text }: { text: string }) {
  return (
    <View style={st.warn}>
      <Icons.alert size={15} color="#e05c00" />
      <Txt weight="bold" style={{ color: '#e05c00', fontSize: 13, flex: 1 }}>{text}</Txt>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { marginBottom: 8 },
  labelCaps: { fontSize: 11.5, color: C.ink3, letterSpacing: 0.7 },
  colorOpt: {
    borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: C.line2, backgroundColor: C.surface2,
  },
  colorOn: { borderColor: C.brand, shadowColor: C.brand, shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 0 }, elevation: 2 },
  colorCheck: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(108,43,217,0.15)', alignItems: 'center', justifyContent: 'center' },
  lookOk: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(108,43,217,0.18)', alignItems: 'center', justifyContent: 'center' },
  chip: {
    paddingHorizontal: 15, paddingVertical: 8, borderRadius: R.pill, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.surface2, minHeight: 36, justifyContent: 'center',
  },
  chipOn: { borderColor: C.brand, backgroundColor: C.brandSoft },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
});
