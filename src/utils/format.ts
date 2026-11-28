import type { SystemSettings } from '../types';

export const DEFAULT_SETTINGS: SystemSettings = {
  company_name: 'StockPulse Hardware & Ops',
  currency: 'USD',
  locale: 'en-US',
  default_tax_rate: '8',
  tax_presets: '0, 5, 8, 12, 18',
  low_stock_webhook_url: '',
};

export function formatMoney(
  amount: number,
  settings?: Pick<SystemSettings, 'currency' | 'locale'>,
  compact = false
): string {
  const currency = settings?.currency || 'USD';
  const locale = settings?.locale || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 0 : 2,
    }).format(Number(amount) || 0);
  } catch {
    return `$${(Number(amount) || 0).toLocaleString('en-US', {
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 0 : 2,
    })}`;
  }
}
