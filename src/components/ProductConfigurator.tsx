import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import type { Lang, Product, ProductVariant } from '../types/store';
import { CATEGORY_LABELS, T, formatUSD } from '../lib/i18n';
import { apiUrl, parseJsonSafe } from '../lib/api';

interface ProductConfiguratorProps {
  slug: string;
  lang: Lang;
  favoriteIds: number[];
  onBack: () => void;
  onSelectProduct: (slug: string) => void;
  onAddToCart: (productId: number, variantId: number, quantity: number) => void;
  onToggleFavorite: (productId: number) => void;
}

export function ProductConfigurator({
  slug,
  lang,
  favoriteIds,
  onBack,
  onSelectProduct,
  onAddToCart,
  onToggleFavorite,
}: ProductConfiguratorProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [compatible, setCompatible] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [selectedGalleryUrl, setSelectedGalleryUrl] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const t = T[lang];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(apiUrl(`/api/products/${encodeURIComponent(slug)}`))
      .then(async (res) => {
        const data = await parseJsonSafe<{
          product?: Product;
          compatibleProducts?: Product[];
        }>(res);
        if (!res.ok || !data.product) throw new Error(data.error || 'Product not found');
        if (!active) return;
        setProduct(data.product);
        setCompatible(data.compatibleProducts ?? []);
        const firstAvail =
          data.product.variants.find((v) => v.isActive && v.stock > 0) ?? data.product.variants[0];
        setSelectedVariantId(firstAvail?.id ?? null);
        setSelectedGalleryUrl(null);
        setQuantity(1);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load product');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const activeVariants = useMemo(
    () => (product?.variants ?? []).filter((v) => v.isActive),
    [product],
  );

  const selectedVariant: ProductVariant | undefined = useMemo(
    () => activeVariants.find((v) => v.id === selectedVariantId) ?? activeVariants[0],
    [activeVariants, selectedVariantId],
  );

  // Attribute option extractors
  const uniqueColors = useMemo(
    () =>
      Array.from(
        new Map(activeVariants.map((v) => [v.colorName, v.colorHex])).entries(),
      ),
    [activeVariants],
  );
  const uniqueStorages = useMemo(
    () => [...new Set(activeVariants.map((v) => v.storage).filter(Boolean) as string[])],
    [activeVariants],
  );
  const uniqueChips = useMemo(
    () => [...new Set(activeVariants.map((v) => v.chip).filter(Boolean) as string[])],
    [activeVariants],
  );
  const uniqueRams = useMemo(
    () => [...new Set(activeVariants.map((v) => v.ram).filter(Boolean) as string[])],
    [activeVariants],
  );
  const uniqueSizes = useMemo(
    () => [...new Set(activeVariants.map((v) => v.displaySize).filter(Boolean) as string[])],
    [activeVariants],
  );
  const uniqueConnectivities = useMemo(
    () => [...new Set(activeVariants.map((v) => v.connectivity).filter(Boolean) as string[])],
    [activeVariants],
  );
  const uniqueBands = useMemo(
    () => [...new Set(activeVariants.map((v) => v.band).filter(Boolean) as string[])],
    [activeVariants],
  );

  const selectByAttribute = (
    key: keyof Pick<
      ProductVariant,
      'colorName' | 'storage' | 'chip' | 'ram' | 'displaySize' | 'connectivity' | 'band'
    >,
    value: string,
  ) => {
    if (!selectedVariant) return;
    // Try exact match keeping other attributes, otherwise fallback to best matching variant with this attribute
    const exact = activeVariants.find(
      (v) =>
        v[key] === value &&
        (key === 'colorName' || !selectedVariant.colorName || v.colorName === selectedVariant.colorName) &&
        (key === 'storage' || !selectedVariant.storage || v.storage === selectedVariant.storage) &&
        (key === 'chip' || !selectedVariant.chip || v.chip === selectedVariant.chip) &&
        (key === 'ram' || !selectedVariant.ram || v.ram === selectedVariant.ram) &&
        (key === 'displaySize' || !selectedVariant.displaySize || v.displaySize === selectedVariant.displaySize) &&
        (key === 'connectivity' || !selectedVariant.connectivity || v.connectivity === selectedVariant.connectivity) &&
        (key === 'band' || !selectedVariant.band || v.band === selectedVariant.band),
    );
    const fallback = activeVariants.find((v) => v[key] === value);
    const target = exact ?? fallback;
    if (target) setSelectedVariantId(target.id);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="liquid-glass rounded-3xl p-12 text-center text-sm text-zinc-500">
          {lang === 'es' ? 'Cargando configurador...' : 'Loading configurator...'}
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.backToCatalog}</span>
        </button>
        <div className="liquid-glass rounded-2xl p-8 text-sm text-rose-600">
          {error || 'Product not found'}
        </div>
      </div>
    );
  }

  const pricing = selectedVariant?.pricing;
  const hasDiscount = Boolean(
    pricing?.priceConfigured && pricing.discountPercent > 0 && pricing.originalCents && pricing.finalCents,
  );
  const activeImage = selectedGalleryUrl || selectedVariant?.imageUrl || product.imageUrl;
  const isFav = favoriteIds.includes(product.id);

  const handleAdd = () => {
    if (!selectedVariant || !pricing?.priceConfigured || selectedVariant.stock <= 0) return;
    onAddToCart(product.id, selectedVariant.id, quantity);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-14">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t.backToCatalog}</span>
      </button>

      {/* Main 2-column Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Sticky Gallery */}
        <div className="lg:col-span-7 lg:sticky lg:top-20 space-y-4">
          <div className="liquid-glass rounded-3xl overflow-hidden aspect-[4/3] bg-zinc-100 dark:bg-zinc-900 relative">
            <AnimatePresence mode="wait">
              <motion.img
                key={activeImage}
                src={activeImage}
                alt={`${product.name} - ${selectedVariant?.colorName ?? ''}`}
                referrerPolicy="no-referrer"
                initial={{ opacity: 0.55 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0.55 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full object-cover"
              />
            </AnimatePresence>
          </div>

          {product.galleryUrls.length > 0 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-1">
              {[product.imageUrl, ...product.galleryUrls.filter((u) => u !== product.imageUrl)].map(
                (url, idx) => {
                  const isCurrent = activeImage === url;
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setSelectedGalleryUrl(url)}
                      className={`w-24 aspect-[4/3] rounded-xl overflow-hidden shrink-0 cursor-pointer transition-all ${
                        isCurrent ? 'ring-2 ring-sky-600' : 'liquid-glass-subtle opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`${product.name} view ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                },
              )}
            </div>
          )}
        </div>

        {/* Right Purchase & Configurator Module */}
        <div className="lg:col-span-5 liquid-glass rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center flex-wrap gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{CATEGORY_LABELS[product.category][lang]}</span>
              <span aria-hidden="true">·</span>
              <span>{product.subCategory}</span>
              <span aria-hidden="true">·</span>
              <span>{product.brandOrigin}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
              {product.name}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {lang === 'es' ? product.descriptionEs : product.descriptionEn}
            </p>
          </div>

          {/* Live Price Block */}
          <div className="p-4 rounded-2xl liquid-glass-subtle space-y-1">
            {pricing?.priceConfigured && pricing.finalCents !== null ? (
              <>
                <div className="flex items-baseline gap-3 flex-wrap">
                  <span className="font-mono-tabular text-3xl font-bold text-zinc-950 dark:text-white">
                    {formatUSD(pricing.finalCents)}
                  </span>
                  {hasDiscount && (
                    <span className="font-mono-tabular text-base text-zinc-400 line-through">
                      {formatUSD(pricing.originalCents)}
                    </span>
                  )}
                </div>
                {hasDiscount && (
                  <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    {t.savePercent(pricing.discountPercent)} ·{' '}
                    {lang === 'es' ? pricing.appliedPromoNameEs : pricing.appliedPromoNameEn} (
                    -{formatUSD(pricing.savingsCents)})
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                {t.pricePending}
              </p>
            )}
          </div>

          {/* Dynamic Variant Configurator Controls */}
          <div className="space-y-5">
            {uniqueColors.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectColor}: <span className="font-normal">{selectedVariant?.colorName}</span>
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {uniqueColors.map(([cName, cHex]) => {
                    const isSelected = selectedVariant?.colorName === cName;
                    return (
                      <button
                        key={cName}
                        type="button"
                        onClick={() => selectByAttribute('colorName', cName)}
                        title={cName}
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                          isSelected
                            ? 'ring-2 ring-sky-600 bg-sky-500/10 text-zinc-950 dark:text-white'
                            : 'liquid-glass-subtle text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: cHex }}
                          className="w-4 h-4 rounded-full border border-black/20 dark:border-white/25"
                        />
                        <span>{cName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {uniqueSizes.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectSize}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {uniqueSizes.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => selectByAttribute('displaySize', sz)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedVariant?.displaySize === sz
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uniqueChips.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectChip}
                </label>
                <div className="flex flex-wrap gap-2">
                  {uniqueChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => selectByAttribute('chip', chip)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedVariant?.chip === chip
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uniqueRams.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectRam}
                </label>
                <div className="flex flex-wrap gap-2">
                  {uniqueRams.map((ram) => (
                    <button
                      key={ram}
                      type="button"
                      onClick={() => selectByAttribute('ram', ram)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedVariant?.ram === ram
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {ram}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uniqueStorages.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectStorage}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {uniqueStorages.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => selectByAttribute('storage', st)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold font-mono-tabular cursor-pointer ${
                        selectedVariant?.storage === st
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uniqueConnectivities.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectConnectivity}
                </label>
                <div className="flex flex-wrap gap-2">
                  {uniqueConnectivities.map((conn) => (
                    <button
                      key={conn}
                      type="button"
                      onClick={() => selectByAttribute('connectivity', conn)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedVariant?.connectivity === conn
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {conn}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uniqueBands.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {t.selectBand}
                </label>
                <div className="flex flex-wrap gap-2">
                  {uniqueBands.map((band) => (
                    <button
                      key={band}
                      type="button"
                      onClick={() => selectByAttribute('band', band)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedVariant?.band === band
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'liquid-glass-subtle text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {band}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Availability & SKU */}
          {selectedVariant && (
            <div className="flex items-center justify-between text-xs pt-2 border-t border-black/5 dark:border-white/10">
              <span className="font-mono-tabular text-zinc-500">SKU: {selectedVariant.sku}</span>
              <span
                className={`font-semibold ${
                  selectedVariant.stock > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {selectedVariant.stock > 0 ? t.inStock(selectedVariant.stock) : t.outOfStock}
              </span>
            </div>
          )}

          {/* Quantity + Add to Bag */}
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded-xl liquid-glass-subtle">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2.5 text-sm font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                -
              </button>
              <span className="px-3 font-mono-tabular text-sm font-semibold text-zinc-950 dark:text-white">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() =>
                  setQuantity((q) => Math.min(selectedVariant?.stock || 1, q + 1))
                }
                className="px-3 py-2.5 text-sm font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                +
              </button>
            </div>

            <button
              type="button"
              disabled={!selectedVariant || !pricing?.priceConfigured || selectedVariant.stock <= 0}
              onClick={handleAdd}
              className="liquid-pill-btn flex-1 py-3 px-5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              {addedFeedback ? <Check className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
              <span>{addedFeedback ? t.addedToBag : t.addToBag}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFavorite(product.id)}
              aria-label="Toggle favorite"
              className="w-11 h-11 rounded-xl liquid-glass-subtle flex items-center justify-center cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
            </button>
          </div>

          {/* Warranty & Tampa Pickup Notes */}
          <div className="space-y-2 pt-3 border-t border-black/5 dark:border-white/10 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                {t.warrantyLabel}: {lang === 'es' ? product.warrantyEs : product.warrantyEn}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-sky-600 shrink-0" />
              <span>
                {lang === 'es'
                  ? 'Retiro gratuito en Tampa FL o envío asegurado.'
                  : 'Free pickup in Tampa FL or insured shipping.'}
              </span>
            </div>
            <p className="pt-1 text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {lang === 'es'
                ? 'Pago vía Discord (pepitoelmascapodwtodoelmunicipi): la moneda con la que pagues equivaldrá exactamente al precio en dólares mostrado.'
                : 'Discord payment (pepitoelmascapodwtodoelmunicipi): whichever currency you pay with must equal the USD price shown.'}
            </p>
          </div>
        </div>
      </div>

      {/* Specs & Features */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
            {t.specsTitle}
          </h2>
          <dl className="divide-y divide-black/5 dark:divide-white/10 text-sm">
            {Object.entries(product.specs).map(([k, v]) => (
              <div key={k} className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="font-medium text-zinc-500 dark:text-zinc-400">{k}</dt>
                <dd className="font-medium text-zinc-950 dark:text-white sm:text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
            {t.featuresTitle}
          </h2>
          <ul className="space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
            {(lang === 'es' ? product.featuresEs : product.featuresEn).map((feat, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Compatible Accessories */}
      {compatible.length > 0 && (
        <div className="space-y-6">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 dark:text-white">
            {t.compatibleTitle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {compatible.map((cp) => {
              const v = cp.variants[0];
              return (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => onSelectProduct(cp.slug)}
                  className="liquid-glass rounded-2xl p-4 text-left flex items-center gap-4 hover:-translate-y-0.5 transition-transform cursor-pointer"
                >
                  <img
                    src={cp.imageUrl}
                    alt={cp.name}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{cp.brandOrigin}</p>
                    <p className="font-semibold text-sm text-zinc-950 dark:text-white truncate">
                      {cp.name}
                    </p>
                    <p className="font-mono-tabular text-xs font-semibold text-sky-700 dark:text-sky-400">
                      {v?.pricing?.priceConfigured ? formatUSD(v.pricing.finalCents) : t.pricePending}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {/* Sticky Mobile Bottom Buy Bar */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 liquid-glass border-t border-black/10 dark:border-white/10 px-4 py-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-zinc-950 dark:text-white truncate">{product.name}</p>
          <p className="font-mono-tabular text-sm font-bold text-zinc-950 dark:text-white">
            {pricing?.priceConfigured && pricing.finalCents !== null
              ? formatUSD(pricing.finalCents)
              : t.pricePending}
          </p>
        </div>
        <button
          type="button"
          disabled={!selectedVariant || !pricing?.priceConfigured || selectedVariant.stock <= 0}
          onClick={handleAdd}
          className="liquid-pill-btn px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold whitespace-nowrap disabled:opacity-45 cursor-pointer"
        >
          {addedFeedback ? t.addedToBag : t.addToBag}
        </button>
      </div>
    </div>
  );
}
