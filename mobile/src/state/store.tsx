/* Ilova holati: til, savat, kargo turi, mijoz, mahsulotlar, xabarnoma (toast).
   Saytdagi App() holati bilan bir xil mantiq. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { I18N } from '../lib/i18n';
import { CargoType, CartItem, Product } from '../lib/pricing';
import { consumeSessionExpired, fetchProducts, loadUser, onUserChange, saveUser, signOut, User } from '../lib/api';

type Lang = 'uz' | 'ru';

type Store = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: Record<string, any>;
  ready: boolean;
  products: Product[];
  productsLoading: boolean;
  productsError: boolean;
  reloadProducts: () => Promise<void>;
  cart: CartItem[];
  cartCount: number;
  addToCart: (p: Product, varLabel?: string, selectedImg?: string | null) => void;
  changeQty: (id: number, variant: string, d: number) => void;
  removeItem: (id: number, variant: string) => void;
  decItem: (id: number, variant: string) => void;
  cartQty: (id: number, variant?: string) => number;
  clearCart: () => void;
  cargoType: CargoType;
  setCargoType: (c: CargoType) => void;
  user: User | null;
  setUser: (u: User | null) => Promise<void>;
  logout: () => Promise<void>;
  toast: string | null;
  showToast: (msg: string) => void;
};

const Ctx = createContext<Store | null>(null);

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider yo\'q');
  return s;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>('uz');
  const langRef = useRef<Lang>('uz');
  const showToastRef = useRef<((m: string) => void) | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cargoType, setCargoTypeState] = useState<CargoType>('avto');
  const [user, setUserState] = useState<User | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);

  // Saqlangan holatni yuklash
  useEffect(() => {
    (async () => {
      try {
        const [l, c, cg] = await Promise.all([
          AsyncStorage.getItem('savat_lang'),
          AsyncStorage.getItem('savat_cart'),
          AsyncStorage.getItem('savat_cargo'),
        ]);
        if (l === 'ru' || l === 'uz') setLangState(l);
        if (c) { try { const arr = JSON.parse(c); if (Array.isArray(arr)) setCart(arr); } catch {} }
        if (cg === 'avia' || cg === 'avto') setCargoTypeState(cg);
        setUserState(await loadUser());
      } finally {
        setReady(true);
      }
    })();
    return onUserChange((u) => {
      setUserState(u);
      if (!u && consumeSessionExpired()) showToastRef.current?.(I18N[langRef.current].session_expired);
    });
  }, []);

  useEffect(() => { if (ready) AsyncStorage.setItem('savat_cart', JSON.stringify(cart)).catch(() => {}); }, [cart, ready]);

  const setLang = useCallback((l: Lang) => { setLangState(l); AsyncStorage.setItem('savat_lang', l).catch(() => {}); }, []);
  const setCargoType = useCallback((c: CargoType) => { setCargoTypeState(c); AsyncStorage.setItem('savat_cargo', c).catch(() => {}); }, []);

  const reloadProducts = useCallback(async () => {
    setProductsError(false);
    try {
      const rows = await fetchProducts();
      setProducts(rows);
      // Savatdagi mahsulotlar ma'lumotini yangilaymiz (narx o'zgargan bo'lishi mumkin); o'chirilganlarini olib tashlaymiz
      if (rows.length) {
        const byId = new Map(rows.map((p) => [p.id, p]));
        setCart((c) => c.filter((it) => byId.has(it.p.id)).map((it) => ({ ...it, p: byId.get(it.p.id)! })));
      }
    } catch {
      setProductsError(true);
    } finally {
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => { reloadProducts(); }, [reloadProducts]);

  const t = I18N[lang];

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2000);
  }, []);
  showToastRef.current = showToast;
  langRef.current = lang;

  const addToCart = useCallback((p: Product, varLabel?: string, selectedImgUrl?: string | null) => {
    const imgs = p.image_urls && p.image_urls.length ? p.image_urls : p.image_url ? [p.image_url] : [];
    const selectedImg = selectedImgUrl || imgs[0] || null;
    const v = varLabel || '';
    setCart((c) => {
      const f = c.find((it) => it.p.id === p.id && (it.variant || '') === v);
      if (f) return c.map((it) => (it === f ? { ...it, q: it.q + 1, selectedImg: selectedImg || it.selectedImg } : it));
      return [...c, { p, q: 1, variant: v, selectedImg }];
    });
    showToast(I18N[lang].added);
  }, [lang, showToast]);

  const changeQty = useCallback((id: number, variant: string, d: number) => {
    const v = variant || '';
    setCart((c) => c.map((it) => (it.p.id === id && (it.variant || '') === v ? { ...it, q: Math.max(1, it.q + d) } : it)));
  }, []);
  const removeItem = useCallback((id: number, variant: string) => {
    const v = variant || '';
    setCart((c) => c.filter((it) => !(it.p.id === id && (it.variant || '') === v)));
  }, []);
  const decItem = useCallback((id: number, variant: string) => {
    const v = variant || '';
    setCart((c) => c.flatMap((it) => (it.p.id === id && (it.variant || '') === v ? (it.q > 1 ? [{ ...it, q: it.q - 1 }] : []) : [it])));
  }, []);
  const cartQty = useCallback((id: number, variant?: string) => {
    const v = variant || '';
    const it = cart.find((i) => i.p.id === id && (i.variant || '') === v);
    return it ? it.q : 0;
  }, [cart]);
  const clearCart = useCallback(() => setCart([]), []);

  const setUser = useCallback(async (u: User | null) => { await saveUser(u); }, []);
  const logout = useCallback(async () => { await signOut(); }, []);

  const cartCount = cart.reduce((s, it) => s + it.q, 0);

  const value = useMemo<Store>(() => ({
    lang, setLang, t, ready, products, productsLoading, productsError, reloadProducts,
    cart, cartCount, addToCart, changeQty, removeItem, decItem, cartQty, clearCart,
    cargoType, setCargoType, user, setUser, logout, toast, showToast,
  }), [lang, setLang, t, ready, products, productsLoading, productsError, reloadProducts, cart, cartCount, addToCart,
    changeQty, removeItem, decItem, cartQty, clearCart, cargoType, setCargoType, user, setUser, logout, toast, showToast]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
