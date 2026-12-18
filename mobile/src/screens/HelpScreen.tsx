/* Yordam markazi — saytdagi HelpPage: aloqa telefoni, savol-javoblar, admin bilan chat.
   Chat xabarlari faqat shu sahifa ochiq va ilova faol bo'lganda har ~3 soniyada yangilanadi. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState, FlatList, KeyboardAvoidingView, LayoutAnimation, Linking, Modal, Platform, Pressable, ScrollView,
  StyleSheet, TextInput, View,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../state/store';
import { useNav } from '../nav';
import { C, F, R, shadow1, shadowBrand } from '../theme';
import { Icons } from '../lib/icons';
import { Txt } from '../components/ui';
import { CONTACT_PHONE } from '../lib/config';
import { fetchChat, sendChat } from '../lib/api';

const POLL_MS = 3000;
const MAX_LEN = 4000;

type ChatMsg = { id: number; sender: string; message: string; created_at?: string };

export default function HelpScreen() {
  const { t, lang, user } = useStore();
  const { openLogin, scrollTopSignal } = useNav();
  const insets = useSafeAreaInsets();
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [unread, setUnread] = useState(0);
  const lastIdRef = useRef(0);
  const chatOpenRef = useRef(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const scrollRef = useRef<ScrollViewInstance>(null);
  chatOpenRef.current = chatOpen;

  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: true }); }, [scrollTopSignal]);

  const faqs: { q: string; a: string }[] = t.faqs || [];

  const fetchMessages = useCallback(async () => {
    if (!user || inFlight.current) return;
    inFlight.current = true;
    try {
      const msgs = (await fetchChat()) as ChatMsg[] | null;
      if (!alive.current || !msgs || !msgs.length) return;
      const maxId = msgs[msgs.length - 1].id;
      if (maxId > lastIdRef.current) {
        const isFirst = lastIdRef.current === 0;
        const newAdmin = isFirst ? [] : msgs.filter((m) => m.id > lastIdRef.current && m.sender === 'admin');
        setMessages(msgs);
        lastIdRef.current = maxId;
        if (!chatOpenRef.current && newAdmin.length) setUnread((u) => u + newAdmin.length);
      }
    } catch {
      /* tarmoq xatosi — keyingi safar yana urinamiz */
    } finally {
      inFlight.current = false;
    }
  }, [user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mijoz o'zgarsa — chat qaytadan
  useEffect(() => { lastIdRef.current = 0; setMessages([]); setUnread(0); }, [user?.email]);

  // So'rov: faqat sahifa ochiq va ilova faol bo'lganda
  useEffect(() => {
    if (!user) return;
    fetchMessages();
    const iv = setInterval(() => { if (AppState.currentState === 'active') fetchMessages(); }, POLL_MS);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') fetchMessages(); });
    return () => { clearInterval(iv); sub.remove(); };
  }, [user?.email, fetchMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (chatOpen) setUnread(0); }, [chatOpen]);

  const toggleFaq = (i: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenFaq((cur) => (cur === i ? null : i));
  };

  const lastMsg = messages.length ? messages[messages.length - 1] : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.header, { paddingTop: insets.top + 10 }]}>
        <Txt style={st.h1}>{t.help_title || 'Yordam markazi'}</Txt>
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
        <Txt style={st.sub}>{t.help_sub}</Txt>

        {/* Aloqa */}
        <Pressable onPress={() => Linking.openURL('tel:' + CONTACT_PHONE.tel).catch(() => {})} accessibilityRole="link"
          style={({ pressed }) => [st.contact, pressed && { borderColor: C.brand }]}>
          <View style={st.contactIc}><Icons.phone size={22} color={C.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt style={{ fontSize: 13, color: C.ink3, marginBottom: 2 }} numberOfLines={2}>{t.contact_d}</Txt>
            <Txt style={st.contactN} numberOfLines={1} adjustsFontSizeToFit>{CONTACT_PHONE.show}</Txt>
          </View>
          <View style={st.callBtn}><Icons.phone size={18} color="#fff" /></View>
        </Pressable>

        {/* Chat */}
        {user ? (
          <Pressable onPress={() => setChatOpen(true)} style={({ pressed }) => [st.chatEntry, pressed && { opacity: 0.92 }]} accessibilityRole="button">
            <View style={st.chatAv}><Icons.chat size={24} color="#fff" /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt style={{ fontFamily: F.displayX, fontSize: 15.5, color: '#fff' }} numberOfLines={1}>{t.chat_title}</Txt>
              <Txt style={{ color: 'rgba(255,255,255,0.82)', fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>
                {lastMsg ? lastMsg.message : t.chat_greeting}
              </Txt>
            </View>
            {unread > 0 ? (
              <View style={st.unread}><Txt weight="xbold" style={{ color: '#fff', fontSize: 11 }}>{unread > 99 ? '99+' : unread}</Txt></View>
            ) : (
              <Icons.arrow size={20} color="#fff" />
            )}
          </Pressable>
        ) : (
          <View style={st.chatLogin}>
            <Icons.chat size={30} color="#fff" />
            <Txt style={{ fontFamily: F.displayX, fontSize: 16, color: '#fff', marginTop: 10, marginBottom: 8, textAlign: 'center' }}>{t.chat_admin_title}</Txt>
            <Txt style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.85)', marginBottom: 16, textAlign: 'center' }}>{t.chat_admin_sub}</Txt>
            <Pressable onPress={() => openLogin(() => setChatOpen(true))} style={({ pressed }) => [st.chatLoginBtn, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Txt weight="xbold" style={{ color: C.brandInk, fontSize: 14 }}>{t.chat_login_btn}</Txt>
            </Pressable>
          </View>
        )}

        {/* Savol-javoblar */}
        <View style={{ gap: 8, marginTop: 20 }}>
          {faqs.map((f, i) => {
            const on = openFaq === i;
            return (
              <View key={i} style={[st.faq, on && { borderColor: C.brand }]}>
                <Pressable onPress={() => toggleFaq(i)} style={st.faqQ} accessibilityRole="button" accessibilityState={{ expanded: on }}>
                  <Txt weight="bold" style={{ flex: 1, fontSize: 14.5, lineHeight: 20 }}>{f.q}</Txt>
                  <View style={{ transform: [{ rotate: on ? '45deg' : '0deg' }] }}><Icons.plus size={20} color={C.brand} /></View>
                </Pressable>
                {on ? <Txt style={st.faqA}>{f.a}</Txt> : null}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {user ? (
        <ChatModal open={chatOpen} onClose={() => setChatOpen(false)} messages={messages} refresh={fetchMessages} lang={lang} />
      ) : null}
    </View>
  );
}

/* ---- To'liq ekranli chat ---- */
function ChatModal({ open, onClose, messages, refresh, lang }: {
  open: boolean; onClose: () => void; messages: ChatMsg[]; refresh: () => Promise<void>; lang: string;
}) {
  const { t } = useStore();
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState(false);
  const listRef = useRef<FlatList<ChatMsg>>(null);

  const toEnd = (animated = true) => setTimeout(() => listRef.current?.scrollToEnd({ animated }), 60);

  useEffect(() => { if (open) toEnd(false); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const text = msg.trim().slice(0, MAX_LEN);
    if (!text || sending) return;
    setSending(true); setSendErr(false);
    setMsg('');
    let ok = false;
    try { ok = await sendChat(text); } catch { ok = false; }
    if (!ok) { setMsg(text); setSendErr(true); }
    setSending(false);
    await refresh();
    toEnd();
  };

  const can = !!msg.trim() && !sending;

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#f7f5fb' }}>
        <View style={[st.chatHead, { paddingTop: insets.top + 10 }]}>
          <View style={st.headAv}><Icons.basket size={18} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt style={{ color: '#fff', fontFamily: F.displayX, fontSize: 15 }} numberOfLines={1}>{t.chat_title}</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#34d399' }} />
              <Txt style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11.5 }}>{t.chat_online}</Txt>
            </View>
          </View>
          <Pressable onPress={onClose} hitSlop={10} style={st.closeBtn} accessibilityLabel={t.back}>
            <Icons.x size={18} color="#fff" />
          </Pressable>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m, i) => String(m.id ?? i)}
            contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={{ alignItems: 'center', paddingVertical: 28, gap: 8 }}>
                <Icons.wave size={30} color={C.brand} />
                <Txt style={{ color: '#8a849c', fontSize: 13.5, textAlign: 'center' }}>{t.chat_greeting}</Txt>
              </View>
            }
            renderItem={({ item: m }) => {
              const isUser = m.sender === 'user';
              return (
                <View style={{ flexDirection: 'row', justifyContent: isUser ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 6 }}>
                  {!isUser ? <View style={st.msgAv}><Icons.basket size={14} /></View> : null}
                  <View style={[st.bubble, isUser ? st.bubbleUser : st.bubbleAdmin]}>
                    <Txt selectable style={{ fontSize: 14, lineHeight: 21, color: isUser ? '#fff' : '#1b1430' }}>{m.message}</Txt>
                    {m.created_at ? (
                      <Txt style={{ fontSize: 10.5, marginTop: 3, alignSelf: 'flex-end', color: isUser ? 'rgba(255,255,255,0.75)' : C.ink3 }}>{hhmm(m.created_at)}</Txt>
                    ) : null}
                  </View>
                </View>
              );
            }}
          />

          {sendErr ? (
            <Txt weight="semibold" style={{ color: C.hot, fontSize: 12.5, textAlign: 'center', paddingVertical: 6, backgroundColor: '#fff' }}>
              {t.chat_send_err || (lang === 'ru' ? 'Сообщение не отправлено. Попробуйте ещё раз.' : "Xabar yuborilmadi. Qayta urinib ko'ring.")}
            </Txt>
          ) : null}
          <View style={[st.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <TextInput
              value={msg}
              onChangeText={(v) => { setMsg(v); if (sendErr) setSendErr(false); }}
              placeholder={t.chat_placeholder}
              placeholderTextColor={C.ink3}
              maxLength={MAX_LEN}
              multiline
              style={st.input}
              editable={!sending}
            />
            <Pressable onPress={send} disabled={!can} accessibilityRole="button" accessibilityLabel="Yuborish"
              style={[st.sendBtn, { backgroundColor: can ? C.brand : '#ece8f4' }]}>
              <View style={{ transform: [{ rotate: '-90deg' }] }}><Icons.arrow size={18} color={can ? '#fff' : '#8a849c'} /></View>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function hhmm(s: string) {
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

const st = StyleSheet.create({
  header: { paddingHorizontal: 18, paddingBottom: 10, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  h1: { fontFamily: F.displayX, fontSize: 24, letterSpacing: -0.5, color: C.ink },
  sub: { color: C.ink3, fontSize: 14.5, marginBottom: 16 },
  contact: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingVertical: 16, paddingHorizontal: 16, marginBottom: 14 },
  contactIc: { width: 46, height: 46, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' },
  contactN: { fontFamily: F.displayX, fontSize: 18, color: C.ink },
  callBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.save, alignItems: 'center', justifyContent: 'center' },
  chatEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#6d3df0', borderRadius: 18, padding: 14, ...shadowBrand },
  chatAv: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  unread: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: '#e11d48', alignItems: 'center', justifyContent: 'center' },
  chatLogin: { alignItems: 'center', backgroundColor: '#5b21b6', borderRadius: 18, paddingVertical: 22, paddingHorizontal: 20 },
  chatLoginBtn: { backgroundColor: '#fff', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 24, alignSelf: 'stretch', alignItems: 'center' },
  faq: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, overflow: 'hidden' },
  faqQ: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15, paddingHorizontal: 16 },
  faqA: { paddingHorizontal: 16, paddingBottom: 16, fontSize: 14, color: C.ink2, lineHeight: 22 },
  chatHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingBottom: 12, backgroundColor: '#5b21b6' },
  headAv: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  closeBtn: { width: 34, height: 34, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  msgAv: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#6d3df0', alignItems: 'center', justifyContent: 'center' },
  bubble: { maxWidth: '78%', paddingVertical: 9, paddingHorizontal: 13, ...shadow1, shadowOpacity: 0.05, elevation: 1 },
  bubbleUser: { backgroundColor: C.brand, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomLeftRadius: 16, borderBottomRightRadius: 4 },
  bubbleAdmin: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomRightRadius: 16, borderBottomLeftRadius: 4 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#ece8f4' },
  input: {
    flex: 1, minHeight: 42, maxHeight: 120, borderWidth: 1.5, borderColor: '#ece8f4', borderRadius: 12, paddingHorizontal: 12,
    paddingTop: Platform.OS === 'ios' ? 11 : 8, paddingBottom: Platform.OS === 'ios' ? 11 : 8,
    fontFamily: F.regular, fontSize: 14.5, color: C.ink, backgroundColor: '#f7f5fb',
  },
  sendBtn: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
