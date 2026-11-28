import { useMemo, useState } from 'react';
import {
  MagnifyingGlass,
  Plus,
  Minus,
  Trash,
  ShoppingCartSimple,
  Check,
  Barcode,
  Camera,
} from '@phosphor-icons/react';
import type { Customer, Product, SaleDetail, SystemSettings, Warehouse } from '../types';
import { api } from '../api';
import { formatMoney } from '../utils/format';
import { ReceiptModal } from './ReceiptModal';
import { CameraScannerModal } from './BarcodeTools';

interface CartLine {
  product: Product;
  qty: number;
  lineDiscount: number;
}

interface PosViewProps {
  products: Product[];
  customers: Customer[];
  warehouses: Warehouse[];
  settings: SystemSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const TENDERS = ['Card', 'Cash', 'Bank Transfer', 'UPI/Digital'];

export function PosView({ products, customers, warehouses, settings, onRefresh, onNotify }: PosViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState('');
  const [warehouseId, setWarehouseId] = useState<string>(warehouses[0] ? String(warehouses[0].id) : '');
  const [paymentMethod, setPaymentMethod] = useState('Card');
  const [splitMode, setSplitMode] = useState(false);
  const [splitMethod2, setSplitMethod2] = useState('Cash');
  const [splitAmount1, setSplitAmount1] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [taxRate, setTaxRate] = useState(settings.default_tax_rate || '8');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState<SaleDetail | null>(null);

  const taxPresets = useMemo(
    () =>
      (settings.tax_presets || '0, 5, 8, 12')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    [settings.tax_presets]
  );

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (q) {
        const hay = `${p.sku} ${p.name} ${p.barcode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, category]);

  function addToCart(product: Product) {
    if (product.stock_qty <= 0) {
      onNotify(`${product.sku} is out of stock`, 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx === -1) return [...prev, { product, qty: 1, lineDiscount: 0 }];
      const current = prev[idx];
      if (current.qty >= product.stock_qty) {
        onNotify(`Only ${product.stock_qty} units of ${product.sku} in stock`, 'error');
        return prev;
      }
      return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
    });
  }

  function updateQty(productId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.product.id !== productId) return line;
          const next = line.qty + delta;
          if (next <= 0) return null;
          if (next > line.product.stock_qty) {
            onNotify(`Max stock reached (${line.product.stock_qty})`, 'error');
            return line;
          }
          return { ...line, qty: next };
        })
        .filter((x): x is CartLine => x !== null)
    );
  }

  function updateLineDiscount(productId: number, val: number) {
    setCart((prev) =>
      prev.map((l) =>
        l.product.id === productId
          ? { ...l, lineDiscount: Math.min(l.product.unit_price * l.qty, Math.max(0, val || 0)) }
          : l
      )
    );
  }

  function addByCode(code: string): boolean {
    const q = code.trim().toLowerCase();
    if (!q) return false;
    const exact = products.find(
      (p) => p.sku.toLowerCase() === q || (p.barcode && p.barcode.toLowerCase() === q)
    );
    if (exact) {
      addToCart(exact);
      return true;
    }
    onNotify(`No SKU or barcode matched "${code}"`, 'error');
    return false;
  }

  function handleBarcodeEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    if (addByCode(search)) {
      e.preventDefault();
      setSearch('');
    }
  }

  const totals = useMemo(() => {
    const subtotal = cart.reduce(
      (acc, l) => acc + Math.max(0, l.product.unit_price * l.qty - l.lineDiscount),
      0
    );
    const lineDiscountsTotal = cart.reduce((acc, l) => acc + l.lineDiscount, 0);
    const costTotal = cart.reduce((acc, l) => acc + l.product.unit_cost * l.qty, 0);
    const discVal = Math.min(subtotal, Math.max(0, Number(discount) || 0));
    const taxable = Math.max(0, subtotal - discVal);
    const taxPct = Math.max(0, Number(taxRate) || 0);
    const tax = (taxable * taxPct) / 100;
    const total = Math.round((taxable + tax) * 100) / 100;
    const estProfit = taxable - costTotal;
    return { subtotal, lineDiscountsTotal, discVal, tax, total, estProfit };
  }, [cart, discount, taxRate]);

  const splitAmt1Num = Math.min(totals.total, Math.max(0, Number(splitAmount1) || 0));
  const splitAmt2Num = Math.max(0, Math.round((totals.total - splitAmt1Num) * 100) / 100);

  async function handleCheckout() {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const payment_splits = splitMode
        ? [
            { method: paymentMethod, amount: splitAmt1Num },
            { method: splitMethod2, amount: splitAmt2Num },
          ].filter((s) => s.amount > 0)
        : undefined;

      const sale = await api.createSale({
        customer_id: customerId ? Number(customerId) : null,
        customer_name: customerId ? undefined : walkInName.trim() || 'Walk-in Customer',
        warehouse_id: warehouseId ? Number(warehouseId) : null,
        payment_method: paymentMethod,
        payment_splits,
        discount: Number(discount) || 0,
        tax_rate: Number(taxRate) || 0,
        notes,
        items: cart.map((c) => ({
          product_id: c.product.id,
          qty: c.qty,
          discount: c.lineDiscount,
        })),
      });
      setCart([]);
      setDiscount('0');
      setSplitMode(false);
      setNotes('');
      setWalkInName('');
      setCompletedReceipt(sale);
      await onRefresh();
      onNotify(`Sale ${sale.invoice_no} completed (${formatMoney(sale.total, settings)})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Checkout failed', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const cartCount = cart.reduce((s, c) => s + c.qty, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Product Picker */}
      <div className="space-y-3 lg:col-span-7 xl:col-span-8">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="relative min-w-[200px] flex-1">
            <Barcode
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleBarcodeEnter}
              placeholder="Scan barcode / type SKU and press Enter, or search..."
              aria-label="Search or scan product"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] py-1.5 pr-3 pl-9 text-sm text-[var(--text)] focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-emerald-600"
          >
            <Camera size={15} aria-hidden="true" />
            Scan Camera
          </button>

          <div className="flex w-full flex-wrap gap-1.5 pt-1">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  category === c
                    ? 'bg-slate-800 text-white dark:bg-emerald-600'
                    : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((p) => {
            const inCart = cart.find((c) => c.product.id === p.id)?.qty || 0;
            const remaining = p.stock_qty - inCart;
            const disabled = p.stock_qty <= 0 || remaining <= 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() => addToCart(p)}
                className={`flex cursor-pointer flex-col justify-between rounded-lg border p-3 text-left transition-colors ${
                  disabled
                    ? 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-muted)]/60 opacity-60'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-emerald-600'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
                      {p.sku}
                    </span>
                    <span
                      className={`font-mono-num rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                        p.stock_qty === 0
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                          : p.stock_qty <= p.reorder_level
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {remaining} avail
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm font-semibold text-[var(--text)]">{p.name}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2">
                  <span className="text-xs text-[var(--text-muted)]">{p.category}</span>
                  <span className="font-mono-num text-sm font-bold text-[var(--text)]">
                    {formatMoney(p.unit_price, settings)}
                  </span>
                </div>
              </button>
            );
          })}
          {filteredProducts.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] py-10 text-sm text-[var(--text-muted)]">
              <MagnifyingGlass size={24} className="mb-2 opacity-60" />
              No matching products found.
            </div>
          ) : null}
        </div>
      </div>

      {/* Checkout Cart */}
      <aside className="flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-5 xl:col-span-4">
        <div>
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <ShoppingCartSimple size={18} aria-hidden="true" />
              {`Current Order (${cartCount} ${cartCount === 1 ? 'item' : 'items'})`}
            </h2>
            {cart.length > 0 ? (
              <button
                type="button"
                onClick={() => setCart([])}
                className="cursor-pointer text-xs font-medium text-red-600 hover:underline dark:text-red-400"
              >
                Clear
              </button>
            ) : null}
          </div>

          {/* Warehouse & Customer */}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Fulfill Warehouse
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-medium text-[var(--text-muted)]">
              Customer
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!customerId ? (
            <input
              type="text"
              value={walkInName}
              onChange={(e) => setWalkInName(e.target.value)}
              placeholder="Optional walk-in buyer name..."
              aria-label="Walk-in buyer name"
              className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            />
          ) : null}

          {/* Cart Items with per-line discounts */}
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <p className="rounded-md border border-dashed border-[var(--border)] py-8 text-center text-xs text-[var(--text-muted)]">
                Click any product card or scan a SKU to build an order.
              </p>
            ) : (
              cart.map((line) => (
                <div
                  key={line.product.id}
                  className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--text)]">{line.product.name}</p>
                      <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {formatMoney(line.product.unit_price, settings)} × {line.qty} ={' '}
                        <strong className="text-[var(--text)]">
                          {formatMoney(Math.max(0, line.product.unit_price * line.qty - line.lineDiscount), settings)}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateQty(line.product.id, -1)}
                        aria-label={`Decrease ${line.product.name} quantity`}
                        className="cursor-pointer rounded border border-[var(--border)] bg-[var(--surface)] p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="font-mono-num w-6 text-center text-xs font-semibold">{line.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(line.product.id, 1)}
                        aria-label={`Increase ${line.product.name} quantity`}
                        className="cursor-pointer rounded border border-[var(--border)] bg-[var(--surface)] p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(line.product.id, -line.qty)}
                        aria-label={`Remove ${line.product.name}`}
                        className="ml-1 cursor-pointer rounded p-1 text-[var(--text-muted)] hover:text-red-600"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between border-t border-[var(--border)]/60 pt-1 text-[11px] text-[var(--text-muted)]">
                    <span>Line discount:</span>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={line.lineDiscount || ''}
                      placeholder="0"
                      onChange={(e) => updateLineDiscount(line.product.id, Number(e.target.value))}
                      aria-label={`Line discount for ${line.product.name}`}
                      className="font-mono-num w-20 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-right text-[11px] text-[var(--text)]"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Payment, Split Tender & Totals */}
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-muted)]">Payment Tender</span>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
              <input
                type="checkbox"
                checked={splitMode}
                onChange={(e) => {
                  const next = e.target.checked;
                  setSplitMode(next);
                  if (next) setSplitAmount1(String(Math.round((totals.total / 2) * 100) / 100));
                }}
              />
              Split Payment
            </label>
          </div>

          {!splitMode ? (
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              aria-label="Payment method"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              {TENDERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-1.5 space-y-1.5 rounded border border-[var(--border)] bg-[var(--surface-muted)] p-2 text-xs">
              <div className="flex items-center gap-2">
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  aria-label="Primary split tender"
                  className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                >
                  {TENDERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={splitAmount1}
                  onChange={(e) => setSplitAmount1(e.target.value)}
                  aria-label="Primary split amount"
                  className="font-mono-num w-24 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-right text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={splitMethod2}
                  onChange={(e) => setSplitMethod2(e.target.value)}
                  aria-label="Secondary split tender"
                  className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs"
                >
                  {TENDERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <span className="font-mono-num w-24 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-right text-xs text-[var(--text-muted)]">
                  {formatMoney(splitAmt2Num, settings)}
                </span>
              </div>
            </div>
          )}

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Order Discount
              <input
                type="number"
                min="0"
                step="0.5"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
              />
            </label>
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Tax (%)
              <input
                type="number"
                min="0"
                step="0.5"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
              />
            </label>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1">
            {taxPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTaxRate(preset)}
                className={`font-mono-num cursor-pointer rounded px-2 py-0.5 text-[10px] font-semibold ${
                  taxRate === preset
                    ? 'bg-slate-800 text-white dark:bg-emerald-600'
                    : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
                }`}
              >
                {preset}% tax
              </button>
            ))}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Order note / PO reference..."
            aria-label="Order notes"
            className="mt-2 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
          />

          <div className="mt-3 space-y-1 text-xs">
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Subtotal (after line disc.)</span>
              <span className="font-mono-num">{formatMoney(totals.subtotal, settings)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Order Discount</span>
              <span className="font-mono-num">-{formatMoney(totals.discVal, settings)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Tax ({taxRate || 0}%)</span>
              <span className="font-mono-num">{formatMoney(totals.tax, settings)}</span>
            </div>
            <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400">
              <span>Est. Gross Profit</span>
              <span className="font-mono-num">{formatMoney(totals.estProfit, settings)}</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border)] pt-2 text-base font-bold text-[var(--text)]">
              <span>Total Due</span>
              <span className="font-mono-num">{formatMoney(totals.total, settings)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check size={16} weight="bold" aria-hidden="true" />
            {submitting ? 'Processing Sale...' : `Complete Sale · ${formatMoney(totals.total, settings)}`}
          </button>
        </div>
      </aside>

      {showScanner ? (
        <CameraScannerModal
          sampleCodes={products.slice(0, 4).map((p) => ({ sku: p.sku, barcode: p.barcode, name: p.name }))}
          onDetected={(code) => {
            if (addByCode(code)) setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
        />
      ) : null}

      {completedReceipt ? (
        <ReceiptModal sale={completedReceipt} settings={settings} onClose={() => setCompletedReceipt(null)} />
      ) : null}
    </div>
  );
}
