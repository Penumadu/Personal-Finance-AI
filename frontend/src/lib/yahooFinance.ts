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
  fxRatesToTarget?: Record<string, number>;
  targetCurrency?: string;
  errors: Record<string, string>;
  fetchedAt: string;
}

export interface YahooTickerSearchItem {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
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

export function getHoldingFxFactor(h: StockHolding, portfolioCurrency?: string): number {
  if (
    portfolioCurrency &&
    h.currency &&
    h.currency.toUpperCase() === portfolioCurrency.toUpperCase()
  ) {
    return 1;
  }
  return h.fxToPortfolio && h.fxToPortfolio > 0 ? h.fxToPortfolio : 1;
}

export function computeHoldingsMarketValue(
  holdings: StockHolding[] = [],
  portfolioCurrency?: string
): number {
  return holdings.reduce((sum, h) => {
    const price = h.lastPrice ?? h.avgCost ?? 0;
    const fx = getHoldingFxFactor(h, portfolioCurrency);
    return sum + Math.max(0, h.shares) * Math.max(0, price) * fx;
  }, 0);
}

export function computeAccountValueWithHoldings(
  holdings: StockHolding[] = [],
  cashBalance: string | number = 0,
  portfolioCurrency?: string
): number {
  const cash = typeof cashBalance === 'number' ? cashBalance : parseFloat(cashBalance || '0') || 0;
  return Number(
    (computeHoldingsMarketValue(holdings, portfolioCurrency) + Math.max(0, cash)).toFixed(2)
  );
}

export async function fetchYahooQuotes(
  symbols: string[],
  targetCurrency = 'CAD'
): Promise<YahooQuotesResponse> {
  const cleaned = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  if (cleaned.length === 0) {
    return {
      quotes: {},
      fxRatesToTarget: { [targetCurrency]: 1 },
      targetCurrency,
      errors: {},
      fetchedAt: new Date().toISOString(),
    };
  }

  const apiBase = (import.meta.env.VITE_API_URL || '').trim();
  const res = await fetch(`${apiBase}/api/v1/stocks/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbols: cleaned, target_currency: targetCurrency }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(detail || `Market quote request failed (${res.status})`);
  }

  const data = (await res.json()) as YahooQuotesResponse;
  return {
    quotes: data.quotes || {},
    fxRatesToTarget: data.fxRatesToTarget || { [targetCurrency]: 1 },
    targetCurrency: data.targetCurrency || targetCurrency,
    errors: data.errors || {},
    fetchedAt: data.fetchedAt || new Date().toISOString(),
  };
}

export async function searchYahooTickers(query: string): Promise<YahooTickerSearchItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const apiBase = (import.meta.env.VITE_API_URL || '').trim();
    const res = await fetch(
      `${apiBase}/api/v1/stocks/search?q=${encodeURIComponent(q)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: YahooTickerSearchItem[] };
    return data.results || [];
  } catch {
    return [];
  }
}
