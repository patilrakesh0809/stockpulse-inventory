import { useEffect, useMemo, useState } from 'react';
import {
  MagnifyingGlass,
  Plus,
  DownloadSimple,
  PencilSimple,
  Trash,
  ArrowsClockwise,
  CheckCircle,
  Warning,
  XCircle,
  Tag,
  Barcode,
  X,
} from '@phosphor-icons/react';
import type { Product, ProductLot, StaffRole, Supplier, SystemSettings, Warehouse } from '../types';
import { api } from '../api';
import { formatMoney } from '../utils/format';
import { BarcodeLabelsModal } from './BarcodeTools';

interface InventoryViewProps {
  products: Product[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  settings: SystemSettings;
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  externalRestockProduct?: Product | null;
  onClearExternalRestock?: () => void;
}

const CATEGORIES = ['Peripherals', 'Displays', 'Connectivity', 'Networking', 'Audio', 'Power', 'Storage', 'General'];

export function InventoryView({
  products,
  suppliers,
  warehouses,
  settings,
  userRole,
  onRefresh,
  onNotify,
  externalRestockProduct,
  onClearExternalRestock,
}: InventoryViewProps) {
  const canEdit = userRole === 'admin' || userRole === 'manager';
  const canDelete = userRole === 'admin';

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'healthy' | 'low' | 'out'>('all');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [lotsProduct, setLotsProduct] = useState<Product | null>(null);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);
  const [showLabelsModal, setShowLabelsModal] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const activeAdjustProduct = adjustProduct || externalRestockProduct || null;

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (stockFilter === 'out' && p.stock_qty !== 0) return false;
      if (stockFilter === 'low' && (p.stock_qty === 0 || p.stock_qty > p.reorder_level)) return false;
      if (stockFilter === 'healthy' && p.stock_qty <= p.reorder_level) return false;
      if (q) {
        const hay = `${p.sku} ${p.name} ${p.barcode} ${p.category} ${p.location} ${p.supplier_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, category, stockFilter]);

  function toggleSelect(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const labelProducts =
    selectedIds.length > 0 ? products.filter((p) => selectedIds.includes(p.id)) : filtered.slice(0, 6);

  async function handleDelete(product: Product) {
    try {
      setDeletingId(product.id);
      await api.deleteProduct(product.id);
      setSelectedIds((prev) => prev.filter((id) => id !== product.id));
      await onRefresh();
      onNotify(`Deleted SKU ${product.sku}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete product', 'error');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
            <MagnifyingGlass
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name, barcode, aisle..."
              aria-label="Search inventory products"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] py-1.5 pr-3 pl-9 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Categories' : c}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as 'all' | 'healthy' | 'low' | 'out')}
            aria-label="Filter by stock status"
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
          >
            <option value="all">All Stock Levels</option>
            <option value="healthy">Healthy Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={labelProducts.length === 0}
            onClick={() => setShowLabelsModal(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-slate-200 disabled:opacity-50 dark:hover:bg-slate-700"
          >
            <Barcode size={15} aria-hidden="true" />
            Print Labels {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
          </button>

          <a
            href="/api/export/csv?type=products"
            download="stockpulse-products.csv"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <DownloadSimple size={15} aria-hidden="true" />
            Export CSV
          </a>

          {canEdit ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              Add Product
            </button>
          ) : null}
        </div>
      </div>

      {/* Product Table */}
      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="w-8 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select all visible products for labels"
                  checked={filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.id))}
                  onChange={(e) =>
                    setSelectedIds(e.target.checked ? filtered.map((p) => p.id) : [])
                  }
                />
              </th>
              <th className="px-3 py-2.5 font-semibold">SKU / Product</th>
              <th className="px-3 py-2.5 font-semibold">Category</th>
              <th className="px-3 py-2.5 font-semibold">Warehouses</th>
              <th className="px-3 py-2.5 text-right font-semibold">Cost</th>
              <th className="px-3 py-2.5 text-right font-semibold">Price</th>
              <th className="px-3 py-2.5 font-semibold">Stock Status</th>
              <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                  No inventory items match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--surface-muted)]/60">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(p.id)}
                      onChange={() => toggleSelect(p.id)}
                      aria-label={`Select ${p.sku}`}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-[var(--text)]">{p.name}</div>
                    <div className="font-mono-num text-xs text-[var(--text-muted)]">
                      {p.sku} · {p.supplier_name} · {p.location}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text)]">
                      {p.category}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {(p.warehouse_stocks || []).map((ws) => (
                        <span
                          key={ws.warehouse_id}
                          className="font-mono-num rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]"
                        >
                          {ws.warehouse_code}:{ws.qty}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-xs text-[var(--text-muted)]">
                    {formatMoney(p.unit_cost, settings)}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-[var(--text)]">
                    {formatMoney(p.unit_price, settings)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StockStatusBadge qty={p.stock_qty} reorder={p.reorder_level} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setLotsProduct(p)}
                        title="Lots & Serial Numbers"
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs font-medium text-[var(--text)] hover:border-sky-600"
                      >
                        <Tag size={13} aria-hidden="true" />
                        Lots{p.lots_count ? ` (${p.lots_count})` : ''}
                      </button>
                      {canEdit ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setAdjustProduct(p)}
                            title="Restock or adjust stock"
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs font-medium text-[var(--text)] hover:border-emerald-600"
                          >
                            <ArrowsClockwise size={13} aria-hidden="true" />
                            Stock
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProduct(p)}
                            aria-label={`Edit ${p.name}`}
                            className="cursor-pointer rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                          >
                            <PencilSimple size={15} aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          disabled={deletingId === p.id}
                          onClick={() => setConfirmDeleteProduct(p)}
                          aria-label={`Delete ${p.name}`}
                          className="cursor-pointer rounded p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash size={15} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreateModal || editingProduct ? (
        <ProductFormModal
          product={editingProduct}
          suppliers={suppliers}
          onClose={() => {
            setShowCreateModal(false);
            setEditingProduct(null);
          }}
          onSaved={async (msg) => {
            setShowCreateModal(false);
            setEditingProduct(null);
            await onRefresh();
            onNotify(msg);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {activeAdjustProduct ? (
        <StockAdjustModal
          product={activeAdjustProduct}
          warehouses={warehouses}
          onClose={() => {
            setAdjustProduct(null);
            onClearExternalRestock?.();
          }}
          onSaved={async (msg) => {
            setAdjustProduct(null);
            onClearExternalRestock?.();
            await onRefresh();
            onNotify(msg);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {lotsProduct ? (
        <ProductLotsModal
          product={lotsProduct}
          warehouses={warehouses}
          canEdit={canEdit}
          onClose={() => setLotsProduct(null)}
          onAdded={async () => {
            await onRefresh();
            onNotify(`Registered lot/serial for ${lotsProduct.sku}`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {showLabelsModal ? (
        <BarcodeLabelsModal
          products={labelProducts}
          settings={settings}
          onClose={() => setShowLabelsModal(false)}
        />
      ) : null}

      {confirmDeleteProduct ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete product"
        >
          <div className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-base font-bold text-[var(--text)]">Delete Product SKU?</h3>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Remove <strong className="text-[var(--text)]">{confirmDeleteProduct.name}</strong> (
              <span className="font-mono-num">{confirmDeleteProduct.sku}</span>) from catalog? Historical
              invoices and audit logs will remain intact.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProduct(null)}
                className="cursor-pointer rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingId === confirmDeleteProduct.id}
                onClick={async () => {
                  const target = confirmDeleteProduct;
                  setConfirmDeleteProduct(null);
                  await handleDelete(target);
                }}
                className="cursor-pointer rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Delete SKU
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StockStatusBadge({ qty, reorder }: { qty: number; reorder: number }) {
  if (qty === 0) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
        <XCircle size={13} weight="fill" aria-hidden="true" />
        <span className="font-mono-num">0</span> Out
      </span>
    );
  }
  if (qty <= reorder) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        <Warning size={13} weight="fill" aria-hidden="true" />
        <span className="font-mono-num">{qty}</span> Low
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
      <CheckCircle size={13} weight="fill" aria-hidden="true" />
      <span className="font-mono-num">{qty}</span> In Stock
    </span>
  );
}

function ProductFormModal({
  product,
  suppliers,
  onClose,
  onSaved,
  onError,
}: {
  product: Product | null;
  suppliers: Supplier[];
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [sku, setSku] = useState(product?.sku || '');
  const [barcode, setBarcode] = useState(product?.barcode || '');
  const [name, setName] = useState(product?.name || '');
  const [category, setCategory] = useState(product?.category || 'Peripherals');
  const [supplierId, setSupplierId] = useState(product?.supplier_id ? String(product.supplier_id) : '');
  const [unitCost, setUnitCost] = useState(String(product?.unit_cost ?? '50'));
  const [unitPrice, setUnitPrice] = useState(String(product?.unit_price ?? '99'));
  const [stockQty, setStockQty] = useState(String(product?.stock_qty ?? '20'));
  const [reorderLevel, setReorderLevel] = useState(String(product?.reorder_level ?? '8'));
  const [location, setLocation] = useState(product?.location || 'Aisle A-01');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        sku,
        barcode,
        name,
        category,
        supplier_id: supplierId ? Number(supplierId) : null,
        unit_cost: Number(unitCost),
        unit_price: Number(unitPrice),
        reorder_level: Number(reorderLevel),
        location,
        ...(product ? {} : { stock_qty: Number(stockQty) }),
      };
      if (product) {
        await api.updateProduct(product.id, payload);
        await onSaved(`Updated product ${sku.toUpperCase()}`);
      } else {
        await api.createProduct(payload);
        await onSaved(`Added new SKU ${sku.toUpperCase()}`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={product ? 'Edit product' : 'Add product'}>
      <div className="w-full max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="text-base font-bold text-[var(--text)]">
          {product ? `Edit ${product.sku}` : 'Add New Inventory SKU'}
        </h3>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-[var(--text-muted)]">
            SKU *
            <input
              required
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="KB-PRO-88"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Barcode / UPC
            <input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="890100100199"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)] sm:col-span-2">
            Product Name *
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ergonomic Wireless Trackball"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Supplier
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            >
              <option value="">Unassigned</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Unit Cost
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Selling Price
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          {!product ? (
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Opening Stock Qty
              <input
                type="number"
                min="0"
                step="1"
                required
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
              />
            </label>
          ) : null}
          <label className="text-xs font-medium text-[var(--text-muted)]">
            Reorder Threshold
            <input
              type="number"
              min="0"
              step="1"
              required
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className={`text-xs font-medium text-[var(--text-muted)] ${product ? '' : 'sm:col-span-2'}`}>
            Warehouse Bin / Aisle
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>

          <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : product ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StockAdjustModal({
  product,
  warehouses,
  onClose,
  onSaved,
  onError,
}: {
  product: Product;
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [mode, setMode] = useState<'restock' | 'adjustment'>('restock');
  const [warehouseId, setWarehouseId] = useState(warehouses[0] ? String(warehouses[0].id) : '');
  const [delta, setDelta] = useState('10');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = Math.trunc(Number(delta));
    const qtyDelta = mode === 'restock' ? Math.abs(raw) : raw;
    if (!qtyDelta) {
      onError('Enter a non-zero quantity.');
      return;
    }
    setSaving(true);
    try {
      await api.adjustStock(product.id, {
        type: mode,
        qtyDelta,
        note,
        warehouse_id: warehouseId ? Number(warehouseId) : null,
      });
      await onSaved(`Updated stock for ${product.sku} (${qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta})`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Stock adjustment failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Adjust inventory stock">
      <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="text-base font-bold text-[var(--text)]">Stock Movement: {product.sku}</h3>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          {product.name} · Current total: <strong className="font-mono-num">{product.stock_qty}</strong> units
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('restock')}
              className={`cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold ${
                mode === 'restock'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-[var(--border)] text-[var(--text-muted)]'
              }`}
            >
              + Purchase Restock
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('adjustment');
                if (Number(delta) > 0) setDelta('-1');
              }}
              className={`cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold ${
                mode === 'adjustment'
                  ? 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-[var(--border)] text-[var(--text-muted)]'
              }`}
            >
              Audit / Write-off (+/-)
            </button>
          </div>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Warehouse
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

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            {mode === 'restock' ? 'Units Received' : 'Quantity Delta (use negative for shrinkage/damage)'}
            <input
              type="number"
              step="1"
              required
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </label>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Audit Note / PO Reference
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={mode === 'restock' ? 'PO-2026-441 supplier delivery' : 'Damaged in transit / cycle count'}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Applying...' : 'Confirm Movement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProductLotsModal({
  product,
  warehouses,
  canEdit,
  onClose,
  onAdded,
  onError,
}: {
  product: Product;
  warehouses: Warehouse[];
  canEdit: boolean;
  onClose: () => void;
  onAdded: () => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [lots, setLots] = useState<ProductLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [lotNumber, setLotNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [warehouseId, setWarehouseId] = useState(warehouses[0] ? String(warehouses[0].id) : '');
  const [qty, setQty] = useState('1');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .listProductLots(product.id)
      .then((data) => {
        if (active) setLots(data);
      })
      .catch((err) => onError(err instanceof Error ? err.message : 'Failed to load lots'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [product.id, onError]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api.createProductLot(product.id, {
        lot_number: lotNumber,
        serial_number: serialNumber,
        warehouse_id: warehouseId ? Number(warehouseId) : null,
        qty: Number(qty),
        warranty_expiry: warrantyExpiry,
      });
      setLots((prev) => [created, ...prev]);
      setLotNumber('');
      setSerialNumber('');
      setWarrantyExpiry('');
      await onAdded();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register lot/serial');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={`Lots and Serials for ${product.sku}`}>
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div>
            <p className="font-mono-num text-xs font-semibold text-emerald-600 dark:text-emerald-400">{product.sku}</p>
            <h3 className="text-base font-bold text-[var(--text)]">Lot, Batch & Serial Tracking</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded p-1 text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        {canEdit ? (
          <form onSubmit={handleAdd} className="mt-3 grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--surface-muted)] p-3 sm:grid-cols-2">
            <input
              value={lotNumber}
              onChange={(e) => setLotNumber(e.target.value)}
              placeholder="Lot / Batch # (e.g. LOT-2026-B)"
              className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            />
            <input
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Serial # (optional)"
              className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            />
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              aria-label="Lot warehouse"
              className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                aria-label="Lot quantity"
                className="font-mono-num w-20 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)]"
              />
              <input
                type="date"
                value={warrantyExpiry}
                onChange={(e) => setWarrantyExpiry(e.target.value)}
                aria-label="Warranty expiry date"
                className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 sm:col-span-2"
            >
              {saving ? 'Registering...' : '+ Register Lot / Serial'}
            </button>
          </form>
        ) : null}

        <div className="mt-4">
          {loading ? (
            <p className="text-xs text-[var(--text-muted)]">Loading lot records...</p>
          ) : lots.length === 0 ? (
            <p className="rounded border border-dashed border-[var(--border)] py-6 text-center text-xs text-[var(--text-muted)]">
              No lot or serial records logged for this SKU yet.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
                <tr>
                  <th className="py-1.5">Lot #</th>
                  <th className="py-1.5">Serial #</th>
                  <th className="py-1.5">Warehouse</th>
                  <th className="py-1.5 text-right">Qty</th>
                  <th className="py-1.5 text-right">Warranty Exp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {lots.map((l) => (
                  <tr key={l.id}>
                    <td className="font-mono-num py-2">{l.lot_number || '—'}</td>
                    <td className="font-mono-num py-2 font-semibold">{l.serial_number || '—'}</td>
                    <td className="py-2 text-[var(--text-muted)]">{l.warehouse_name}</td>
                    <td className="font-mono-num py-2 text-right">{l.qty}</td>
                    <td className="font-mono-num py-2 text-right text-[var(--text-muted)]">
                      {l.warranty_expiry || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
