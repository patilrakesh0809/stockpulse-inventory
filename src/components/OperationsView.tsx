import { useState } from 'react';
import { DownloadSimple, Plus, Users, Truck, ClockCounterClockwise } from '@phosphor-icons/react';
import type { Customer, StaffRole, StockMovement, Supplier, SystemSettings } from '../types';
import { api } from '../api';
import { formatMoney } from '../utils/format';

interface OperationsViewProps {
  movements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  settings: SystemSettings;
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function OperationsView({
  movements,
  customers,
  suppliers,
  settings,
  userRole,
  onRefresh,
  onNotify,
}: OperationsViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'customers' | 'suppliers'>('ledger');
  const [showCustModal, setShowCustModal] = useState(false);
  const [showSuppModal, setShowSuppModal] = useState(false);
  const canManageSuppliers = userRole === 'admin' || userRole === 'manager';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Operations sections">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'ledger'}
            onClick={() => setSubTab('ledger')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'ledger'
                ? 'bg-slate-800 text-white dark:bg-emerald-600'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
            }`}
          >
            <ClockCounterClockwise size={15} aria-hidden="true" />
            Stock Audit Ledger ({movements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'customers'}
            onClick={() => setSubTab('customers')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'customers'
                ? 'bg-slate-800 text-white dark:bg-emerald-600'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
            }`}
          >
            <Users size={15} aria-hidden="true" />
            Customers ({customers.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'suppliers'}
            onClick={() => setSubTab('suppliers')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'suppliers'
                ? 'bg-slate-800 text-white dark:bg-emerald-600'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'
            }`}
          >
            <Truck size={15} aria-hidden="true" />
            Suppliers ({suppliers.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'ledger' ? (
            <a
              href="/api/export/csv?type=movements"
              download="stockpulse-movements.csv"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
            >
              <DownloadSimple size={15} aria-hidden="true" />
              Export Ledger CSV
            </a>
          ) : null}
          {subTab === 'customers' ? (
            <button
              type="button"
              onClick={() => setShowCustModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              Add Customer
            </button>
          ) : null}
          {subTab === 'suppliers' && canManageSuppliers ? (
            <button
              type="button"
              onClick={() => setShowSuppModal(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              Add Supplier
            </button>
          ) : null}
        </div>
      </div>

      {subTab === 'ledger' ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[840px] text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                <th className="px-3 py-2.5 font-semibold">WH</th>
                <th className="px-3 py-2.5 font-semibold">SKU / Product</th>
                <th className="px-3 py-2.5 font-semibold">Type</th>
                <th className="px-3 py-2.5 text-right font-semibold">Delta</th>
                <th className="px-3 py-2.5 text-right font-semibold">Balance</th>
                <th className="px-3 py-2.5 font-semibold">Reference / Staff</th>
                <th className="px-4 py-2.5 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {movements.map((m) => (
                <tr key={m.id} className="hover:bg-[var(--surface-muted)]/60">
                  <td className="font-mono-num px-4 py-2 text-xs text-[var(--text-muted)]">{m.created_at}</td>
                  <td className="font-mono-num px-3 py-2 text-xs text-[var(--text-muted)]">
                    {m.warehouse_code || 'MAIN'}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-[var(--text)]">{m.product_name}</div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">{m.sku}</div>
                  </td>
                  <td className="px-3 py-2">
                    <span className="whitespace-nowrap rounded bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold uppercase text-[var(--text)]">
                      {m.type.replace('_', ' ')}
                    </span>
                  </td>
                  <td
                    className={`font-mono-num px-3 py-2 text-right font-semibold ${
                      m.qty_delta > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : m.qty_delta < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}
                  </td>
                  <td className="font-mono-num px-3 py-2 text-right font-semibold text-[var(--text)]">
                    {m.balance_after}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <div className="font-mono-num text-[var(--text)]">{m.reference}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{m.performed_by}</div>
                  </td>
                  <td className="px-4 py-2 text-xs text-[var(--text-muted)]">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {subTab === 'customers' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {customers.map((c) => (
            <div key={c.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">{c.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">{c.company || 'Individual Account'}</p>
                </div>
                <span className="font-mono-num rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {formatMoney(c.total_spent, settings)}
                </span>
              </div>
              <div className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                <p>Email: {c.email || '—'}</p>
                <p>Phone: {c.phone || '—'}</p>
                <p className="font-mono-num pt-1 text-[var(--text)]">Orders: {c.orders_count}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {subTab === 'suppliers' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">{s.name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">Contact: {s.contact_name || '—'}</p>
                </div>
                <span className="font-mono-num rounded bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text)]">
                  {s.lead_time_days}d lead
                </span>
              </div>
              <div className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                <p>Email: {s.email || '—'}</p>
                <p>Phone: {s.phone || '—'}</p>
                <p className="font-mono-num pt-1 text-[var(--text)]">Linked SKUs: {s.products_count}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {showCustModal ? (
        <QuickEntityModal
          title="Add Customer"
          fields={[
            { key: 'name', label: 'Full Name *', required: true },
            { key: 'company', label: 'Company' },
            { key: 'email', label: 'Email', type: 'email' },
            { key: 'phone', label: 'Phone' },
          ]}
          onClose={() => setShowCustModal(false)}
          onSubmit={async (values) => {
            await api.createCustomer(values);
            setShowCustModal(false);
            await onRefresh();
            onNotify(`Added customer ${values.name}`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}

      {showSuppModal ? (
        <QuickEntityModal
          title="Add Supplier"
          fields={[
            { key: 'name', label: 'Supplier Name *', required: true },
            { key: 'contact_name', label: 'Contact Person' },
            { key: 'email', label: 'Email', type: 'email' },
            { key: 'phone', label: 'Phone' },
            { key: 'lead_time_days', label: 'Lead Time (days)', type: 'number', defaultValue: '5' },
          ]}
          onClose={() => setShowSuppModal(false)}
          onSubmit={async (values) => {
            await api.createSupplier(values);
            setShowSuppModal(false);
            await onRefresh();
            onNotify(`Added supplier ${values.name}`);
          }}
          onError={(err) => onNotify(err, 'error')}
        />
      ) : null}
    </div>
  );
}

function QuickEntityModal({
  title,
  fields,
  onClose,
  onSubmit,
  onError,
}: {
  title: string;
  fields: Array<{ key: string; label: string; required?: boolean; type?: string; defaultValue?: string }>;
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onError: (msg: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.defaultValue || '']))
  );
  const [saving, setSaving] = useState(false);

  async function handleForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit(values);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="text-base font-bold text-[var(--text)]">{title}</h3>
        <form onSubmit={handleForm} className="mt-4 space-y-3">
          {fields.map((f) => (
            <label key={f.key} className="block text-xs font-medium text-[var(--text-muted)]">
              {f.label}
              <input
                type={f.type || 'text'}
                required={f.required}
                value={values[f.key] || ''}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
              />
            </label>
          ))}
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
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
