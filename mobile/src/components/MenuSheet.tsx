/* Yon menyu (saytdagi MobileMenu): hisob, bo'limlar, til, chiqish. */
import React from 'react';
import { Modal, Pressable, StyleSheet, View, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from './ui';
import { Icons } from '../lib/icons';
import { C, F, R } from '../theme';
import { useNav, TabName } from '../nav';
import { useStore } from '../state/store';
import { maskPhone } from './PhoneLoginForm';

export function MenuSheet() {
  const { menuOpen, setMenuOpen, setTab, openLogin } = useNav();
  const { t, lang, setLang, user, logout } = useStore();
  const insets = useSafeAreaInsets();
  const close = () => setMenuOpen(false);
  const go = (tab: TabName) => { close(); setTab(tab); };

  const askLogout = () => {
    Alert.alert(t.auth_logout, lang === 'ru' ? 'Выйти из аккаунта?' : 'Hisobdan chiqasizmi?', [
      { text: lang === 'ru' ? 'Отмена' : 'Bekor qilish', style: 'cancel' },
      { text: t.auth_logout, style: 'destructive', onPress: () => { close(); logout(); } },
    ]);
  };

  const items: { tab: TabName; label: string; icon: keyof typeof Icons }[] = [
    { tab: 'home', label: t.nav_home, icon: 'home' as any },
    { tab: 'catalog', label: t.nav_catalog, icon: 'grid' as any },
    { tab: 'orders', label: t.nav_track, icon: 'box' as any },
    { tab: 'help', label: t.nav_help, icon: 'help' as any },
  ];

  return (
    <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={[st.panel, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
          <View style={st.head}>
            <Txt style={{ fontFamily: F.displayX, fontSize: 20, color: C.ink }}>
              SAVAT<Txt style={{ fontFamily: F.displayX, fontSize: 20, color: C.brand }}>.UZ</Txt>
            </Txt>
            <Pressable onPress={close} hitSlop={10} style={st.x} accessibilityLabel="Yopish">
              <Icons.x size={20} color={C.ink} />
            </Pressable>
          </View>

          <Pressable style={st.acct} onPress={() => { close(); if (user) setTab('orders'); else openLogin(); }}>
            <View style={st.acctIc}><Icons.user size={20} color={C.brand} /></View>
            <View style={{ flex: 1 }}>
              <Txt weight="bold" numberOfLines={1} style={{ fontSize: 15 }}>
                {user ? `${t.auth_hello}, ${String(user.name || '').split(' ')[0]}` : t.login}
              </Txt>
              <Txt numberOfLines={1} style={{ color: C.ink2, fontSize: 13 }}>{user ? (user.phone ? maskPhone(user.phone) : user.email) : t.auth_reg_tab}</Txt>
            </View>
          </Pressable>

          <View style={{ marginTop: 8 }}>
            {items.map((it) => {
              const Ic = (Icons as any)[it.icon] || Icons.arrow;
              return (
                <Pressable key={it.tab} onPress={() => go(it.tab)} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.surface2 }]}>
                  <Ic size={20} color={C.ink2} />
                  <Txt weight="semibold" style={{ fontSize: 16 }}>{it.label}</Txt>
                </Pressable>
              );
            })}
          </View>

          <View style={{ flex: 1 }} />
          <View style={st.lang}>
            {(['uz', 'ru'] as const).map((l) => (
              <Pressable key={l} onPress={() => setLang(l)} style={[st.langBtn, lang === l && st.langOn]}>
                <Txt weight="bold" style={{ color: lang === l ? '#fff' : C.ink2 }}>{l.toUpperCase()}</Txt>
              </Pressable>
            ))}
          </View>
          {user && (
            <Pressable onPress={askLogout} style={st.logout}>
              <Txt weight="bold" style={{ color: C.danger }}>{t.auth_logout}</Txt>
            </Pressable>
          )}
        </View>
        <Pressable style={st.scrim} onPress={close} accessibilityLabel="Yopish" />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  panel: { width: '82%', maxWidth: 340, backgroundColor: '#fff', paddingHorizontal: 18 },
  scrim: { flex: 1, backgroundColor: 'rgba(20,16,40,0.45)' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  x: { width: 36, height: 36, borderRadius: R.pill, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  acct: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: R.lg, backgroundColor: C.brandSoft },
  acctIc: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 8, borderRadius: R.md },
  lang: { flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: C.surface2, borderRadius: R.pill, padding: 4, marginBottom: 12 },
  langBtn: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: R.pill },
  langOn: { backgroundColor: C.brand },
  logout: { paddingVertical: 14, alignItems: 'center', borderRadius: R.md, backgroundColor: '#FDECEA' },
});
