import { useState } from 'react';
import { Check, Heart, Laptop, Plus, Smartphone, Watch } from 'lucide-react';
import type { Lang, Product } from '../types/store';
import { CATEGORY_LABELS, T, formatUSD } from '../lib/i18n';

interface ProductCardProps {
  product: Product;
  lang: Lang;
  isFavorite: boolean;
  onSelectProduct: (slug: string) => void;
  onQuickAdd: (productId: number, variantId: number) => void;
  onToggleFavorite: (productId: number) => void;
}

export function ProductCard({
  product,
  lang,
  isFavorite,
  onSelectProduct,
  onQuickAdd,
  onToggleFavorite,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const [previewColor, setPreviewColor] = useState<string | null>(null);
  const [quickAdded, setQuickAdded] = useState(false);
  const t = T[lang];

  const activeVariants = product.variants.filter((v) => v.isActive);
  const defaultVariant =
    (previewColor
      ? activeVariants.find((v) => v.colorName === previewColor && v.stock > 0) ??
        activeVariants.find((v) => v.colorName === previewColor)
      : undefined) ??
    activeVariants.find((v) => v.stock > 0 && v.pricing?.priceConfigured) ??
    activeVariants[0];

  const totalStock = activeVariants.reduce((sum, v) => sum + Math.max(0, v.stock), 0);
  const pricing = defaultVariant?.pricing;
  const hasDiscount = Boolean(
    pricing?.priceConfigured && pricing.discountPercent > 0 && pricing.originalCents && pricing.finalCents,
  );

  // Deduplicate colors & storage capacities for preview
  const uniqueColors = Array.from(
    new Map(activeVariants.map((v) => [v.colorName, v.colorHex])).entries(),
  );
  const uniqueStorages = [...new Set(activeVariants.map((v) => v.storage).filter(Boolean) as string[])];

  const CategoryIcon =
    product.category === 'mac'
      ? Laptop
      : product.category === 'watch'
        ? Watch
        : Smartphone;

  const displayImage = defaultVariant?.imageUrl || product.imageUrl;

  const handleQuickAddClick = () => {
    if (!defaultVariant || !pricing?.priceConfigured || defaultVariant.stock <= 0) return;
    onQuickAdd(product.id, defaultVariant.id);
    setQuickAdded(true);
    setTimeout(() => setQuickAdded(false), 1200);
  };

  return (
    <article className="group liquid-glass liquid-card-hover rounded-2xl overflow-hidden flex flex-col">
      {/* Image lead (4:3 aspect ratio, 65%+ visual weight) */}
      <div
        onClick={() => onSelectProduct(product.slug)}
        className="relative aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden cursor-pointer"
      >
        {!imgError && displayImage ? (
          <img
            src={displayImage}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-200 to-zinc-100 dark:from-zinc-800 dark:to-zinc-900 text-zinc-500 dark:text-zinc-400 p-4">
            <CategoryIcon className="w-10 h-10 opacity-70" />
            <span className="text-xs font-medium text-center">{product.name}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(product.id);
          }}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className="absolute top-3 right-3 w-9 h-9 rounded-full liquid-glass flex items-center justify-center text-zinc-800 dark:text-zinc-100 hover:scale-105 transition-transform cursor-pointer"
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
        </button>
      </div>

      {/* Card body with clean unboxed metadata and tabular pricing */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center flex-wrap gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{CATEGORY_LABELS[product.category][lang]}</span>
            <span aria-hidden="true">·</span>
            <span>{product.subCategory}</span>
            {product.brandOrigin !== 'Apple Original' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{product.brandOrigin}</span>
              </>
            )}
          </div>

          <h3
            onClick={() => onSelectProduct(product.slug)}
            className="font-display text-base font-semibold text-zinc-950 dark:text-white leading-snug cursor-pointer group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors"
          >
            {product.name}
          </h3>

          <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
            {lang === 'es' ? product.shortDescEs : product.shortDescEn}
          </p>

          {uniqueStorages.length > 0 && (
            <p className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate">
              {uniqueStorages.slice(0, 4).join(' · ')}
            </p>
          )}
        </div>

        <div className="space-y-3 pt-3 border-t border-black/5 dark:border-white/10">
          {/* Interactive color swatches + Stock readout */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {uniqueColors.slice(0, 5).map(([cName, cHex]) => {
                const isSelected = defaultVariant?.colorName === cName;
                return (
                  <button
                    key={cName}
                    type="button"
                    title={cName}
                    aria-label={cName}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewColor(cName);
                    }}
                    style={{ backgroundColor: cHex }}
                    className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-sky-600 ring-offset-1 ring-offset-white dark:ring-offset-zinc-950 scale-110 border-black/30 dark:border-white/40'
                        : 'border-black/20 dark:border-white/25 hover:scale-110'
                    }`}
                  />
                );
              })}
              {defaultVariant?.colorName && (
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate ml-1">
                  {defaultVariant.colorName}
                </span>
              )}
            </div>
            <span
              className={`text-xs font-medium shrink-0 ${
                totalStock > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {totalStock > 0 ? t.inStock(totalStock) : t.outOfStock}
            </span>
          </div>

          {/* Pricing + Actions */}
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              {pricing?.priceConfigured && pricing.finalCents !== null ? (
                <div className="flex flex-col">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-mono-tabular text-base font-bold text-zinc-950 dark:text-white">
                      {formatUSD(pricing.finalCents)}
                    </span>
                    {hasDiscount && (
                      <span className="font-mono-tabular text-xs text-zinc-400 line-through">
                        {formatUSD(pricing.originalCents)}
                      </span>
                    )}
                  </div>
                  {hasDiscount && (
                    <span className="text-xs font-medium text-sky-700 dark:text-sky-400">
                      {t.savePercent(pricing.discountPercent)}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  {t.pricePending}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSelectProduct(product.slug)}
                className="liquid-pill-btn px-3.5 py-2 rounded-xl text-xs font-semibold bg-zinc-900/5 hover:bg-zinc-900/10 dark:bg-white/10 dark:hover:bg-white/15 text-zinc-950 dark:text-white whitespace-nowrap cursor-pointer"
              >
                {t.configureBtn}
              </button>
              {defaultVariant &&
                pricing?.priceConfigured &&
                defaultVariant.stock > 0 && (
                  <button
                    type="button"
                    onClick={handleQuickAddClick}
                    aria-label={t.addToBag}
                    className={`liquid-pill-btn w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${
                      quickAdded
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                    }`}
                  >
                    {quickAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
