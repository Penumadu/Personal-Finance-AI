import type { StockHolding } from '../context/FinanceContext';

export interface YahooQuote {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  dayChange: number;
  dayChangePercent: number;
  currency: string;
  exchange?: string;
  marketState?: string;
  updatedAt: string;
}

export interface YahooQuotesResponse {
  quotes: Record<string, YahooQuote>;
  errors: Record<string, string>;
  fetchedAt: string;
}

const SYNC_DATE_KEY = 'financeai_stocks_last_sync_date';
const SYNC_TS_KEY = 'financeai_stocks_last_sync_ts';

export function getTodaySyncKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function shouldAutoSyncStocks(): boolean {
  try {
    return localStorage.getItem(SYNC_DATE_KEY) !== getTodaySyncKey();
  } catch {
    return true;
  }
}

export function markStocksSyncedToday(isoTs: string = new Date().toISOString()): void {
  try {
    localStorage.setItem(SYNC_DATE_KEY, getTodaySyncKey());
    localStorage.setItem(SYNC_TS_KEY, isoTs);
  } catch {
    // ignore storage errors
  }
}

export function getLastStocksSyncTime(): string | null {
  try {
    return localStorage.getItem(SYNC_TS_KEY);
  } catch {
    return null;
  }
}

export function computeHoldingsMarketValue(holdings: StockHolding[] = []): number {
  return holdings.reduce((sum, h) => {
    const price = h.lastPrice ?? h.avgCost ?? 0;
    return sum + Math.max(0, h.shares) * Math.max(0, price);
  }, 0);
}

export function computeAccountValueWithHoldings(
  holdings: StockHolding[] = [],
  cashBalance: string | number = 0
): number {
  const cash = typeof cashBalance === 'number' ? cashBalance : parseFloat(cashBalance || '0') || 0;
  return Number((computeHoldingsMarketValue(holdings) + Math.max(0, cash)).toFixed(2));
}

export async function fetchYahooQuotes(symbols: string[]): Promise<YahooQuotesResponse> {
  const cleaned = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  if (cleaned.length === 0) {
    return { quotes: {}, errors: {}, fetchedAt: new Date().toISOString() };
  }

  const apiBase = (import.meta.env.VITE_API_URL || '').trim();
  const res = await fetch(`${apiBase}/api/v1/stocks/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols: cleaned }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(detail || `Market quote request failed (${res.status})`);
  }

  const data = (await res.json()) as YahooQuotesResponse;
  return {
    quotes: data.quotes || {},
    errors: data.errors || {},
    fetchedAt: data.fetchedAt || new Date().toISOString(),
  };
}
