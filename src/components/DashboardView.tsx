import {
  CurrencyDollar,
  TrendUp,
  Package,
  WarningCircle,
  ArrowUpRight,
  Plus,
  ShoppingCart,
  FileText,
} from '@phosphor-icons/react';
import type { DashboardData, Product, StaffRole, SystemSettings, ViewTab } from '../types';
import { formatMoney } from '../utils/format';
import { RevenueChart } from './RevenueChart';

interface DashboardViewProps {
  data: DashboardData;
  darkMode: boolean;
  settings: SystemSettings;
  userRole: StaffRole;
  onNavigate: (tab: ViewTab) => void;
  onQuickRestock: (product: Product) => void;
}

export function DashboardView({
  data,
  darkMode,
  settings,
  userRole,
  onNavigate,
  onQuickRestock,
}: DashboardViewProps) {
  const { kpis, revenueSeries, categories, topProducts, lowStockAlerts, recentMovements } = data;
  const maxCatVal = Math.max(1, ...categories.map((c) => c.retail_value));
  const canRestock = userRole === 'admin' || userRole === 'manager';

  return (
    <div className="space-y-5">
      {/* Top KPI Grid */}
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Total Revenue"
          value={formatMoney(kpis.totalRevenue, settings)}
          sub={`Today: ${formatMoney(kpis.todayRevenue, settings)} · ${kpis.completedOrders} orders`}
          icon={<CurrencyDollar size={20} weight="duotone" className="text-emerald-600 dark:text-emerald-400" />}
        />
        <KpiCard
          title="Gross Profit"
          value={formatMoney(kpis.totalProfit, settings)}
          sub={`Net margin: ${kpis.marginPct.toFixed(1)}% · ${kpis.refundedOrders} refunded`}
          icon={<TrendUp size={20} weight="duotone" className="text-sky-600 dark:text-sky-400" />}
        />
        <KpiCard
          title="Inventory Retail Value"
          value={formatMoney(kpis.retailValuation, settings)}
          sub={`${kpis.totalUnits} units across ${kpis.totalSkus} SKUs (Cost ${formatMoney(kpis.costValuation, settings, true)})`}
          icon={<Package size={20} weight="duotone" className="text-slate-600 dark:text-slate-300" />}
        />
        <KpiCard
          title="Stock Health & Open POs"
          value={`${kpis.lowStockCount + kpis.outOfStockCount} SKUs`}
          sub={`${kpis.outOfStockCount} out · ${kpis.lowStockCount} low · ${kpis.openPoCount} open PO(s)`}
          alert={kpis.lowStockCount + kpis.outOfStockCount > 0}
          icon={
            <WarningCircle
              size={20}
              weight="duotone"
              className={
                kpis.outOfStockCount > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            />
          }
        />
      </section>

      {/* Chart + Top Products */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueChart data={revenueSeries} darkMode={darkMode} settings={settings} />
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">Top Performing SKUs</h2>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <ShoppingCart size={14} aria-hidden="true" />
              New Sale
            </button>
          </div>
          <div className="space-y-2.5">
            {topProducts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No completed sales recorded yet.</p>
            ) : (
              topProducts.map((item, idx) => (
                <div
                  key={item.sku}
                  className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
                        #{idx + 1}
                      </span>
                      <span className="truncate text-xs font-semibold text-[var(--text)]">
                        {item.product_name}
                      </span>
                    </div>
                    <p className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {item.sku} · {item.units_sold} sold
                    </p>
                  </div>
                  <span className="font-mono-num shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(item.revenue, settings)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom 3-column insights */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">Reorder Attention Queue</h2>
            <button
              type="button"
              onClick={() => onNavigate('purchase-orders')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <FileText size={13} aria-hidden="true" />
              POs
            </button>
          </div>
          <div className="space-y-2">
            {lowStockAlerts.length === 0 ? (
              <p className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                All SKUs are above reorder thresholds.
              </p>
            ) : (
              lowStockAlerts.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--border)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text)]">{p.name}</p>
                    <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {p.sku} ·{' '}
                      <span
                        className={
                          p.stock_qty === 0
                            ? 'font-semibold text-red-600 dark:text-red-400'
                            : 'font-semibold text-amber-600 dark:text-amber-400'
                        }
                      >
                        {p.stock_qty === 0 ? 'OUT OF STOCK' : `${p.stock_qty} left`}
                      </span>{' '}
                      (min {p.reorder_level})
                    </p>
                  </div>
                  {canRestock ? (
                    <button
                      type="button"
                      onClick={() => onQuickRestock(p)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
                    >
                      <Plus size={12} weight="bold" aria-hidden="true" />
                      Restock
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">Stock Value by Category</h2>
          <div className="space-y-3">
            {categories.map((c) => {
              const pct = Math.max(4, Math.round((c.retail_value / maxCatVal) * 100));
              return (
                <div key={c.category}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text)]">
                      {c.category}{' '}
                      <span className="text-[var(--text-muted)]">({c.units} u)</span>
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--text)]">
                      {formatMoney(c.retail_value, settings, true)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-slate-700 dark:bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">Recent Inventory Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              Ledger <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {recentMovements.slice(0, 6).map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2 text-xs">
                <div className="min-w-0 pr-2">
                  <p className="truncate font-medium text-[var(--text)]">{m.product_name}</p>
                  <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {m.type.toUpperCase()} · {m.reference}
                  </p>
                </div>
                <span
                  className={`font-mono-num shrink-0 font-semibold ${
                    m.qty_delta >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  icon,
  alert = false,
}: {
  title: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  alert?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border bg-[var(--surface)] p-4 ${
        alert ? 'border-amber-300 dark:border-amber-700' : 'border-[var(--border)]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--text-muted)]">{title}</span>
        <span className="rounded-md bg-[var(--surface-muted)] p-1.5" aria-hidden="true">
          {icon}
        </span>
      </div>
      <div className="font-mono-num mt-2 text-2xl font-bold tracking-tight text-[var(--text)]">
        {value}
      </div>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{sub}</p>
    </div>
  );
}
