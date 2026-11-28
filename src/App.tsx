import { useCallback, useEffect, useState } from 'react';
import {
  SquaresFour,
  Package,
  ShoppingCartSimple,
  Receipt,
  ClipboardText,
  FileText,
  Buildings,
  GearSix,
  Moon,
  Sun,
  ArrowsClockwise,
  List,
  X,
  Cube,
  UserSwitch,
} from '@phosphor-icons/react';
import { api, setApiActorUserId } from './api';
import type {
  AlertLog,
  Customer,
  DashboardData,
  Product,
  PurchaseOrder,
  SaleSummary,
  StaffUser,
  StockMovement,
  Supplier,
  SystemSettings,
  ViewTab,
  Warehouse,
  WarehouseTransfer,
} from './types';
import { DEFAULT_SETTINGS } from './utils/format';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { PosView } from './components/PosView';
import { SalesView } from './components/SalesView';
import { PurchaseOrdersView } from './components/PurchaseOrdersView';
import { WarehousesView } from './components/WarehousesView';
import { OperationsView } from './components/OperationsView';
import { SettingsView } from './components/SettingsView';
import { StaffSwitchModal } from './components/StaffSwitchModal';

const NAV_ITEMS: Array<{ id: ViewTab; label: string; icon: typeof SquaresFour }> = [
  { id: 'dashboard', label: 'Overview', icon: SquaresFour },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'pos', label: 'POS Checkout', icon: ShoppingCartSimple },
  { id: 'sales', label: 'Sales & Invoices', icon: Receipt },
  { id: 'purchase-orders', label: 'Purchase Orders', icon: FileText },
  { id: 'warehouses', label: 'Warehouses', icon: Buildings },
  { id: 'operations', label: 'Ledger & Partners', icon: ClipboardText },
  { id: 'settings', label: 'Settings & Alerts', icon: GearSix },
];

export function App() {
  const [tab, setTab] = useState<ViewTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('stockpulse-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<SaleSummary[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [transfers, setTransfers] = useState<WarehouseTransfer[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [currentUser, setCurrentUser] = useState<StaffUser>({
    id: 1,
    username: 'maya.admin',
    display_name: 'Maya Lin (Admin)',
    role: 'admin',
  });
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [alerts, setAlerts] = useState<AlertLog[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [quickRestockProduct, setQuickRestockProduct] = useState<Product | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('stockpulse-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAll = useCallback(async () => {
    try {
      setError(null);
      const [dash, prods, saleList, custs, supps, moves, whs, trfs, pos, userList, sysSettings, alertList] =
        await Promise.all([
          api.getDashboard(),
          api.listProducts(),
          api.listSales(),
          api.listCustomers(),
          api.listSuppliers(),
          api.listMovements(150),
          api.listWarehouses(),
          api.listTransfers(),
          api.listPurchaseOrders(),
          api.listUsers(),
          api.getSettings(),
          api.listAlerts(),
        ]);
      setDashboard(dash);
      setProducts(prods);
      setSales(saleList);
      setCustomers(custs);
      setSuppliers(supps);
      setMovements(moves);
      setWarehouses(whs);
      setTransfers(trfs);
      setPurchaseOrders(pos);
      setUsers(userList);
      setSettings(sysSettings);
      setAlerts(alertList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to backend API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const alertCount = (dashboard?.kpis.lowStockCount || 0) + (dashboard?.kpis.outOfStockCount || 0);
  const openPoCount = dashboard?.kpis.openPoCount || 0;
  const activeNav = NAV_ITEMS.find((n) => n.id === tab);

  function handleSelectTab(next: ViewTab) {
    setTab(next);
    setMobileMenuOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[var(--border)] px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-600 text-white">
            <Cube size={18} weight="bold" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-[var(--text)]">StockPulse</p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">{settings.company_name}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badge = item.id === 'inventory' ? alertCount : item.id === 'purchase-orders' ? openPoCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-800 text-white dark:bg-emerald-600'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={18} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
                  {item.label}
                </span>
                {badge > 0 ? (
                  <span
                    className={`font-mono-num rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    }`}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border)] p-3 text-xs text-[var(--text-muted)]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              SQLite Active
            </span>
            <span className="font-mono-num font-semibold text-[var(--text)]">{settings.currency}</span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 flex h-full w-64 flex-col border-r border-[var(--border)] bg-white dark:bg-slate-900">
            <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
              <span className="text-sm font-bold text-[var(--text)]">StockPulse</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="cursor-pointer rounded p-1 text-[var(--text-muted)]"
              >
                <X size={18} />
              </button>
            </div>
            <nav className="space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-slate-800 text-white dark:bg-emerald-600'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="cursor-pointer rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] lg:hidden"
            >
              <List size={20} />
            </button>
            <h1 className="text-base font-bold text-[var(--text)]">{activeNav?.label}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStaffModal(true)}
              aria-label="Switch staff operator"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-emerald-600"
            >
              <UserSwitch size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{currentUser.display_name}</span>
              <span className="font-mono-num uppercase text-emerald-700 dark:text-emerald-400">
                {currentUser.role}
              </span>
            </button>

            {tab !== 'pos' ? (
              <button
                type="button"
                onClick={() => setTab('pos')}
                aria-label="Quick POS"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <ShoppingCartSimple size={15} weight="bold" aria-hidden="true" />
                <span className="hidden sm:inline">Quick POS</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Refresh data"
              title="Refresh data"
              className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface-muted)] p-1.5 text-[var(--text)] hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <ArrowsClockwise size={16} />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface-muted)] p-1.5 text-[var(--text)] hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-[var(--text-muted)]">
              Loading inventory and sales ledger...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-semibold">Failed to load system data</p>
              <p className="mt-1 text-xs">{error}</p>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="mt-3 cursor-pointer rounded bg-red-600 px-3 py-1 text-xs font-semibold text-white"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {tab === 'dashboard' && dashboard ? (
                <DashboardView
                  data={dashboard}
                  darkMode={darkMode}
                  settings={settings}
                  userRole={currentUser.role}
                  onNavigate={setTab}
                  onQuickRestock={(prod) => {
                    setQuickRestockProduct(prod);
                    setTab('inventory');
                  }}
                />
              ) : null}

              {tab === 'inventory' ? (
                <InventoryView
                  products={products}
                  suppliers={suppliers}
                  warehouses={warehouses}
                  settings={settings}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                  externalRestockProduct={quickRestockProduct}
                  onClearExternalRestock={() => setQuickRestockProduct(null)}
                />
              ) : null}

              {tab === 'pos' ? (
                <PosView
                  products={products}
                  customers={customers}
                  warehouses={warehouses}
                  settings={settings}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}

              {tab === 'sales' ? (
                <SalesView
                  sales={sales}
                  settings={settings}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}

              {tab === 'purchase-orders' ? (
                <PurchaseOrdersView
                  purchaseOrders={purchaseOrders}
                  products={products}
                  suppliers={suppliers}
                  warehouses={warehouses}
                  settings={settings}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}

              {tab === 'warehouses' ? (
                <WarehousesView
                  warehouses={warehouses}
                  transfers={transfers}
                  products={products}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}

              {tab === 'operations' ? (
                <OperationsView
                  movements={movements}
                  customers={customers}
                  suppliers={suppliers}
                  settings={settings}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}

              {tab === 'settings' ? (
                <SettingsView
                  settings={settings}
                  alerts={alerts}
                  userRole={currentUser.role}
                  onRefresh={loadAll}
                  onNotify={notify}
                />
              ) : null}
            </>
          )}
        </main>
      </div>

      {showStaffModal ? (
        <StaffSwitchModal
          users={users}
          currentUser={currentUser}
          onSelect={(u) => {
            setCurrentUser(u);
            setApiActorUserId(u.id);
            setShowStaffModal(false);
            notify(`Switched active operator to ${u.display_name}`);
          }}
          onClose={() => setShowStaffModal(false)}
          onError={(err) => notify(err, 'error')}
        />
      ) : null}

      {/* Live Toast Notification */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed right-4 bottom-4 z-50 rounded-md border px-4 py-2.5 text-xs font-semibold ${
            toast.type === 'error'
              ? 'border-red-300 bg-red-600 text-white'
              : 'border-emerald-700 bg-slate-900 text-white dark:bg-emerald-600'
          }`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

export default App;
