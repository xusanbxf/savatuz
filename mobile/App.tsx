import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
// Faqat kerakli qalinliklar (paket indeksidan olsak, hamma 18 ta shrift ilovaga qo'shilib ketadi)
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';

import { StoreProvider, useStore } from './src/state/store';
import { NavProvider, TabName, useNav } from './src/nav';
import { C } from './src/theme';
import { Icons } from './src/lib/icons';
import { Txt } from './src/components/ui';
import { LoginSheet } from './src/components/LoginSheet';
import { MenuSheet } from './src/components/MenuSheet';

import HomeScreen from './src/screens/HomeScreen';
import CatalogScreen from './src/screens/CatalogScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import HelpScreen from './src/screens/HelpScreen';
import CartScreen from './src/screens/CartScreen';
import ProductScreen from './src/screens/ProductScreen';
import CheckoutScreen from './src/screens/CheckoutScreen';
import SuccessScreen from './src/screens/SuccessScreen';
import SearchScreen from './src/screens/SearchScreen';
import PhotoSearchScreen from './src/screens/PhotoSearchScreen';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, Manrope_700Bold, Manrope_800ExtraBold,
  });
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <NavProvider>
          <Root fontsLoaded={fontsLoaded || !!fontError} />
        </NavProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Root({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready } = useStore();
  const ok = fontsLoaded && ready;
  useEffect(() => { if (ok) SplashScreen.hideAsync().catch(() => {}); }, [ok]);
  if (!ok) return null;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="dark" />
      <Screens />
      <BottomNav />
      <Toast />
      <MenuSheet />
      <LoginSheet />
    </View>
  );
}

const TAB_SCREENS: Record<TabName, React.ComponentType> = {
  home: HomeScreen,
  catalog: CatalogScreen,
  orders: OrdersScreen,
  help: HelpScreen,
  cart: CartScreen,
};

function Screens() {
  const { tab, route } = useNav();
  const Tab = TAB_SCREENS[tab];
  let Top: React.ReactNode = null;
  if (route) {
    switch (route.name) {
      case 'product': Top = <ProductScreen key={'p' + route.params.id + (route.params.startImg || '')} id={route.params.id} startImg={route.params.startImg} />; break;
      case 'checkout': Top = <CheckoutScreen />; break;
      case 'success': Top = <SuccessScreen order={route.params.order} />; break;
      case 'search': Top = <SearchScreen initialQuery={route.params?.query} />; break;
      case 'photoSearch': Top = <PhotoSearchScreen />; break;
    }
  }
  return (
    <View style={{ flex: 1 }}>
      {/* Tab sahifasi joyida qoladi (holati, aylantirish joyi saqlanadi), ustidan sahifa ochiladi */}
      <View style={[StyleSheet.absoluteFill, Top ? { opacity: 0 } : null]} pointerEvents={Top ? 'none' : 'auto'}>
        <Tab key={tab} />
      </View>
      {Top ? <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]}>{Top}</View> : null}
    </View>
  );
}

/* Pastki menyu — saytdagi 5 ta tugma */
function BottomNav() {
  const { t, cartCount } = useStore();
  const { tab, route, setTab } = useNav();
  const insets = useSafeAreaInsets();
  // Mahsulot va rasmiylashtirish sahifalarida o'zining pastki paneli bor
  if (route && (route.name === 'product' || route.name === 'checkout')) return null;
  const items: { id: TabName; label: string; icon: keyof typeof Icons }[] = [
    { id: 'home', label: t.nav_home, icon: 'home' },
    { id: 'catalog', label: t.nav_catalog, icon: 'grid' },
    { id: 'orders', label: t.nav_track, icon: 'box' },
    { id: 'help', label: t.nav_help, icon: 'help' },
    { id: 'cart', label: t.cart_title, icon: 'cart' },
  ];
  return (
    <View style={[st.nav, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      {items.map((it) => {
        const active = !route && tab === it.id;
        const Ic = Icons[it.icon];
        return (
          <Pressable key={it.id} style={st.navBtn} onPress={() => setTab(it.id)} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <View>
              <Ic size={22} color={active ? C.brand : C.ink3} />
              {it.id === 'cart' && cartCount > 0 ? (
                <View style={st.badge}><Txt weight="bold" style={{ color: '#fff', fontSize: 10 }}>{cartCount > 99 ? '99+' : cartCount}</Txt></View>
              ) : null}
            </View>
            <Txt weight={active ? 'bold' : 'medium'} numberOfLines={1} style={{ fontSize: 10.5, color: active ? C.brand : C.ink3, marginTop: 3 }}>{it.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function Toast() {
  const { toast } = useStore();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={[st.toast, { bottom: insets.bottom + 84 }]}>
      <View style={st.toastOk}><Icons.check size={13} color="#fff" /></View>
      <Txt weight="semibold" style={{ color: '#fff' }}>{toast}</Txt>
    </View>
  );
}

const st = StyleSheet.create({
  nav: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line,
    paddingTop: 6,
  },
  navBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  badge: {
    position: 'absolute', top: -6, right: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: C.hot, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff',
  },
  toast: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 999,
  },
  toastOk: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.save, alignItems: 'center', justifyContent: 'center' },
});
