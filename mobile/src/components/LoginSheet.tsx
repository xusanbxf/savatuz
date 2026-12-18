/* Kirish oynasi (pastdan chiqadi). nav.openLogin() bilan ochiladi. */
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Txt } from './ui';
import { PhoneLoginForm } from './PhoneLoginForm';
import { Icons } from '../lib/icons';
import { C, R } from '../theme';
import { useNav } from '../nav';
import { useStore } from '../state/store';

export function LoginSheet() {
  const { loginOpen, closeLogin } = useNav();
  const { t } = useStore();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={loginOpen} transparent animationType="slide" onRequestClose={() => closeLogin(false)} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={st.scrim} onPress={() => closeLogin(false)} accessibilityLabel="Yopish" />
        <View style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={st.grab} />
          <View style={st.head}>
            <View style={{ flex: 1 }}>
              <Txt weight="xbold" style={{ fontSize: 20 }}>{t.login}</Txt>
              <Txt style={{ color: C.ink2, fontSize: 13, marginTop: 2 }}>{t.co_login_req_t}</Txt>
            </View>
            <Pressable onPress={() => closeLogin(false)} hitSlop={10} style={st.x} accessibilityLabel="Yopish">
              <Icons.x size={20} color={C.ink} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }} bounces={false}>
            {loginOpen && <PhoneLoginForm onAuth={() => closeLogin(true)} />}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(20,16,40,0.45)' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 8, maxHeight: '92%' },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  x: { width: 36, height: 36, borderRadius: R.pill, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
});
