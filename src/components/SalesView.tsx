import { useMemo, useState } from 'react';
import { MagnifyingGlass, DownloadSimple, Receipt, CheckCircle, XCircle, WarningCircle } from '@phosphor-icons/react';
import type { SaleDetail, SaleSummary, StaffRole, SystemSettings } from '../types';
import { api } from '../api';
import { formatMoney } from '../utils/format';
import { ReceiptModal } from './ReceiptModal';

interface SalesViewProps {
  sales: SaleSummary[];
  settings: SystemSettings;
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SalesView({ sales, settings, userRole, onRefresh, onNotify }: SalesViewProps) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'completed' | 'partial_refund' | 'refunded'>('all');
  const [selectedSale, setSelectedSale] = useState<SaleDetail | null>(null);
  const canRefund = userRole === 'admin' || userRole === 'manager';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (status !== 'all' && s.status !== status) return false;
      if (q) {
        const hay = `${s.invoice_no} ${s.customer_name} ${s.payment_method} ${s.performed_by}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sales, search, status]);

  async function openReceipt(id: number) {
    try {
      const detail = await api.getSale(id);
      setSelectedSale(detail);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load invoice', 'error');
    }
  }

  async function handleRefund(
    id: number,
    payload?: {
      reason?: string;
      items?: Array<{ sale_item_id: number; qty: number; disposition: 'restock' | 'damaged' }>;
    }
  ) {
    try {
      const updated = await api.refundSale(id, payload);
      setSelectedSale(updated);
      await onRefresh();
      onNotify(
        updated.status === 'partial_refund'
          ? `Processed partial return for ${updated.invoice_no}`
          : `Refunded ${updated.invoice_no} and restored stock`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Refund failed', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <MagnifyingGlass
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, cashier..."
              aria-label="Search sales invoices"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] py-1.5 pr-3 pl-9 text-sm text-[var(--text)]"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'all' | 'completed' | 'partial_refund' | 'refunded')}
            aria-label="Filter by invoice status"
            className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="partial_refund">Partial Return</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>

        <a
          href="/api/export/csv?type=sales"
          download="stockpulse-sales.csv"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          <DownloadSimple size={15} aria-hidden="true" />
          Export Sales CSV
        </a>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Invoice</th>
              <th className="px-3 py-2.5 font-semibold">Customer</th>
              <th className="px-3 py-2.5 font-semibold">Payment / Cashier</th>
              <th className="px-3 py-2.5 text-right font-semibold">Items</th>
              <th className="px-3 py-2.5 text-right font-semibold">Total</th>
              <th className="px-3 py-2.5 text-right font-semibold">Profit</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-4 py-2.5 text-right font-semibold">Receipt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                  No invoices match your filter.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="hover:bg-[var(--surface-muted)]/60">
                  <td className="px-4 py-2.5">
                    <div className="font-mono-num font-semibold text-[var(--text)]">{s.invoice_no}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">{s.created_at}</div>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-[var(--text)]">{s.customer_name}</td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
                    <div className="font-medium text-[var(--text)]">{s.payment_method}</div>
                    <div>{s.performed_by}</div>
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right">{s.items_count ?? '-'}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-[var(--text)]">
                    {formatMoney(s.total, settings)}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-xs text-emerald-600 dark:text-emerald-400">
                    {formatMoney(s.profit, settings)}
                  </td>
                  <td className="px-3 py-2.5">
                    {s.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CheckCircle size={13} weight="fill" aria-hidden="true" />
                        Completed
                      </span>
                    ) : s.status === 'partial_refund' ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        <WarningCircle size={13} weight="fill" aria-hidden="true" />
                        Partial Return
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                        <XCircle size={13} weight="fill" aria-hidden="true" />
                        Refunded
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => void openReceipt(s.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] hover:border-emerald-600"
                    >
                      <Receipt size={14} aria-hidden="true" />
                      View
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedSale ? (
        <ReceiptModal
          sale={selectedSale}
          settings={settings}
          canRefund={canRefund}
          onClose={() => setSelectedSale(null)}
          onRefund={handleRefund}
        />
      ) : null}
    </div>
  );
}
