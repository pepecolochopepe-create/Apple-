import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ShoppingBag, Trash2, Truck, X } from 'lucide-react';
import type { Lang, LocalCartItem, Product, ServerQuote } from '../types/store';
import { T, formatUSD } from '../lib/i18n';

interface CartDrawerProps {
  open: boolean;
  lang: Lang;
  items: LocalCartItem[];
  products: Product[];
  quote: ServerQuote | null;
  promoCode: string;
  freeShippingThresholdCents?: number;
  onClose: () => void;
  onUpdateQty: (variantId: number, qty: number) => void;
  onChangeVariant: (oldVariantId: number, newVariantId: number) => void;
  onRemoveItem: (variantId: number) => void;
  onApplyPromoCode: (code: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  lang,
  items,
  products,
  quote,
  promoCode,
  freeShippingThresholdCents = 50000,
  onClose,
  onUpdateQty,
  onChangeVariant,
  onRemoveItem,
  onApplyPromoCode,
  onCheckout,
}: CartDrawerProps) {
  const [codeInput, setCodeInput] = useState(promoCode);
  useEffect(() => {
    setCodeInput(promoCode);
  }, [promoCode]);
  const t = T[lang];

  const findProductAndVariant = (item: LocalCartItem) => {
    const product = products.find((p) => p.id === item.productId);
    const variant = product?.variants.find((v) => v.id === item.variantId);
    return { product, variant };
  };

  const subtotalCents = quote?.discountedSubtotalCents ?? 0;
  const remainingForFreeShipping = Math.max(0, freeShippingThresholdCents - subtotalCents);
  const freeShippingProgress = Math.min(
    100,
    freeShippingThresholdCents > 0 ? Math.round((subtotalCents / freeShippingThresholdCents) * 100) : 100,
  );

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-sm"
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md h-full liquid-glass border-l border-white/20 flex flex-col bg-white/92 dark:bg-zinc-950/94"
          >
            <div className="px-6 py-4 border-b border-black/5 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-zinc-950 dark:text-white">
                <ShoppingBag className="w-4 h-4" />
                <span>{t.bag}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close bag"
                className="p-2 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length > 0 && quote && (
              <div className="px-6 py-3 border-b border-black/5 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 font-medium">
                    {remainingForFreeShipping === 0 ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Truck className="w-3.5 h-3.5 text-sky-600" />
                    )}
                    {remainingForFreeShipping === 0
                      ? lang === 'es'
                        ? 'Envío estándar gratis desbloqueado'
                        : 'Free standard shipping unlocked'
                      : lang === 'es'
                        ? `Te faltan ${formatUSD(remainingForFreeShipping)} para envío gratis`
                        : `${formatUSD(remainingForFreeShipping)} away from free shipping`}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-zinc-500">
                    {freeShippingProgress}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      remainingForFreeShipping === 0 ? 'bg-emerald-500' : 'bg-sky-600'
                    }`}
                    style={{ width: `${freeShippingProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <p className="font-semibold text-zinc-800 dark:text-zinc-200">{t.emptyCart}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.emptyCartSub}</p>
                </div>
              ) : (
                items.map((item) => {
                  const { product, variant } = findProductAndVariant(item);
                  if (!product || !variant) return null;
                  const pricing = variant.pricing;
                  const availableVariants = product.variants.filter((v) => v.isActive && v.stock > 0);

                  return (
                    <div
                      key={item.variantId}
                      className="p-4 rounded-2xl liquid-glass-subtle space-y-3"
                    >
                      <div className="flex gap-3">
                        <img
                          src={variant.imageUrl || product.imageUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-sm text-zinc-950 dark:text-white truncate">
                              {product.name}
                            </p>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.variantId)}
                              aria-label="Remove item"
                              className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Inline variant switcher */}
                          <select
                            value={variant.id}
                            onChange={(e) => onChangeVariant(item.variantId, Number(e.target.value))}
                            aria-label="Change variant"
                            className="mt-1.5 w-full text-xs px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-800 dark:text-zinc-200 focus:outline-none"
                          >
                            {availableVariants.map((v) => {
                              const label = [v.colorName, v.storage, v.chip, v.ram, v.displaySize, v.connectivity]
                                .filter(Boolean)
                                .join(' · ');
                              return (
                                <option key={v.id} value={v.id} className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                                  {label} ({formatUSD(v.pricing?.finalCents)})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/10">
                        <div className="inline-flex items-center rounded-lg bg-black/5 dark:bg-white/10">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.variantId, item.quantity - 1)}
                            className="px-2.5 py-1 text-xs font-semibold cursor-pointer"
                          >
                            -
                          </button>
                          <span className="px-2.5 font-mono-tabular text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(item.variantId, Math.min(variant.stock, item.quantity + 1))
                            }
                            className="px-2.5 py-1 text-xs font-semibold cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <div className="text-right">
                          <span className="font-mono-tabular text-sm font-semibold text-zinc-950 dark:text-white">
                            {formatUSD((pricing?.finalCents ?? 0) * item.quantity)}
                          </span>
                          {(pricing?.discountPercent ?? 0) > 0 && (
                            <span className="block font-mono-tabular text-[11px] text-zinc-400 line-through">
                              {formatUSD((pricing?.originalCents ?? 0) * item.quantity)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {items.length > 0 && (
              <div className="p-6 border-t border-black/5 dark:border-white/10 space-y-4">
                {/* Promo code input */}
                <div className="space-y-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onApplyPromoCode(codeInput);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                      placeholder={`${t.promoCodeLabel} (TAMPA10)`}
                      className="flex-1 px-3 py-2 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-zinc-900/10 dark:bg-white/10 text-xs font-semibold text-zinc-950 dark:text-white cursor-pointer"
                    >
                      {t.applyPromo}
                    </button>
                  </form>
                  {!quote?.appliedCouponCode && (
                    <button
                      type="button"
                      onClick={() => {
                        setCodeInput('TAMPA10');
                        onApplyPromoCode('TAMPA10');
                      }}
                      className="text-[11px] text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {lang === 'es'
                        ? 'Aplicar cupón de bienvenida TAMPA10 (10% extra)'
                        : 'Apply welcome coupon TAMPA10 (10% extra)'}
                    </button>
                  )}
                </div>

                {quote?.couponError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{quote.couponError}</p>
                )}
                {quote?.appliedCouponCode && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    {lang === 'es' ? 'Cupón activo:' : 'Active coupon:'} {quote.appliedCouponCode}
                  </p>
                )}

                {quote && (
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>{t.subtotal}</span>
                      <span className="font-mono-tabular">{formatUSD(quote.originalSubtotalCents)}</span>
                    </div>
                    {quote.totalDiscountCents > 0 && (
                      <div className="flex justify-between text-sky-700 dark:text-sky-400 font-medium">
                        <span>{t.discounts}</span>
                        <span className="font-mono-tabular">-{formatUSD(quote.totalDiscountCents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>{t.shipping}</span>
                      <span className="font-mono-tabular">
                        {quote.shippingCents === 0 ? t.free : formatUSD(quote.shippingCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                      <span>
                        {t.flTax} ({(quote.floridaTaxRate * 100).toFixed(1)}%)
                      </span>
                      <span className="font-mono-tabular">{formatUSD(quote.taxCents)}</span>
                    </div>
                    <div className="flex justify-between text-base font-bold text-zinc-950 dark:text-white pt-2 border-t border-black/5 dark:border-white/10">
                      <span>{t.total}</span>
                      <span className="font-mono-tabular">{formatUSD(quote.totalCents)} USD</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onCheckout}
                  className="liquid-pill-btn w-full py-3.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold cursor-pointer"
                >
                  {t.checkoutBtn}
                </button>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
