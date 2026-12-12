import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import type {
  Banner,
  CategoryKey,
  DbUser,
  Lang,
  LocalCartItem,
  Product,
  Promotion,
  ServerQuote,
  StoreSettings,
} from './types/store';
import { CATEGORY_LABELS } from './lib/i18n';
import { apiUrl, parseJsonSafe } from './lib/api';
import { auth, authFetch, checkRedirectAuthError, formatFirebaseAuthError } from './lib/firebase';
import { LiquidHeader, type ActiveRoute } from './components/LiquidHeader';
import { StorefrontHome } from './components/StorefrontHome';
import { ProductConfigurator } from './components/ProductConfigurator';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { AccountView } from './components/AccountView';
import { AdminDashboard } from './components/AdminDashboard';

const CART_STORAGE_KEY = 'apple_tampa_cart_v1';
const PROMO_STORAGE_KEY = 'apple_tampa_promo_v1';
const THEME_STORAGE_KEY = 'apple_tampa_theme_v1';

export default function App() {
  const [lang, setLang] = useState<Lang>('es');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  const [route, setRoute] = useState<ActiveRoute>({ view: 'home' });

  const [settings, setSettings] = useState<StoreSettings | undefined>(undefined);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeError, setStoreError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<CategoryKey>('all');
  const [catalogMode, setCatalogMode] = useState<'all' | 'offers' | 'new' | 'best'>('all');

  // Persistent cart
  const [cartItems, setCartItems] = useState<LocalCartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LocalCartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [promoCode, setPromoCode] = useState<string>(() => {
    try {
      return localStorage.getItem(PROMO_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [shippingMethod, setShippingMethod] = useState<'pickup_tampa' | 'standard' | 'express'>('standard');
  const [cartOpen, setCartOpen] = useState(false);
  const [quote, setQuote] = useState<ServerQuote | null>(null);

  // Auth, Owner Access Token (in-memory only) & Favorites
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [ownerCodeConfigured, setOwnerCodeConfigured] = useState(true);
  const [ownerCodeEnvManaged, setOwnerCodeEnvManaged] = useState(false);
  const [authSyncing, setAuthSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const cartCountRef = useRef(cartItems.length);
  cartCountRef.current = cartItems.length;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [darkMode]);

  const loadStorefront = useCallback(async () => {
    setStoreError(null);
    try {
      const res = await fetch(apiUrl('/api/storefront'));
      const data = await parseJsonSafe<{
        settings?: StoreSettings;
        banners?: Banner[];
        promotions?: Promotion[];
        products?: Product[];
        ownerCodeConfigured?: boolean;
        ownerCodeEnvManaged?: boolean;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to load storefront');
      setSettings(data.settings);
      setBanners(data.banners ?? []);
      setPromotions(data.promotions ?? []);
      setProducts(data.products ?? []);
      if (typeof data.ownerCodeConfigured === 'boolean') {
        setOwnerCodeConfigured(data.ownerCodeConfigured);
      }
      if (typeof data.ownerCodeEnvManaged === 'boolean') {
        setOwnerCodeEnvManaged(data.ownerCodeEnvManaged);
      }
    } catch (err: unknown) {
      setStoreError(err instanceof Error ? err.message : 'Unable to connect to store');
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront();
  }, [loadStorefront]);

  useEffect(() => {
    checkRedirectAuthError().then((code) => {
      if (code) {
        setAuthError(formatFirebaseAuthError(code, lang).message);
      }
    });
  }, [lang]);

  const syncAuthProfile = useCallback(async () => {
    if (!auth.currentUser) {
      setDbUser(null);
      setFavoriteIds([]);
      setAuthSyncing(false);
      return;
    }
    setAuthSyncing(true);
    setAuthError(null);
    try {
      let res = await authFetch('/api/auth/me');
      if (res.status === 401 && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        res = await authFetch('/api/auth/me');
      }
      const data = await parseJsonSafe<{ user?: DbUser }>(res);
      if (!res.ok || !data.user) {
        throw new Error(data.error || `Error (${res.status}) verifying account session`);
      }
      setDbUser(data.user);

      const [favRes, cartRes] = await Promise.all([
        authFetch('/api/account/favorites').catch(() => null),
        authFetch('/api/account/cart').catch(() => null),
      ]);

      if (favRes && favRes.ok) {
        const favData = await parseJsonSafe<{ productIds?: number[] }>(favRes);
        setFavoriteIds(favData.productIds ?? []);
      }
      if (cartRes && cartRes.ok) {
        const cartData = await parseJsonSafe<{
          items?: Array<{ productId: number; variantId: number; quantity: number }>;
        }>(cartRes);
        if (cartData.items && cartData.items.length > 0 && cartCountRef.current === 0) {
          setCartItems(
            cartData.items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId,
              quantity: i.quantity,
            })),
          );
        }
      }
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'No se pudo conectar tu sesión con el servidor. Intenta de nuevo.',
      );
    } finally {
      setAuthSyncing(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        syncAuthProfile();
      } else {
        setDbUser(null);
        setFavoriteIds([]);
        setAuthSyncing(false);
      }
    });
    return () => unsub();
  }, [syncAuthProfile]);

  // Persist cart to localStorage and DB if signed in
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
      localStorage.setItem(PROMO_STORAGE_KEY, promoCode);
    } catch {
      // ignore storage quota errors
    }

    if (auth.currentUser) {
      authFetch('/api/account/cart', {
        method: 'PUT',
        body: JSON.stringify({ items: cartItems }),
      }).catch(() => {});
    }
  }, [cartItems, promoCode]);

  // Recalculate server quote whenever cart / promo / shipping changes
  useEffect(() => {
    if (cartItems.length === 0) {
      setQuote(null);
      return;
    }
    let active = true;
    fetch(apiUrl('/api/cart/quote'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cartItems, promoCode, shippingMethod }),
    })
      .then(async (res) => {
        const data = await parseJsonSafe<ServerQuote>(res);
        if (active && res.ok) {
          setQuote(data as ServerQuote);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [cartItems, promoCode, shippingMethod, products]);

  const bagCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  );

  const promoStrip = useMemo(
    () => banners.find((b) => b.placement === 'promo_strip' && b.isActive),
    [banners],
  );

  const addToCart = (productId: number, variantId: number, quantity = 1) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.variantId === variantId);
      if (existing) {
        return prev.map((i) =>
          i.variantId === variantId ? { ...i, quantity: i.quantity + quantity } : i,
        );
      }
      return [...prev, { productId, variantId, quantity }];
    });
    setCartOpen(true);
  };

  const updateCartQty = (variantId: number, qty: number) => {
    if (qty <= 0) {
      setCartItems((prev) => prev.filter((i) => i.variantId !== variantId));
    } else {
      setCartItems((prev) =>
        prev.map((i) => (i.variantId === variantId ? { ...i, quantity: qty } : i)),
      );
    }
  };

  const changeCartVariant = (oldVariantId: number, newVariantId: number) => {
    if (oldVariantId === newVariantId) return;
    setCartItems((prev) => {
      const oldItem = prev.find((i) => i.variantId === oldVariantId);
      if (!oldItem) return prev;
      const filtered = prev.filter((i) => i.variantId !== oldVariantId);
      const already = filtered.find((i) => i.variantId === newVariantId);
      if (already) {
        return filtered.map((i) =>
          i.variantId === newVariantId ? { ...i, quantity: i.quantity + oldItem.quantity } : i,
        );
      }
      return [...filtered, { ...oldItem, variantId: newVariantId }];
    });
  };

  const toggleFavorite = async (productId: number) => {
    if (!auth.currentUser) {
      setRoute({ view: 'account' });
      return;
    }
    try {
      const res = await authFetch(`/api/account/favorites/${productId}`, { method: 'POST' });
      if (res.ok) {
        const data = await parseJsonSafe<{ favorited: boolean }>(res);
        setFavoriteIds((prev) =>
          data.favorited ? [...new Set([...prev, productId])] : prev.filter((id) => id !== productId),
        );
      }
    } catch {
      // ignore network error on favorite toggle
    }
  };

  const jumpToSection = (sectionId: string, filterMode?: 'all' | 'offers') => {
    if (filterMode) {
      setCatalogMode(filterMode);
      setSelectedCategory('all');
    }
    setRoute({ view: 'home' });
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <div className="min-h-screen flex flex-col liquid-ambient-bg text-zinc-950 dark:text-zinc-100 transition-colors duration-200">
      <LiquidHeader
        lang={lang}
        darkMode={darkMode}
        route={route}
        bagCount={bagCount}
        promoStrip={promoStrip}
        onNavigate={(next) => {
          setRoute(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onJumpToSection={jumpToSection}
        onOpenCart={() => setCartOpen(true)}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onToggleLang={() => setLang((l) => (l === 'es' ? 'en' : 'es'))}
      />

      <main className="flex-1">
        {storeError && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
              {storeError}
            </div>
          </div>
        )}

        {loadingStore ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-24 text-center text-sm text-zinc-500">
            Apple - Tampa...
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${route.view}-${route.view === 'product' ? route.slug : ''}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {route.view === 'home' && (
                <StorefrontHome
                  lang={lang}
                  darkMode={darkMode}
                  settings={settings}
                  banners={banners}
                  promotions={promotions}
                  products={products}
                  favoriteIds={favoriteIds}
                  selectedCategory={selectedCategory}
                  catalogMode={catalogMode}
                  onSelectCategory={setSelectedCategory}
                  onSelectCatalogMode={setCatalogMode}
                  onToggleLang={() => setLang((l) => (l === 'es' ? 'en' : 'es'))}
                  onToggleTheme={() => setDarkMode((d) => !d)}
                  onSelectProduct={(slug) => {
                    setRoute({ view: 'product', slug });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onQuickAdd={(pid, vid) => addToCart(pid, vid, 1)}
                  onToggleFavorite={toggleFavorite}
                />
              )}

              {route.view === 'product' && (
                <ProductConfigurator
                  slug={route.slug}
                  lang={lang}
                  favoriteIds={favoriteIds}
                  onBack={() => setRoute({ view: 'home' })}
                  onSelectProduct={(slug) => {
                    setRoute({ view: 'product', slug });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onAddToCart={addToCart}
                  onToggleFavorite={toggleFavorite}
                />
              )}

              {route.view === 'checkout' && (
                <CheckoutView
                  lang={lang}
                  items={cartItems}
                  promoCode={promoCode}
                  shippingMethod={shippingMethod}
                  quote={quote}
                  settings={settings}
                  dbUser={dbUser}
                  onChangeShippingMethod={setShippingMethod}
                  onOrderSuccess={() => {
                    setCartItems([]);
                    setPromoCode('');
                    loadStorefront();
                  }}
                  onBack={() => setRoute({ view: 'home' })}
                />
              )}

              {route.view === 'account' && (
                <AccountView
                  lang={lang}
                  dbUser={dbUser}
                  authSyncing={authSyncing}
                  authError={authError}
                  products={products}
                  favoriteIds={favoriteIds}
                  onToggleFavorite={toggleFavorite}
                  onSelectProduct={(slug) => {
                    setRoute({ view: 'product', slug });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onProfileUpdated={syncAuthProfile}
                  onClearAuthError={() => setAuthError(null)}
                />
              )}

              {route.view === 'admin' && (
                <AdminDashboard
                  lang={lang}
                  ownerToken={ownerToken}
                  ownerCodeConfigured={ownerCodeConfigured}
                  ownerCodeEnvManaged={ownerCodeEnvManaged}
                  onOwnerAuthenticated={(token) => {
                    setOwnerToken(token);
                    setOwnerCodeConfigured(true);
                  }}
                  onOwnerLock={() => setOwnerToken(null)}
                  onRefreshStorefront={loadStorefront}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Professional Footer */}
      <footer className="border-t border-black/5 dark:border-white/10 bg-white/60 dark:bg-zinc-950/60 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
            <div className="space-y-2">
              <p className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                {settings?.storeName || 'Apple - Tampa'}
              </p>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {lang === 'es' ? settings?.independentNoticeEs : settings?.independentNoticeEn}
              </p>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-zinc-950 dark:text-white">
                {lang === 'es' ? 'Categorías' : 'Categories'}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-zinc-600 dark:text-zinc-400">
                {(
                  ['iphone', 'mac', 'ipad', 'watch', 'airpods', 'vision', 'tv_home', 'accessories'] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setRoute({ view: 'home' });
                      setTimeout(
                        () =>
                          document
                            .getElementById('catalog-section')
                            ?.scrollIntoView({ behavior: 'smooth' }),
                        50,
                      );
                    }}
                    className="hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    {CATEGORY_LABELS[cat][lang]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-zinc-950 dark:text-white">
                {lang === 'es' ? 'Ubicación en Tampa, FL' : 'Tampa, FL Boutique'}
              </p>
              <p className="text-zinc-600 dark:text-zinc-400">
                {settings?.address} · {settings?.cityStateZip}
              </p>
              <p className="text-zinc-600 dark:text-zinc-400">
                Discord: {settings?.ownerDiscord || 'pepitoelmascapodwtodoelmunicipi'} · {settings?.email}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-black/5 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
            <span>© {new Date().getFullYear()} Apple - Tampa · Tampa, Florida, USA · USD ($)</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'es' ? 'en' : 'es'))}
                className="hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                {lang === 'es' ? 'Switch to English' : 'Cambiar a Español'}
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                {darkMode ? (lang === 'es' ? 'Modo Claro' : 'Light Mode') : (lang === 'es' ? 'Modo Oscuro' : 'Dark Mode')}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        lang={lang}
        items={cartItems}
        products={products}
        quote={quote}
        promoCode={promoCode}
        freeShippingThresholdCents={settings?.freeShippingThresholdCents ?? 50000}
        onClose={() => setCartOpen(false)}
        onUpdateQty={updateCartQty}
        onChangeVariant={changeCartVariant}
        onRemoveItem={(vid) => setCartItems((prev) => prev.filter((i) => i.variantId !== vid))}
        onApplyPromoCode={(code) => setPromoCode(code.trim().toUpperCase())}
        onCheckout={() => {
          setCartOpen(false);
          setRoute({ view: 'checkout' });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
