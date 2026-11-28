import { useState } from 'react';
import { Printer, X, ArrowCounterClockwise } from '@phosphor-icons/react';
import type { SaleDetail, SystemSettings } from '../types';
import { formatMoney } from '../utils/format';

export function ReceiptModal({
  sale,
  settings,
  canRefund = true,
  onClose,
  onRefund,
}: {
  sale: SaleDetail;
  settings: SystemSettings;
  canRefund?: boolean;
  onClose: () => void;
  onRefund?: (
    id: number,
    payload?: {
      reason?: string;
      items?: Array<{ sale_item_id: number; qty: number; disposition: 'restock' | 'damaged' }>;
    }
  ) => Promise<void>;
}) {
  const [refunding, setRefunding] = useState(false);
  const [partialMode, setPartialMode] = useState(false);
  const [reason, setReason] = useState('');
  const [returnMap, setReturnMap] = useState<
    Record<number, { qty: number; disposition: 'restock' | 'damaged' }>
  >(() =>
    Object.fromEntries(
      sale.items.map((it) => [it.id, { qty: 0, disposition: 'restock' }])
    )
  );

  const hasReturnable = sale.items.some((it) => it.qty - it.qty_refunded > 0);

  async function handleFullRefund() {
    if (!onRefund) return;
    setRefunding(true);
    try {
      await onRefund(sale.id, { reason: reason.trim() || 'Full invoice refund' });
    } finally {
      setRefunding(false);
    }
  }

  async function handlePartialRefund() {
    if (!onRefund) return;
    const items = Object.entries(returnMap)
      .map(([sale_item_id, v]) => ({
        sale_item_id: Number(sale_item_id),
        qty: Math.trunc(Number(v.qty)),
        disposition: v.disposition,
      }))
      .filter((x) => x.qty > 0);

    if (items.length === 0) return;
    setRefunding(true);
    try {
      await onRefund(sale.id, { reason: reason.trim() || 'Partial return', items });
      setPartialMode(false);
    } finally {
      setRefunding(false);
    }
  }

  const badgeStyle =
    sale.status === 'completed'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
      : sale.status === 'partial_refund'
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
      : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice ${sale.invoice_no}`}
    >
      <div className="print-only-area max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <p className="font-mono-num text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {sale.invoice_no}
            </p>
            <h3 className="text-lg font-bold text-[var(--text)]">{settings.company_name} — Invoice</h3>
            <p className="text-xs text-[var(--text-muted)]">
              {sale.created_at} · {sale.payment_method} · Cashier: {sale.performed_by}
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}>
              {sale.status.replace('_', ' ').toUpperCase()}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="cursor-pointer rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="mt-3 text-xs text-[var(--text-muted)]">
          Customer: <strong className="text-[var(--text)]">{sale.customer_name}</strong>
          {sale.notes ? <p className="mt-1">Notes: {sale.notes}</p> : null}
        </div>

        <table className="mt-4 w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
            <tr>
              <th className="py-1.5 font-semibold">Item</th>
              <th className="py-1.5 text-right font-semibold">Qty</th>
              <th className="py-1.5 text-right font-semibold">Unit</th>
              <th className="py-1.5 text-right font-semibold">Disc</th>
              <th className="py-1.5 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {sale.items.map((item) => {
              const returnable = Math.max(0, item.qty - item.qty_refunded);
              const rState = returnMap[item.id] || { qty: 0, disposition: 'restock' as const };
              return (
                <tr key={item.id}>
                  <td className="py-2 pr-2">
                    <div className="font-medium text-[var(--text)]">{item.product_name}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {item.sku}
                      {item.qty_refunded > 0 ? ` · ${item.qty_refunded} returned` : ''}
                    </div>
                    {partialMode && returnable > 0 ? (
                      <div className="no-print mt-1.5 flex flex-wrap items-center gap-2 rounded bg-[var(--surface-muted)] p-1.5">
                        <label className="flex items-center gap-1 text-[11px]">
                          Return:
                          <input
                            type="number"
                            min={0}
                            max={returnable}
                            value={rState.qty}
                            onChange={(e) =>
                              setReturnMap((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...rState,
                                  qty: Math.min(returnable, Math.max(0, Number(e.target.value) || 0)),
                                },
                              }))
                            }
                            aria-label={`Return qty for ${item.sku}`}
                            className="font-mono-num w-12 rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-right"
                          />
                        </label>
                        <select
                          value={rState.disposition}
                          onChange={(e) =>
                            setReturnMap((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...rState,
                                disposition: e.target.value as 'restock' | 'damaged',
                              },
                            }))
                          }
                          aria-label={`Return disposition for ${item.sku}`}
                          className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="restock">Restock to Shelf</option>
                          <option value="damaged">Damaged (Scrap)</option>
                        </select>
                      </div>
                    ) : null}
                  </td>
                  <td className="font-mono-num py-2 text-right">{item.qty}</td>
                  <td className="font-mono-num py-2 text-right">{formatMoney(item.unit_price, settings)}</td>
                  <td className="font-mono-num py-2 text-right text-emerald-600 dark:text-emerald-400">
                    {item.discount_amount > 0 ? `-${formatMoney(item.discount_amount, settings)}` : '—'}
                  </td>
                  <td className="font-mono-num py-2 text-right font-semibold">{formatMoney(item.line_total, settings)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {partialMode ? (
          <div className="no-print mt-3 rounded border border-amber-300 bg-amber-50/70 p-2.5 dark:border-amber-800 dark:bg-amber-950/30">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Return reason (e.g. wrong size, defective port)..."
              className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
            />
          </div>
        ) : null}

        <div className="mt-4 space-y-1 border-t border-[var(--border)] pt-3 text-xs">
          <div className="flex justify-between text-[var(--text-muted)]">
            <span>Subtotal</span>
            <span className="font-mono-num">{formatMoney(sale.subtotal, settings)}</span>
          </div>
          {sale.discount > 0 ? (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>Order Discount</span>
              <span className="font-mono-num">-{formatMoney(sale.discount, settings)}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-[var(--text-muted)]">
            <span>Tax</span>
            <span className="font-mono-num">{formatMoney(sale.tax, settings)}</span>
          </div>
          <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-bold text-[var(--text)]">
            <span>Total Paid</span>
            <span className="font-mono-num">{formatMoney(sale.total, settings)}</span>
          </div>
          {sale.payment_splits && sale.payment_splits.length > 1 ? (
            <div className="pt-1 text-[11px] text-[var(--text-muted)]">
              Split Tenders:{' '}
              {sale.payment_splits.map((s) => `${s.method}: ${formatMoney(s.amount, settings)}`).join(' · ')}
            </div>
          ) : null}
        </div>

        <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-2">
          {sale.status !== 'refunded' && hasReturnable && onRefund && canRefund ? (
            <div className="flex flex-wrap gap-2">
              {partialMode ? (
                <>
                  <button
                    type="button"
                    disabled={refunding}
                    onClick={() => void handlePartialRefund()}
                    className="cursor-pointer rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {refunding ? 'Processing...' : 'Confirm Selected Return'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartialMode(false)}
                    className="cursor-pointer rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPartialMode(true)}
                    className="cursor-pointer rounded-md border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/40"
                  >
                    Partial Return
                  </button>
                  <button
                    type="button"
                    disabled={refunding}
                    onClick={() => void handleFullRefund()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40"
                  >
                    <ArrowCounterClockwise size={14} aria-hidden="true" />
                    {refunding ? 'Refunding...' : 'Refund & Restock'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <Printer size={14} aria-hidden="true" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 dark:bg-emerald-600 dark:hover:bg-emerald-700"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
