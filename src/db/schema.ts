import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  phone: text('phone'),
  role: text('role').notNull().default('customer'), // 'customer' | 'admin'
  createdAt: timestamp('created_at').defaultNow(),
});

export const addresses = pgTable('addresses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  line1: text('line1').notNull(),
  line2: text('line2'),
  city: text('city').notNull(),
  state: text('state').notNull().default('FL'),
  postalCode: text('postal_code').notNull(),
  country: text('country').notNull().default('US'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const storeSettings = pgTable('store_settings', {
  id: serial('id').primaryKey(),
  storeName: text('store_name').notNull().default('Apple - Tampa'),
  taglineEs: text('tagline_es').notNull(),
  taglineEn: text('tagline_en').notNull(),
  address: text('address').notNull(),
  cityStateZip: text('city_state_zip').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  ownerDiscord: text('owner_discord').notNull().default('pepitoelmascapodwtodoelmunicipi'),
  currencyRules: jsonb('currency_rules')
    .$type<Record<string, { labelEs: string; labelEn: string; multiplier: number }>>()
    .notNull()
    .default({
      USD: { labelEs: 'Equivalente exacto en USD', labelEn: 'Exact USD Equivalent', multiplier: 1 },
    }),
  hoursEs: text('hours_es').notNull(),
  hoursEn: text('hours_en').notNull(),
  floridaTaxRate: doublePrecision('florida_tax_rate').notNull().default(0.075),
  standardShippingCents: integer('standard_shipping_cents').notNull().default(1500),
  expressShippingCents: integer('express_shipping_cents').notNull().default(3500),
  freeShippingThresholdCents: integer('free_shipping_threshold_cents').notNull().default(50000),
  independentNoticeEs: text('independent_notice_es').notNull(),
  independentNoticeEn: text('independent_notice_en').notNull(),
  ownerPasscodeHash: text('owner_passcode_hash'),
  ownerSessionSecret: text('owner_session_secret'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const banners = pgTable('banners', {
  id: serial('id').primaryKey(),
  titleEs: text('title_es').notNull(),
  titleEn: text('title_en').notNull(),
  subtitleEs: text('subtitle_es').notNull(),
  subtitleEn: text('subtitle_en').notNull(),
  ctaLabelEs: text('cta_label_es').notNull(),
  ctaLabelEn: text('cta_label_en').notNull(),
  targetCategory: text('target_category'),
  imageUrl: text('image_url'),
  svgMarkup: text('svg_markup'),
  placement: text('placement').notNull().default('hero'), // 'hero' | 'promo_strip' | 'spotlight'
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'iphone' | 'mac' | 'ipad' | 'watch' | 'airpods' | 'vision' | 'tv_home' | 'accessories'
  subCategory: text('sub_category').notNull(),
  brandOrigin: text('brand_origin').notNull().default('Apple Original'), // 'Apple Original' | 'Compatible Certificado'
  shortDescEs: text('short_desc_es').notNull(),
  shortDescEn: text('short_desc_en').notNull(),
  descriptionEs: text('description_es').notNull(),
  descriptionEn: text('description_en').notNull(),
  featuresEs: jsonb('features_es').$type<string[]>().notNull().default([]),
  featuresEn: jsonb('features_en').$type<string[]>().notNull().default([]),
  specs: jsonb('specs').$type<Record<string, string>>().notNull().default({}),
  compatibleSlugs: jsonb('compatible_slugs').$type<string[]>().notNull().default([]),
  warrantyEs: text('warranty_es').notNull(),
  warrantyEn: text('warranty_en').notNull(),
  imageUrl: text('image_url').notNull(),
  galleryUrls: jsonb('gallery_urls').$type<string[]>().notNull().default([]),
  isFeatured: boolean('is_featured').notNull().default(false),
  isNewRelease: boolean('is_new_release').notNull().default(false),
  isBestSeller: boolean('is_best_seller').notNull().default(false),
  isPublished: boolean('is_published').notNull().default(true),
  priceConfigured: boolean('price_configured').notNull().default(true),
  salesCount: integer('sales_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

export const productVariants = pgTable('product_variants', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  sku: text('sku').notNull().unique(),
  colorName: text('color_name').notNull(),
  colorHex: text('color_hex').notNull(),
  storage: text('storage'),
  chip: text('chip'),
  ram: text('ram'),
  displaySize: text('display_size'),
  material: text('material'),
  connectivity: text('connectivity'),
  band: text('band'),
  priceCents: integer('price_cents'),
  compareAtCents: integer('compare_at_cents'),
  discountPercentOverride: integer('discount_percent_override'),
  stock: integer('stock').notNull().default(0),
  imageUrl: text('image_url'),
  isActive: boolean('is_active').notNull().default(true),
});

export const promotions = pgTable('promotions', {
  id: serial('id').primaryKey(),
  nameEs: text('name_es').notNull(),
  nameEn: text('name_en').notNull(),
  scope: text('scope').notNull(), // 'category' | 'sub_category' | 'product' | 'variant' | 'coupon' | 'global'
  targetValue: text('target_value'),
  promoCode: text('promo_code'),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'fixed_cents'
  discountValue: integer('discount_value').notNull(),
  minOrderCents: integer('min_order_cents').notNull().default(0),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
  isActive: boolean('is_active').notNull().default(true),
  priority: integer('priority').notNull().default(10),
  createdAt: timestamp('created_at').defaultNow(),
});

export const favorites = pgTable('favorites', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cartItems = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  variantId: integer('variant_id')
    .references(() => productVariants.id, { onDelete: 'cascade' })
    .notNull(),
  quantity: integer('quantity').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  customerEmail: text('customer_email').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull().default(''),
  discordUsername: text('discord_username').notNull().default(''),
  paymentCurrency: text('payment_currency').notNull().default('USD'),
  discordAmountCents: integer('discord_amount_cents').notNull().default(0),
  shippingMethod: text('shipping_method').notNull(), // 'pickup_tampa' | 'standard' | 'express'
  shippingAddress: jsonb('shipping_address').$type<Record<string, string>>().notNull(),
  billingAddress: jsonb('billing_address').$type<Record<string, string>>().notNull(),
  paymentMethod: text('payment_method').notNull().default('discord'),
  paymentStatus: text('payment_status').notNull().default('pending_discord'),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  promoCodeApplied: text('promo_code_applied'),
  subtotalCents: integer('subtotal_cents').notNull(),
  discountCents: integer('discount_cents').notNull().default(0),
  shippingCents: integer('shipping_cents').notNull().default(0),
  taxCents: integer('tax_cents').notNull().default(0),
  totalCents: integer('total_cents').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed' | 'rejected' | 'preparing' | 'shipped' | 'delivered' | 'cancelled'
  decisionReason: text('decision_reason'),
  trackingNumber: text('tracking_number'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  variantId: integer('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  productName: text('product_name').notNull(),
  variantLabel: text('variant_label').notNull(),
  sku: text('sku').notNull(),
  unitOriginalCents: integer('unit_original_cents').notNull(),
  unitFinalCents: integer('unit_final_cents').notNull(),
  discountPercent: integer('discount_percent').notNull().default(0),
  quantity: integer('quantity').notNull(),
  lineTotalCents: integer('line_total_cents').notNull(),
});

export const productsRelations = relations(products, ({ many }) => ({
  variants: many(productVariants),
}));

export const productVariantsRelations = relations(productVariants, ({ one }) => ({
  product: one(products, {
    fields: [productVariants.productId],
    references: [products.id],
  }),
}));

export const ordersRelations = relations(orders, ({ many, one }) => ({
  items: many(orderItems),
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));
