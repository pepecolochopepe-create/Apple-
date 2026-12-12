import type { products, productVariants, promotions } from '../db/schema.ts';

export type ProductRow = typeof products.$inferSelect;
export type VariantRow = typeof productVariants.$inferSelect;
export type PromotionRow = typeof promotions.$inferSelect;

export interface ComputedVariantPricing {
  priceConfigured: boolean;
  originalCents: number | null;
  finalCents: number | null;
  discountPercent: number;
  savingsCents: number;
  appliedPromoNameEs: string | null;
  appliedPromoNameEn: string | null;
}

export function isPromotionCurrentlyActive(promo: PromotionRow, now = new Date()): boolean {
  if (!promo.isActive) return false;
  if (promo.startsAt && new Date(promo.startsAt) > now) return false;
  if (promo.endsAt && new Date(promo.endsAt) < now) return false;
  return true;
}

export function computeVariantPricing(
  product: Pick<ProductRow, 'slug' | 'category' | 'subCategory' | 'priceConfigured'>,
  variant: Pick<VariantRow, 'sku' | 'priceCents' | 'discountPercentOverride'>,
  activePromos: PromotionRow[],
  now = new Date(),
): ComputedVariantPricing {
  if (!product.priceConfigured || variant.priceCents === null || variant.priceCents === undefined) {
    return {
      priceConfigured: false,
      originalCents: null,
      finalCents: null,
      discountPercent: 0,
      savingsCents: 0,
      appliedPromoNameEs: null,
      appliedPromoNameEn: null,
    };
  }

  const originalCents = variant.priceCents;

  // 1. Explicit variant override takes precedence if set
  if (variant.discountPercentOverride !== null && variant.discountPercentOverride !== undefined && variant.discountPercentOverride > 0) {
    const pct = Math.min(90, Math.max(0, variant.discountPercentOverride));
    const finalCents = Math.max(0, Math.round(originalCents * (100 - pct) / 100));
    return {
      priceConfigured: true,
      originalCents,
      finalCents,
      discountPercent: pct,
      savingsCents: originalCents - finalCents,
      appliedPromoNameEs: `Oferta variante (${pct}%)`,
      appliedPromoNameEn: `Variant offer (${pct}%)`,
    };
  }

  // 2. Evaluate matching non-coupon active promotions, choosing the best discount for the customer
  let bestFinal = originalCents;
  let bestPct = 0;
  let bestPromo: PromotionRow | null = null;

  for (const promo of activePromos) {
    if (!isPromotionCurrentlyActive(promo, now)) continue;
    if (promo.scope === 'coupon') continue;

    let matches = false;
    const target = (promo.targetValue ?? '').toLowerCase();
    if (promo.scope === 'variant' && target === variant.sku.toLowerCase()) {
      matches = true;
    } else if (promo.scope === 'product' && target === product.slug.toLowerCase()) {
      matches = true;
    } else if (promo.scope === 'sub_category' && target === product.subCategory.toLowerCase()) {
      matches = true;
    } else if (promo.scope === 'category' && target === product.category.toLowerCase()) {
      matches = true;
    } else if (promo.scope === 'global') {
      matches = true;
    }

    if (!matches) continue;

    let candidateFinal = originalCents;
    let candidatePct = 0;
    if (promo.discountType === 'percent') {
      candidatePct = Math.min(90, Math.max(0, promo.discountValue));
      candidateFinal = Math.max(0, Math.round(originalCents * (100 - candidatePct) / 100));
    } else if (promo.discountType === 'fixed_cents') {
      candidateFinal = Math.max(0, originalCents - promo.discountValue);
      candidatePct = originalCents > 0 ? Math.round(((originalCents - candidateFinal) / originalCents) * 100) : 0;
    }

    if (candidateFinal < bestFinal) {
      bestFinal = candidateFinal;
      bestPct = candidatePct;
      bestPromo = promo;
    }
  }

  return {
    priceConfigured: true,
    originalCents,
    finalCents: bestFinal,
    discountPercent: bestPct,
    savingsCents: originalCents - bestFinal,
    appliedPromoNameEs: bestPromo?.nameEs ?? null,
    appliedPromoNameEn: bestPromo?.nameEn ?? null,
  };
}
