import { useState } from 'react';
import { BellRinging, FloppyDisk, PaperPlaneTilt, ShieldCheck } from '@phosphor-icons/react';
import type { AlertLog, StaffRole, SystemSettings } from '../types';
import { api } from '../api';

interface SettingsViewProps {
  settings: SystemSettings;
  alerts: AlertLog[];
  userRole: StaffRole;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const CURRENCIES = [
  { code: 'USD', locale: 'en-US', label: 'USD ($) — US Dollar' },
  { code: 'EUR', locale: 'de-DE', label: 'EUR (€) — Euro' },
  { code: 'GBP', locale: 'en-GB', label: 'GBP (£) — British Pound' },
  { code: 'INR', locale: 'en-IN', label: 'INR (₹) — Indian Rupee' },
  { code: 'CAD', locale: 'en-CA', label: 'CAD ($) — Canadian Dollar' },
  { code: 'JPY', locale: 'ja-JP', label: 'JPY (¥) — Japanese Yen' },
];

export function SettingsView({ settings, alerts, userRole, onRefresh, onNotify }: SettingsViewProps) {
  const isAdmin = userRole === 'admin';
  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateSettings(form);
      await onRefresh();
      onNotify('System settings saved');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestWebhook() {
    setTesting(true);
    try {
      const log = await api.testWebhook();
      await onRefresh();
      onNotify(`Webhook alert logged (${log.delivery_status})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test webhook failed', 'error');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {/* Store Localization & Webhooks */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 xl:col-span-2"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">Localization, Tax & Webhook Alerts</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Configure currency formatting across all views, default POS tax presets, and low-stock webhook endpoints.
            </p>
          </div>
          {!isAdmin ? (
            <span className="rounded bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              Admin only
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-[var(--text-muted)] sm:col-span-2">
            Organization / Store Name
            <input
              disabled={!isAdmin}
              value={form.company_name}
              onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--text)] disabled:opacity-60"
            />
          </label>

          <label className="text-xs font-medium text-[var(--text-muted)]">
            Currency & Number Locale
            <select
              disabled={!isAdmin}
              value={`${form.currency}|${form.locale}`}
              onChange={(e) => {
                const [currency, locale] = e.target.value.split('|');
                setForm((f) => ({ ...f, currency, locale }));
              }}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)] disabled:opacity-60"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={`${c.code}|${c.locale}`}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-[var(--text-muted)]">
            Default POS Tax Rate (%)
            <input
              type="number"
              min="0"
              step="0.5"
              disabled={!isAdmin}
              value={form.default_tax_rate}
              onChange={(e) => setForm((f) => ({ ...f, default_tax_rate: e.target.value }))}
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--text)] disabled:opacity-60"
            />
          </label>

          <label className="text-xs font-medium text-[var(--text-muted)] sm:col-span-2">
            Quick Tax Presets (comma-separated %)
            <input
              disabled={!isAdmin}
              value={form.tax_presets}
              onChange={(e) => setForm((f) => ({ ...f, tax_presets: e.target.value }))}
              placeholder="0, 5, 8, 12, 18"
              className="font-mono-num mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--text)] disabled:opacity-60"
            />
          </label>

          <label className="text-xs font-medium text-[var(--text-muted)] sm:col-span-2">
            Low-Stock Webhook URL (Slack / Discord / n8n / Custom HTTP POST)
            <input
              type="url"
              disabled={!isAdmin}
              value={form.low_stock_webhook_url}
              onChange={(e) => setForm((f) => ({ ...f, low_stock_webhook_url: e.target.value }))}
              placeholder="https://hooks.example.com/services/inventory-alerts"
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--text)] disabled:opacity-60"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <button
            type="button"
            disabled={testing || userRole === 'cashier'}
            onClick={handleTestWebhook}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] disabled:opacity-50"
          >
            <PaperPlaneTilt size={14} aria-hidden="true" />
            {testing ? 'Sending...' : 'Trigger Test Alert'}
          </button>

          {isAdmin ? (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <FloppyDisk size={14} aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          ) : null}
        </div>
      </form>

      {/* RBAC Matrix */}
      <div className="space-y-4">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <ShieldCheck size={17} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            RBAC Role Permissions
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            <div className="rounded border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <p className="font-bold text-[var(--text)]">Admin (Maya Lin · PIN 1111)</p>
              <p className="text-[var(--text-muted)]">Full system control, delete SKUs, add warehouses, update settings & webhooks.</p>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <p className="font-bold text-[var(--text)]">Manager (Liam Vance · PIN 2222)</p>
              <p className="text-[var(--text-muted)]">Inventory edits, stock transfers, POs & receiving, partial/full refunds.</p>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
              <p className="font-bold text-[var(--text)]">Cashier (Noah Patel · PIN 3333)</p>
              <p className="text-[var(--text-muted)]">POS checkout, split payments, customer creation; blocked from deletes, refunds & settings.</p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <BellRinging size={17} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
            Low-Stock Alert Log ({alerts.length})
          </h3>
          <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No stock threshold alerts triggered yet.</p>
            ) : (
              alerts.map((a) => (
                <div key={a.id} className="rounded border border-[var(--border)] p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num font-semibold text-[var(--text)]">{a.event_type}</span>
                    <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-medium">
                      {a.delivery_status}
                    </span>
                  </div>
                  <p className="mt-1 text-[var(--text-muted)]">{a.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
