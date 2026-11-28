import { useState } from 'react';
import { Plus, Lightning, Package, PaperPlaneRight, X, Check } from '@phosphor-icons/react';
import type {
  Product,
  PurchaseOrder,
  PurchaseOrderDetail,
  StaffRole,
  Supplier,
  SystemSettings,
  Warehouse,
} from '../types';
import { api } from '../api';
import { formatMoney } from '../utils/format';

interface PurchaseOrdersViewProps {
  purchaseOrders: PurchaseOrder[];
  products: Product[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  settings: SystemSettings;
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function PurchaseOrdersView({
  purchaseOrders,
  products,
  suppliers,
  warehouses,
  settings,
  userRole,
  onRefresh,
  onNotify,
}: PurchaseOrdersViewProps) {
  const canManage = userRole === 'admin' || userRole === 'manager';
  const [selectedPo, setSelectedPo] = useState<PurchaseOrderDetail | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [autoDrafting, setAutoDrafting] = useState(false);

  async function handleAutoDraft() {
    setAutoDrafting(true);
    try {
      const created = await api.autoDraftPOs();
      await onRefresh();
      if (created.length === 0) {
        onNotify('No unaddressed low-stock SKUs need draft POs.');
      } else {
        onNotify(`Auto-drafted ${created.length} purchase order(s) for low-stock SKUs.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-draft failed', 'error');
    } finally {
      setAutoDrafting(false);
    }
  }

  async function openPo(id: number) {
    try {
      const detail = await api.getPurchaseOrder(id);
      setSelectedPo(detail);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load PO', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text)]">Purchase Orders & Replenishment</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Draft supplier POs automatically from low-stock thresholds and receive shipments partially or in full.
          </p>
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={autoDrafting}
              onClick={handleAutoDraft}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <Lightning size={14} weight="fill" aria-hidden="true" />
              {autoDrafting ? 'Generating...' : 'Auto-Draft Low Stock POs'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              New Purchase Order
            </button>
          </div>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-2.5 font-semibold">PO #</th>
              <th className="px-3 py-2.5 font-semibold">Supplier</th>
              <th className="px-3 py-2.5 font-semibold">Destination</th>
              <th className="px-3 py-2.5 font-semibold">Expected</th>
              <th className="px-3 py-2.5 text-right font-semibold">Received / Ordered</th>
              <th className="px-3 py-2.5 text-right font-semibold">Total Cost</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {purchaseOrders.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                  No purchase orders yet. Use Auto-Draft Low Stock POs or create one manually.
                </td>
              </tr>
            ) : (
              purchaseOrders.map((po) => (
                <tr key={po.id} className="hover:bg-[var(--surface-muted)]/60">
                  <td className="px-4 py-2.5">
                    <div className="font-mono-num font-semibold text-[var(--text)]">{po.po_number}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">By {po.performed_by}</div>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-[var(--text)]">{po.supplier_name}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">{po.warehouse_name}</td>
                  <td className="font-mono-num px-3 py-2.5 text-xs text-[var(--text-muted)]">{po.expected_date || '—'}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-xs">
                    {po.total_received ?? 0} / {po.total_ordered ?? 0}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-[var(--text)]">
                    {formatMoney(po.total_cost, settings)}
                  </td>
                  <td className="px-3 py-2.5">
                    <PoStatusBadge status={po.status} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => void openPo(po.id)}
                      className="cursor-pointer rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] hover:border-emerald-600"
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreateModal ? (
        <CreatePoModal
          products={products}
          suppliers={suppliers}
          warehouses={warehouses}
          settings={settings}
          onClose={() => setShowCreateModal(false)}
          onCreated={async (po) => {
            setShowCreateModal(false);
            await onRefresh();
            onNotify(`Created ${po.po_number}`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {selectedPo ? (
        <PoDetailModal
          po={selectedPo}
          warehouses={warehouses}
          settings={settings}
          canManage={canManage}
          onClose={() => setSelectedPo(null)}
          onUpdated={async (updated, msg) => {
            setSelectedPo(updated);
            await onRefresh();
            onNotify(msg);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}
    </div>
  );
}

function PoStatusBadge({ status }: { status: PurchaseOrder['status'] }) {
  const styles: Record<PurchaseOrder['status'], string> = {
    draft: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200',
    ordered: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    partial: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    received: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    cancelled: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  };
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${styles[status]}`}>
      {status}
    </span>
  );
}

function CreatePoModal({
  products,
  suppliers,
  warehouses,
  settings,
  onClose,
  onCreated,
  onError,
}: {
  products: Product[];
  suppliers: Supplier[];
  warehouses: Warehouse[];
  settings: SystemSettings;
  onClose: () => void;
  onCreated: (po: PurchaseOrderDetail) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [supplierId, setSupplierId] = useState(suppliers[0] ? String(suppliers[0].id) : '');
  const [warehouseId, setWarehouseId] = useState(warehouses[0] ? String(warehouses[0].id) : '');
  const [status, setStatus] = useState<'draft' | 'ordered'>('ordered');
  const [notes, setNotes] = useState('');
  const [selectedProdId, setSelectedProdId] = useState(products[0] ? String(products[0].id) : '');
  const [qty, setQty] = useState('10');
  const [lines, setLines] = useState<Array<{ product: Product; qty_ordered: number }>>([]);
  const [saving, setSaving] = useState(false);

  function addLine() {
    const prod = products.find((p) => p.id === Number(selectedProdId));
    const q = Math.trunc(Number(qty));
    if (!prod || q <= 0) return;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === prod.id);
      if (idx === -1) return [...prev, { product: prod, qty_ordered: q }];
      return prev.map((l, i) => (i === idx ? { ...l, qty_ordered: l.qty_ordered + q } : l));
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) {
      onError('Add at least one SKU to the purchase order.');
      return;
    }
    setSaving(true);
    try {
      const po = await api.createPurchaseOrder({
        supplier_id: supplierId ? Number(supplierId) : null,
        warehouse_id: warehouseId ? Number(warehouseId) : null,
        status,
        notes,
        items: lines.map((l) => ({
          product_id: l.product.id,
          qty_ordered: l.qty_ordered,
          unit_cost: l.product.unit_cost,
        })),
      });
      await onCreated(po);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create PO');
    } finally {
      setSaving(false);
    }
  }

  const totalCost = lines.reduce((s, l) => s + l.product.unit_cost * l.qty_ordered, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="New Purchase Order">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text)]">Create Purchase Order</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded p-1 text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Supplier
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.lead_time_days}d)
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[var(--text-muted)]">
              Receiving Warehouse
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
              Initial Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'ordered')}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                <option value="ordered">Ordered (Sent)</option>
                <option value="draft">Draft</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-2 rounded border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
            <label className="min-w-[200px] flex-1 text-xs font-medium text-[var(--text-muted)]">
              Product SKU
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Cost {formatMoney(p.unit_cost, settings)})
                  </option>
                ))}
              </select>
            </label>
            <label className="w-24 text-xs font-medium text-[var(--text-muted)]">
              Qty
              <input
                type="number"
                min="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--text)]"
              />
            </label>
            <button
              type="button"
              onClick={addLine}
              className="cursor-pointer rounded bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-600"
            >
              + Add Line
            </button>
          </div>

          {lines.length > 0 ? (
            <div className="rounded border border-[var(--border)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-1.5">SKU</th>
                    <th className="px-3 py-1.5 text-right">Qty</th>
                    <th className="px-3 py-1.5 text-right">Line Cost</th>
                    <th className="px-3 py-1.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {lines.map((l) => (
                    <tr key={l.product.id}>
                      <td className="px-3 py-1.5">
                        <span className="font-mono-num font-semibold">{l.product.sku}</span> · {l.product.name}
                      </td>
                      <td className="font-mono-num px-3 py-1.5 text-right">{l.qty_ordered}</td>
                      <td className="font-mono-num px-3 py-1.5 text-right">
                        {formatMoney(l.product.unit_cost * l.qty_ordered, settings)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((p) => p.filter((x) => x.product.id !== l.product.id))}
                          className="cursor-pointer text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-between border-t border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold">
                <span>PO Total Cost</span>
                <span className="font-mono-num">{formatMoney(totalCost, settings)}</span>
              </div>
            </div>
          ) : null}

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Supplier note or shipping instructions..."
            className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
          />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="cursor-pointer rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PoDetailModal({
  po,
  warehouses,
  settings,
  canManage,
  onClose,
  onUpdated,
  onError,
}: {
  po: PurchaseOrderDetail;
  warehouses: Warehouse[];
  settings: SystemSettings;
  canManage: boolean;
  onClose: () => void;
  onUpdated: (po: PurchaseOrderDetail, msg: string) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [warehouseId, setWarehouseId] = useState(String(po.warehouse_id || warehouses[0]?.id || ''));
  const [receiveMap, setReceiveMap] = useState<Record<number, number>>(() =>
    Object.fromEntries(po.items.map((i) => [i.id, Math.max(0, i.qty_ordered - i.qty_received)]))
  );
  const [busy, setBusy] = useState(false);

  const canReceive = canManage && ['draft', 'ordered', 'partial'].includes(po.status);

  async function handleStatus(status: 'ordered' | 'cancelled') {
    setBusy(true);
    try {
      const updated = await api.updatePoStatus(po.id, status);
      await onUpdated(updated, `${po.po_number} marked ${status}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleReceive() {
    const items = Object.entries(receiveMap)
      .map(([item_id, qty]) => ({ item_id: Number(item_id), qty: Math.trunc(Number(qty)) }))
      .filter((x) => x.qty > 0);
    if (items.length === 0) {
      onError('Enter at least 1 unit to receive.');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.receivePo(po.id, {
        warehouse_id: warehouseId ? Number(warehouseId) : null,
        items,
      });
      setReceiveMap(Object.fromEntries(updated.items.map((i) => [i.id, Math.max(0, i.qty_ordered - i.qty_received)])));
      await onUpdated(updated, `Received shipment for ${po.po_number}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Receive failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={`Purchase Order ${po.po_number}`}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between border-b border-[var(--border)] pb-3">
          <div>
            <p className="font-mono-num text-xs font-semibold text-emerald-600 dark:text-emerald-400">{po.po_number}</p>
            <h3 className="text-lg font-bold text-[var(--text)]">{po.supplier_name}</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Expected: {po.expected_date || '—'} · Total: {formatMoney(po.total_cost, settings)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PoStatusBadge status={po.status} />
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded p-1 text-[var(--text-muted)]">
              <X size={18} />
            </button>
          </div>
        </div>

        {po.notes ? <p className="mt-2 text-xs text-[var(--text-muted)]">Notes: {po.notes}</p> : null}

        {canReceive ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--surface-muted)] px-3 py-2 text-xs">
            <span className="font-medium text-[var(--text)]">Receive Into Warehouse:</span>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              aria-label="Receiving warehouse"
              className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <table className="mt-4 w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
            <tr>
              <th className="py-1.5 font-semibold">SKU / Item</th>
              <th className="py-1.5 text-right font-semibold">Ordered</th>
              <th className="py-1.5 text-right font-semibold">Received</th>
              <th className="py-1.5 text-right font-semibold">Unit Cost</th>
              {canReceive ? <th className="py-1.5 text-right font-semibold">Receive Now</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {po.items.map((item) => {
              const remaining = Math.max(0, item.qty_ordered - item.qty_received);
              return (
                <tr key={item.id}>
                  <td className="py-2 pr-2">
                    <div className="font-medium text-[var(--text)]">{item.product_name}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">{item.sku}</div>
                  </td>
                  <td className="font-mono-num py-2 text-right">{item.qty_ordered}</td>
                  <td className="font-mono-num py-2 text-right">{item.qty_received}</td>
                  <td className="font-mono-num py-2 text-right">{formatMoney(item.unit_cost, settings)}</td>
                  {canReceive ? (
                    <td className="py-2 text-right">
                      <input
                        type="number"
                        min={0}
                        max={remaining}
                        disabled={remaining === 0}
                        value={receiveMap[item.id] ?? 0}
                        onChange={(e) =>
                          setReceiveMap((prev) => ({
                            ...prev,
                            [item.id]: Math.min(remaining, Math.max(0, Number(e.target.value) || 0)),
                          }))
                        }
                        aria-label={`Receive quantity for ${item.sku}`}
                        className="font-mono-num w-16 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-right text-xs disabled:opacity-40"
                      />
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {canManage && po.status === 'draft' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStatus('ordered')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <PaperPlaneRight size={14} aria-hidden="true" />
                Submit to Supplier
              </button>
            ) : null}
            {canManage && ['draft', 'ordered'].includes(po.status) ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStatus('cancelled')}
                className="cursor-pointer rounded border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
              >
                Cancel PO
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {canReceive ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReceive()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Package size={14} aria-hidden="true" />
                {busy ? 'Receiving...' : 'Receive Selected Qty'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border)] px-3 py-1.5 text-xs font-semibold"
            >
              <Check size={14} aria-hidden="true" />
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
