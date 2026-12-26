export interface BocRateEvent {
  date: string; // YYYY-MM-DD
  policyRate: number; // BoC Target for the Overnight Rate (%)
  primeRate: number; // Chartered Bank Prime Rate (%)
  changeBps: number; // e.g., +25, +50, -25
}

export interface BocRatesSnapshot {
  policyRate: number;
  primeRate: number;
  asOfDate: string;
  lastChangeBps: number;
  lastChangeDate: string;
  rateChanges: BocRateEvent[];
  source: 'bank_of_canada_valet' | 'backend_api' | 'fallback_cache';
  fetchedAt: string;
  note?: string;
}

const BOC_VALET_URL =
  'https://www.bankofcanada.ca/valet/observations/V39079,V80691311/json?start_date=2020-01-01';
const CACHE_STORAGE_KEY = 'financeai_boc_rates_cache_v1';
const API_KEY_STORAGE_KEY = 'financeai_boc_api_key';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const FALLBACK_BOC_EVENTS: BocRateEvent[] = [
  { date: '2022-03-02', policyRate: 0.50, primeRate: 2.70, changeBps: 25 },
  { date: '2022-04-13', policyRate: 1.00, primeRate: 3.20, changeBps: 50 },
  { date: '2022-06-01', policyRate: 1.50, primeRate: 3.70, changeBps: 50 },
  { date: '2022-07-13', policyRate: 2.50, primeRate: 4.70, changeBps: 100 },
  { date: '2022-09-07', policyRate: 3.25, primeRate: 5.45, changeBps: 75 },
  { date: '2022-10-26', policyRate: 3.75, primeRate: 5.95, changeBps: 50 },
  { date: '2022-12-07', policyRate: 4.25, primeRate: 6.45, changeBps: 50 },
  { date: '2023-01-25', policyRate: 4.50, primeRate: 6.70, changeBps: 25 },
  { date: '2023-06-07', policyRate: 4.75, primeRate: 6.95, changeBps: 25 },
  { date: '2023-07-12', policyRate: 5.00, primeRate: 7.20, changeBps: 25 },
  { date: '2024-06-05', policyRate: 4.75, primeRate: 6.95, changeBps: -25 },
  { date: '2024-07-24', policyRate: 4.50, primeRate: 6.70, changeBps: -25 },
  { date: '2024-09-04', policyRate: 4.25, primeRate: 6.45, changeBps: -25 },
  { date: '2024-10-23', policyRate: 3.75, primeRate: 5.95, changeBps: -50 },
  { date: '2024-12-11', policyRate: 3.25, primeRate: 5.45, changeBps: -50 },
  { date: '2025-01-29', policyRate: 3.00, primeRate: 5.20, changeBps: -25 },
  { date: '2025-03-12', policyRate: 2.75, primeRate: 4.95, changeBps: -25 },
];

export function getFallbackBocRates(note?: string): BocRatesSnapshot {
  const latest = FALLBACK_BOC_EVENTS[FALLBACK_BOC_EVENTS.length - 1];
  return {
    policyRate: latest.policyRate,
    primeRate: latest.primeRate,
    asOfDate: latest.date,
    lastChangeBps: latest.changeBps,
    lastChangeDate: latest.date,
    rateChanges: FALLBACK_BOC_EVENTS,
    source: 'fallback_cache',
    fetchedAt: new Date().toISOString(),
    note,
  };
}

export function getStoredRatesApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) || import.meta.env.VITE_BOC_API_KEY || '';
  } catch {
    return '';
  }
}

export function setStoredRatesApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function parseValetJson(payload: any): BocRatesSnapshot | null {
  const observations = Array.isArray(payload?.observations) ? payload.observations : [];
  if (observations.length === 0) return null;

  let latestPolicy: number | null = null;
  let latestPrime: number | null = null;
  let latestDate = new Date().toISOString().split('T')[0];

  let prevPolicy: number | null = null;
  let lastPrime: number | null = null;
  const events: BocRateEvent[] = [];

  for (const obs of observations) {
    const d = typeof obs?.d === 'string' ? obs.d.trim() : '';
    if (!d) continue;

    const priRaw = obs?.V80691311?.v;
    if (priRaw !== undefined && priRaw !== null) {
      const parsedPrime = parseFloat(String(priRaw));
      if (Number.isFinite(parsedPrime)) lastPrime = parsedPrime;
    }

    const polRaw = obs?.V39079?.v;
    if (polRaw !== undefined && polRaw !== null) {
      const pol = parseFloat(String(polRaw));
      if (!Number.isFinite(pol)) continue;

      latestPolicy = pol;
      latestDate = d;
      const effPrime = lastPrime !== null ? lastPrime : Number((pol + 2.2).toFixed(2));
      latestPrime = effPrime;

      if (prevPolicy === null) {
        events.push({
          date: d,
          policyRate: Number(pol.toFixed(2)),
          primeRate: Number(effPrime.toFixed(2)),
          changeBps: 0,
        });
      } else if (Math.abs(pol - prevPolicy) >= 0.001) {
        events.push({
          date: d,
          policyRate: Number(pol.toFixed(2)),
          primeRate: Number(effPrime.toFixed(2)),
          changeBps: Math.round((pol - prevPolicy) * 100),
        });
      }
      prevPolicy = pol;
    }
  }

  if (latestPolicy === null) return null;
  const resolvedPrime = latestPrime !== null ? latestPrime : Number((latestPolicy + 2.2).toFixed(2));
  const decisions = events.filter((e) => e.changeBps !== 0);
  const lastDecision = decisions[decisions.length - 1] || {
    date: latestDate,
    policyRate: Number(latestPolicy.toFixed(2)),
    primeRate: Number(resolvedPrime.toFixed(2)),
    changeBps: 0,
  };

  return {
    policyRate: Number(latestPolicy.toFixed(2)),
    primeRate: Number(resolvedPrime.toFixed(2)),
    asOfDate: latestDate,
    lastChangeBps: lastDecision.changeBps,
    lastChangeDate: lastDecision.date,
    rateChanges: decisions.slice(-24),
    source: 'bank_of_canada_valet',
    fetchedAt: new Date().toISOString(),
  };
}

function loadCachedRates(): BocRatesSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: BocRatesSnapshot };
    if (Date.now() - parsed.savedAt < CACHE_TTL_MS && parsed.data?.policyRate !== undefined) {
      return parsed.data;
    }
  } catch {
    // ignore invalid cache
  }
  return null;
}

function saveCachedRates(data: BocRatesSnapshot): void {
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Fetches live Bank of Canada policy & prime rates.
 * 1) Tries backend /api/v1/mortgage/canada-rates (forwarding optional API key header).
 * 2) Falls back directly to official Bank of Canada Valet JSON API (free, no API key required).
 * 3) Falls back to built-in historical cache if offline.
 */
export async function fetchCanadaRates(
  forceRefresh = false,
  customApiKey?: string
): Promise<BocRatesSnapshot> {
  if (!forceRefresh) {
    const cached = loadCachedRates();
    if (cached) return cached;
  }

  const apiKey = (customApiKey ?? getStoredRatesApiKey()).trim();
  const customUrl = (import.meta.env.VITE_BOC_API_URL || '').trim();

  // 1. Try backend endpoint first
  try {
    const apiBase = (import.meta.env.VITE_API_URL || '').trim();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) headers['X-API-Key'] = apiKey;
    const resp = await fetch(
      `${apiBase}/api/v1/mortgage/canada-rates${forceRefresh ? '?refresh=true' : ''}`,
      { headers }
    );
    if (resp.ok) {
      const data = await resp.json();
      if (typeof data?.policyRate === 'number' && Array.isArray(data?.rateChanges)) {
        const snap: BocRatesSnapshot = {
          ...data,
          source: data.source === 'fallback_cache' ? 'fallback_cache' : 'backend_api',
        };
        saveCachedRates(snap);
        return snap;
      }
    }
  } catch {
    // Backend may not be running in static/demo mode; continue to Valet API directly
  }

  // 2. Direct call to Bank of Canada Valet API (or custom configured endpoint)
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey && customUrl) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['X-API-Key'] = apiKey;
    }
    const resp = await fetch(customUrl || BOC_VALET_URL, { headers });
    if (resp.ok) {
      const json = await resp.json();
      const parsed = parseValetJson(json);
      if (parsed) {
        saveCachedRates(parsed);
        return parsed;
      }
    }
  } catch {
    // Offline or blocked; fall back to cached milestones
  }

  return getFallbackBocRates('Live Bank of Canada Valet API unavailable; using built-in Canadian rate history.');
}

/**
 * Returns the Bank of Canada policy & prime rate active on a given YYYY-MM (or YYYY-MM-DD).
 */
export function getBocRatesAsOfMonth(
  rates: BocRatesSnapshot | null | undefined,
  yearMonthKey: string
): { policyRate: number; primeRate: number } | null {
  if (!rates || !rates.rateChanges || rates.rateChanges.length === 0) return null;
  const target = yearMonthKey.slice(0, 7);
  let matched: BocRateEvent | null = null;
  for (const ev of rates.rateChanges) {
    if (ev.date.slice(0, 7) <= target) {
      matched = ev;
    }
  }
  if (matched) {
    return { policyRate: matched.policyRate, primeRate: matched.primeRate };
  }
  // Date precedes earliest recorded event — use earliest event's pre-change rate
  const first = rates.rateChanges[0];
  const prePolicy = Number((first.policyRate - first.changeBps / 100).toFixed(2));
  const prePrime = Number((first.primeRate - first.changeBps / 100).toFixed(2));
  return {
    policyRate: Math.max(0.25, prePolicy),
    primeRate: Math.max(2.45, prePrime),
  };
}

/**
 * Computes net Bank of Canada rate hike/cut delta (in percentage points) between anchorDate and targetDate.
 * Positive values mean BoC hiked rates since the anchor date; negative means BoC cut rates.
 */
export function getBocRateDeltaBetween(
  rates: BocRatesSnapshot | null | undefined,
  fromDate: string,
  toDate?: string
): number {
  if (!rates) return 0;
  const startRates = getBocRatesAsOfMonth(rates, fromDate);
  if (!startRates) return 0;
  const endRates = toDate
    ? getBocRatesAsOfMonth(rates, toDate)
    : { policyRate: rates.policyRate, primeRate: rates.primeRate };
  if (!endRates) return 0;
  return Number((endRates.policyRate - startRates.policyRate).toFixed(2));
}
