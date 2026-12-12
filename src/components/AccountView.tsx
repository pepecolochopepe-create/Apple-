import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Heart,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  User,
} from 'lucide-react';
import type { Address, DbUser, Lang, OrderRecord, Product } from '../types/store';
import { T, formatUSD } from '../lib/i18n';
import { copyTextToClipboard, parseJsonSafe } from '../lib/api';
import {
  auth,
  authFetch,
  formatFirebaseAuthError,
  isRunningInIframe,
  logOut,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from '../lib/firebase';

interface AccountViewProps {
  lang: Lang;
  dbUser: DbUser | null;
  authSyncing?: boolean;
  authError?: string | null;
  products: Product[];
  favoriteIds: number[];
  onToggleFavorite: (productId: number) => void;
  onSelectProduct: (slug: string) => void;
  onProfileUpdated: () => void;
  onClearAuthError?: () => void;
}

function getOrderStatusInfo(status: string, lang: Lang): { label: string; colorClass: string } {
  switch (status) {
    case 'pending':
      return {
        label: lang === 'es' ? 'Pendiente (Pago Discord)' : 'Pending (Discord Payment)',
        colorClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'confirmed':
      return {
        label: lang === 'es' ? 'Aceptado' : 'Accepted',
        colorClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'rejected':
      return {
        label: lang === 'es' ? 'Rechazado' : 'Rejected',
        colorClass: 'text-rose-600 dark:text-rose-400',
      };
    case 'preparing':
      return {
        label: lang === 'es' ? 'En preparación' : 'Preparing',
        colorClass: 'text-sky-700 dark:text-sky-400',
      };
    case 'shipped':
      return {
        label: lang === 'es' ? 'Enviado' : 'Shipped',
        colorClass: 'text-sky-700 dark:text-sky-400',
      };
    case 'delivered':
      return {
        label: lang === 'es' ? 'Entregado' : 'Delivered',
        colorClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'cancelled':
      return {
        label: lang === 'es' ? 'Cancelado' : 'Cancelled',
        colorClass: 'text-zinc-500',
      };
    default:
      return {
        label: status,
        colorClass: 'text-sky-700 dark:text-sky-400',
      };
  }
}

export function AccountView({
  lang,
  dbUser,
  authSyncing = false,
  authError = null,
  products,
  favoriteIds,
  onToggleFavorite,
  onSelectProduct,
  onProfileUpdated,
  onClearAuthError,
}: AccountViewProps) {
  const [tab, setTab] = useState<'orders' | 'addresses' | 'favorites' | 'profile'>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [displayName, setDisplayName] = useState(dbUser?.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [localAuthErr, setLocalAuthErr] = useState<{
    message: string;
    unauthorizedDomain?: string;
  } | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const inIframe = isRunningInIframe();

  // New address state
  const [label, setLabel] = useState('Casa');
  const [fullName, setFullName] = useState('');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('Tampa');
  const [stateCode, setStateCode] = useState('FL');
  const [postalCode, setPostalCode] = useState('33609');
  const [isDefault, setIsDefault] = useState(true);

  const t = T[lang];

  const loadAccountData = () => {
    if (!dbUser) return;
    authFetch('/api/account/orders')
      .then(async (r) => (r.ok ? parseJsonSafe<{ orders?: OrderRecord[] }>(r) : { orders: [] }))
      .then((d) => setOrders(d.orders ?? []))
      .catch(() => {});

    authFetch('/api/account/addresses')
      .then(async (r) => (r.ok ? parseJsonSafe<{ addresses?: Address[] }>(r) : { addresses: [] }))
      .then((d) => setAddresses(d.addresses ?? []))
      .catch(() => {});
  };

  useEffect(() => {
    if (dbUser) {
      setDisplayName(dbUser.displayName || '');
      setFullName(dbUser.displayName || '');
      loadAccountData();
    }
  }, [dbUser]);

  const handlePopupLogin = async () => {
    setSigningIn(true);
    setLocalAuthErr(null);
    onClearAuthError?.();
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err, lang);
      setLocalAuthErr({
        message: formatted.message,
        unauthorizedDomain: formatted.unauthorizedDomain,
      });
    } finally {
      setSigningIn(false);
    }
  };

  const handleRedirectLogin = async () => {
    setSigningIn(true);
    setLocalAuthErr(null);
    onClearAuthError?.();
    try {
      await signInWithGoogleRedirect();
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err, lang);
      setLocalAuthErr({
        message: formatted.message,
        unauthorizedDomain: formatted.unauthorizedDomain,
      });
      setSigningIn(false);
    }
  };

  if (!dbUser) {
    const activeErrMsg = localAuthErr?.message || authError;
    const unauthorizedHost = localAuthErr?.unauthorizedDomain;
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="liquid-glass rounded-3xl p-8 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center mx-auto">
            <User className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
            {lang === 'es' ? 'Cuenta de Cliente Apple - Tampa' : 'Apple - Tampa Customer Account'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {lang === 'es'
              ? 'Inicia sesión para consultar tu historial de pedidos por Discord, seguimiento de envíos, direcciones en Florida y lista de favoritos.'
              : 'Sign in to access your Discord order history, shipment tracking, delivery addresses, and saved favorites.'}
          </p>

          {activeErrMsg && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-left text-xs text-rose-700 dark:text-rose-300 space-y-2">
              <p>{activeErrMsg}</p>
              {unauthorizedHost && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(unauthorizedHost);
                    if (ok) {
                      setCopiedDomain(true);
                      setTimeout(() => setCopiedDomain(false), 2000);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                >
                  {copiedDomain ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>
                    {copiedDomain
                      ? lang === 'es'
                        ? 'Dominio copiado'
                        : 'Domain copied'
                      : `${lang === 'es' ? 'Copiar dominio' : 'Copy domain'}: ${unauthorizedHost}`}
                  </span>
                </button>
              )}
              {auth.currentUser && (
                <button
                  type="button"
                  onClick={onProfileUpdated}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{lang === 'es' ? 'Reintentar conexión' : 'Retry connection'}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              disabled={signingIn || authSyncing}
              onClick={handlePopupLogin}
              className="liquid-pill-btn inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>
                {signingIn || authSyncing
                  ? lang === 'es'
                    ? 'Conectando...'
                    : 'Signing in...'
                  : t.signInGoogle}
              </span>
            </button>

            <button
              type="button"
              disabled={signingIn || authSyncing}
              onClick={handleRedirectLogin}
              className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              {lang === 'es'
                ? '¿No abre la ventana en tu celular? Iniciar por redirección'
                : 'Popup blocked on mobile? Sign in with redirect'}
            </button>

            {inIframe && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {lang === 'es'
                    ? 'Abrir en una pestaña nueva para iniciar sesión'
                    : 'Open in a new tab to sign in'}
                </span>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  const favoriteProducts = products.filter((p) => favoriteIds.includes(p.id));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authFetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, phone: '' }),
      });
      onProfileUpdated();
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/account/addresses', {
      method: 'POST',
      body: JSON.stringify({ label, fullName, phone: '', line1, city, state: stateCode, postalCode, isDefault }),
    });
    if (res.ok) {
      setLine1('');
      loadAccountData();
    }
  };

  const handleDeleteAddress = async (id: number) => {
    await authFetch(`/api/account/addresses/${id}`, { method: 'DELETE' });
    loadAccountData();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="liquid-glass rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {dbUser.email} {dbUser.role === 'admin' ? `· ${lang === 'es' ? 'Propietario' : 'Owner'}` : ''}
          </p>
          <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
            {dbUser.displayName || dbUser.email}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => logOut()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl liquid-glass-subtle text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['orders', lang === 'es' ? 'Mis Pedidos' : 'My Orders', Package],
            ['addresses', lang === 'es' ? 'Direcciones' : 'Addresses', MapPin],
            ['favorites', lang === 'es' ? `Favoritos (${favoriteProducts.length})` : `Favorites (${favoriteProducts.length})`, Heart],
            ['profile', lang === 'es' ? 'Perfil' : 'Profile', User],
          ] as const
        ).map(([key, labelText, Icon]) => (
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
            <span>{labelText}</span>
          </button>
        ))}
      </div>

      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="liquid-glass rounded-2xl p-10 text-center text-sm text-zinc-500">
              {lang === 'es' ? 'Aún no tienes pedidos registrados.' : 'You have no orders yet.'}
            </div>
          ) : (
            orders.map((order) => {
              const statusInfo = getOrderStatusInfo(order.status, lang);
              return (
                <div key={order.id} className="liquid-glass rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 dark:border-white/10 pb-3">
                    <div>
                      <p className="font-mono-tabular font-bold text-sm text-zinc-950 dark:text-white">
                        {order.orderNumber}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {new Date(order.createdAt).toLocaleDateString()} · {order.shippingMethod}
                        {order.trackingNumber ? ` · Tracking: ${order.trackingNumber}` : ''}
                      </p>
                      {order.discordUsername && (
                        <p className="text-xs text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 mt-1">
                          <MessageSquare className="w-3 h-3" />
                          <span>Discord: {order.discordUsername}</span>
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className={`text-xs font-bold uppercase ${statusInfo.colorClass}`}>
                        {statusInfo.label}
                      </p>
                      <p className="font-mono-tabular font-bold text-sm text-zinc-950 dark:text-white">
                        {formatUSD(order.discordAmountCents || order.totalCents)} USD
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-2 border-b border-black/5 dark:border-white/10 text-[11px]">
                    <div className="flex items-center gap-1.5 font-medium text-zinc-950 dark:text-white">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span>{lang === 'es' ? 'Registrado' : 'Submitted'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-zinc-950 dark:text-white">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          order.status === 'rejected'
                            ? 'bg-rose-500'
                            : order.status === 'pending'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                      />
                      <span>
                        {order.status === 'rejected'
                          ? lang === 'es'
                            ? 'Rechazado'
                            : 'Rejected'
                          : order.status === 'pending'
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
                          order.status === 'shipped' || order.status === 'delivered'
                            ? 'bg-emerald-500'
                            : 'bg-zinc-400/50'
                        }`}
                      />
                      <span>
                        {order.status === 'delivered'
                          ? lang === 'es'
                            ? 'Entregado'
                            : 'Delivered'
                          : lang === 'es'
                            ? 'Entrega / Retiro'
                            : 'Fulfillment'}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 text-xs">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex justify-between text-zinc-700 dark:text-zinc-300">
                        <span>
                          {item.productName} ({item.variantLabel}) × {item.quantity}
                        </span>
                        <span className="font-mono-tabular">{formatUSD(item.lineTotalCents)}</span>
                      </div>
                    ))}
                  </div>
                  {order.decisionReason && (
                    <div
                      className={`p-3 rounded-xl text-xs border ${
                        order.status === 'rejected'
                          ? 'bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-200'
                          : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                      }`}
                    >
                      <span className="font-semibold">
                        {lang === 'es' ? 'Motivo del propietario: ' : 'Owner decision reason: '}
                      </span>
                      {order.decisionReason}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            {addresses.map((addr) => (
              <div key={addr.id} className="liquid-glass rounded-2xl p-5 flex justify-between gap-4">
                <div className="text-xs space-y-1">
                  <p className="font-bold text-zinc-950 dark:text-white">
                    {addr.label} {addr.isDefault ? (lang === 'es' ? '· Principal' : '· Default') : ''}
                  </p>
                  <p>{addr.fullName}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    {addr.line1}, {addr.city}, {addr.state} {addr.postalCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAddress(addr.id)}
                  className="text-zinc-400 hover:text-rose-600 cursor-pointer self-start"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddAddress} className="liquid-glass rounded-2xl p-6 space-y-3">
            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? 'Nueva Dirección' : 'Add New Address'}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Casa / Oficina"
                className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={lang === 'es' ? 'Nombre receptor' : 'Recipient name'}
                className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                required
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                placeholder={lang === 'es' ? 'Calle y número' : 'Street address'}
                className="col-span-2 px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Tampa"
                className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  placeholder="FL"
                  className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="33609"
                  className="px-3 py-2 rounded-xl liquid-glass-subtle text-zinc-950 dark:text-white placeholder:text-zinc-400"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
              <span>{lang === 'es' ? 'Dirección predeterminada' : 'Default address'}</span>
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'es' ? 'Guardar Dirección' : 'Save Address'}</span>
            </button>
          </form>
        </div>
      )}

      {tab === 'favorites' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {favoriteProducts.length === 0 ? (
            <div className="md:col-span-3 liquid-glass rounded-2xl p-10 text-center text-sm text-zinc-500">
              {lang === 'es' ? 'No tienes productos en favoritos.' : 'No favorite products yet.'}
            </div>
          ) : (
            favoriteProducts.map((p) => (
              <div key={p.id} className="liquid-glass rounded-2xl p-4 space-y-3">
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover rounded-xl cursor-pointer"
                  onClick={() => onSelectProduct(p.slug)}
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectProduct(p.slug)}
                    className="font-semibold text-sm text-left text-zinc-950 dark:text-white cursor-pointer"
                  >
                    {p.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(p.id)}
                    className="text-rose-500 cursor-pointer"
                  >
                    <Heart className="w-4 h-4 fill-rose-500" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="liquid-glass rounded-2xl p-6 max-w-lg space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              {lang === 'es' ? 'Nombre completo' : 'Display name'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
          >
            {savingProfile ? '...' : lang === 'es' ? 'Guardar Perfil' : 'Save Profile'}
          </button>
        </form>
      )}
    </div>
  );
}
