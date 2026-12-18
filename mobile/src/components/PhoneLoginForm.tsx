/* Telefon orqali kirish (saytdagi PhoneLoginForm bilan bir xil): raqam → kod → tasdiqlash. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Txt, Btn } from './ui';
import { Icons } from '../lib/icons';
import { C, F, R } from '../theme';
import { useStore } from '../state/store';
import { sendOtp, verifyOtp, preludeConfirm } from '../lib/api';
import { OTP_COOLDOWN, OTP_MAX_SENDS, OTP_MAX_TRIES } from '../lib/config';

export function maskPhone(raw: string) {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d.startsWith('998')) d = '998' + d.replace(/^998?/, '');
  d = d.slice(0, 12);
  const p = [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean);
  return '+' + p.join(' ');
}
export const phoneValid = (p: string) => String(p || '').replace(/\D/g, '').length === 12;

// Seans davomida har bir raqamga nechta kod so'ralgani (saytdagi sessionStorage o'rnida)
const sentCount: Record<string, number> = {};

export function PhoneLoginForm({ onAuth }: { onAuth?: () => void }) {
  const { t, setUser } = useStore();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('+998');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [tries, setTries] = useState(0);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const phoneDigits = phone.replace(/\D/g, '');

  const doSendCode = async () => {
    if (loading) return;
    if (!phoneValid(phone)) { setErr("Telefon raqamni to'liq kiriting"); return; }
    if (cooldown > 0) return;
    const sent = sentCount[phoneDigits] || 0;
    if (sent >= OTP_MAX_SENDS) { setErr("Kod ko'p marta so'raldi. Birozdan keyin qayta urinib ko'ring."); return; }
    setLoading(true); setErr('');
    let res: { ok: boolean; d: any };
    try { res = await sendOtp(phoneDigits, name); } catch { res = { ok: false, d: null }; }
    if (!alive.current) return;
    setLoading(false);
    if (!res.ok) {
      const msg = (res.d && (res.d.msg || res.d.error_description || res.d.message)) || '';
      if (/rate|too many|seconds/i.test(msg)) setErr("Juda tez so'raldi. Birozdan keyin qayta urinib ko'ring.");
      else setErr(/O'zbekiston/.test(msg) ? msg : res.d === null ? "Internet aloqasini tekshiring va qayta urinib ko'ring." : "Kodni yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
      return;
    }
    sentCount[phoneDigits] = sent + 1;
    setCooldown(OTP_COOLDOWN); setTries(0); setOtp('');
    setStep('code');
    setInfo(maskPhone(phoneDigits) + " raqamiga kod yuborildi. Kod Telegram orqali keladi, Telegram bo'lmasa SMS orqali.");
  };

  const doVerify = async () => {
    if (loading) return;
    const code = otp.replace(/\D/g, '');
    if (code.length < 4) { setErr("Kodni to'liq kiriting"); return; }
    if (tries >= OTP_MAX_TRIES) { setErr("Urinishlar tugadi. Yangi kod so'rang."); return; }
    setLoading(true); setErr('');
    preludeConfirm(phoneDigits, code);
    let res: { ok: boolean; d: any };
    try { res = await verifyOtp(phoneDigits, code); } catch { res = { ok: false, d: null }; }
    if (!alive.current) return;
    setLoading(false);
    const d = res.d;
    if (!res.ok || !d || !d.access_token) {
      setTries((n) => n + 1);
      setErr(res.d === null ? "Internet aloqasini tekshiring va qayta urinib ko'ring." : "Kod noto'g'ri yoki muddati o'tgan");
      return;
    }
    const uPhone = String((d.user && d.user.phone) || phoneDigits).replace(/\D/g, '');
    const finalName = d.user?.user_metadata?.name || name.trim() || maskPhone(uPhone);
    delete sentCount[phoneDigits];
    await setUser({
      name: finalName, email: uPhone, phone: '+' + uPhone,
      token: d.access_token, refresh: d.refresh_token,
      exp: Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
    });
    onAuth && onAuth();
  };

  if (step === 'code') return (
    <View style={{ gap: 12 }}>
      <View style={st.sent}>
        <View style={st.sentIc}><Icons.chat size={26} color={C.brand} /></View>
        <Txt weight="xbold" style={{ fontSize: 17 }}>Kodni kiriting</Txt>
        <Txt style={{ color: C.ink2, textAlign: 'center', fontSize: 13 }}>{info}</Txt>
        <Txt weight="bold" style={{ color: C.ink, textAlign: 'center', fontSize: 13 }}>{t.auth_code_check}</Txt>
      </View>
      <Field label="Tasdiqlash kodi" icon={<Icons.lock size={18} color={C.ink3} />}>
        <TextInput
          value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 8))} placeholder="123456"
          keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={8} autoFocus
          onSubmitEditing={doVerify} style={st.input} placeholderTextColor={C.ink3}
        />
      </Field>
      {!!err && <Txt style={st.err}>{err}</Txt>}
      <Btn title={loading ? 'Tekshirilmoqda...' : 'Tasdiqlash'} onPress={doVerify} loading={loading}
        iconRight={<Icons.arrow size={18} color="#fff" />} />
      <Pressable onPress={() => { if (cooldown <= 0) doSendCode(); }} disabled={cooldown > 0} hitSlop={6}>
        <Txt weight="semibold" style={[st.link, cooldown > 0 && { color: C.ink3 }]}>
          {cooldown > 0 ? 'Kodni qayta yuborish: ' + cooldown + ' s' : 'Kodni qayta yuborish'}
        </Txt>
      </Pressable>
      <Pressable onPress={() => { setStep('phone'); setErr(''); }} hitSlop={6}>
        <Txt weight="semibold" style={st.link}>← Raqamni o'zgartirish</Txt>
      </Pressable>
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      <Field label={t.auth_phone} icon={<Icons.phone size={18} color={C.ink3} />}>
        <TextInput
          value={phone} onChangeText={(v) => setPhone(maskPhone(v))} placeholder="+998 90 123 45 67"
          keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel"
          onSubmitEditing={doSendCode} style={st.input} placeholderTextColor={C.ink3}
        />
      </Field>
      <Field label={t.auth_name + ' (ixtiyoriy)'} icon={<Icons.user size={18} color={C.ink3} />}>
        <TextInput value={name} onChangeText={setName} placeholder={t.auth_name} style={st.input}
          placeholderTextColor={C.ink3} autoComplete="name" textContentType="name" maxLength={60} />
      </Field>
      {!!err && <Txt style={st.err}>{err}</Txt>}
      <Btn
        title={loading ? 'Yuborilmoqda...' : cooldown > 0 ? 'Qayta yuborish ' + cooldown + ' s' : 'Kod olish'}
        onPress={doSendCode} loading={loading} disabled={cooldown > 0}
        iconRight={!loading && !cooldown ? <Icons.arrow size={18} color="#fff" /> : undefined}
      />
      <Txt weight="semibold" style={{ color: C.brand, fontSize: 13, textAlign: 'center' }}>{t.auth_code_way}</Txt>
      <Txt style={{ color: C.ink3, fontSize: 12, textAlign: 'center' }}>
        Kirish va ro'yxatdan o'tish bir xil: raqamingizga kelgan kodni kiritasiz. {t.auth_note}
      </Txt>
    </View>
  );
}

function Field({ label, icon, children }: { label: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt weight="semibold" style={{ fontSize: 13, color: C.ink2 }}>{label}</Txt>
      <View style={st.field}>{icon}{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 14, backgroundColor: '#fff', minHeight: 50 },
  input: { flex: 1, fontFamily: F.semibold, fontSize: 16, color: C.ink, paddingVertical: 12 },
  err: { color: C.danger, fontSize: 13 },
  link: { color: C.brand, fontSize: 14, textAlign: 'center' },
  sent: { alignItems: 'center', gap: 6, padding: 16, borderRadius: R.lg, backgroundColor: C.brandSoft },
  sentIc: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
});
