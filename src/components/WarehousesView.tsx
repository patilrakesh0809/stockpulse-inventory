import { useState } from 'react';
import { ArrowsLeftRight, Buildings, Plus, X } from '@phosphor-icons/react';
import type { Product, StaffRole, Warehouse, WarehouseTransfer } from '../types';
import { api } from '../api';

interface WarehousesViewProps {
  warehouses: Warehouse[];
  transfers: WarehouseTransfer[];
  products: Product[];
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function WarehousesView({
  warehouses,
  transfers,
  products,
  userRole,
  onRefresh,
  onNotify,
}: WarehousesViewProps) {
  const canManage = userRole === 'admin' || userRole === 'manager';
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showWhModal, setShowWhModal] = useState(false);

  return (
    <div className="space-y-4">
      {/* Warehouse Summary Cards */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--text)]">Multi-Warehouse Locations</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Track SKU distribution across distribution hubs and transfer inventory atomically.
          </p>
        </div>
        <div className="flex gap-2">
          {userRole === 'admin' ? (
            <button
              type="button"
              onClick={() => setShowWhModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              Add Warehouse
            </button>
          ) : null}
          {canManage ? (
            <button
              type="button"
              onClick={() => setShowTransferModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <ArrowsLeftRight size={14} weight="bold" aria-hidden="true" />
              Transfer Stock
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {warehouses.map((w) => (
          <div key={w.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Buildings size={18} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">{w.name}</h3>
                  <p className="font-mono-num text-xs text-[var(--text-muted)]">{w.code}</p>
                </div>
              </div>
              {w.is_default ? (
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Primary
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">{w.address || '—'}</p>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2 text-xs">
              <span>
                <strong className="font-mono-num">{w.total_units}</strong> units
              </span>
              <span className="text-[var(--text-muted)]">
                <strong className="font-mono-num text-[var(--text)]">{w.stocked_skus}</strong> active SKUs
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Per-Warehouse SKU Breakdown Matrix */}
      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] px-4 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            SKU Balance by Warehouse
          </h3>
        </div>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-2 font-semibold">SKU / Product</th>
              {warehouses.map((w) => (
                <th key={w.id} className="font-mono-num px-3 py-2 text-right font-semibold">
                  {w.code}
                </th>
              ))}
              <th className="px-4 py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {products.map((p) => {
              const map = new Map((p.warehouse_stocks || []).map((ws) => [ws.warehouse_id, ws.qty]));
              return (
                <tr key={p.id} className="hover:bg-[var(--surface-muted)]/60">
                  <td className="px-4 py-2">
                    <span className="font-mono-num font-semibold text-[var(--text)]">{p.sku}</span>
                    <span className="ml-2 text-[var(--text-muted)]">{p.name}</span>
                  </td>
                  {warehouses.map((w) => (
                    <td key={w.id} className="font-mono-num px-3 py-2 text-right">
                      {map.get(w.id) ?? 0}
                    </td>
                  ))}
                  <td className="font-mono-num px-4 py-2 text-right font-bold text-[var(--text)]">
                    {p.stock_qty}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent Transfers */}
      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] px-4 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Inter-Warehouse Transfer History
          </h3>
        </div>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-2 font-semibold">Transfer #</th>
              <th className="px-3 py-2 font-semibold">SKU / Product</th>
              <th className="px-3 py-2 font-semibold">Route</th>
              <th className="px-3 py-2 text-right font-semibold">Qty</th>
              <th className="px-3 py-2 font-semibold">By</th>
              <th className="px-4 py-2 font-semibold">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {transfers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-[var(--text-muted)]">
                  No inter-warehouse transfers recorded yet.
                </td>
              </tr>
            ) : (
              transfers.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono-num px-4 py-2 font-semibold">{t.transfer_no}</td>
                  <td className="px-3 py-2">
                    <span className="font-mono-num font-semibold">{t.sku}</span> · {t.product_name}
                  </td>
                  <td className="font-mono-num px-3 py-2">
                    {t.from_warehouse_code} → {t.to_warehouse_code}
                  </td>
                  <td className="font-mono-num px-3 py-2 text-right font-semibold">{t.qty}</td>
                  <td className="px-3 py-2 text-[var(--text-muted)]">{t.performed_by}</td>
                  <td className="px-4 py-2 text-[var(--text-muted)]">{t.note || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showTransferModal ? (
        <TransferModal
          warehouses={warehouses}
          products={products}
          onClose={() => setShowTransferModal(false)}
          onDone={async (t) => {
            setShowTransferModal(false);
            await onRefresh();
            onNotify(`Transferred ${t.qty} × ${t.sku} (${t.from_warehouse_code} → ${t.to_warehouse_code})`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {showWhModal ? (
        <AddWarehouseModal
          onClose={() => setShowWhModal(false)}
          onDone={async (w) => {
            setShowWhModal(false);
            await onRefresh();
            onNotify(`Created warehouse ${w.code}`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}
    </div>
  );
}

function TransferModal({
  warehouses,
  products,
  onClose,
  onDone,
  onError,
}: {
  warehouses: Warehouse[];
  products: Product[];
  onClose: () => void;
  onDone: (t: WarehouseTransfer) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [productId, setProductId] = useState(products[0] ? String(products[0].id) : '');
  const [fromId, setFromId] = useState(warehouses[0] ? String(warehouses[0].id) : '');
  const [toId, setToId] = useState(warehouses[1] ? String(warehouses[1].id) : warehouses[0] ? String(warehouses[0].id) : '');
  const [qty, setQty] = useState('2');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedProduct = products.find((p) => p.id === Number(productId));
  const availFrom = selectedProduct?.warehouse_stocks?.find((ws) => ws.warehouse_id === Number(fromId))?.qty ?? 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const t = await api.createTransfer({
        product_id: Number(productId),
        from_warehouse_id: Number(fromId),
        to_warehouse_id: Number(toId),
        qty: Number(qty),
        note,
      });
      await onDone(t);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Transfer Stock">
      <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text)]">Inter-Warehouse Stock Transfer</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded p-1 text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Product SKU
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-[var(--text-muted)]">
              From ({availFrom} avail)
              <select
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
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
              To Warehouse
              <select
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Transfer Quantity
            <input
              type="number"
              min={1}
              max={Math.max(1, availFrom)}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reason / manifest ref..."
            className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="cursor-pointer rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || availFrom <= 0}
              className="cursor-pointer rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Transferring...' : 'Execute Transfer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddWarehouseModal({
  onClose,
  onDone,
  onError,
}: {
  onClose: () => void;
  onDone: (w: Warehouse) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const w = await api.createWarehouse({ code, name, address });
      await onDone(w);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create warehouse');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Add Warehouse">
      <div className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="text-base font-bold text-[var(--text)]">Add Warehouse Location</h3>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Code *
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="WH-EAST"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Warehouse Name *
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="East Coast Depot"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Address
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="120 Freight Rd, Newark NJ"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="cursor-pointer rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="cursor-pointer rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white">
              {saving ? 'Saving...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
