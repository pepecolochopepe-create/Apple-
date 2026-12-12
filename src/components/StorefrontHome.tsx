import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Globe,
  MapPin,
  MessageSquare,
  Moon,
  PackageCheck,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  Banner,
  CategoryKey,
  Lang,
  OrderRecord,
  Product,
  Promotion,
  StoreSettings,
} from '../types/store';
import { CATEGORY_LABELS, T, formatUSD } from '../lib/i18n';
import { apiUrl, copyTextToClipboard, parseJsonSafe } from '../lib/api';
import { ProductCard } from './ProductCard';

interface StorefrontHomeProps {
  lang: Lang;
  darkMode: boolean;
  settings?: StoreSettings;
  banners: Banner[];
  promotions: Promotion[];
  products: Product[];
  favoriteIds: number[];
  selectedCategory: CategoryKey;
  catalogMode: 'all' | 'offers' | 'new' | 'best';
  onSelectCategory: (cat: CategoryKey) => void;
  onSelectCatalogMode: (mode: 'all' | 'offers' | 'new' | 'best') => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSelectProduct: (slug: string) => void;
  onQuickAdd: (productId: number, variantId: number) => void;
  onToggleFavorite: (productId: number) => void;
}

const CATEGORIES: CategoryKey[] = [
  'all',
  'iphone',
  'mac',
  'ipad',
  'watch',
  'airpods',
  'vision',
  'tv_home',
  'accessories',
];

const SHOWCASE_COLLECTIONS: Array<{
  cat: Exclude<CategoryKey, 'all'>;
  titleEs: string;
  titleEn: string;
  subEs: string;
  subEn: string;
  imageUrl: string;
}> = [
  {
    cat: 'iphone',
    titleEs: 'iPhone',
    titleEn: 'iPhone',
    subEs: 'Titanio y Chip A18 Pro',
    subEn: 'Titanium & A18 Pro',
    imageUrl: '/src/assets/images/cat_iphone_titanium_1797096905949.jpg',
  },
  {
    cat: 'mac',
    titleEs: 'Mac',
    titleEn: 'Mac',
    subEs: 'MacBook Pro, Air y Studio',
    subEn: 'MacBook Pro, Air & Studio',
    imageUrl: '/src/assets/images/cat_macbook_pro_1797096906338.jpg',
  },
  {
    cat: 'ipad',
    titleEs: 'iPad y Audio',
    titleEn: 'iPad & Audio',
    subEs: 'OLED Tandem y AirPods',
    subEn: 'Tandem OLED & AirPods',
    imageUrl: '/src/assets/images/cat_ipad_airpods_1797096905453.jpg',
  },
  {
    cat: 'watch',
    titleEs: 'Apple Watch',
    titleEn: 'Apple Watch',
    subEs: 'Series 10 y Ultra 2',
    subEn: 'Series 10 & Ultra 2',
    imageUrl: '/src/assets/images/cat_watch_ultra_1797096906283.jpg',
  },
  {
    cat: 'vision',
    titleEs: 'Vision Pro',
    titleEn: 'Vision Pro',
    subEs: 'Computación Espacial',
    subEn: 'Spatial Computing',
    imageUrl: '/src/assets/images/cat_vision_spatial_1797096905809.jpg',
  },
];

export function StorefrontHome({
  lang,
  darkMode,
  settings,
  banners,
  promotions,
  products,
  favoriteIds,
  selectedCategory,
  catalogMode,
  onSelectCategory,
  onSelectCatalogMode,
  onToggleLang,
  onToggleTheme,
  onSelectProduct,
  onQuickAdd,
  onToggleFavorite,
}: StorefrontHomeProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [originFilter, setOriginFilter] = useState<'all' | 'Apple Original' | 'Compatible Certificado'>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const [copiedOwner, setCopiedOwner] = useState(false);

  // Order tracking state
  const [trackOrderNumber, setTrackOrderNumber] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<OrderRecord | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const t = T[lang];
  const ownerDiscord = settings?.ownerDiscord || 'pepitoelmascapodwtodoelmunicipi';
  const storeBrand = settings?.storeName || 'Apple - Tampa';

  const heroBanner = useMemo(
    () => banners.find((b) => b.placement === 'hero' && b.isActive) ?? banners[0],
    [banners],
  );

  const sanitizedHeroSvg = useMemo(() => {
    if (!heroBanner?.svgMarkup) return null;
    return DOMPurify.sanitize(heroBanner.svgMarkup, { USE_PROFILES: { svg: true } });
  }, [heroBanner]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    for (const p of products) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (catalogMode === 'new' && !p.isNewRelease) return false;
      if (catalogMode === 'best' && !p.isBestSeller) return false;
      if (catalogMode === 'offers') {
        const hasSale = p.variants.some((v) => (v.pricing?.discountPercent ?? 0) > 0);
        if (!hasSale) return false;
      }
      if (originFilter !== 'all' && p.brandOrigin !== originFilter) return false;
      if (inStockOnly) {
        const totalStock = p.variants.reduce((s, v) => s + Math.max(0, v.stock), 0);
        if (totalStock <= 0) return false;
      }
      if (q) {
        const hay = `${p.name} ${p.subCategory} ${p.shortDescEs} ${p.shortDescEn} ${Object.values(p.specs).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'featured') return list;

    const getMinPrice = (p: Product) => {
      const prices = p.variants
        .map((v) => v.pricing?.finalCents)
        .filter((c): c is number => typeof c === 'number');
      return prices.length > 0 ? Math.min(...prices) : Number.MAX_SAFE_INTEGER;
    };

    return [...list].sort((a, b) =>
      sortBy === 'price_asc' ? getMinPrice(a) - getMinPrice(b) : getMinPrice(b) - getMinPrice(a),
    );
  }, [products, selectedCategory, catalogMode, originFilter, inStockOnly, searchQuery, sortBy]);

  const activeCategoryPromos = useMemo(
    () => promotions.filter((p) => p.isActive && p.scope !== 'coupon'),
    [promotions],
  );

  const handleCopyOwner = async () => {
    const ok = await copyTextToClipboard(ownerDiscord);
    setCopiedOwner(ok);
    if (ok) setTimeout(() => setCopiedOwner(false), 2200);
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackOrderNumber.trim() || !trackEmail.trim()) return;
    setTrackingLoading(true);
    setTrackError(null);
    setTrackedOrder(null);
    try {
      const res = await fetch(
        apiUrl(
          `/api/orders/track/${encodeURIComponent(trackOrderNumber.trim())}?email=${encodeURIComponent(trackEmail.trim())}`,
        ),
      );
      const data = await parseJsonSafe<{ order?: OrderRecord }>(res);
      if (!res.ok || !data.order) {
        setTrackError(data.error || 'No se encontró el pedido.');
      } else {
        setTrackedOrder(data.order);
      }
    } catch {
      setTrackError('Error al consultar el pedido.');
    } finally {
      setTrackingLoading(false);
    }
  };

  return (
    <div className="space-y-16 pb-20">
      {/* 1. Storefront Hero Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="relative rounded-3xl overflow-hidden liquid-glass min-h-[480px] lg:min-h-[560px] flex items-end">
          {sanitizedHeroSvg ? (
            <div
              className="absolute inset-0 w-full h-full overflow-hidden flex items-center justify-center bg-zinc-950"
              dangerouslySetInnerHTML={{ __html: sanitizedHeroSvg }}
            />
          ) : (
            <img
              src={heroBanner?.imageUrl || '/src/assets/images/hero_apple_tampa_showcase_1797096905335.jpg'}
              alt={`${storeBrand} Showcase`}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}

          {/* Measured Contrast Scrim */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/42 to-black/12" />

          {/* Top-right floating store controls (Language + Theme) */}
          <div className="absolute top-5 right-5 z-10 flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              className="liquid-pill-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur-xl border border-white/25 text-white text-xs font-medium cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'es' ? 'ES / EN' : 'EN / ES'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="liquid-pill-btn w-8 h-8 rounded-full bg-white/15 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="max-w-2xl space-y-4">
              <p className="text-xs font-medium text-zinc-300 tracking-wide">
                {storeBrand} · {settings?.cityStateZip || 'Tampa, FL 33609'} ·{' '}
                {lang === 'es'
                  ? 'Tienda Independiente · Precios en USD ($)'
                  : 'Independent Boutique · Prices in USD ($)'}
              </p>
              <h1
                style={{ textWrap: 'balance', fontSize: 'clamp(2rem, 3.8vw, 3.25rem)' }}
                className="font-display font-bold text-white tracking-tight leading-[1.08]"
              >
                {heroBanner
                  ? lang === 'es'
                    ? heroBanner.titleEs
                    : heroBanner.titleEn
                  : storeBrand}
              </h1>
              <p className="text-sm sm:text-base text-zinc-200 leading-relaxed max-w-xl">
                {heroBanner
                  ? lang === 'es'
                    ? heroBanner.subtitleEs
                    : heroBanner.subtitleEn
                  : ''}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory('all');
                    onSelectCatalogMode('all');
                    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="liquid-pill-btn inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white text-zinc-950 text-sm font-semibold cursor-pointer shadow-lg"
                >
                  <span>
                    {heroBanner
                      ? lang === 'es'
                        ? heroBanner.ctaLabelEs
                        : heroBanner.ctaLabelEn
                      : t.navCategories}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory('all');
                    onSelectCatalogMode('offers');
                    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="liquid-pill-btn inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/15 backdrop-blur-xl border border-white/25 text-white text-sm font-medium cursor-pointer"
                >
                  <span>{t.filterOffers}</span>
                </button>
              </div>
            </div>

            {/* Active promotion summary inside glass panel */}
            {activeCategoryPromos.length > 0 && (
              <div className="bg-black/48 backdrop-blur-2xl border border-white/20 rounded-2xl p-5 max-w-sm w-full space-y-2.5 text-white">
                <p className="text-xs font-medium text-sky-300">
                  {lang === 'es' ? 'Promociones activas hoy' : 'Active promotions today'}
                </p>
                <div className="space-y-2">
                  {activeCategoryPromos.slice(0, 3).map((promo) => (
                    <div key={promo.id} className="flex items-center justify-between gap-4 text-xs">
                      <span className="text-zinc-200 truncate">
                        {lang === 'es' ? promo.nameEs : promo.nameEn}
                      </span>
                      <span className="font-mono-tabular font-semibold text-sky-300 shrink-0">
                        {promo.discountType === 'percent'
                          ? `-${promo.discountValue}%`
                          : `-${formatUSD(promo.discountValue)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Visual Ecosystem Collections Rail */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {SHOWCASE_COLLECTIONS.map((col) => {
            const isSelected = selectedCategory === col.cat;
            const countInCat = categoryCounts[col.cat] ?? 0;
            return (
              <button
                key={col.cat}
                type="button"
                onClick={() => {
                  onSelectCategory(col.cat);
                  onSelectCatalogMode('all');
                  document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`group relative rounded-2xl overflow-hidden aspect-[4/3] text-left cursor-pointer liquid-card-hover ${
                  isSelected ? 'ring-2 ring-sky-600' : 'liquid-glass'
                }`}
              >
                <img
                  src={col.imageUrl}
                  alt={lang === 'es' ? col.titleEs : col.titleEn}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/28 to-transparent" />
                <div className="relative z-10 h-full p-4 flex flex-col justify-end text-white">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-display text-sm font-bold leading-tight">
                      {lang === 'es' ? col.titleEs : col.titleEn}
                    </p>
                    <span className="font-mono-tabular text-[11px] text-zinc-300">
                      {countInCat}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                    {lang === 'es' ? col.subEs : col.subEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Interactive Catalog & Filters */}
      <section id="catalog-section" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
              {t.featuredTitle}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{t.featuredSub}</p>
          </div>

          {/* Search bar */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Category Segmented Controls */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            const catCount = categoryCounts[cat] ?? 0;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 shadow-sm'
                    : 'liquid-glass-subtle text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {CATEGORY_LABELS[cat][lang]}{' '}
                <span className="font-mono-tabular opacity-65">({catCount})</span>
              </button>
            );
          })}
        </div>

        {/* Collection Mode & Attribute Filters */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-black/5 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', t.filterAll],
                ['offers', t.filterOffers],
                ['new', t.filterNew],
                ['best', t.filterBest],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectCatalogMode(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  catalogMode === mode
                    ? 'bg-sky-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc')}
              aria-label="Sort products"
              className="px-3 py-1.5 rounded-lg liquid-glass-subtle text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="featured" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">{lang === 'es' ? 'Orden: Destacados' : 'Sort: Featured'}</option>
              <option value="price_asc" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">{lang === 'es' ? 'Precio: Menor a mayor' : 'Price: Low to High'}</option>
              <option value="price_desc" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">{lang === 'es' ? 'Precio: Mayor a menor' : 'Price: High to Low'}</option>
            </select>

            <select
              value={originFilter}
              onChange={(e) =>
                setOriginFilter(e.target.value as 'all' | 'Apple Original' | 'Compatible Certificado')
              }
              aria-label="Filter by product origin"
              className="px-3 py-1.5 rounded-lg liquid-glass-subtle text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="all" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                {lang === 'es' ? 'Original y Compatible' : 'Original & Compatible'}
              </option>
              <option value="Apple Original" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Apple Original</option>
              <option value="Compatible Certificado" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                {lang === 'es' ? 'Compatible Certificado' : 'Certified Compatible'}
              </option>
            </select>

            <label className="inline-flex items-center gap-2 text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="rounded border-zinc-300 text-sky-600 focus:ring-sky-500"
              />
              <span>{t.filterInStock}</span>
            </label>

            <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
              {filteredProducts.length}{' '}
              {lang === 'es' ? 'artículos' : 'items'}
            </span>
          </div>
        </div>

        {/* 3-Column Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="liquid-glass rounded-2xl p-12 text-center space-y-3">
            <p className="text-base font-medium text-zinc-800 dark:text-zinc-200">
              {lang === 'es'
                ? 'No hay productos que coincidan con tu búsqueda o filtros.'
                : 'No products match your search or filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onSelectCategory('all');
                onSelectCatalogMode('all');
                setInStockOnly(false);
                setOriginFilter('all');
                setSortBy('featured');
              }}
              className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
            >
              {lang === 'es' ? 'Restablecer filtros' : 'Reset filters'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                lang={lang}
                isFavorite={favoriteIds.includes(product.id)}
                onSelectProduct={onSelectProduct}
                onQuickAdd={onQuickAdd}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. Ecosystem & Tampa Boutique / Discord Payment & Order Tracking */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Ecosystem Showcase + Payment Transparency */}
          <div className="liquid-glass rounded-3xl p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
                iPhone · Mac · iPad · Watch · AirPods · Vision Pro
              </p>
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white tracking-tight">
                {t.ecosystemTitle}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {t.ecosystemSub}
              </p>
            </div>

            <div className="p-4 rounded-2xl liquid-glass-subtle space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-zinc-950 dark:text-white inline-flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  {lang === 'es' ? 'Pago oficial por Discord' : 'Official Discord Payment'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyOwner}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                >
                  {copiedOwner ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span className="font-mono-tabular">{ownerDiscord}</span>
                </button>
              </div>
              <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {lang === 'es'
                  ? 'La moneda con la que realices tu pago (por ejemplo, pesos mexicanos) deberá equivaler exactamente al precio en dólares (USD) mostrado en cada producto.'
                  : 'Whichever currency you use to pay (for example, Mexican pesos) must equal the exact US Dollar (USD) price shown on each product.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4 border-t border-black/5 dark:border-white/10">
              {(
                [
                  ['iphone', 'iPhone'],
                  ['mac', 'Mac'],
                  ['ipad', 'iPad'],
                  ['watch', 'Apple Watch'],
                  ['airpods', 'AirPods'],
                  ['vision', 'Vision Pro'],
                ] as const
              ).map(([catKey, label]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => {
                    onSelectCategory(catKey);
                    document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="liquid-pill-btn p-3 rounded-xl liquid-glass-subtle text-left hover:border-sky-500/40 cursor-pointer"
                >
                  <span className="block text-sm font-semibold text-zinc-950 dark:text-white">
                    {label}
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {lang === 'es' ? 'Ver línea' : 'Explore'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Tampa Boutique & Live Order Tracking */}
          <div className="liquid-glass rounded-3xl p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white tracking-tight">
                {t.supportTitle}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {t.supportSub}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-zinc-700 dark:text-zinc-300">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-zinc-950 dark:text-white">
                      {settings?.address || '410 S West Shore Blvd, Suite 108'}
                    </p>
                    <p>{settings?.cityStateZip || 'Tampa, FL 33609, Estados Unidos'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-zinc-950 dark:text-white">
                      {lang === 'es' ? 'Horario Boutique' : 'Boutique Hours'}
                    </p>
                    <p>{lang === 'es' ? settings?.hoursEs : settings?.hoursEn}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 min-w-0">
                  <MessageSquare className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="truncate">Discord: {ownerDiscord}</span>
                </div>
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="truncate">{settings?.email || 'concierge@applectampa.com'}</span>
                </div>
              </div>
            </div>

            {/* Live Order Lookup Form */}
            <form
              onSubmit={handleTrackOrder}
              className="pt-4 border-t border-black/5 dark:border-white/10 space-y-3"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={trackOrderNumber}
                  onChange={(e) => setTrackOrderNumber(e.target.value)}
                  placeholder={t.trackPlaceholder}
                  className="flex-1 px-3.5 py-2 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <input
                  type="email"
                  value={trackEmail}
                  onChange={(e) => setTrackEmail(e.target.value)}
                  placeholder={t.trackEmailPlaceholder}
                  className="flex-1 px-3.5 py-2 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  disabled={trackingLoading}
                  className="liquid-pill-btn px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  {trackingLoading ? '...' : t.trackButton}
                </button>
              </div>

              {trackError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{trackError}</p>
              )}

              {trackedOrder && (
                <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs space-y-2.5">
                  <div className="flex items-center justify-between font-semibold text-zinc-950 dark:text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <PackageCheck className="w-4 h-4 text-sky-600" />
                      {trackedOrder.orderNumber}
                    </span>
                    <span className="uppercase">
                      {trackedOrder.status === 'pending'
                        ? lang === 'es'
                          ? 'Pendiente'
                          : 'Pending'
                        : trackedOrder.status === 'confirmed'
                          ? lang === 'es'
                            ? 'Aceptado'
                            : 'Accepted'
                          : trackedOrder.status === 'rejected'
                            ? lang === 'es'
                              ? 'Rechazado'
                              : 'Rejected'
                            : trackedOrder.status}
                    </span>
                  </div>

                  {/* Step progress timeline */}
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                    <div className="flex items-center gap-1.5 font-medium text-zinc-950 dark:text-white">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span>{lang === 'es' ? 'Registrado' : 'Submitted'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-zinc-950 dark:text-white">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          trackedOrder.status === 'rejected'
                            ? 'bg-rose-500'
                            : trackedOrder.status === 'pending'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                      />
                      <span>
                        {trackedOrder.status === 'rejected'
                          ? lang === 'es'
                            ? 'Rechazado'
                            : 'Rejected'
                          : trackedOrder.status === 'pending'
                            ? lang === 'es'
                              ? 'Revisión Discord'
                              : 'Discord Review'
                            : lang === 'es'
                              ? 'Aceptado'
                              : 'Accepted'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          trackedOrder.status === 'shipped' || trackedOrder.status === 'delivered'
                            ? 'bg-emerald-500'
                            : 'bg-zinc-400/50'
                        }`}
                      />
                      <span>
                        {trackedOrder.status === 'delivered'
                          ? lang === 'es'
                            ? 'Entregado'
                            : 'Delivered'
                          : lang === 'es'
                            ? 'Entrega / Retiro'
                            : 'Fulfillment'}
                      </span>
                    </div>
                  </div>

                  <p className="text-zinc-600 dark:text-zinc-300">
                    Total USD:{' '}
                    <span className="font-mono-tabular font-semibold">
                      {formatUSD(trackedOrder.discordAmountCents || trackedOrder.totalCents)}
                    </span>
                    {trackedOrder.discordUsername ? ` · Discord: ${trackedOrder.discordUsername}` : ''}
                    {trackedOrder.trackingNumber ? ` · Tracking: ${trackedOrder.trackingNumber}` : ''}
                  </p>
                  {trackedOrder.decisionReason && (
                    <p className="text-zinc-800 dark:text-zinc-200 pt-1.5 border-t border-sky-500/15">
                      <span className="font-semibold">
                        {lang === 'es' ? 'Motivo del propietario: ' : 'Owner reason: '}
                      </span>
                      {trackedOrder.decisionReason}
                    </p>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
