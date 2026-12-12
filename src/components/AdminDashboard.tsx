import { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Lock,
  MessageSquare,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import type {
  Banner,
  Lang,
  OrderRecord,
  Product,
  Promotion,
  StoreSettings,
} from '../types/store';
import { CATEGORY_LABELS, formatUSD } from '../lib/i18n';
import { apiUrl, ownerFetch, parseJsonSafe } from '../lib/api';
import { LayeredSvgStudio } from './LayeredSvgStudio';

interface AdminDashboardProps {
  lang: Lang;
  ownerToken: string | null;
  ownerCodeConfigured: boolean;
  ownerCodeEnvManaged: boolean;
  onOwnerAuthenticated: (token: string) => void;
  onOwnerLock: () => void;
  onRefreshStorefront: () => void;
}

interface AdminOverviewData {
  kpis: {
    totalRevenueCents: number;
    totalOrdersCount: number;
    availableProductsCount: number;
    outOfStockVariantsCount: number;
    totalDiscountsAppliedCents: number;
    topSelling: Array<{ id: number; name: string; category: string; salesCount: number }>;
  };
  settings: StoreSettings;
  banners: Banner[];
  promotions: Promotion[];
  products: Product[];
  orders: OrderRecord[];
}

export function AdminDashboard({
  lang,
  ownerToken,
  ownerCodeConfigured,
  ownerCodeEnvManaged,
  onOwnerAuthenticated,
  onOwnerLock,
  onRefreshStorefront,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<'kpis' | 'products' | 'promotions' | 'orders' | 'banners' | 'settings'>('kpis');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Owner Access Code Login / First-Run Setup state
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [confirmCodeInput, setConfirmCodeInput] = useState('');
  const [showAccessCode, setShowAccessCode] = useState(false);
  const [submittingCode, setSubmittingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [needsSetupFallback, setNeedsSetupFallback] = useState(false);

  // Change Owner Code form state (inside Settings)
  const [currentCodeInput, setCurrentCodeInput] = useState('');
  const [newCodeInput, setNewCodeInput] = useState('');
  const [changingCode, setChangingCode] = useState(false);
  const [changeCodeMsg, setChangeCodeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create Product Form
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newCategory, setNewCategory] = useState('iphone');
  const [newSubCategory, setNewSubCategory] = useState('iPhone 16 Series');
  const [newOrigin, setNewOrigin] = useState('Apple Original');
  const [newShortDesc, setNewShortDesc] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('/src/assets/images/cat_iphone_titanium_1797096905949.jpg');
  const [newPriceConfigured, setNewPriceConfigured] = useState(false);
  const [newPublished, setNewPublished] = useState(false);

  // Add Variant Form
  const [variantProductId, setVariantProductId] = useState<number | null>(null);
  const [varSku, setVarSku] = useState('');
  const [varColor, setVarColor] = useState('Titanio Natural');
  const [varHex, setVarHex] = useState('#8E8A82');
  const [varStorage, setVarStorage] = useState('256GB');
  const [varChip, setVarChip] = useState('');
  const [varRam, setVarRam] = useState('');
  const [varPriceUsd, setVarPriceUsd] = useState('');
  const [varStock, setVarStock] = useState('10');

  // Create Promotion Form
  const [promoNameEs, setPromoNameEs] = useState('');
  const [promoScope, setPromoScope] = useState<Promotion['scope']>('category');
  const [promoTarget, setPromoTarget] = useState('iphone');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoDiscountType, setPromoDiscountType] = useState<'percent' | 'fixed_cents'>('percent');
  const [promoValue, setPromoValue] = useState('15');
  const [promoStartsAt, setPromoStartsAt] = useState('');
  const [promoEndsAt, setPromoEndsAt] = useState('');

  // Store Settings Form
  const [settingsForm, setSettingsForm] = useState<Partial<StoreSettings>>({});
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Order review drafts, errors & filter
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, string>>({});
  const [orderActionErrors, setOrderActionErrors] = useState<Record<number, string>>({});
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'confirmed' | 'rejected'>('all');

  // Product list search, filter & inline edit
  const [productQuery, setProductQuery] = useState('');
  const [productCatFilter, setProductCatFilter] = useState('all');
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdDescEs, setEditProdDescEs] = useState('');
  const [editProdImageUrl, setEditProdImageUrl] = useState('');
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<number | null>(null);

  // New Banner form
  const [newBannerTitleEs, setNewBannerTitleEs] = useState('');
  const [newBannerSubtitleEs, setNewBannerSubtitleEs] = useState('');
  const [newBannerImageUrl, setNewBannerImageUrl] = useState('/src/assets/images/hero_apple_tampa_showcase_1797096905335.jpg');
  const [newBannerPlacement, setNewBannerPlacement] = useState<'hero' | 'promo_strip'>('promo_strip');

  const notifyAction = (type: 'ok' | 'err', text: string) => {
    setActionNotice({ type, text });
    if (type === 'ok') {
      setTimeout(() => setActionNotice((cur) => (cur?.text === text ? null : cur)), 2800);
    }
  };

  const callOwnerApi = async (input: string, init: RequestInit = {}): Promise<Response> => {
    if (!ownerToken) {
      throw new Error('Missing owner session');
    }
    const res = await ownerFetch(input, ownerToken, init);
    if (res.status === 401) {
      onOwnerLock();
      setCodeError(
        lang === 'es'
          ? 'Tu sesión expiró. Ingresa nuevamente el código de propietario.'
          : 'Your session expired. Enter your owner access code again.',
      );
    }
    return res;
  };

  const loadOverview = async () => {
    if (!ownerToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callOwnerApi('/api/admin/overview');
      const json = await parseJsonSafe<AdminOverviewData>(res);
      if (!res.ok) throw new Error(json.error || 'Failed to load admin overview');
      setData(json as AdminOverviewData);
      if (json.settings) setSettingsForm(json.settings);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ownerToken) {
      loadOverview();
    } else {
      setData(null);
    }
  }, [ownerToken]);

  const isSetupMode = !ownerCodeConfigured || needsSetupFallback;

  const handleSetupOwnerCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    const trimmed = accessCodeInput.trim();
    if (trimmed.length < 4) {
      setCodeError(
        lang === 'es'
          ? 'El código debe tener al menos 4 caracteres.'
          : 'Access code must be at least 4 characters.',
      );
      return;
    }
    if (trimmed !== confirmCodeInput.trim()) {
      setCodeError(
        lang === 'es' ? 'Los códigos no coinciden.' : 'Access codes do not match.',
      );
      return;
    }

    setSubmittingCode(true);
    try {
      const res = await fetch(apiUrl('/api/owner/setup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode: trimmed }),
      });
      const json = await parseJsonSafe<{ token?: string; error?: string }>(res);
      if (!res.ok || !json.token) {
        setCodeError(json.error || 'No se pudo guardar el código de propietario.');
        return;
      }
      setAccessCodeInput('');
      setConfirmCodeInput('');
      setNeedsSetupFallback(false);
      onOwnerAuthenticated(json.token);
      onRefreshStorefront();
    } catch {
      setCodeError(
        lang === 'es'
          ? 'Error de conexión al configurar el código.'
          : 'Network error while setting up access code.',
      );
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleUnlockOwnerPanel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    const trimmed = accessCodeInput.trim();
    if (!trimmed) {
      setCodeError(lang === 'es' ? 'Ingresa tu código de propietario.' : 'Enter your owner access code.');
      return;
    }

    setSubmittingCode(true);
    try {
      const res = await fetch(apiUrl('/api/owner/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode: trimmed }),
      });
      const json = await parseJsonSafe<{ token?: string; needsSetup?: boolean; error?: string }>(res);
      if (!res.ok || !json.token) {
        if (json.needsSetup) {
          setNeedsSetupFallback(true);
        }
        setCodeError(json.error || 'Código incorrecto.');
        return;
      }
      setAccessCodeInput('');
      onOwnerAuthenticated(json.token);
    } catch {
      setCodeError(
        lang === 'es'
          ? 'No se pudo conectar con el servidor para verificar el código.'
          : 'Could not reach server to verify access code.',
      );
    } finally {
      setSubmittingCode(false);
    }
  };

  if (!ownerToken) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="liquid-glass rounded-3xl p-8 sm:p-10 space-y-6">
          <div className="text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
              {isSetupMode
                ? lang === 'es'
                  ? 'Crear Código de Propietario'
                  : 'Create Owner Access Code'
                : lang === 'es'
                  ? 'Panel Jefe · Código de Acceso'
                  : 'Owner Console · Access Code'}
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {isSetupMode
                ? lang === 'es'
                  ? 'Configura tu clave secreta única para administrar productos, precios, pedidos de Discord y banners desde cualquier dominio o celular.'
                  : 'Set your private owner code to manage products, prices, Discord orders, and banners from any domain or mobile browser.'
                : lang === 'es'
                  ? 'Ingresa tu código de propietario para ver compras, aprobar pedidos de Discord, editar precios y administrar la tienda.'
                  : 'Enter your owner access code to review Discord orders, edit prices, and manage the store.'}
            </p>
          </div>

          {codeError && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
              {codeError}
            </div>
          )}

          {isSetupMode ? (
            <form onSubmit={handleSetupOwnerCode} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300">
                  {lang === 'es' ? 'Nuevo código de propietario (mín. 4 caracteres)' : 'New owner code (min. 4 chars)'}
                </label>
                <div className="relative">
                  <input
                    type={showAccessCode ? 'text' : 'password'}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={accessCodeInput}
                    onChange={(e) => setAccessCodeInput(e.target.value)}
                    placeholder={lang === 'es' ? 'Ej. Tampa2026!' : 'e.g. Tampa2026!'}
                    className="w-full pl-4 pr-11 py-3 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAccessCode((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    {showAccessCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300">
                  {lang === 'es' ? 'Confirmar código' : 'Confirm access code'}
                </label>
                <input
                  type={showAccessCode ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={confirmCodeInput}
                  onChange={(e) => setConfirmCodeInput(e.target.value)}
                  placeholder={lang === 'es' ? 'Repite tu código secreto' : 'Repeat your secret code'}
                  className="w-full px-4 py-3 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              </div>

              <button
                type="submit"
                disabled={submittingCode}
                className="w-full liquid-pill-btn inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submittingCode
                    ? '...'
                    : lang === 'es'
                      ? 'Guardar Código y Entrar'
                      : 'Save Code & Enter'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlockOwnerPanel} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="block font-semibold text-zinc-700 dark:text-zinc-300">
                  {lang === 'es' ? 'Código de Propietario' : 'Owner Access Code'}
                </label>
                <div className="relative">
                  <input
                    type={showAccessCode ? 'text' : 'password'}
                    required
                    autoFocus
                    autoComplete="current-password"
                    value={accessCodeInput}
                    onChange={(e) => setAccessCodeInput(e.target.value)}
                    placeholder={lang === 'es' ? 'Ingresa tu código secreto...' : 'Enter your secret code...'}
                    className="w-full pl-4 pr-11 py-3 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAccessCode((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    {showAccessCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingCode}
                className="w-full liquid-pill-btn inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Unlock className="w-4 h-4" />
                <span>
                  {submittingCode
                    ? lang === 'es'
                      ? 'Verificando...'
                      : 'Verifying...'
                    : lang === 'es'
                      ? 'Desbloquear Panel Jefe'
                      : 'Unlock Owner Console'}
                </span>
              </button>

              <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
                {lang === 'es'
                  ? 'Funciona en cualquier dominio o dispositivo móvil sin iniciar sesión con Google.'
                  : 'Works on any domain or mobile browser without Google sign-in.'}
              </p>
            </form>
          )}
        </div>
      </div>
    );
  }

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await callOwnerApi('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          slug: newSlug || newName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          category: newCategory,
          subCategory: newSubCategory,
          brandOrigin: newOrigin,
          shortDescEs: newShortDesc,
          shortDescEn: newShortDesc,
          descriptionEs: newShortDesc,
          descriptionEn: newShortDesc,
          imageUrl: newImageUrl,
          priceConfigured: newPriceConfigured,
          isPublished: newPublished,
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        notifyAction('err', json.error || 'No se pudo crear el producto.');
        return;
      }
      setNewName('');
      setNewSlug('');
      setNewShortDesc('');
      notifyAction('ok', lang === 'es' ? 'Producto creado.' : 'Product created.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al crear el producto.');
    }
  };

  const handleToggleProductField = async (
    product: Product,
    field: 'isPublished' | 'priceConfigured' | 'isFeatured' | 'isNewRelease' | 'isBestSeller',
  ) => {
    try {
      const res = await callOwnerApi(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !product[field] }),
      });
      if (!res.ok) {
        const json = await parseJsonSafe<{ error?: string }>(res);
        notifyAction('err', json.error || 'No se pudo actualizar el producto.');
        return;
      }
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al actualizar el producto.');
    }
  };

  const handleSaveProductEdit = async (productId: number) => {
    try {
      const res = await callOwnerApi(`/api/admin/products/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editProdName.trim(),
          shortDescEs: editProdDescEs.trim(),
          imageUrl: editProdImageUrl.trim(),
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        notifyAction('err', json.error || 'No se pudo guardar el producto.');
        return;
      }
      setEditingProductId(null);
      notifyAction('ok', lang === 'es' ? 'Producto actualizado.' : 'Product updated.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al guardar el producto.');
    }
  };

  const handleDeleteProduct = async (id: number) => {
    try {
      const res = await callOwnerApi(`/api/admin/products/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        notifyAction('err', 'No se pudo eliminar el producto.');
        return;
      }
      setConfirmDeleteProdId(null);
      notifyAction('ok', lang === 'es' ? 'Producto eliminado.' : 'Product deleted.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al eliminar el producto.');
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantProductId) return;
    const priceCents = varPriceUsd.trim() ? Math.round(Number(varPriceUsd) * 100) : null;
    if (priceCents !== null && (!Number.isFinite(priceCents) || priceCents < 0)) {
      notifyAction('err', 'Precio inválido.');
      return;
    }
    try {
      const res = await callOwnerApi(`/api/admin/products/${variantProductId}/variants`, {
        method: 'POST',
        body: JSON.stringify({
          sku: varSku,
          colorName: varColor,
          colorHex: varHex,
          storage: varStorage || null,
          chip: varChip || null,
          ram: varRam || null,
          priceCents,
          stock: Number(varStock || 0),
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        notifyAction('err', json.error || 'No se pudo agregar la variante (revisa el SKU).');
        return;
      }
      setVarSku('');
      setVarPriceUsd('');
      notifyAction('ok', lang === 'es' ? 'Variante agregada.' : 'Variant added.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al agregar variante.');
    }
  };

  const handleUpdateVariantInline = async (
    variantId: number,
    patch: { priceCents?: number | null; stock?: number; discountPercentOverride?: number | null },
  ) => {
    try {
      const res = await callOwnerApi(`/api/admin/variants/${variantId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        notifyAction('err', 'No se pudo actualizar la variante.');
        return;
      }
      notifyAction('ok', lang === 'es' ? 'Variante actualizada.' : 'Variant saved.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al actualizar variante.');
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await callOwnerApi('/api/admin/promotions', {
        method: 'POST',
        body: JSON.stringify({
          nameEs: promoNameEs,
          nameEn: promoNameEs,
          scope: promoScope,
          targetValue: promoScope === 'coupon' || promoScope === 'global' ? null : promoTarget,
          promoCode: promoScope === 'coupon' ? promoCodeInput : null,
          discountType: promoDiscountType,
          discountValue: Number(promoValue),
          startsAt: promoStartsAt || null,
          endsAt: promoEndsAt || null,
          isActive: true,
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        notifyAction('err', json.error || 'No se pudo guardar la promoción.');
        return;
      }
      setPromoNameEs('');
      setPromoCodeInput('');
      notifyAction('ok', lang === 'es' ? 'Promoción creada.' : 'Promotion saved.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al crear promoción.');
    }
  };

  const handleTogglePromo = async (promo: Promotion) => {
    try {
      const res = await callOwnerApi(`/api/admin/promotions/${promo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !promo.isActive }),
      });
      if (!res.ok) {
        notifyAction('err', 'No se pudo cambiar el estado de la promoción.');
        return;
      }
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red.');
    }
  };

  const handleUpdatePromoDiscount = async (promo: Promotion, newValue: number) => {
    if (!Number.isFinite(newValue) || newValue === promo.discountValue) return;
    try {
      const res = await callOwnerApi(`/api/admin/promotions/${promo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ discountValue: newValue }),
      });
      if (!res.ok) {
        notifyAction('err', 'No se pudo actualizar el descuento.');
        return;
      }
      notifyAction('ok', lang === 'es' ? 'Descuento actualizado.' : 'Discount updated.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red.');
    }
  };

  const handleDeletePromo = async (id: number) => {
    try {
      const res = await callOwnerApi(`/api/admin/promotions/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        notifyAction('err', 'No se pudo eliminar la promoción.');
        return;
      }
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red.');
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: number,
    status: string,
    trackingNumber?: string,
    decisionReason?: string,
  ) => {
    setOrderActionErrors((prev) => {
      const next = { ...prev };
      delete next[orderId];
      return next;
    });

    if ((status === 'confirmed' || status === 'rejected') && !decisionReason?.trim()) {
      setOrderActionErrors((prev) => ({
        ...prev,
        [orderId]:
          lang === 'es'
            ? 'Debes escribir un motivo obligatorio para aceptar o rechazar el pedido.'
            : 'You must enter a mandatory reason to accept or reject this order.',
      }));
      return;
    }

    try {
      const res = await callOwnerApi(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          trackingNumber,
          ...(decisionReason !== undefined ? { decisionReason: decisionReason.trim() } : {}),
        }),
      });
      const json = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setOrderActionErrors((prev) => ({
          ...prev,
          [orderId]: json.error || 'Error updating order',
        }));
        return;
      }
      notifyAction('ok', lang === 'es' ? 'Pedido actualizado.' : 'Order updated.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      setOrderActionErrors((prev) => ({
        ...prev,
        [orderId]: 'Error de red al actualizar el pedido.',
      }));
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await callOwnerApi('/api/admin/banners', {
        method: 'POST',
        body: JSON.stringify({
          titleEs: newBannerTitleEs,
          titleEn: newBannerTitleEs,
          subtitleEs: newBannerSubtitleEs,
          subtitleEn: newBannerSubtitleEs,
          imageUrl: newBannerPlacement === 'hero' ? newBannerImageUrl : null,
          placement: newBannerPlacement,
          isActive: true,
        }),
      });
      if (!res.ok) {
        notifyAction('err', 'No se pudo crear el banner.');
        return;
      }
      setNewBannerTitleEs('');
      setNewBannerSubtitleEs('');
      notifyAction('ok', lang === 'es' ? 'Banner creado.' : 'Banner created.');
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al crear banner.');
    }
  };

  const handleApplySvgToHero = async (svgMarkup: string) => {
    const hero = data?.banners.find((b) => b.placement === 'hero');
    const res = hero
      ? await callOwnerApi(`/api/admin/banners/${hero.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ svgMarkup }),
        })
      : await callOwnerApi('/api/admin/banners', {
          method: 'POST',
          body: JSON.stringify({
            titleEs: 'Apple - Tampa',
            titleEn: 'Apple - Tampa',
            subtitleEs: 'Boutique independiente en Tampa',
            subtitleEn: 'Independent Boutique in Tampa',
            ctaLabelEs: 'Explorar',
            ctaLabelEn: 'Explore',
            placement: 'hero',
            svgMarkup,
            isActive: true,
          }),
        });
    if (!res.ok) {
      notifyAction('err', 'No se pudo publicar el SVG en el banner.');
      return;
    }
    notifyAction('ok', lang === 'es' ? 'Banner Hero actualizado.' : 'Hero banner updated.');
    await loadOverview();
    onRefreshStorefront();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSaved(false);
    try {
      const res = await callOwnerApi('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settingsForm),
      });
      if (!res.ok) {
        notifyAction('err', 'No se pudo guardar la configuración.');
        return;
      }
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
      await loadOverview();
      onRefreshStorefront();
    } catch {
      notifyAction('err', 'Error de red al guardar la configuración.');
    }
  };

  const handleChangeOwnerCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangeCodeMsg(null);
    if (newCodeInput.trim().length < 4) {
      setChangeCodeMsg({
        type: 'err',
        text: lang === 'es' ? 'El nuevo código debe tener al menos 4 caracteres.' : 'New code must be at least 4 characters.',
      });
      return;
    }
    setChangingCode(true);
    try {
      const res = await callOwnerApi('/api/owner/change-code', {
        method: 'POST',
        body: JSON.stringify({
          currentCode: currentCodeInput.trim(),
          newCode: newCodeInput.trim(),
        }),
      });
      const json = await parseJsonSafe<{ token?: string; error?: string }>(res);
      if (!res.ok) {
        setChangeCodeMsg({ type: 'err', text: json.error || 'No se pudo cambiar el código.' });
        return;
      }
      if (json.token) onOwnerAuthenticated(json.token);
      setCurrentCodeInput('');
      setNewCodeInput('');
      setChangeCodeMsg({
        type: 'ok',
        text: lang === 'es' ? 'Código de propietario actualizado.' : 'Owner access code updated.',
      });
    } catch {
      setChangeCodeMsg({ type: 'err', text: 'Error de red al cambiar el código.' });
    } finally {
      setChangingCode(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
            {lang === 'es' ? 'Sesión protegida por Código de Propietario' : 'Protected by Owner Access Code'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white">
            {lang === 'es' ? 'Panel Administrativo Apple - Tampa' : 'Apple - Tampa Admin Console'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOwnerLock}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl liquid-glass-subtle text-xs font-semibold text-zinc-700 dark:text-zinc-200 self-start sm:self-auto cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{lang === 'es' ? 'Bloquear Panel' : 'Lock Console'}</span>
        </button>
      </div>

      {/* Admin Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['kpis', lang === 'es' ? 'Dashboard' : 'Dashboard', BarChart3],
            ['products', lang === 'es' ? 'Productos e Inventario' : 'Products & Inventory', Package],
            ['promotions', lang === 'es' ? 'Promociones y Cupones' : 'Promotions & Coupons', Tag],
            [
              'orders',
              lang === 'es'
                ? `Pedidos (${data?.orders.filter((o) => o.status === 'pending').length ?? 0} pend.)`
                : `Orders (${data?.orders.filter((o) => o.status === 'pending').length ?? 0} pend.)`,
              Package,
            ],
            ['banners', lang === 'es' ? 'Banners y Estudio SVG' : 'Banners & SVG Studio', ImageIcon],
            ['settings', lang === 'es' ? 'Configuración Tienda' : 'Store Settings', Settings],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === key
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                : 'liquid-glass-subtle text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {actionNotice && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-medium border ${
            actionNotice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
          }`}
        >
          {actionNotice.text}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="liquid-glass rounded-2xl p-10 text-center text-sm text-zinc-500">Loading...</div>
      )}

      {/* TAB 1: KPIs */}
      {data && tab === 'kpis' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="liquid-glass rounded-2xl p-5">
              <p className="text-xs text-zinc-500">{lang === 'es' ? 'Ingresos Totales' : 'Total Revenue'}</p>
              <p className="font-mono-tabular text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                {formatUSD(data.kpis.totalRevenueCents)}
              </p>
            </div>
            <div className="liquid-glass rounded-2xl p-5">
              <p className="text-xs text-zinc-500">{lang === 'es' ? 'Pedidos Realizados' : 'Total Orders'}</p>
              <p className="font-mono-tabular text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                {data.kpis.totalOrdersCount}
              </p>
            </div>
            <div className="liquid-glass rounded-2xl p-5">
              <p className="text-xs text-zinc-500">{lang === 'es' ? 'Productos Disponibles' : 'Available Products'}</p>
              <p className="font-mono-tabular text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {data.kpis.availableProductsCount}
              </p>
            </div>
            <div className="liquid-glass rounded-2xl p-5">
              <p className="text-xs text-zinc-500">{lang === 'es' ? 'Variantes Agotadas' : 'Out of Stock Variants'}</p>
              <p className="font-mono-tabular text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">
                {data.kpis.outOfStockVariantsCount}
              </p>
            </div>
            <div className="liquid-glass rounded-2xl p-5">
              <p className="text-xs text-zinc-500">{lang === 'es' ? 'Descuentos Aplicados' : 'Discounts Applied'}</p>
              <p className="font-mono-tabular text-2xl font-bold text-sky-700 dark:text-sky-400 mt-1">
                {formatUSD(data.kpis.totalDiscountsAppliedCents)}
              </p>
            </div>
          </div>

          <div className="liquid-glass rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? 'Productos Más Vendidos' : 'Top Selling Products'}
            </h2>
            <div className="divide-y divide-black/5 dark:divide-white/10 text-sm">
              {data.kpis.topSelling.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-zinc-950 dark:text-white">{item.name}</p>
                    <p className="text-xs text-zinc-500">{item.category}</p>
                  </div>
                  <span className="font-mono-tabular font-semibold text-zinc-950 dark:text-white">
                    {item.salesCount} {lang === 'es' ? 'unidades' : 'units'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS & VARIANTS */}
      {data && tab === 'products' && (
        <div className="space-y-8">
          <form onSubmit={handleCreateProduct} className="liquid-glass rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? 'Crear Nuevo Producto' : 'Create New Product'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={lang === 'es' ? 'Nombre comercial' : 'Product name'}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="slug-url (opcional)"
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                {Object.entries(CATEGORY_LABELS)
                  .filter(([k]) => k !== 'all')
                  .map(([k, labels]) => (
                    <option key={k} value={k} className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                      {labels[lang]}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                value={newSubCategory}
                onChange={(e) => setNewSubCategory(e.target.value)}
                placeholder="Subcategoría (ej. Audífonos, MacBook Pro)"
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <select
                value={newOrigin}
                onChange={(e) => setNewOrigin(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                <option value="Apple Original" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Apple Original</option>
                <option value="Compatible Certificado" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Compatible Certificado</option>
              </select>
              <input
                type="text"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                placeholder="URL de imagen"
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                required
                value={newShortDesc}
                onChange={(e) => setNewShortDesc(e.target.value)}
                placeholder={lang === 'es' ? 'Descripción corta verificada' : 'Verified short description'}
                className="sm:col-span-3 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-700 dark:text-zinc-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newPriceConfigured}
                  onChange={(e) => setNewPriceConfigured(e.target.checked)}
                />
                <span>{lang === 'es' ? 'Precios configurados y listos para publicar' : 'Prices configured'}</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newPublished}
                  onChange={(e) => setNewPublished(e.target.checked)}
                />
                <span>{lang === 'es' ? 'Publicar inmediatamente en tienda' : 'Publish immediately'}</span>
              </label>
              <button
                type="submit"
                className="ml-auto px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'es' ? 'Crear Producto' : 'Create Product'}</span>
              </button>
            </div>
          </form>

          {/* Filter Bar for Owner Product Catalog */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between text-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder={lang === 'es' ? 'Buscar producto por nombre, SKU o categoría...' : 'Search product by name, SKU, or category...'}
                className="w-full pl-9 pr-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={productCatFilter}
                onChange={(e) => setProductCatFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, labels]) => (
                  <option key={k} value={k} className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                    {labels[lang]}
                  </option>
                ))}
              </select>
              <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                {
                  data.products.filter((p) => {
                    if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
                    const q = productQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      p.name.toLowerCase().includes(q) ||
                      p.slug.toLowerCase().includes(q) ||
                      p.variants.some((v) => v.sku.toLowerCase().includes(q))
                    );
                  }).length
                }{' '}
                {lang === 'es' ? 'productos' : 'products'}
              </span>
            </div>
          </div>

          {/* Product List + Inline Variant Controls */}
          <div className="space-y-4">
            {data.products
              .filter((p) => {
                if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
                const q = productQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  p.name.toLowerCase().includes(q) ||
                  p.slug.toLowerCase().includes(q) ||
                  p.variants.some((v) => v.sku.toLowerCase().includes(q))
                );
              })
              .map((p) => (
              <div key={p.id} className="liquid-glass rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-base text-zinc-950 dark:text-white">
                      {p.name}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      {p.category} · {p.subCategory} · {p.brandOrigin} · slug: {p.slug}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleToggleProductField(p, 'isPublished')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        p.isPublished
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {p.isPublished ? (lang === 'es' ? 'Publicado' : 'Published') : (lang === 'es' ? 'Oculto' : 'Draft')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleProductField(p, 'priceConfigured')}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        p.priceConfigured
                          ? 'bg-sky-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {p.priceConfigured
                        ? lang === 'es'
                          ? 'Precio Visible'
                          : 'Price Live'
                        : lang === 'es'
                          ? 'Precio Pendiente'
                          : 'Price Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleProductField(p, 'isFeatured')}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        p.isFeatured
                          ? 'bg-indigo-600 text-white'
                          : 'liquid-glass-subtle text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {lang === 'es' ? 'Destacado' : 'Featured'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingProductId === p.id) {
                          setEditingProductId(null);
                        } else {
                          setEditingProductId(p.id);
                          setEditProdName(p.name);
                          setEditProdDescEs(p.shortDescEs);
                          setEditProdImageUrl(p.imageUrl);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg liquid-glass-subtle font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{lang === 'es' ? 'Editar' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariantProductId(variantProductId === p.id ? null : p.id)}
                      className="px-3 py-1.5 rounded-lg liquid-glass-subtle font-semibold cursor-pointer"
                    >
                      + Variante
                    </button>
                    {confirmDeleteProdId === p.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                        >
                          {lang === 'es' ? 'Confirmar' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProdId(null)}
                          className="px-2 py-1.5 rounded-lg liquid-glass-subtle font-semibold cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProdId(p.id)}
                        className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {editingProductId === p.id && (
                  <div className="p-4 rounded-xl liquid-glass-subtle grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <input
                      type="text"
                      value={editProdName}
                      onChange={(e) => setEditProdName(e.target.value)}
                      placeholder={lang === 'es' ? 'Nombre del producto' : 'Product name'}
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white"
                    />
                    <input
                      type="text"
                      value={editProdImageUrl}
                      onChange={(e) => setEditProdImageUrl(e.target.value)}
                      placeholder="URL de imagen"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white"
                    />
                    <input
                      type="text"
                      value={editProdDescEs}
                      onChange={(e) => setEditProdDescEs(e.target.value)}
                      placeholder={lang === 'es' ? 'Descripción corta' : 'Short description'}
                      className="sm:col-span-2 px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white"
                    />
                    <div className="sm:col-span-2 flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingProductId(null)}
                        className="px-3 py-1.5 rounded-lg liquid-glass-subtle font-semibold cursor-pointer"
                      >
                        {lang === 'es' ? 'Cancelar' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveProductEdit(p.id)}
                        className="px-4 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold cursor-pointer"
                      >
                        {lang === 'es' ? 'Guardar cambios' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                )}

                {variantProductId === p.id && (
                  <form
                    onSubmit={handleAddVariant}
                    className="p-4 rounded-xl liquid-glass-subtle grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-zinc-950 dark:text-white"
                  >
                    <input
                      type="text"
                      required
                      value={varSku}
                      onChange={(e) => setVarSku(e.target.value)}
                      placeholder="SKU (ej. IP16-256)"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="text"
                      required
                      value={varColor}
                      onChange={(e) => setVarColor(e.target.value)}
                      placeholder="Color"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="color"
                      value={varHex}
                      onChange={(e) => setVarHex(e.target.value)}
                      className="h-9 w-full rounded-lg cursor-pointer"
                    />
                    <input
                      type="text"
                      value={varStorage}
                      onChange={(e) => setVarStorage(e.target.value)}
                      placeholder="Almacenamiento"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="text"
                      value={varChip}
                      onChange={(e) => setVarChip(e.target.value)}
                      placeholder="Chip (opcional)"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="text"
                      value={varRam}
                      onChange={(e) => setVarRam(e.target.value)}
                      placeholder="RAM (opcional)"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={varPriceUsd}
                      onChange={(e) => setVarPriceUsd(e.target.value)}
                      placeholder="Precio USD (ej. 999)"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <input
                      type="number"
                      value={varStock}
                      onChange={(e) => setVarStock(e.target.value)}
                      placeholder="Stock"
                      className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                    />
                    <button
                      type="submit"
                      className="col-span-2 sm:col-span-4 py-2 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold cursor-pointer"
                    >
                      {lang === 'es' ? 'Guardar Variante' : 'Save Variant'}
                    </button>
                  </form>
                )}

                {/* Variants Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left text-zinc-800 dark:text-zinc-200">
                    <thead className="text-zinc-500 dark:text-zinc-400 border-b border-black/5 dark:border-white/10">
                      <tr>
                        <th className="py-2 pr-3">SKU</th>
                        <th className="py-2 pr-3">{lang === 'es' ? 'Configuración' : 'Config'}</th>
                        <th className="py-2 pr-3">{lang === 'es' ? 'Precio USD' : 'Price USD'}</th>
                        <th className="py-2 pr-3">{lang === 'es' ? 'Dto. Variante %' : 'Var Disc %'}</th>
                        <th className="py-2 pr-3">Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/5 dark:divide-white/10">
                      {p.variants.map((v) => (
                        <tr key={v.id}>
                          <td className="py-2 pr-3 font-mono-tabular">{v.sku}</td>
                          <td className="py-2 pr-3">
                            {[v.colorName, v.storage, v.chip, v.ram, v.displaySize, v.connectivity]
                              .filter(Boolean)
                              .join(' · ')}
                          </td>
                          <td className="py-2 pr-3">
                            <input
                              type="number"
                              step="1"
                              defaultValue={v.priceCents !== null ? Math.round(v.priceCents / 100) : ''}
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                const nextCents = val === '' ? null : Math.round(Number(val) * 100);
                                if (nextCents !== null && !Number.isFinite(nextCents)) return;
                                if (nextCents === v.priceCents) return;
                                handleUpdateVariantInline(v.id, { priceCents: nextCents });
                              }}
                              className="w-24 px-2 py-1 rounded bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white font-mono-tabular"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <input
                              type="number"
                              min={0}
                              max={90}
                              defaultValue={v.discountPercentOverride ?? ''}
                              placeholder="-"
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                const nextDisc = val === '' ? null : Number(val);
                                if (nextDisc !== null && !Number.isFinite(nextDisc)) return;
                                if (nextDisc === v.discountPercentOverride) return;
                                handleUpdateVariantInline(v.id, { discountPercentOverride: nextDisc });
                              }}
                              className="w-16 px-2 py-1 rounded bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white font-mono-tabular"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <input
                              type="number"
                              min={0}
                              defaultValue={v.stock}
                              onBlur={(e) => {
                                const nextStock = Number(e.target.value);
                                if (!Number.isFinite(nextStock) || nextStock === v.stock) return;
                                handleUpdateVariantInline(v.id, { stock: Math.max(0, nextStock) });
                              }}
                              className="w-16 px-2 py-1 rounded bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white font-mono-tabular"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: PROMOTIONS */}
      {data && tab === 'promotions' && (
        <div className="space-y-6">
          <form onSubmit={handleCreatePromo} className="liquid-glass rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? 'Crear Promoción o Cupón' : 'Create Promotion or Coupon'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="text"
                required
                value={promoNameEs}
                onChange={(e) => setPromoNameEs(e.target.value)}
                placeholder={lang === 'es' ? 'Nombre de la promoción' : 'Promotion name'}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <select
                value={promoScope}
                onChange={(e) => setPromoScope(e.target.value as Promotion['scope'])}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                <option value="category" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Por Categoría (iphone, mac, ipad, watch, airpods, vision)</option>
                <option value="sub_category" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Por Subcategoría (ej. Audífonos)</option>
                <option value="product" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Por Slug de Producto (ej. apple-vision-pro)</option>
                <option value="variant" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Por SKU de Variante</option>
                <option value="coupon" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Código Promocional (Cupón)</option>
                <option value="global" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Global (Toda la tienda)</option>
              </select>
              {promoScope === 'coupon' ? (
                <input
                  type="text"
                  required
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  placeholder="Código (ej. TAMPA15)"
                  className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              ) : promoScope !== 'global' ? (
                <input
                  type="text"
                  required
                  value={promoTarget}
                  onChange={(e) => setPromoTarget(e.target.value)}
                  placeholder="Objetivo (ej. iphone, Audífonos, slug, SKU)"
                  className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              ) : (
                <div />
              )}
              <select
                value={promoDiscountType}
                onChange={(e) => setPromoDiscountType(e.target.value as 'percent' | 'fixed_cents')}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                <option value="percent" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Porcentaje (%)</option>
                <option value="fixed_cents" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">Monto Fijo (centavos USD)</option>
              </select>
              <input
                type="number"
                required
                value={promoValue}
                onChange={(e) => setPromoValue(e.target.value)}
                placeholder="Valor (ej. 15)"
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={promoStartsAt}
                  onChange={(e) => setPromoStartsAt(e.target.value)}
                  className="px-2.5 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
                />
                <input
                  type="date"
                  value={promoEndsAt}
                  onChange={(e) => setPromoEndsAt(e.target.value)}
                  className="px-2.5 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
            >
              {lang === 'es' ? 'Guardar Promoción' : 'Save Promotion'}
            </button>
          </form>

          <div className="space-y-3">
            {data.promotions.map((promo) => (
              <div
                key={promo.id}
                className="liquid-glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div>
                  <p className="font-bold text-sm text-zinc-950 dark:text-white">{promo.nameEs}</p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    Scope: {promo.scope} {promo.targetValue ? `(${promo.targetValue})` : ''}{' '}
                    {promo.promoCode ? `· Code: ${promo.promoCode}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-zinc-800 dark:text-zinc-200">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      defaultValue={promo.discountValue}
                      onBlur={(e) => handleUpdatePromoDiscount(promo, Number(e.target.value))}
                      className="w-16 px-2 py-1 rounded bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white font-mono-tabular"
                    />
                    <span>{promo.discountType === 'percent' ? '%' : '¢'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePromo(promo)}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      promo.isActive
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-300 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {promo.isActive ? (lang === 'es' ? 'Activa' : 'Active') : (lang === 'es' ? 'Inactiva' : 'Paused')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePromo(promo.id)}
                    className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ORDERS */}
      {data && tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', lang === 'es' ? `Todos (${data.orders.length})` : `All (${data.orders.length})`],
                [
                  'pending',
                  lang === 'es'
                    ? `Pendientes (${data.orders.filter((o) => o.status === 'pending').length})`
                    : `Pending (${data.orders.filter((o) => o.status === 'pending').length})`,
                ],
                [
                  'confirmed',
                  lang === 'es'
                    ? `Aceptados (${data.orders.filter((o) => o.status === 'confirmed').length})`
                    : `Accepted (${data.orders.filter((o) => o.status === 'confirmed').length})`,
                ],
                [
                  'rejected',
                  lang === 'es'
                    ? `Rechazados (${data.orders.filter((o) => o.status === 'rejected').length})`
                    : `Rejected (${data.orders.filter((o) => o.status === 'rejected').length})`,
                ],
              ] as const
            ).map(([filterKey, filterLabel]) => (
              <button
                key={filterKey}
                type="button"
                onClick={() => setOrderFilter(filterKey)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  orderFilter === filterKey
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'liquid-glass-subtle text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {filterLabel}
              </button>
            ))}
          </div>

          {data.orders.filter((o) => orderFilter === 'all' || o.status === orderFilter).length === 0 ? (
            <div className="liquid-glass rounded-2xl p-10 text-center text-sm text-zinc-500">
              {lang === 'es' ? 'No hay pedidos en esta vista.' : 'No orders in this view.'}
            </div>
          ) : (
            data.orders
              .filter((o) => orderFilter === 'all' || o.status === orderFilter)
              .map((order) => {
              const draftReason = reasonDrafts[order.id] ?? order.decisionReason ?? '';
              const actionError = orderActionErrors[order.id];
              return (
                <div key={order.id} className="liquid-glass rounded-2xl p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-mono-tabular font-bold text-sm text-zinc-950 dark:text-white">
                          {order.orderNumber}
                        </p>
                        <span
                          className={`px-2.5 py-0.5 rounded-md font-bold uppercase text-[11px] ${
                            order.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : order.status === 'confirmed'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : order.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {order.status === 'pending'
                            ? 'Pendiente'
                            : order.status === 'confirmed'
                              ? 'Aceptado'
                              : order.status === 'rejected'
                                ? 'Rechazado'
                                : order.status}
                        </span>
                      </div>
                      <p className="text-zinc-600 dark:text-zinc-400">
                        {order.customerName} ({order.customerEmail}) ·{' '}
                        <span className="font-semibold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          {order.discordUsername || 'Sin Discord'}
                        </span>
                      </p>
                      <p className="text-zinc-500">
                        {lang === 'es' ? 'Total a pagar por Discord (equivalente USD):' : 'Discord Payment Due (USD):'}{' '}
                        <span className="font-mono-tabular font-bold text-zinc-950 dark:text-white">
                          {formatUSD(order.discordAmountCents || order.totalCents)} USD
                        </span>
                      </p>
                      {order.notes && (
                        <p className="text-zinc-500 italic">
                          {lang === 'es' ? 'Notas:' : 'Notes:'} {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={order.status}
                        onChange={(e) => {
                          const next = e.target.value;
                          handleUpdateOrderStatus(
                            order.id,
                            next,
                            order.trackingNumber || undefined,
                            next === 'confirmed' || next === 'rejected' ? draftReason : undefined,
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg liquid-glass-subtle font-semibold text-zinc-950 dark:text-white"
                      >
                        <option value="pending" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">pending</option>
                        <option value="confirmed" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">confirmed</option>
                        <option value="rejected" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">rejected</option>
                        <option value="preparing" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">preparing</option>
                        <option value="shipped" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">shipped</option>
                        <option value="delivered" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">delivered</option>
                        <option value="cancelled" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">cancelled</option>
                      </select>
                      <input
                        type="text"
                        defaultValue={order.trackingNumber || ''}
                        placeholder="Tracking #"
                        onBlur={(e) =>
                          handleUpdateOrderStatus(order.id, order.status, e.target.value)
                        }
                        className="px-3 py-1.5 rounded-lg liquid-glass-subtle w-36 text-zinc-950 dark:text-white placeholder:text-zinc-400"
                      />
                    </div>
                  </div>

                  {/* Accept / Reject with Mandatory Reason */}
                  <div className="p-3.5 rounded-xl liquid-glass-subtle space-y-2.5">
                    <label className="block font-semibold text-zinc-700 dark:text-zinc-300">
                      {lang === 'es'
                        ? 'Motivo obligatorio de aceptación o rechazo:'
                        : 'Mandatory accept / reject reason:'}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={draftReason}
                        onChange={(e) =>
                          setReasonDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder={
                          lang === 'es'
                            ? 'Ej. Pago verificado en Discord / Pago incompleto o incorrecto...'
                            : 'e.g. Verified Discord payment / Incorrect amount...'
                        }
                        className="flex-1 px-3 py-2 rounded-lg bg-black/5 dark:bg-white/10 text-zinc-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateOrderStatus(
                            order.id,
                            'confirmed',
                            order.trackingNumber || undefined,
                            draftReason,
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{lang === 'es' ? 'Aceptar Pedido' : 'Accept Order'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateOrderStatus(
                            order.id,
                            'rejected',
                            order.trackingNumber || undefined,
                            draftReason,
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{lang === 'es' ? 'Rechazar Pedido' : 'Reject Order'}</span>
                      </button>
                    </div>
                    {actionError && (
                      <p className="text-rose-600 dark:text-rose-400 font-medium">{actionError}</p>
                    )}
                    {order.decisionReason && (
                      <p className="text-zinc-600 dark:text-zinc-300">
                        <span className="font-semibold">
                          {lang === 'es' ? 'Motivo guardado: ' : 'Saved reason: '}
                        </span>
                        {order.decisionReason}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-black/5 dark:border-white/10 space-y-1">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex justify-between">
                        <span>
                          {item.productName} ({item.variantLabel}) × {item.quantity}
                        </span>
                        <span className="font-mono-tabular">{formatUSD(item.lineTotalCents)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 5: BANNERS & NANO BANANA 3 SVG STUDIO */}
      {data && tab === 'banners' && (
        <div className="space-y-6">
          <LayeredSvgStudio
            lang={lang}
            ownerToken={ownerToken}
            onApplyToHeroBanner={handleApplySvgToHero}
          />

          <form onSubmit={handleCreateBanner} className="liquid-glass rounded-3xl p-6 space-y-4 text-xs">
            <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? 'Agregar Nuevo Banner' : 'Add New Banner'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newBannerTitleEs}
                onChange={(e) => setNewBannerTitleEs(e.target.value)}
                placeholder={lang === 'es' ? 'Título del banner' : 'Banner title'}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <select
                value={newBannerPlacement}
                onChange={(e) => setNewBannerPlacement(e.target.value as 'hero' | 'promo_strip')}
                className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              >
                <option value="promo_strip" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                  Franja Superior (promo_strip)
                </option>
                <option value="hero" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                  Banner Principal (hero)
                </option>
              </select>
              <input
                type="text"
                required
                value={newBannerSubtitleEs}
                onChange={(e) => setNewBannerSubtitleEs(e.target.value)}
                placeholder={lang === 'es' ? 'Subtítulo o mensaje promocional' : 'Subtitle or promo copy'}
                className="sm:col-span-2 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              {newBannerPlacement === 'hero' && (
                <input
                  type="text"
                  value={newBannerImageUrl}
                  onChange={(e) => setNewBannerImageUrl(e.target.value)}
                  placeholder="URL de imagen hero"
                  className="sm:col-span-2 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'es' ? 'Crear Banner' : 'Create Banner'}</span>
            </button>
          </form>

          <div className="space-y-3">
            {data.banners.map((b) => (
              <div key={b.id} className="liquid-glass rounded-2xl p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <p className="font-bold text-sm text-zinc-950 dark:text-white">
                    [{b.placement}] {b.titleEs}
                  </p>
                  <div className="flex items-center gap-2">
                    {b.svgMarkup && (
                      <button
                        type="button"
                        onClick={async () => {
                          await callOwnerApi(`/api/admin/banners/${b.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ svgMarkup: null }),
                          });
                          await loadOverview();
                          onRefreshStorefront();
                        }}
                        className="px-3 py-1 rounded-lg liquid-glass-subtle cursor-pointer"
                      >
                        {lang === 'es' ? 'Restaurar Foto Hero' : 'Restore Photo Hero'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await callOwnerApi(`/api/admin/banners/${b.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !b.isActive }),
                        });
                        await loadOverview();
                        onRefreshStorefront();
                      }}
                      className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                        b.isActive ? 'bg-emerald-600 text-white' : 'bg-zinc-400 text-white'
                      }`}
                    >
                      {b.isActive ? 'Activo' : 'Oculto'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await callOwnerApi(`/api/admin/banners/${b.id}`, { method: 'DELETE' });
                        await loadOverview();
                        onRefreshStorefront();
                      }}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    defaultValue={b.titleEs}
                    onBlur={async (e) => {
                      if (e.target.value === b.titleEs) return;
                      await callOwnerApi(`/api/admin/banners/${b.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ titleEs: e.target.value }),
                      });
                      onRefreshStorefront();
                    }}
                    className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
                  />
                  <input
                    type="text"
                    defaultValue={b.subtitleEs}
                    onBlur={async (e) => {
                      if (e.target.value === b.subtitleEs) return;
                      await callOwnerApi(`/api/admin/banners/${b.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ subtitleEs: e.target.value }),
                      });
                      onRefreshStorefront();
                    }}
                    className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: STORE SETTINGS */}
      {data && tab === 'settings' && (
        <>
        <form onSubmit={handleSaveSettings} className="liquid-glass rounded-3xl p-6 space-y-5 max-w-3xl text-xs">
          <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
            {lang === 'es' ? 'Tienda Tampa, Discord del Propietario y Tarifas por Moneda' : 'Tampa Store, Owner Discord & Currency Rules'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 text-zinc-500 dark:text-zinc-400">
                {lang === 'es' ? 'Nombre de tienda' : 'Store Name'}
              </label>
              <input
                type="text"
                value={settingsForm.storeName || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, storeName: e.target.value })}
                placeholder="Nombre de tienda"
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              />
            </div>
            <div>
              <label className="block mb-1 text-zinc-500 dark:text-zinc-400">
                {lang === 'es' ? 'Discord del Propietario (Pagos)' : 'Owner Discord Handle (Payments)'}
              </label>
              <input
                type="text"
                value={settingsForm.ownerDiscord || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, ownerDiscord: e.target.value })}
                placeholder="pepitoelmascapodwtodoelmunicipi"
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
              />
            </div>
            <input
              type="text"
              value={settingsForm.address || ''}
              onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
              placeholder="Dirección"
              className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
            />
            <input
              type="text"
              value={settingsForm.cityStateZip || ''}
              onChange={(e) => setSettingsForm({ ...settingsForm, cityStateZip: e.target.value })}
              placeholder="Ciudad / Estado"
              className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white"
            />
            <div>
              <label className="block mb-1 text-zinc-500 dark:text-zinc-400">Florida Tax Rate (ej. 0.075 = 7.5%)</label>
              <input
                type="number"
                step="0.001"
                value={settingsForm.floridaTaxRate ?? 0.075}
                onChange={(e) => setSettingsForm({ ...settingsForm, floridaTaxRate: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white font-mono-tabular"
              />
            </div>
            <div>
              <label className="block mb-1 text-zinc-500 dark:text-zinc-400">Envío Estándar (centavos USD)</label>
              <input
                type="number"
                value={settingsForm.standardShippingCents ?? 1500}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, standardShippingCents: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white font-mono-tabular"
              />
            </div>
          </div>

          <p className="p-3.5 rounded-xl liquid-glass-subtle text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {lang === 'es'
              ? 'Regla activa de pago: La moneda con la que pague el cliente (por ejemplo, pesos mexicanos) equivale exactamente 1:1 al precio en dólares (USD) mostrado en cada producto.'
              : 'Active payment rule: Whichever currency the customer pays with (e.g. Mexican pesos) equals 1:1 the exact USD price shown on each product.'}
          </p>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold cursor-pointer"
            >
              {lang === 'es' ? 'Guardar Configuración' : 'Save Settings'}
            </button>
            {settingsSaved && (
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {lang === 'es' ? 'Configuración guardada.' : 'Settings saved.'}
              </span>
            )}
          </div>
        </form>

        <div className="liquid-glass rounded-3xl p-6 space-y-4 max-w-3xl text-xs mt-6">
          <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-600" />
            <span>{lang === 'es' ? 'Seguridad · Código de Propietario' : 'Security · Owner Access Code'}</span>
          </h3>
          {ownerCodeEnvManaged ? (
            <p className="text-zinc-600 dark:text-zinc-300">
              {lang === 'es'
                ? 'El código está controlado por el secreto OWNER_ACCESS_CODE en la configuración del servidor.'
                : 'The access code is managed via the server-side OWNER_ACCESS_CODE environment secret.'}
            </p>
          ) : (
            <form onSubmit={handleChangeOwnerCode} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  required
                  value={currentCodeInput}
                  onChange={(e) => setCurrentCodeInput(e.target.value)}
                  placeholder={lang === 'es' ? 'Código actual' : 'Current code'}
                  className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newCodeInput}
                  onChange={(e) => setNewCodeInput(e.target.value)}
                  placeholder={lang === 'es' ? 'Nuevo código (mín. 4 caracteres)' : 'New code (min. 4 chars)'}
                  className="px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={changingCode}
                  className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold cursor-pointer"
                >
                  {changingCode
                    ? '...'
                    : lang === 'es'
                      ? 'Actualizar Código'
                      : 'Update Access Code'}
                </button>
                {changeCodeMsg && (
                  <span
                    className={
                      changeCodeMsg.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'text-rose-600 dark:text-rose-400 font-semibold'
                    }
                  >
                    {changeCodeMsg.text}
                  </span>
                )}
              </div>
            </form>
          )}
        </div>
        </>
      )}
    </div>
  );
}
