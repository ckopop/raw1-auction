import type { DisplayCurrency, PaymentConfig } from '../types';

export interface CurrencyRates {
  ngnRate: number;
  gbpRate: number;
  eurRate: number;
  ethUsd?: number;
  btcUsd?: number;
}

export const DEFAULT_RATES: CurrencyRates = {
  ngnRate: 1600,
  gbpRate: 0.79,
  eurRate: 0.92,
  ethUsd: 3200,
  btcUsd: 95000,
};

export function ratesFromConfig(cfg?: Partial<PaymentConfig> | null): CurrencyRates {
  return {
    ngnRate: cfg?.ngnRate || DEFAULT_RATES.ngnRate,
    gbpRate: cfg?.gbpRate || DEFAULT_RATES.gbpRate,
    eurRate: cfg?.eurRate || DEFAULT_RATES.eurRate,
    ethUsd: cfg?.ethUsd || DEFAULT_RATES.ethUsd,
    btcUsd: cfg?.btcUsd || DEFAULT_RATES.btcUsd,
  };
}

/**
 * Formats a canonical USD auction price into the active display currency
 * (Nigerian Naira ₦ is the default primary currency across OCTION™).
 */
export function formatMoney(
  usdAmount: number,
  currency: DisplayCurrency = 'NGN',
  rates: CurrencyRates = DEFAULT_RATES
): string {
  const safeUsd = Number.isFinite(usdAmount) ? usdAmount : 0;
  if (currency === 'NGN') {
    const ngn = Math.round(safeUsd * rates.ngnRate);
    return `₦${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 }).format(ngn)}`;
  }
  if (currency === 'GBP') {
    const gbp = Math.round(safeUsd * rates.gbpRate);
    return `£${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(gbp)}`;
  }
  if (currency === 'EUR') {
    const eur = Math.round(safeUsd * rates.eurRate);
    return `€${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(eur)}`;
  }
  if (currency === 'USDC') {
    return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(safeUsd))} USDC`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safeUsd);
}

/** Backward-compatible USD formatter (also used for secondary USD subtitles) */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCryptoAmount(
  usdAmount: number,
  asset: 'USDC' | 'USDT' | 'ETH' | 'BTC',
  rates: CurrencyRates = DEFAULT_RATES
): string {
  if (asset === 'USDC' || asset === 'USDT') {
    return `${usdAmount.toFixed(2)} ${asset}`;
  }
  if (asset === 'ETH') {
    return `${(usdAmount / (rates.ethUsd || 3200)).toFixed(5)} ETH`;
  }
  return `${(usdAmount / (rates.btcUsd || 95000)).toFixed(6)} BTC`;
}

export function formatCountdown(endTime: number, now: number): {
  text: string;
  urgent: boolean;
  critical: boolean;
  expired: boolean;
} {
  const diff = Math.max(0, endTime - now);
  if (diff <= 0) {
    return { text: '00:00:00', urgent: false, critical: false, expired: true };
  }

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const text =
    days > 0
      ? `${days}d ${pad(hours)}h ${pad(mins)}m`
      : `${pad(hours)}:${pad(mins)}:${pad(secs)}`;

  return {
    text,
    urgent: diff <= 2 * 60 * 60 * 1000,
    critical: diff <= 5 * 60 * 1000,
    expired: false,
  };
}

export function formatRelativeTime(ts: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 15) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}
