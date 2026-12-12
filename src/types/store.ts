export type Lang = 'es' | 'en';

export type CategoryKey =
  | 'all'
  | 'iphone'
  | 'mac'
  | 'ipad'
  | 'watch'
  | 'airpods'
  | 'vision'
  | 'tv_home'
  | 'accessories';

export interface ComputedVariantPricing {
  priceConfigured: boolean;
  originalCents: number | null;
  finalCents: number | null;
  discountPercent: number;
  savingsCents: number;
  appliedPromoNameEs: string | null;
  appliedPromoNameEn: string | null;
}

export interface ProductVariant {
  id: number;
  productId: number;
  sku: string;
  colorName: string;
  colorHex: string;
  storage: string | null;
  chip: string | null;
  ram: string | null;
  displaySize: string | null;
  material: string | null;
  connectivity: string | null;
  band: string | null;
  priceCents: number | null;
  compareAtCents: number | null;
  discountPercentOverride: number | null;
  stock: number;
  imageUrl: string | null;
  isActive: boolean;
  pricing?: ComputedVariantPricing;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  category: Exclude<CategoryKey, 'all'>;
  subCategory: string;
  brandOrigin: string;
  shortDescEs: string;
  shortDescEn: string;
  descriptionEs: string;
  descriptionEn: string;
  featuresEs: string[];
  featuresEn: string[];
  specs: Record<string, string>;
  compatibleSlugs: string[];
  warrantyEs: string;
  warrantyEn: string;
  imageUrl: string;
  galleryUrls: string[];
  isFeatured: boolean;
  isNewRelease: boolean;
  isBestSeller: boolean;
  isPublished: boolean;
  priceConfigured: boolean;
  salesCount: number;
  variants: ProductVariant[];
}

export interface Promotion {
  id: number;
  nameEs: string;
  nameEn: string;
  scope: 'category' | 'sub_category' | 'product' | 'variant' | 'coupon' | 'global';
  targetValue: string | null;
  promoCode: string | null;
  discountType: 'percent' | 'fixed_cents';
  discountValue: number;
  minOrderCents: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  priority: number;
}

export interface Banner {
  id: number;
  titleEs: string;
  titleEn: string;
  subtitleEs: string;
  subtitleEn: string;
  ctaLabelEs: string;
  ctaLabelEn: string;
  targetCategory: string | null;
  imageUrl: string | null;
  svgMarkup: string | null;
  placement: 'hero' | 'promo_strip' | 'spotlight';
  isActive: boolean;
  sortOrder: number;
}

export interface CurrencyRule {
  labelEs: string;
  labelEn: string;
  multiplier: number;
}

export interface StoreSettings {
  id: number;
  storeName: string;
  taglineEs: string;
  taglineEn: string;
  address: string;
  cityStateZip: string;
  phone: string;
  email: string;
  ownerDiscord: string;
  currencyRules: Record<string, CurrencyRule>;
  hoursEs: string;
  hoursEn: string;
  floridaTaxRate: number;
  standardShippingCents: number;
  expressShippingCents: number;
  freeShippingThresholdCents: number;
  independentNoticeEs: string;
  independentNoticeEn: string;
}

export interface LocalCartItem {
  productId: number;
  variantId: number;
  quantity: number;
}

export interface ServerQuote {
  lineItems: Array<{
    productId: number;
    variantId: number;
    productName: string;
    variantLabel: string;
    sku: string;
    unitOriginalCents: number;
    unitFinalCents: number;
    discountPercent: number;
    quantity: number;
    lineTotalCents: number;
  }>;
  originalSubtotalCents: number;
  productDiscountCents: number;
  couponDiscountCents: number;
  totalDiscountCents: number;
  discountedSubtotalCents: number;
  shippingCents: number;
  floridaTaxRate: number;
  taxCents: number;
  totalCents: number;
  appliedCouponCode: string | null;
  couponError: string | null;
}

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  phone: string | null;
  role: 'customer' | 'admin';
}

export interface Address {
  id: number;
  userId: number;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export interface OrderRecord {
  id: number;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  discordUsername: string;
  paymentCurrency: string;
  discordAmountCents: number;
  shippingMethod: string;
  shippingAddress: Record<string, string>;
  billingAddress: Record<string, string>;
  paymentMethod: string;
  paymentStatus: string;
  promoCodeApplied: string | null;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  status: string;
  decisionReason: string | null;
  trackingNumber: string | null;
  notes: string | null;
  createdAt: string;
  items: Array<{
    id: number;
    productId: number;
    variantId: number;
    productName: string;
    variantLabel: string;
    sku: string;
    unitOriginalCents: number;
    unitFinalCents: number;
    discountPercent: number;
    quantity: number;
    lineTotalCents: number;
  }>;
}
