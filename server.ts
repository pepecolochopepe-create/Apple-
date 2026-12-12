import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { GoogleGenAI, ImageTask, ThinkingLevel } from '@google/genai';
import { db } from './src/db/index.ts';
import {
  addresses,
  banners,
  cartItems,
  favorites,
  orderItems,
  orders,
  products,
  productVariants,
  promotions,
  storeSettings,
  users,
} from './src/db/schema.ts';
import { ensureDatabaseSeeded } from './src/db/seed.ts';
import { computeVariantPricing, isPromotionCurrentlyActive } from './src/lib/pricing.ts';
import { optionalAuth, requireAuth, requireOwner, type AuthRequest } from './src/middleware/auth.ts';
import {
  hashOwnerPasscode,
  issueOwnerToken,
  verifyEnvOwnerPasscode,
  verifyOwnerPasscodeHash,
} from './src/lib/owner-auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeSettings(s: typeof storeSettings.$inferSelect | undefined) {
  if (!s) return undefined;
  const { ownerPasscodeHash: _omitHash, ownerSessionSecret: _omitSecret, ...safe } = s;
  return safe;
}

function getEnvOwnerCode(): string {
  return process.env['OWNER_ACCESS_CODE']?.trim() || '';
}

const ownerLoginAttempts = new Map<string, { fails: number; blockedUntil: number }>();

function isAllowedCorsOrigin(origin: string, hostHeader?: string): boolean {
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host === hostHeader) return true;
    const appUrl = process.env['APP_URL']?.trim();
    if (appUrl && new URL(appUrl).origin === parsed.origin) return true;
    const extra = (process.env['CORS_ALLOWED_ORIGINS'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (extra.includes(parsed.origin)) return true;
    if (
      parsed.protocol === 'https:' &&
      (/^([a-z0-9-]+\.)*run\.app$/i.test(parsed.hostname) ||
        /^([a-z0-9-]+\.)*vercel\.app$/i.test(parsed.hostname) ||
        /^([a-z0-9-]+\.)*aistudio\.google\.com$/i.test(parsed.hostname))
    ) {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

let seedPromise: Promise<void> | null = null;
async function ensureSeededLazy(): Promise<void> {
  if (!seedPromise) {
    seedPromise = ensureDatabaseSeeded().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

// Support cross-origin requests from verified deployment domains
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedCorsOrigin(origin, req.headers.host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Lazy seed trigger on API routes (never on startup/module load)
app.use('/api', async (_req, res, next) => {
  try {
    await ensureSeededLazy();
    next();
  } catch (error) {
    console.error('Database seed/connection error:', error);
    res.status(503).json({ error: 'Database unavailable. Please try again.' });
  }
});

// ======================== PUBLIC STOREFRONT ========================

app.get('/api/storefront', async (_req, res) => {
  try {
    const [settings] = await db.select().from(storeSettings).limit(1);
    const activeBanners = await db
      .select()
      .from(banners)
      .where(eq(banners.isActive, true))
      .orderBy(banners.sortOrder, banners.id);

    const allPromos = await db.select().from(promotions).orderBy(promotions.priority, promotions.id);
    const now = new Date();
    const activePromos = allPromos.filter((p) => isPromotionCurrentlyActive(p, now));

    const publishedProducts = await db
      .select()
      .from(products)
      .where(eq(products.isPublished, true))
      .orderBy(desc(products.isFeatured), desc(products.salesCount), products.id);

    const productIds = publishedProducts.map((p) => p.id);
    const variantsList =
      productIds.length > 0
        ? await db
            .select()
            .from(productVariants)
            .where(and(inArray(productVariants.productId, productIds), eq(productVariants.isActive, true)))
            .orderBy(productVariants.id)
        : [];

    const variantsByProduct = new Map<number, typeof variantsList>();
    for (const v of variantsList) {
      const list = variantsByProduct.get(v.productId) ?? [];
      list.push(v);
      variantsByProduct.set(v.productId, list);
    }

    const enrichedProducts = publishedProducts.map((p) => {
      const pVars = (variantsByProduct.get(p.id) ?? []).map((v) => ({
        ...v,
        pricing: computeVariantPricing(p, v, activePromos, now),
      }));
      return {
        ...p,
        variants: pVars,
      };
    });

    const envCode = getEnvOwnerCode();
    const ownerCodeConfigured = Boolean(envCode || settings?.ownerPasscodeHash);

    res.json({
      settings: sanitizeSettings(settings),
      banners: activeBanners,
      promotions: activePromos,
      products: enrichedProducts,
      ownerCodeConfigured,
      ownerCodeEnvManaged: Boolean(envCode),
    });
  } catch (error) {
    console.error('Failed to load storefront:', error);
    res.status(500).json({ error: 'Failed to load storefront' });
  }
});

app.get('/api/products/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '');
    const [product] = await db
      .select()
      .from(products)
      .where(and(eq(products.slug, slug), eq(products.isPublished, true)))
      .limit(1);

    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const allPromos = await db.select().from(promotions);
    const now = new Date();
    const activePromos = allPromos.filter((p) => isPromotionCurrentlyActive(p, now));

    const vars = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, product.id), eq(productVariants.isActive, true)))
      .orderBy(productVariants.id);

    const compatible =
      product.compatibleSlugs.length > 0
        ? await db
            .select()
            .from(products)
            .where(and(inArray(products.slug, product.compatibleSlugs), eq(products.isPublished, true)))
        : [];

    const compatIds = compatible.map((c) => c.id);
    const compatVars =
      compatIds.length > 0
        ? await db
            .select()
            .from(productVariants)
            .where(and(inArray(productVariants.productId, compatIds), eq(productVariants.isActive, true)))
        : [];

    res.json({
      product: {
        ...product,
        variants: vars.map((v) => ({
          ...v,
          pricing: computeVariantPricing(product, v, activePromos, now),
        })),
      },
      compatibleProducts: compatible.map((cp) => ({
        ...cp,
        variants: compatVars
          .filter((v) => v.productId === cp.id)
          .map((v) => ({
            ...v,
            pricing: computeVariantPricing(cp, v, activePromos, now),
          })),
      })),
    });
  } catch (error) {
    console.error('Failed to load product:', error);
    res.status(500).json({ error: 'Failed to load product' });
  }
});

app.get('/api/payments/status', (_req, res) => {
  const stripeConfigured = Boolean(process.env['STRIPE_SECRET_KEY']?.trim());
  res.json({
    stripeConfigured,
    publishableKey: stripeConfigured ? process.env['VITE_STRIPE_PUBLISHABLE_KEY'] || null : null,
  });
});

// ======================== SERVER-SIDE CART QUOTE & CHECKOUT ========================

interface QuoteItemInput {
  variantId: number;
  quantity: number;
}

async function calculateServerQuote(
  items: QuoteItemInput[],
  promoCode: string | undefined,
  shippingMethod: string,
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Cart is empty');
  }

  const [settings] = await db.select().from(storeSettings).limit(1);
  if (!settings) throw new Error('Store settings missing');

  const allPromos = await db.select().from(promotions);
  const now = new Date();
  const activePromos = allPromos.filter((p) => isPromotionCurrentlyActive(p, now));

  const variantIds = items.map((i) => Number(i.variantId)).filter((id) => Number.isInteger(id) && id > 0);
  if (variantIds.length === 0) throw new Error('Invalid cart items');

  const dbVariants = await db
    .select()
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds));

  const productIds = [...new Set(dbVariants.map((v) => v.productId))];
  const dbProducts =
    productIds.length > 0
      ? await db.select().from(products).where(inArray(products.id, productIds))
      : [];

  const variantMap = new Map(dbVariants.map((v) => [v.id, v]));
  const productMap = new Map(dbProducts.map((p) => [p.id, p]));

  let originalSubtotalCents = 0;
  let afterProductDiscountsCents = 0;
  const lineItems: Array<{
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
  }> = [];

  for (const reqItem of items) {
    const qty = Math.max(1, Math.min(20, Math.floor(Number(reqItem.quantity) || 1)));
    const variant = variantMap.get(Number(reqItem.variantId));
    if (!variant || !variant.isActive) {
      throw new Error('Selected product variant is no longer available');
    }
    const product = productMap.get(variant.productId);
    if (!product || !product.isPublished) {
      throw new Error('Selected product is not published');
    }
    const pricing = computeVariantPricing(product, variant, activePromos, now);
    if (!pricing.priceConfigured || pricing.originalCents === null || pricing.finalCents === null) {
      throw new Error(`Price not configured yet for ${product.name}`);
    }
    if (variant.stock < qty) {
      throw new Error(`Insufficient stock for ${product.name} (${variant.colorName})`);
    }

    const labelParts = [
      variant.colorName,
      variant.storage,
      variant.chip,
      variant.ram,
      variant.displaySize,
      variant.connectivity,
      variant.band,
    ].filter(Boolean);

    const lineTotal = pricing.finalCents * qty;
    originalSubtotalCents += pricing.originalCents * qty;
    afterProductDiscountsCents += lineTotal;

    lineItems.push({
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantLabel: labelParts.join(' · '),
      sku: variant.sku,
      unitOriginalCents: pricing.originalCents,
      unitFinalCents: pricing.finalCents,
      discountPercent: pricing.discountPercent,
      quantity: qty,
      lineTotalCents: lineTotal,
    });
  }

  let couponDiscountCents = 0;
  let appliedCouponCode: string | null = null;
  let couponError: string | null = null;

  if (promoCode && promoCode.trim()) {
    const normalized = promoCode.trim().toUpperCase();
    const coupon = activePromos.find(
      (p) => p.scope === 'coupon' && (p.promoCode ?? '').toUpperCase() === normalized,
    );
    if (!coupon) {
      couponError = 'Invalid or expired promo code';
    } else if (afterProductDiscountsCents < coupon.minOrderCents) {
      couponError = `Minimum order of $${(coupon.minOrderCents / 100).toFixed(2)} required for ${normalized}`;
    } else {
      appliedCouponCode = normalized;
      if (coupon.discountType === 'percent') {
        couponDiscountCents = Math.round(
          (afterProductDiscountsCents * Math.min(90, Math.max(0, coupon.discountValue))) / 100,
        );
      } else {
        couponDiscountCents = Math.min(afterProductDiscountsCents, coupon.discountValue);
      }
    }
  }

  const discountedSubtotalCents = Math.max(0, afterProductDiscountsCents - couponDiscountCents);
  const totalDiscountCents = originalSubtotalCents - discountedSubtotalCents;

  let shippingCents = 0;
  if (shippingMethod === 'pickup_tampa') {
    shippingCents = 0;
  } else if (shippingMethod === 'express') {
    shippingCents = settings.expressShippingCents;
  } else {
    shippingCents =
      discountedSubtotalCents >= settings.freeShippingThresholdCents ? 0 : settings.standardShippingCents;
  }

  const taxCents = Math.round(discountedSubtotalCents * settings.floridaTaxRate);
  const totalCents = discountedSubtotalCents + shippingCents + taxCents;

  return {
    lineItems,
    originalSubtotalCents,
    productDiscountCents: originalSubtotalCents - afterProductDiscountsCents,
    couponDiscountCents,
    totalDiscountCents,
    discountedSubtotalCents,
    shippingCents,
    floridaTaxRate: settings.floridaTaxRate,
    taxCents,
    totalCents,
    appliedCouponCode,
    couponError,
  };
}

app.post('/api/cart/quote', async (req, res) => {
  try {
    const { items, promoCode, shippingMethod } = req.body as {
      items: QuoteItemInput[];
      promoCode?: string;
      shippingMethod?: string;
    };
    const quote = await calculateServerQuote(items, promoCode, shippingMethod || 'standard');
    res.json(quote);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to calculate cart quote';
    res.status(400).json({ error: message });
  }
});

app.post('/api/orders', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const {
      items,
      promoCode,
      shippingMethod,
      paymentCurrency,
      discordUsername,
      customerName,
      customerEmail,
      shippingAddress,
      billingAddress,
      notes,
    } = req.body as {
      items: QuoteItemInput[];
      promoCode?: string;
      shippingMethod: 'pickup_tampa' | 'standard' | 'express';
      paymentCurrency: string;
      discordUsername: string;
      customerName: string;
      customerEmail: string;
      shippingAddress: Record<string, string>;
      billingAddress: Record<string, string>;
      notes?: string;
    };

    if (!customerName?.trim() || !customerEmail?.trim() || !discordUsername?.trim()) {
      res.status(400).json({ error: 'Nombre, correo y usuario de Discord son obligatorios.' });
      return;
    }

    const currencyCode = 'USD';
    const quote = await calculateServerQuote(items, promoCode, shippingMethod || 'standard');
    const discordAmountCents = quote.totalCents;

    const orderNumber = `TAMPA-${Math.floor(100000 + Math.random() * 900000)}`;

    const createdOrder = await db.transaction(async (tx) => {
      for (const li of quote.lineItems) {
        const updatedVar = await tx
          .update(productVariants)
          .set({
            stock: sql`${productVariants.stock} - ${li.quantity}`,
          })
          .where(and(eq(productVariants.id, li.variantId), sql`${productVariants.stock} >= ${li.quantity}`))
          .returning();

        if (updatedVar.length === 0) {
          throw new Error(`Stock changed for ${li.productName}. Please refresh your cart.`);
        }

        await tx
          .update(products)
          .set({
            salesCount: sql`${products.salesCount} + ${li.quantity}`,
          })
          .where(eq(products.id, li.productId));
      }

      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: req.dbUser?.id ?? null,
          customerEmail: customerEmail.trim(),
          customerName: customerName.trim(),
          customerPhone: '',
          discordUsername: discordUsername.trim(),
          paymentCurrency: currencyCode,
          discordAmountCents,
          shippingMethod: shippingMethod || 'standard',
          shippingAddress: shippingAddress || {},
          billingAddress: billingAddress || shippingAddress || {},
          paymentMethod: 'discord',
          paymentStatus: 'pending_discord',
          stripePaymentIntentId: null,
          promoCodeApplied: quote.appliedCouponCode,
          subtotalCents: quote.originalSubtotalCents,
          discountCents: quote.totalDiscountCents,
          shippingCents: quote.shippingCents,
          taxCents: quote.taxCents,
          totalCents: quote.totalCents,
          status: 'pending',
          notes: notes?.trim() || null,
        })
        .returning();

      await tx.insert(orderItems).values(
        quote.lineItems.map((li) => ({
          orderId: order.id,
          ...li,
        })),
      );

      if (req.dbUser) {
        await tx.delete(cartItems).where(eq(cartItems.userId, req.dbUser.id));
      }

      return order;
    });

    res.status(201).json({
      order: {
        ...createdOrder,
        items: quote.lineItems,
      },
    });
  } catch (error: unknown) {
    console.error('Order creation failed:', error);
    const message = error instanceof Error ? error.message : 'Unable to place order';
    res.status(400).json({ error: message });
  }
});

app.get('/api/orders/track/:orderNumber', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const emailQuery = String(req.query.email || '').trim().toLowerCase();

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const isOwner = Boolean(req.isOwner || (req.dbUser && order.userId === req.dbUser.id));
    const emailMatches = emailQuery && order.customerEmail.toLowerCase() === emailQuery;

    if (!isOwner && !emailMatches) {
      res.status(403).json({ error: 'Please provide the matching order email to view tracking details.' });
      return;
    }

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    res.json({ order: { ...order, items } });
  } catch (error) {
    console.error('Failed to track order:', error);
    res.status(500).json({ error: 'Failed to track order' });
  }
});

// ======================== CUSTOMER AUTH & PROFILE ========================

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    res.json({
      user: req.dbUser,
    });
  } catch (error) {
    console.error('Failed to fetch user profile:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// ======================== OWNER ACCESS CODE AUTH ========================

app.get('/api/owner/status', async (_req, res) => {
  try {
    const [settings] = await db.select().from(storeSettings).limit(1);
    const envCode = getEnvOwnerCode();
    res.json({
      ownerCodeConfigured: Boolean(envCode || settings?.ownerPasscodeHash),
      ownerCodeEnvManaged: Boolean(envCode),
    });
  } catch (error) {
    console.error('Failed to load owner status:', error);
    res.status(500).json({ error: 'Failed to load owner status' });
  }
});

app.post('/api/owner/setup', async (req, res) => {
  try {
    const envCode = getEnvOwnerCode();
    if (envCode) {
      res.status(403).json({
        error: 'El código de propietario ya está definido en la configuración del servidor.',
      });
      return;
    }

    const rawCode = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim() : '';
    if (rawCode.length < 4 || rawCode.length > 128) {
      res.status(400).json({
        error: 'El código de propietario debe tener entre 4 y 128 caracteres.',
      });
      return;
    }

    const passcodeHash = hashOwnerPasscode(rawCode);
    const saved = await db.transaction(async (tx) => {
      const [settings] = await tx.select().from(storeSettings).limit(1);
      if (!settings) {
        throw new Error('Store settings missing');
      }
      if (settings.ownerPasscodeHash) {
        return false;
      }
      await tx
        .update(storeSettings)
        .set({ ownerPasscodeHash: passcodeHash, updatedAt: new Date() })
        .where(eq(storeSettings.id, settings.id));
      return true;
    });

    if (!saved) {
      res.status(403).json({
        error: 'Ya existe un código de propietario configurado. Inicia sesión con él.',
      });
      return;
    }

    const session = await issueOwnerToken();
    res.status(201).json({
      ...session,
      ownerCodeConfigured: true,
      ownerCodeEnvManaged: false,
    });
  } catch (error) {
    console.error('Owner code setup failed:', error);
    res.status(500).json({ error: 'No se pudo configurar el código de propietario.' });
  }
});

app.post('/api/owner/login', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const record = ownerLoginAttempts.get(ip);
    if (record && record.blockedUntil > now) {
      res.status(429).json({
        error: 'Demasiados intentos incorrectos. Espera unos minutos antes de intentar de nuevo.',
      });
      return;
    }

    const rawCode = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim() : '';
    if (!rawCode) {
      res.status(400).json({ error: 'Ingresa el código de propietario.' });
      return;
    }

    const envCode = getEnvOwnerCode();
    let valid = false;

    if (envCode) {
      valid = verifyEnvOwnerPasscode(rawCode, envCode);
    } else {
      const [settings] = await db.select().from(storeSettings).limit(1);
      if (!settings?.ownerPasscodeHash) {
        res.status(400).json({
          error: 'Aún no se ha creado un código de propietario.',
          needsSetup: true,
        });
        return;
      }
      valid = verifyOwnerPasscodeHash(rawCode, settings.ownerPasscodeHash);
    }

    if (!valid) {
      const nextFails = (record?.fails ?? 0) + 1;
      ownerLoginAttempts.set(ip, {
        fails: nextFails,
        blockedUntil: nextFails >= 10 ? now + 10 * 60 * 1000 : 0,
      });
      res.status(401).json({ error: 'Código de propietario incorrecto.' });
      return;
    }

    ownerLoginAttempts.delete(ip);
    const session = await issueOwnerToken();
    res.json({
      ...session,
      ownerCodeConfigured: true,
      ownerCodeEnvManaged: Boolean(envCode),
    });
  } catch (error) {
    console.error('Owner login failed:', error);
    res.status(500).json({ error: 'Error verificando el código de propietario.' });
  }
});

app.post('/api/owner/change-code', requireOwner, async (req, res) => {
  try {
    if (getEnvOwnerCode()) {
      res.status(400).json({
        error: 'El código está gestionado por la variable OWNER_ACCESS_CODE del servidor.',
      });
      return;
    }

    const currentCode = typeof req.body?.currentCode === 'string' ? req.body.currentCode.trim() : '';
    const newCode = typeof req.body?.newCode === 'string' ? req.body.newCode.trim() : '';

    if (newCode.length < 4 || newCode.length > 128) {
      res.status(400).json({
        error: 'El nuevo código debe tener entre 4 y 128 caracteres.',
      });
      return;
    }

    const [settings] = await db.select().from(storeSettings).limit(1);
    if (!settings?.ownerPasscodeHash || !verifyOwnerPasscodeHash(currentCode, settings.ownerPasscodeHash)) {
      res.status(401).json({ error: 'El código actual es incorrecto.' });
      return;
    }

    const newHash = hashOwnerPasscode(newCode);
    await db
      .update(storeSettings)
      .set({ ownerPasscodeHash: newHash, updatedAt: new Date() })
      .where(eq(storeSettings.id, settings.id));

    const session = await issueOwnerToken();
    res.json({ ok: true, ...session });
  } catch (error) {
    console.error('Owner code change failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar el código de propietario.' });
  }
});

app.patch('/api/account/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { displayName, phone } = req.body as { displayName?: string; phone?: string };
    const [updated] = await db
      .update(users)
      .set({
        displayName: displayName?.trim() || req.dbUser!.displayName,
        phone: phone?.trim() || req.dbUser!.phone,
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

app.get('/api/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, req.dbUser!.id))
    .orderBy(desc(addresses.isDefault), addresses.id);
  res.json({ addresses: rows });
});

app.post('/api/account/addresses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { label, fullName, phone, line1, line2, city, state, postalCode, isDefault } = req.body as {
      label: string;
      fullName: string;
      phone: string;
      line1: string;
      line2?: string;
      city: string;
      state: string;
      postalCode: string;
      isDefault?: boolean;
    };
    if (!label?.trim() || !fullName?.trim() || !line1?.trim() || !city?.trim() || !postalCode?.trim()) {
      res.status(400).json({ error: 'Missing required address fields' });
      return;
    }
    if (isDefault) {
      await db
        .update(addresses)
        .set({ isDefault: false })
        .where(eq(addresses.userId, req.dbUser!.id));
    }
    const [created] = await db
      .insert(addresses)
      .values({
        userId: req.dbUser!.id,
        label: label.trim(),
        fullName: fullName.trim(),
        phone: phone?.trim() || '',
        line1: line1.trim(),
        line2: line2?.trim() || null,
        city: city.trim(),
        state: (state || 'FL').trim(),
        postalCode: postalCode.trim(),
        country: 'US',
        isDefault: Boolean(isDefault),
      })
      .returning();
    res.status(201).json({ address: created });
  } catch (error) {
    console.error('Address save failed:', error);
    res.status(500).json({ error: 'Failed to save address' });
  }
});

app.delete('/api/account/addresses/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  await db
    .delete(addresses)
    .where(and(eq(addresses.id, id), eq(addresses.userId, req.dbUser!.id)));
  res.json({ ok: true });
});

app.get('/api/account/favorites', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(favorites)
    .where(eq(favorites.userId, req.dbUser!.id));
  res.json({ productIds: rows.map((r) => r.productId) });
});

app.post('/api/account/favorites/:productId', requireAuth, async (req: AuthRequest, res) => {
  const productId = Number(req.params.productId);
  const existing = await db
    .select()
    .from(favorites)
    .where(and(eq(favorites.userId, req.dbUser!.id), eq(favorites.productId, productId)))
    .limit(1);

  if (existing.length > 0) {
    await db.delete(favorites).where(eq(favorites.id, existing[0].id));
    res.json({ favorited: false });
  } else {
    await db.insert(favorites).values({ userId: req.dbUser!.id, productId });
    res.json({ favorited: true });
  }
});

app.get('/api/account/cart', requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.userId, req.dbUser!.id));
  res.json({ items: rows });
});

app.put('/api/account/cart', requireAuth, async (req: AuthRequest, res) => {
  const { items } = req.body as { items: Array<{ productId: number; variantId: number; quantity: number }> };
  await db.transaction(async (tx) => {
    await tx.delete(cartItems).where(eq(cartItems.userId, req.dbUser!.id));
    if (Array.isArray(items) && items.length > 0) {
      await tx.insert(cartItems).values(
        items.map((item) => ({
          userId: req.dbUser!.id,
          productId: Number(item.productId),
          variantId: Number(item.variantId),
          quantity: Math.max(1, Math.min(20, Math.floor(Number(item.quantity) || 1))),
        })),
      );
    }
  });
  res.json({ ok: true });
});

app.get('/api/account/orders', requireAuth, async (req: AuthRequest, res) => {
  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, req.dbUser!.id))
    .orderBy(desc(orders.createdAt));

  const orderIds = userOrders.map((o) => o.id);
  const items =
    orderIds.length > 0
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : [];

  res.json({
    orders: userOrders.map((o) => ({
      ...o,
      items: items.filter((i) => i.orderId === o.id),
    })),
  });
});

// ======================== PRIVATE OWNER ADMIN ROUTES ========================

app.get('/api/admin/overview', requireOwner, async (_req, res) => {
  try {
    const [settings] = await db.select().from(storeSettings).limit(1);
    const allBanners = await db.select().from(banners).orderBy(banners.sortOrder, banners.id);
    const allPromos = await db.select().from(promotions).orderBy(promotions.priority, promotions.id);
    const allProducts = await db.select().from(products).orderBy(desc(products.id));
    const allVariants = await db.select().from(productVariants).orderBy(productVariants.id);
    const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
    const allOrderItems = await db.select().from(orderItems);

    const totalRevenueCents = allOrders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'rejected')
      .reduce((sum, o) => sum + o.totalCents, 0);
    const totalDiscountsAppliedCents = allOrders
      .filter((o) => o.status !== 'cancelled' && o.status !== 'rejected')
      .reduce((sum, o) => sum + o.discountCents, 0);

    const availableProductsCount = allProducts.filter(
      (p) => p.isPublished && allVariants.some((v) => v.productId === p.id && v.isActive && v.stock > 0),
    ).length;

    const outOfStockVariantsCount = allVariants.filter((v) => v.isActive && v.stock <= 0).length;

    const topSelling = [...allProducts]
      .sort((a, b) => b.salesCount - a.salesCount)
      .slice(0, 5)
      .map((p) => ({ id: p.id, name: p.name, category: p.category, salesCount: p.salesCount }));

    res.json({
      kpis: {
        totalRevenueCents,
        totalOrdersCount: allOrders.length,
        availableProductsCount,
        outOfStockVariantsCount,
        totalDiscountsAppliedCents,
        topSelling,
      },
      settings: sanitizeSettings(settings),
      banners: allBanners,
      promotions: allPromos,
      products: allProducts.map((p) => ({
        ...p,
        variants: allVariants.filter((v) => v.productId === p.id),
      })),
      orders: allOrders.map((o) => ({
        ...o,
        items: allOrderItems.filter((i) => i.orderId === o.id),
      })),
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

app.post('/api/admin/products', requireOwner, async (req, res) => {
  try {
    const body = req.body as typeof products.$inferInsert;
    if (!body.name?.trim() || !body.slug?.trim() || !body.category?.trim()) {
      res.status(400).json({ error: 'Name, slug, and category are required' });
      return;
    }
    const [created] = await db
      .insert(products)
      .values({
        slug: body.slug.trim().toLowerCase(),
        name: body.name.trim(),
        category: body.category.trim(),
        subCategory: body.subCategory?.trim() || body.category.trim(),
        brandOrigin: body.brandOrigin?.trim() || 'Apple Original',
        shortDescEs: body.shortDescEs?.trim() || '',
        shortDescEn: body.shortDescEn?.trim() || body.shortDescEs?.trim() || '',
        descriptionEs: body.descriptionEs?.trim() || '',
        descriptionEn: body.descriptionEn?.trim() || body.descriptionEs?.trim() || '',
        featuresEs: Array.isArray(body.featuresEs) ? body.featuresEs : [],
        featuresEn: Array.isArray(body.featuresEn) ? body.featuresEn : [],
        specs: body.specs && typeof body.specs === 'object' ? body.specs : {},
        compatibleSlugs: Array.isArray(body.compatibleSlugs) ? body.compatibleSlugs : [],
        warrantyEs: body.warrantyEs?.trim() || '1 año de garantía limitada',
        warrantyEn: body.warrantyEn?.trim() || '1-year limited warranty',
        imageUrl: body.imageUrl?.trim() || '/src/assets/images/cat_iphone_titanium_1797096905949.jpg',
        galleryUrls: Array.isArray(body.galleryUrls) ? body.galleryUrls : [],
        isFeatured: Boolean(body.isFeatured),
        isNewRelease: Boolean(body.isNewRelease),
        isBestSeller: Boolean(body.isBestSeller),
        isPublished: body.isPublished ?? false,
        priceConfigured: body.priceConfigured ?? false,
      })
      .returning();

    res.status(201).json({ product: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create product';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/admin/products/:id', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Partial<typeof products.$inferInsert>;
    const [updated] = await db
      .update(products)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.subCategory !== undefined ? { subCategory: body.subCategory } : {}),
        ...(body.brandOrigin !== undefined ? { brandOrigin: body.brandOrigin } : {}),
        ...(body.shortDescEs !== undefined ? { shortDescEs: body.shortDescEs } : {}),
        ...(body.shortDescEn !== undefined ? { shortDescEn: body.shortDescEn } : {}),
        ...(body.descriptionEs !== undefined ? { descriptionEs: body.descriptionEs } : {}),
        ...(body.descriptionEn !== undefined ? { descriptionEn: body.descriptionEn } : {}),
        ...(body.featuresEs !== undefined ? { featuresEs: body.featuresEs } : {}),
        ...(body.featuresEn !== undefined ? { featuresEn: body.featuresEn } : {}),
        ...(body.specs !== undefined ? { specs: body.specs } : {}),
        ...(body.warrantyEs !== undefined ? { warrantyEs: body.warrantyEs } : {}),
        ...(body.warrantyEn !== undefined ? { warrantyEn: body.warrantyEn } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
        ...(body.galleryUrls !== undefined ? { galleryUrls: body.galleryUrls } : {}),
        ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
        ...(body.isNewRelease !== undefined ? { isNewRelease: body.isNewRelease } : {}),
        ...(body.isBestSeller !== undefined ? { isBestSeller: body.isBestSeller } : {}),
        ...(body.isPublished !== undefined ? { isPublished: body.isPublished } : {}),
        ...(body.priceConfigured !== undefined ? { priceConfigured: body.priceConfigured } : {}),
      })
      .where(eq(products.id, id))
      .returning();

    res.json({ product: updated });
  } catch (error) {
    console.error('Product update failed:', error);
    res.status(400).json({ error: 'Failed to update product' });
  }
});

app.delete('/api/admin/products/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(products).where(eq(products.id, id));
  res.json({ ok: true });
});

app.post('/api/admin/products/:productId/variants', requireOwner, async (req, res) => {
  try {
    const productId = Number(req.params.productId);
    const body = req.body as typeof productVariants.$inferInsert;
    if (!body.sku?.trim() || !body.colorName?.trim()) {
      res.status(400).json({ error: 'SKU and colorName are required' });
      return;
    }
    const [created] = await db
      .insert(productVariants)
      .values({
        productId,
        sku: body.sku.trim().toUpperCase(),
        colorName: body.colorName.trim(),
        colorHex: body.colorHex?.trim() || '#27272A',
        storage: body.storage?.trim() || null,
        chip: body.chip?.trim() || null,
        ram: body.ram?.trim() || null,
        displaySize: body.displaySize?.trim() || null,
        material: body.material?.trim() || null,
        connectivity: body.connectivity?.trim() || null,
        band: body.band?.trim() || null,
        priceCents: body.priceCents !== undefined && body.priceCents !== null ? Number(body.priceCents) : null,
        discountPercentOverride:
          body.discountPercentOverride !== undefined && body.discountPercentOverride !== null
            ? Number(body.discountPercentOverride)
            : null,
        stock: Number(body.stock ?? 0),
        imageUrl: body.imageUrl?.trim() || null,
        isActive: body.isActive ?? true,
      })
      .returning();

    res.status(201).json({ variant: created });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create variant';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/admin/variants/:id', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Partial<typeof productVariants.$inferInsert>;
    const [updated] = await db
      .update(productVariants)
      .set({
        ...(body.colorName !== undefined ? { colorName: body.colorName } : {}),
        ...(body.colorHex !== undefined ? { colorHex: body.colorHex } : {}),
        ...(body.storage !== undefined ? { storage: body.storage } : {}),
        ...(body.chip !== undefined ? { chip: body.chip } : {}),
        ...(body.ram !== undefined ? { ram: body.ram } : {}),
        ...(body.displaySize !== undefined ? { displaySize: body.displaySize } : {}),
        ...(body.material !== undefined ? { material: body.material } : {}),
        ...(body.connectivity !== undefined ? { connectivity: body.connectivity } : {}),
        ...(body.band !== undefined ? { band: body.band } : {}),
        ...(body.priceCents !== undefined ? { priceCents: body.priceCents } : {}),
        ...(body.discountPercentOverride !== undefined
          ? { discountPercentOverride: body.discountPercentOverride }
          : {}),
        ...(body.stock !== undefined ? { stock: Number(body.stock) } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      })
      .where(eq(productVariants.id, id))
      .returning();

    res.json({ variant: updated });
  } catch (error) {
    console.error('Variant update failed:', error);
    res.status(400).json({ error: 'Failed to update variant' });
  }
});

app.delete('/api/admin/variants/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(productVariants).where(eq(productVariants.id, id));
  res.json({ ok: true });
});

app.post('/api/admin/promotions', requireOwner, async (req, res) => {
  try {
    const body = req.body as typeof promotions.$inferInsert & {
      startsAt?: string | null;
      endsAt?: string | null;
    };
    const [created] = await db
      .insert(promotions)
      .values({
        nameEs: body.nameEs.trim(),
        nameEn: body.nameEn?.trim() || body.nameEs.trim(),
        scope: body.scope,
        targetValue: body.targetValue?.trim() || null,
        promoCode: body.promoCode?.trim().toUpperCase() || null,
        discountType: body.discountType || 'percent',
        discountValue: Number(body.discountValue),
        minOrderCents: Number(body.minOrderCents ?? 0),
        startsAt: body.startsAt ? new Date(body.startsAt) : null,
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
        isActive: body.isActive ?? true,
        priority: Number(body.priority ?? 10),
      })
      .returning();
    res.status(201).json({ promotion: created });
  } catch (error) {
    console.error('Create promotion failed:', error);
    res.status(400).json({ error: 'Failed to create promotion' });
  }
});

app.patch('/api/admin/promotions/:id', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Partial<typeof promotions.$inferInsert> & {
      startsAt?: string | null;
      endsAt?: string | null;
    };
    const [updated] = await db
      .update(promotions)
      .set({
        ...(body.nameEs !== undefined ? { nameEs: body.nameEs } : {}),
        ...(body.nameEn !== undefined ? { nameEn: body.nameEn } : {}),
        ...(body.scope !== undefined ? { scope: body.scope } : {}),
        ...(body.targetValue !== undefined ? { targetValue: body.targetValue } : {}),
        ...(body.promoCode !== undefined
          ? { promoCode: body.promoCode ? body.promoCode.toUpperCase() : null }
          : {}),
        ...(body.discountType !== undefined ? { discountType: body.discountType } : {}),
        ...(body.discountValue !== undefined ? { discountValue: Number(body.discountValue) } : {}),
        ...(body.minOrderCents !== undefined ? { minOrderCents: Number(body.minOrderCents) } : {}),
        ...(body.startsAt !== undefined ? { startsAt: body.startsAt ? new Date(body.startsAt) : null } : {}),
        ...(body.endsAt !== undefined ? { endsAt: body.endsAt ? new Date(body.endsAt) : null } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      })
      .where(eq(promotions.id, id))
      .returning();
    res.json({ promotion: updated });
  } catch (error) {
    console.error('Update promotion failed:', error);
    res.status(400).json({ error: 'Failed to update promotion' });
  }
});

app.delete('/api/admin/promotions/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(promotions).where(eq(promotions.id, id));
  res.json({ ok: true });
});

app.post('/api/admin/banners', requireOwner, async (req, res) => {
  try {
    const body = req.body as typeof banners.$inferInsert;
    const [created] = await db
      .insert(banners)
      .values({
        titleEs: body.titleEs,
        titleEn: body.titleEn || body.titleEs,
        subtitleEs: body.subtitleEs || '',
        subtitleEn: body.subtitleEn || body.subtitleEs || '',
        ctaLabelEs: body.ctaLabelEs || 'Explorar',
        ctaLabelEn: body.ctaLabelEn || 'Explore',
        targetCategory: body.targetCategory || 'all',
        imageUrl: body.imageUrl || null,
        svgMarkup: body.svgMarkup || null,
        placement: body.placement || 'hero',
        isActive: body.isActive ?? true,
        sortOrder: Number(body.sortOrder ?? 1),
      })
      .returning();
    res.status(201).json({ banner: created });
  } catch (error) {
    console.error('Banner create failed:', error);
    res.status(400).json({ error: 'Failed to create banner' });
  }
});

app.patch('/api/admin/banners/:id', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Partial<typeof banners.$inferInsert>;
    const [updated] = await db
      .update(banners)
      .set({
        ...(body.titleEs !== undefined ? { titleEs: body.titleEs } : {}),
        ...(body.titleEn !== undefined ? { titleEn: body.titleEn } : {}),
        ...(body.subtitleEs !== undefined ? { subtitleEs: body.subtitleEs } : {}),
        ...(body.subtitleEn !== undefined ? { subtitleEn: body.subtitleEn } : {}),
        ...(body.ctaLabelEs !== undefined ? { ctaLabelEs: body.ctaLabelEs } : {}),
        ...(body.ctaLabelEn !== undefined ? { ctaLabelEn: body.ctaLabelEn } : {}),
        ...(body.targetCategory !== undefined ? { targetCategory: body.targetCategory } : {}),
        ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
        ...(body.svgMarkup !== undefined ? { svgMarkup: body.svgMarkup } : {}),
        ...(body.placement !== undefined ? { placement: body.placement } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      })
      .where(eq(banners.id, id))
      .returning();
    res.json({ banner: updated });
  } catch (error) {
    console.error('Banner update failed:', error);
    res.status(400).json({ error: 'Failed to update banner' });
  }
});

app.delete('/api/admin/banners/:id', requireOwner, async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(banners).where(eq(banners.id, id));
  res.json({ ok: true });
});

app.patch('/api/admin/orders/:id', requireOwner, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, trackingNumber, paymentStatus, decisionReason } = req.body as {
      status?: string;
      trackingNumber?: string;
      paymentStatus?: string;
      decisionReason?: string;
    };

    const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if ((status === 'confirmed' || status === 'rejected') && !decisionReason?.trim()) {
      res.status(400).json({
        error: 'Debes escribir un motivo para aceptar o rechazar el pedido.',
      });
      return;
    }

    const wasClosed = existing.status === 'rejected' || existing.status === 'cancelled';
    const isNowClosed = status === 'rejected' || status === 'cancelled';

    const updated = await db.transaction(async (tx) => {
      if (!wasClosed && isNowClosed) {
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
        for (const li of items) {
          await tx
            .update(productVariants)
            .set({ stock: sql`${productVariants.stock} + ${li.quantity}` })
            .where(eq(productVariants.id, li.variantId));
          await tx
            .update(products)
            .set({ salesCount: sql`GREATEST(0, ${products.salesCount} - ${li.quantity})` })
            .where(eq(products.id, li.productId));
        }
      }

      const nextPaymentStatus =
        paymentStatus !== undefined
          ? paymentStatus
          : status === 'confirmed'
            ? 'paid_discord'
            : status === 'rejected'
              ? 'rejected'
              : existing.paymentStatus;

      const [row] = await tx
        .update(orders)
        .set({
          ...(status !== undefined ? { status } : {}),
          ...(trackingNumber !== undefined ? { trackingNumber } : {}),
          ...(decisionReason !== undefined ? { decisionReason: decisionReason.trim() } : {}),
          paymentStatus: nextPaymentStatus,
        })
        .where(eq(orders.id, id))
        .returning();

      return row;
    });

    res.json({ order: updated });
  } catch (error) {
    console.error('Order update failed:', error);
    res.status(400).json({ error: 'Failed to update order' });
  }
});

app.patch('/api/admin/settings', requireOwner, async (req, res) => {
  try {
    const [existing] = await db.select().from(storeSettings).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Settings not initialized' });
      return;
    }
    const body = req.body as Partial<typeof storeSettings.$inferInsert>;
    const [updated] = await db
      .update(storeSettings)
      .set({
        ...(body.storeName !== undefined ? { storeName: body.storeName } : {}),
        ...(body.taglineEs !== undefined ? { taglineEs: body.taglineEs } : {}),
        ...(body.taglineEn !== undefined ? { taglineEn: body.taglineEn } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.cityStateZip !== undefined ? { cityStateZip: body.cityStateZip } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.ownerDiscord !== undefined ? { ownerDiscord: body.ownerDiscord } : {}),
        ...(body.currencyRules !== undefined ? { currencyRules: body.currencyRules } : {}),
        ...(body.hoursEs !== undefined ? { hoursEs: body.hoursEs } : {}),
        ...(body.hoursEn !== undefined ? { hoursEn: body.hoursEn } : {}),
        ...(body.floridaTaxRate !== undefined ? { floridaTaxRate: Number(body.floridaTaxRate) } : {}),
        ...(body.standardShippingCents !== undefined
          ? { standardShippingCents: Number(body.standardShippingCents) }
          : {}),
        ...(body.expressShippingCents !== undefined
          ? { expressShippingCents: Number(body.expressShippingCents) }
          : {}),
        ...(body.freeShippingThresholdCents !== undefined
          ? { freeShippingThresholdCents: Number(body.freeShippingThresholdCents) }
          : {}),
        ...(body.independentNoticeEs !== undefined ? { independentNoticeEs: body.independentNoticeEs } : {}),
        ...(body.independentNoticeEn !== undefined ? { independentNoticeEn: body.independentNoticeEn } : {}),
        updatedAt: new Date(),
      })
      .where(eq(storeSettings.id, existing.id))
      .returning();

    res.json({ settings: sanitizeSettings(updated) });
  } catch (error) {
    console.error('Settings update failed:', error);
    res.status(400).json({ error: 'Failed to update store settings' });
  }
});

// ======================== NANO BANANA 3 LAYERED SVG CREATIVE STUDIO ========================

app.post('/api/admin/generate-layered-svg', requireOwner, async (req, res) => {
  try {
    const apiKey = process.env['GEMINI_API_KEY']?.trim();
    if (!apiKey) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured. Configure a paid Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const { prompt, aspectRatio } = req.body as {
      prompt?: string;
      aspectRatio?: '16:9' | '4:3' | '1:1' | '21:9';
    };

    if (!prompt?.trim()) {
      res.status(400).json({ error: 'Prompt is required to generate layered SVG graphics.' });
      return;
    }

    const imageBetaAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        timeout: 300_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const response = await imageBetaAi.models.generateContent({
      model: 'gemini-nano-banana-3',
      contents: {
        parts: [
          {
            text: `Create a clean, luxury minimalist layered vector graphic with well-organized named <g> groups and editable <text> elements for: ${prompt.trim()}`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        imageConfig: {
          task: ImageTask.SVG_LAYERING,
          aspectRatio: aspectRatio || '16:9',
        },
      },
    });

    let svgMarkup: string | null = null;
    let previewDataUrl: string | null = null;

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data) {
        if (part.inlineData.mimeType === 'image/svg+xml') {
          svgMarkup = Buffer.from(part.inlineData.data, 'base64').toString('utf-8');
        } else if (part.inlineData.mimeType?.startsWith('image/')) {
          previewDataUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }
    }

    if (!svgMarkup) {
      res.status(502).json({ error: 'The model did not return an image/svg+xml layered graphic.' });
      return;
    }

    res.json({ svgMarkup, previewDataUrl });
  } catch (error: unknown) {
    console.error('Layered SVG generation error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to generate layered SVG graphic.';
    const statusCode =
      message.includes('403') || message.includes('PERMISSION_DENIED')
        ? 403
        : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : 500;
    res.status(statusCode).json({ error: message });
  }
});

// ======================== API 404 FALLBACK ========================

app.use('/api', (req, res) => {
  res.status(404).json({
    error: `Ruta API no encontrada (${req.method} ${req.originalUrl}).`,
  });
});

// ======================== VITE / STATIC SERVING ========================

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apple - Tampa server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env['VERCEL']) {
  startServer();
}

export default app;
