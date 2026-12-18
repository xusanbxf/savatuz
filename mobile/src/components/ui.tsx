/* Umumiy kichik komponentlar: matn, tugma, sahifa sarlavhasi, mahsulot rasmi, skeleton. */
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextProps, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R, shadowBrand } from '../theme';
import { Icons } from '../lib/icons';
import { imgUrl } from '../lib/config';
import { Product } from '../lib/pricing';

export function Txt({ style, weight = 'regular', ...rest }: TextProps & { weight?: keyof typeof F }) {
  return <Text {...rest} style={[{ fontFamily: F[weight], color: C.ink, fontSize: 14 }, style]} />;
}

type BtnProps = {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'ghost' | 'soft' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  small?: boolean;
};
export function Btn({ title, onPress, kind = 'primary', disabled, loading, icon, iconRight, style, small }: BtnProps) {
  const bg = kind === 'primary' ? C.brand : kind === 'soft' ? C.brandSoft : kind === 'danger' ? C.danger : C.surface;
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : kind === 'soft' ? C.brandInk : C.ink;
  return (
    <Pressable
      onPress={disabled || loading ? undefined : onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: C.line },
        kind === 'primary' && !disabled && shadowBrand,
        style as any,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <Txt weight="bold" style={{ color: fg, fontSize: small ? 13 : 15 }}>{title}</Txt>
      {!loading && iconRight}
    </Pressable>
  );
}

/** Sahifa tepasidagi panel: orqaga tugmasi + sarlavha */
export function TopBar({ title, onBack, right }: { title?: string; onBack?: () => void; right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.topbar, { paddingTop: insets.top + 6 }]}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={10} style={s.iconBtn} accessibilityLabel="Orqaga">
          <Icons.back size={22} color={C.ink} />
        </Pressable>
      ) : <View style={{ width: 40 }} />}
      <Txt weight="bold" numberOfLines={1} style={{ flex: 1, fontSize: 17, textAlign: 'center' }}>{title || ''}</Txt>
      <View style={{ minWidth: 40, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** Mahsulot rasmi. Rasm bo'lmasa — saytdagidek rangli plitka va birinchi harf. */
export function ProductImage({ p, uri, style, contentFit = 'cover' }: { p?: Product; uri?: string | null; style?: any; contentFit?: 'cover' | 'contain' }) {
  const src = imgUrl(uri || p?.image_url || (p?.image_urls && p.image_urls[0]) || null);
  if (src) {
    return (
      <Image source={{ uri: src }} style={[{ backgroundColor: C.surface2 }, style]} contentFit={contentFit}
        transition={150} cachePolicy="memory-disk" recyclingKey={src} />
    );
  }
  return (
    <View style={[{ backgroundColor: p?.tile || C.surface2, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Txt weight="xbold" style={{ fontSize: 34, color: p?.accent || C.brand }}>{(p?.name?.uz || 'S').slice(0, 1)}</Txt>
    </View>
  );
}

export function Skeleton({ style }: { style?: any }) {
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={[{ backgroundColor: C.surface3, borderRadius: 8, opacity: a }, style]} />;
}

export function EmptyState({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, gap: 10 }}>
      {icon ? <View style={s.emptyIc}>{icon}</View> : null}
      <Txt weight="bold" style={{ fontSize: 18, textAlign: 'center' }}>{title}</Txt>
      {text ? <Txt style={{ color: C.ink2, textAlign: 'center', lineHeight: 20 }}>{text}</Txt> : null}
      {action}
    </View>
  );
}

export const s = StyleSheet.create({
  btn: {
    height: 52, borderRadius: R.pill, paddingHorizontal: 22,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  btnSmall: { height: 40, paddingHorizontal: 16 },
  topbar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8,
    backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyIc: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
