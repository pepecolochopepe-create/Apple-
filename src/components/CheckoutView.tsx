import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Lock,
  MapPin,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type {
  Address,
  DbUser,
  Lang,
  LocalCartItem,
  OrderRecord,
  ServerQuote,
  StoreSettings,
} from '../types/store';
import { formatUSD } from '../lib/i18n';
import { authFetch, optionalAuthFetch } from '../lib/firebase';

interface CheckoutViewProps {
  lang: Lang;
  items: LocalCartItem[];
  promoCode: string;
  shippingMethod: 'pickup_tampa' | 'standard' | 'express';
  quote: ServerQuote | null;
  settings?: StoreSettings;
  dbUser: DbUser | null;
  onChangeShippingMethod: (method: 'pickup_tampa' | 'standard' | 'express') => void;
  onOrderSuccess: (order: OrderRecord) => void;
  onBack: () => void;
}

export function CheckoutView({
  lang,
  items,
  promoCode,
  shippingMethod,
  quote,
  settings,
  dbUser,
  onChangeShippingMethod,
  onOrderSuccess,
  onBack,
}: CheckoutViewProps) {
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);

  const [customerName, setCustomerName] = useState(dbUser?.displayName || '');
  const [customerEmail, setCustomerEmail] = useState(dbUser?.email || '');
  const [discordUsername, setDiscordUsername] = useState('');

  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('Tampa');
  const [stateCode, setStateCode] = useState('FL');
  const [postalCode, setPostalCode] = useState('33609');

  const [sameBilling, setSameBilling] = useState(true);
  const [billLine1, setBillLine1] = useState('');
  const [billCity, setBillCity] = useState('Tampa');
  const [billState, setBillState] = useState('FL');
  const [billZip, setBillZip] = useState('33609');

  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [copiedOwnerHandle, setCopiedOwnerHandle] = useState(false);

  const ownerDiscord = settings?.ownerDiscord || 'pepitoelmascapodwtodoelmunicipi';
  const totalUsdCents = quote?.totalCents ?? 0;

  useEffect(() => {
    if (dbUser) {
      setCustomerName((prev) => prev || dbUser.displayName || '');
      setCustomerEmail((prev) => prev || dbUser.email || '');
      authFetch('/api/account/addresses')
        .then((r) => (r.ok ? r.json() : { addresses: [] }))
        .then((d: { addresses?: Address[] }) => {
          const list = d.addresses ?? [];
          setSavedAddresses(list);
          const def = list.find((a) => a.isDefault) ?? list[0];
          if (def) {
            setLine1(def.line1);
            setLine2(def.line2 || '');
            setCity(def.city);
            setStateCode(def.state);
            setPostalCode(def.postalCode);
          }
        })
        .catch(() => {});
    }
  }, [dbUser]);

  const handleCopyOwnerHandle = async () => {
    try {
      await navigator.clipboard.writeText(ownerDiscord);
      setCopiedOwnerHandle(true);
      setTimeout(() => setCopiedOwnerHandle(false), 2200);
    } catch {
      setCopiedOwnerHandle(false);
    }
  };

  if (confirmedOrder) {
    const orderAmountCents = confirmedOrder.discordAmountCents || confirmedOrder.totalCents;
    const discordReceiptText = [
      `Pedido Apple - Tampa: ${confirmedOrder.orderNumber}`,
      `Cliente: ${confirmedOrder.customerName} (${confirmedOrder.customerEmail})`,
      `Discord del Cliente: ${confirmedOrder.discordUsername}`,
      `Total a pagar (equivalente exacto en USD): ${formatUSD(orderAmountCents)} USD`,
      `Pagar por Discord al usuario: ${ownerDiscord}`,
      `Artículos: ${confirmedOrder.items.map((i) => `${i.productName} (${i.variantLabel}) x${i.quantity}`).join(', ')}`,
    ].join('\n');

    const handleCopyDiscord = async () => {
      try {
        await navigator.clipboard.writeText(discordReceiptText);
        setCopiedDiscord(true);
        setTimeout(() => setCopiedDiscord(false), 2500);
      } catch {
        setCopiedDiscord(false);
      }
    };

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="liquid-glass rounded-3xl p-8 sm:p-10 space-y-6">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
            <Clock className="w-8 h-8 shrink-0" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide">
                {lang === 'es' ? 'Pedido Pendiente de Aprobación' : 'Order Pending Owner Approval'}
              </p>
              <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
                {confirmedOrder.orderNumber}
              </h1>
            </div>
          </div>

          <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/25 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300 text-sm">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'es'
                    ? `Envía tu pago por Discord a: ${ownerDiscord}`
                    : `Send your Discord payment to: ${ownerDiscord}`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyOwnerHandle}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
              >
                {copiedOwnerHandle ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedOwnerHandle ? (lang === 'es' ? 'Usuario copiado' : 'Copied') : (lang === 'es' ? 'Copiar usuario' : 'Copy user')}</span>
              </button>
            </div>

            <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {lang === 'es'
                ? `Tu pedido quedó en estado PENDIENTE para tu usuario de Discord (${confirmedOrder.discordUsername}). La moneda con la que realices tu pago (por ejemplo, pesos mexicanos o cualquier otra divisa) deberá equivaler exactamente al precio en dólares (USD) mostrado en tu pedido. Una vez recibido el pago, el propietario aceptará o rechazará tu compra indicando el motivo.`
                : `Your order is PENDING for your Discord username (${confirmedOrder.discordUsername}). Whichever currency you pay with (for example, Mexican pesos or any other currency) must equal the exact USD price shown on your order. Once reviewed, the owner will accept or reject your purchase with a reason.`}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-indigo-500/20">
              <div>
                <p className="text-zinc-500 dark:text-zinc-400">
                  {lang === 'es'
                    ? 'Monto exacto a cubrir (equivalente en USD)'
                    : 'Exact amount due (USD equivalent)'}
                </p>
                <p className="font-mono-tabular text-xl font-bold text-zinc-950 dark:text-white">
                  {formatUSD(orderAmountCents)} USD
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyDiscord}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer"
              >
                {copiedDiscord ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {copiedDiscord
                    ? lang === 'es'
                      ? 'Resumen copiado'
                      : 'Summary copied'
                    : lang === 'es'
                      ? 'Copiar resumen para Discord'
                      : 'Copy Discord summary'}
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl liquid-glass-subtle p-5 space-y-3 text-sm">
            {confirmedOrder.items.map((li, idx) => (
              <div key={idx} className="flex justify-between gap-4">
                <div>
                  <p className="font-semibold text-zinc-950 dark:text-white">
                    {li.productName} × {li.quantity}
                  </p>
                  <p className="text-xs text-zinc-500">{li.variantLabel}</p>
                </div>
                <span className="font-mono-tabular font-semibold text-zinc-950 dark:text-white">
                  {formatUSD(li.lineTotalCents)}
                </span>
              </div>
            ))}
            <div className="pt-3 border-t border-black/5 dark:border-white/10 space-y-1 text-xs">
              <div className="flex justify-between">
                <span>{lang === 'es' ? 'Subtotal' : 'Subtotal'}</span>
                <span className="font-mono-tabular">{formatUSD(confirmedOrder.subtotalCents)}</span>
              </div>
              {confirmedOrder.discountCents > 0 && (
                <div className="flex justify-between text-sky-700 dark:text-sky-400">
                  <span>{lang === 'es' ? 'Descuento' : 'Discount'}</span>
                  <span className="font-mono-tabular">-{formatUSD(confirmedOrder.discountCents)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{lang === 'es' ? 'Envío' : 'Shipping'}</span>
                <span className="font-mono-tabular">{formatUSD(confirmedOrder.shippingCents)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'es' ? 'Impuesto Florida' : 'Florida Tax'}</span>
                <span className="font-mono-tabular">{formatUSD(confirmedOrder.taxCents)}</span>
              </div>
              <div className="flex justify-between text-base font-bold pt-2 text-zinc-950 dark:text-white">
                <span>{lang === 'es' ? 'Total a pagar (USD)' : 'Total Due (USD)'}</span>
                <span className="font-mono-tabular">{formatUSD(orderAmountCents)} USD</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="liquid-pill-btn px-6 py-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-semibold cursor-pointer"
          >
            {lang === 'es' ? 'Volver a la tienda' : 'Return to store'}
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!discordUsername.trim()) {
      setError(
        lang === 'es'
          ? 'Debes ingresar tu usuario de Discord para enviar el pago al propietario.'
          : 'Please enter your Discord username to send payment to the owner.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const shippingAddr =
        shippingMethod === 'pickup_tampa'
          ? {
              line1: settings?.address || '410 S West Shore Blvd, Suite 108',
              city: 'Tampa',
              state: 'FL',
              postalCode: '33609',
              pickup: 'true',
            }
          : { line1, line2, city, state: stateCode, postalCode };

      const billingAddr = sameBilling
        ? shippingAddr
        : { line1: billLine1, city: billCity, state: billState, postalCode: billZip };

      const res = await optionalAuthFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items,
          promoCode,
          shippingMethod,
          paymentCurrency: 'USD',
          discordUsername: discordUsername.trim(),
          customerName,
          customerEmail,
          shippingAddress: shippingAddr,
          billingAddress: billingAddr,
          notes,
        }),
      });
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || 'Unable to submit order');
      } else {
        setConfirmedOrder(data.order);
        onOrderSuccess(data.order);
      }
    } catch {
      setError('Network error while placing order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'es' ? 'Volver a la tienda' : 'Back to store'}</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-semibold text-zinc-950 dark:text-white">
            {lang === 'es' ? '1. Discord' : '1. Discord'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-zinc-950 dark:text-white">
            {lang === 'es' ? '2. Entrega' : '2. Delivery'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
            {lang === 'es' ? '3. Pago a pepitoelmascapodwtodoelmunicipi' : '3. Discord Payment'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6">
          {/* Contact & Discord */}
          <div className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? '1. Datos del Cliente y Usuario de Discord' : '1. Customer & Discord Username'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={lang === 'es' ? 'Nombre completo' : 'Full name'}
                className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
              />
              <input
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder={lang === 'es' ? 'Correo electrónico' : 'Email address'}
                className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
              />
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  {lang === 'es'
                    ? 'Tu usuario de Discord (obligatorio para identificar tu pago)'
                    : 'Your Discord username (required to verify your payment)'}
                </label>
                <input
                  type="text"
                  required
                  value={discordUsername}
                  onChange={(e) => setDiscordUsername(e.target.value)}
                  placeholder={lang === 'es' ? 'Ej. tu_usuario_discord' : 'e.g. your_discord_username'}
                  className="w-full px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Shipping Method & Address */}
          <div className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? '2. Entrega y Dirección' : '2. Shipping & Delivery'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  ['pickup_tampa', lang === 'es' ? 'Retiro en Tampa' : 'Tampa Pickup', lang === 'es' ? 'Gratis hoy' : 'Free today'],
                  ['standard', lang === 'es' ? 'Envío Estándar' : 'Standard', formatUSD(settings?.standardShippingCents ?? 1500)],
                  ['express', lang === 'es' ? 'Envío Express' : 'Express', formatUSD(settings?.expressShippingCents ?? 3500)],
                ] as const
              ).map(([key, title, sub]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChangeShippingMethod(key)}
                  className={`p-3.5 rounded-2xl text-left cursor-pointer transition-all ${
                    shippingMethod === key
                      ? 'ring-2 ring-sky-600 bg-sky-500/10'
                      : 'liquid-glass-subtle'
                  }`}
                >
                  <p className="text-xs font-bold text-zinc-950 dark:text-white">{title}</p>
                  <p className="text-xs text-zinc-500 font-mono-tabular mt-0.5">{sub}</p>
                </button>
              ))}
            </div>

            {shippingMethod === 'pickup_tampa' ? (
              <div className="p-4 rounded-2xl liquid-glass-subtle flex items-start gap-3 text-xs text-zinc-700 dark:text-zinc-300">
                <MapPin className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-zinc-950 dark:text-white">
                    {settings?.storeName || 'Apple - Tampa'}
                  </p>
                  <p>
                    {settings?.address}, {settings?.cityStateZip}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {savedAddresses.length > 0 && (
                  <select
                    onChange={(e) => {
                      const addr = savedAddresses.find((a) => a.id === Number(e.target.value));
                      if (addr) {
                        setLine1(addr.line1);
                        setLine2(addr.line2 || '');
                        setCity(addr.city);
                        setStateCode(addr.state);
                        setPostalCode(addr.postalCode);
                      }
                    }}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white"
                  >
                    <option value="" className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                      {lang === 'es' ? 'Usar dirección guardada...' : 'Select saved address...'}
                    </option>
                    {savedAddresses.map((a) => (
                      <option key={a.id} value={a.id} className="bg-white text-zinc-950 dark:bg-zinc-900 dark:text-white">
                        {a.label}: {a.line1}, {a.city}, {a.state}
                      </option>
                    ))}
                  </select>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={line1}
                    onChange={(e) => setLine1(e.target.value)}
                    placeholder={lang === 'es' ? 'Dirección línea 1' : 'Street address'}
                    className="sm:col-span-2 px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                  />
                  <input
                    type="text"
                    value={line2}
                    onChange={(e) => setLine2(e.target.value)}
                    placeholder={lang === 'es' ? 'Apto / Suite (opcional)' : 'Apt / Suite (optional)'}
                    className="sm:col-span-2 px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                  />
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={lang === 'es' ? 'Ciudad' : 'City'}
                    className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      placeholder="FL"
                      className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                    />
                    <input
                      type="text"
                      required
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="ZIP"
                      className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={sameBilling}
                onChange={(e) => setSameBilling(e.target.checked)}
              />
              <span>
                {lang === 'es'
                  ? 'La dirección de facturación es la misma que la de envío'
                  : 'Billing address same as shipping address'}
              </span>
            </label>

            {!sameBilling && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <input
                  type="text"
                  required
                  value={billLine1}
                  onChange={(e) => setBillLine1(e.target.value)}
                  placeholder={lang === 'es' ? 'Dirección de facturación' : 'Billing street'}
                  className="sm:col-span-3 px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={billCity}
                  onChange={(e) => setBillCity(e.target.value)}
                  placeholder="Tampa"
                  className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={billState}
                  onChange={(e) => setBillState(e.target.value)}
                  placeholder="FL"
                  className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={billZip}
                  onChange={(e) => setBillZip(e.target.value)}
                  placeholder="33609"
                  className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-sm text-zinc-950 dark:text-white"
                />
              </div>
            )}
          </div>

          {/* Mandatory Discord Payment to Owner */}
          <div className="liquid-glass rounded-3xl p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {lang === 'es' ? '3. Pago Obligatorio por Discord' : '3. Mandatory Discord Payment'}
            </h2>

            <div className="p-5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 space-y-3 text-xs text-zinc-700 dark:text-zinc-300">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-indigo-700 dark:text-indigo-300 text-sm">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'es'
                      ? 'Usuario oficial para recibir pagos:'
                      : 'Official payment Discord user:'}{' '}
                    <span className="font-mono-tabular underline underline-offset-2">{ownerDiscord}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyOwnerHandle}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer"
                >
                  {copiedOwnerHandle ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>
                    {copiedOwnerHandle
                      ? lang === 'es'
                        ? 'Copiado'
                        : 'Copied'
                      : lang === 'es'
                        ? 'Copiar usuario'
                        : 'Copy'}
                  </span>
                </button>
              </div>

              <p className="leading-relaxed text-zinc-800 dark:text-zinc-200 font-medium">
                {lang === 'es'
                  ? `Nota importante de pago: La moneda con la que realices tu pago (por ejemplo, pesos mexicanos o cualquier otra divisa) deberá equivaler exactamente al precio en dólares (USD) mostrado en el producto y en tu resumen de compra. Envía el pago directamente por Discord al usuario ${ownerDiscord}.`
                  : `Important payment note: Whichever currency you use to pay (for example, Mexican pesos or any other currency) must equal the exact US Dollar (USD) price shown on the product and order summary. Send your payment directly on Discord to ${ownerDiscord}.`}
              </p>

              <p className="leading-relaxed text-zinc-600 dark:text-zinc-400">
                {lang === 'es'
                  ? 'Al confirmar tu compra, tu pedido quedará en estado PENDIENTE hasta que el propietario verifique tu pago y lo acepte o rechace indicando un motivo.'
                  : 'Upon confirming, your order remains PENDING until the store owner verifies your payment and accepts or rejects it with a reason.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl liquid-glass-subtle flex items-center justify-between gap-4">
              <div className="text-xs">
                <p className="font-semibold text-zinc-950 dark:text-white">
                  {lang === 'es'
                    ? 'Total obligatorio por Discord (equivalente en USD)'
                    : 'Mandatory Discord Total (USD equivalent)'}
                </p>
                <p className="text-zinc-500">
                  {lang === 'es'
                    ? `Enviar a: ${ownerDiscord}`
                    : `Send to: ${ownerDiscord}`}
                </p>
              </div>
              <span className="font-mono-tabular text-lg font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                {formatUSD(totalUsdCents)} USD
              </span>
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === 'es'
                  ? 'Notas para el propietario o referencia de tu pago en Discord (opcional)'
                  : 'Notes for the store owner or Discord payment reference (optional)'
              }
              className="w-full px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs text-zinc-950 dark:text-white"
            />
          </div>

          {error && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !quote || items.length === 0}
            className="liquid-pill-btn w-full py-4 rounded-2xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>
              {submitting
                ? lang === 'es'
                  ? 'Enviando pedido pendiente...'
                  : 'Submitting pending order...'
                : lang === 'es'
                  ? `Confirmar Compra Pendiente (${formatUSD(totalUsdCents)} USD)`
                  : `Submit Pending Order (${formatUSD(totalUsdCents)} USD)`}
            </span>
          </button>
        </form>

        {/* Summary Column */}
        <div className="lg:col-span-5 liquid-glass rounded-3xl p-6 sm:p-8 space-y-5 lg:sticky lg:top-20">
          <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
            {lang === 'es' ? 'Resumen Verificado' : 'Verified Summary'}
          </h2>
          {quote ? (
            <div className="space-y-4">
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {quote.lineItems.map((li) => (
                  <div key={li.variantId} className="flex justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-zinc-950 dark:text-white">
                        {li.productName} × {li.quantity}
                      </p>
                      <p className="text-zinc-500">{li.variantLabel}</p>
                    </div>
                    <span className="font-mono-tabular font-semibold text-zinc-950 dark:text-white shrink-0">
                      {formatUSD(li.lineTotalCents)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-4 border-t border-black/5 dark:border-white/10 space-y-2 text-xs">
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{lang === 'es' ? 'Subtotal' : 'Subtotal'}</span>
                  <span className="font-mono-tabular">{formatUSD(quote.originalSubtotalCents)}</span>
                </div>
                {quote.totalDiscountCents > 0 && (
                  <div className="flex justify-between text-sky-700 dark:text-sky-400">
                    <span>{lang === 'es' ? 'Descuentos' : 'Discounts'}</span>
                    <span className="font-mono-tabular">-{formatUSD(quote.totalDiscountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>{lang === 'es' ? 'Envío' : 'Shipping'}</span>
                  <span className="font-mono-tabular">
                    {quote.shippingCents === 0 ? (lang === 'es' ? 'Gratis' : 'Free') : formatUSD(quote.shippingCents)}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
                  <span>
                    {lang === 'es' ? 'Impuesto Florida' : 'Florida Tax'} ({(quote.floridaTaxRate * 100).toFixed(1)}%)
                  </span>
                  <span className="font-mono-tabular">{formatUSD(quote.taxCents)}</span>
                </div>
                <div className="flex justify-between text-lg font-bold text-zinc-950 dark:text-white pt-2 border-t border-black/5 dark:border-white/10">
                  <span>{lang === 'es' ? 'Total a pagar (USD)' : 'Total Due (USD)'}</span>
                  <span className="font-mono-tabular">{formatUSD(quote.totalCents)} USD</span>
                </div>
              </div>
              <div className="flex items-start gap-2 text-[11px] text-zinc-500 pt-2">
                <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>
                  {lang === 'es'
                    ? `El pago en cualquier moneda (ej. pesos mexicanos) debe equivaler exactamente a ${formatUSD(quote.totalCents)} USD enviados a ${ownerDiscord} por Discord.`
                    : `Payment in any currency (e.g. Mexican pesos) must equal ${formatUSD(quote.totalCents)} USD sent to ${ownerDiscord} via Discord.`}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              {lang === 'es' ? 'Tu bolsa está vacía.' : 'Your bag is empty.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
