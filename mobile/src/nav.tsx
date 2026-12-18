/* Oddiy navigatsiya: 5 ta pastki bo'lim (tab) va har birining ustida ochiladigan sahifalar (stack).
   Android "orqaga" tugmasi stack'dan bitta sahifani yopadi. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';

export type TabName = 'home' | 'catalog' | 'orders' | 'help' | 'cart';
export type Route =
  | { name: 'product'; params: { id: number; startImg?: string | null } }
  | { name: 'checkout'; params?: undefined }
  | { name: 'success'; params: { order: any } }
  | { name: 'search'; params?: { query?: string } }
  | { name: 'photoSearch'; params?: undefined };

type Nav = {
  tab: TabName;
  stack: Route[];
  route: Route | null;
  setTab: (t: TabName, opts?: { cat?: string }) => void;
  navigate: (r: Route) => void;
  replace: (r: Route) => void;
  goBack: () => boolean;
  resetTo: (t: TabName) => void;
  catalogCat: string;
  setCatalogCat: (c: string) => void;
  loginOpen: boolean;
  openLogin: (onDone?: () => void) => void;
  closeLogin: (success?: boolean) => void;
  menuOpen: boolean;
  setMenuOpen: (v: boolean) => void;
  /* Savat butun ekran emas: o'ngdan chiqadigan yon panel (saytdagi kabi) */
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  scrollTopSignal: number;
};

const Ctx = createContext<Nav | null>(null);
export function useNav() {
  const n = useContext(Ctx);
  if (!n) throw new Error('NavProvider yo\'q');
  return n;
}

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTabState] = useState<TabName>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const [catalogCat, setCatalogCat] = useState('all');
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [scrollTopSignal, setScrollTopSignal] = useState(0);
  const afterLogin = useRef<(() => void) | null>(null);

  const setTab = useCallback((t: TabName, opts?: { cat?: string }) => {
    // "Savat" bo'limi alohida sahifa emas — joriy sahifa ustida yon panel ochiladi
    if (t === 'cart') { setCartOpen(true); return; }
    setCartOpen(false);
    if (opts?.cat) setCatalogCat(opts.cat);
    setStack([]);
    setTabState((cur) => {
      if (cur === t) setScrollTopSignal((n) => n + 1); // shu tabni qayta bossa — tepaga
      return t;
    });
  }, []);
  const navigate = useCallback((r: Route) => { setCartOpen(false); setStack((s) => [...s, r]); }, []);
  const replace = useCallback((r: Route) => setStack((s) => [...s.slice(0, -1), r]), []);
  const resetTo = useCallback((t: TabName) => { setCartOpen(false); setStack([]); setTabState(t === 'cart' ? 'home' : t); }, []);

  const stackRef = useRef(stack); stackRef.current = stack;
  const tabRef = useRef(tab); tabRef.current = tab;
  const loginRef = useRef(loginOpen); loginRef.current = loginOpen;
  const menuRef = useRef(menuOpen); menuRef.current = menuOpen;
  const cartRef = useRef(cartOpen); cartRef.current = cartOpen;

  const goBack = useCallback(() => {
    if (loginRef.current) { setLoginOpen(false); afterLogin.current = null; return true; }
    if (menuRef.current) { setMenuOpen(false); return true; }
    if (cartRef.current) { setCartOpen(false); return true; }
    if (stackRef.current.length) { setStack((s) => s.slice(0, -1)); return true; }
    if (tabRef.current !== 'home') { setTabState('home'); return true; }
    return false; // ilovadan chiqish
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => goBack());
    return () => sub.remove();
  }, [goBack]);

  const openLogin = useCallback((onDone?: () => void) => { afterLogin.current = onDone || null; setLoginOpen(true); }, []);
  const closeLogin = useCallback((success?: boolean) => {
    setLoginOpen(false);
    const cb = afterLogin.current; afterLogin.current = null;
    if (success && cb) cb();
  }, []);

  const value = useMemo<Nav>(() => ({
    tab, stack, route: stack.length ? stack[stack.length - 1] : null, setTab, navigate, replace, goBack, resetTo,
    catalogCat, setCatalogCat, loginOpen, openLogin, closeLogin, menuOpen, setMenuOpen, cartOpen, setCartOpen, scrollTopSignal,
  }), [tab, stack, setTab, navigate, replace, goBack, resetTo, catalogCat, loginOpen, openLogin, closeLogin, menuOpen, cartOpen, scrollTopSignal]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
