export interface ParsedStockImportRow {
  symbol: string;
  name?: string;
  shares: number;
  avgCost?: number;
  fallbackPrice?: number;
  currency?: string;
  exchange?: string;
}

export interface StockImportParseResult {
  rows: ParsedStockImportRow[];
  skippedCount: number;
  warnings: string[];
}

const IGNORED_SYMBOLS = new Set([
  'CASH',
  'CAD',
  'USD',
  'EUR',
  'GBP',
  'TOTAL',
  'TOTALS',
  'SUBTOTAL',
  'SUMMARY',
  'ACCOUNT',
  'BALANCE',
  'N/A',
  'NA',
  '-',
  '--',
]);

const SYMBOL_HEADERS = [
  'symbol',
  'ticker',
  'tickersymbol',
  'stock',
  'stocksymbol',
  'securitysymbol',
  'tradingsymbol',
  'code',
  'instrument',
  'security',
];

const SHARES_HEADERS = [
  'shares',
  'quantity',
  'qty',
  'units',
  'openquantity',
  'currentquantity',
  'position',
  'held',
  'totalshares',
  'sharecount',
  'noofshares',
  'numberofshares',
];

const AVG_COST_PER_SHARE_HEADERS = [
  'avgcost',
  'averagecost',
  'avgprice',
  'averageprice',
  'avgbuyprice',
  'averagebuyprice',
  'costpershare',
  'costshare',
  'unitcost',
  'averagecostpershare',
  'bookcostpershare',
  'purchaseprice',
  'entryprice',
  'costprice',
];

const TOTAL_COST_HEADERS = [
  'bookcost',
  'bookvalue',
  'totalcost',
  'costbasis',
  'totalbookcost',
  'adjustedcostbase',
  'acb',
  'invested',
  'totalinvested',
];

const PRICE_HEADERS = [
  'price',
  'lastprice',
  'marketprice',
  'currentprice',
  'closeprice',
  'close',
  'last',
  'quote',
];

const NAME_HEADERS = [
  'name',
  'description',
  'securityname',
  'securitydescription',
  'company',
  'companyname',
  'assetname',
  'holdingname',
];

const EXCHANGE_HEADERS = [
  'exchange',
  'market',
  'listingexchange',
  'primaryexchange',
  'country',
];

const CURRENCY_HEADERS = [
  'currency',
  'ccy',
  'curr',
  'costcurrency',
  'gradecurrency',
  'issuecurrency',
  'settlementcurrency',
];

function normalizeHeaderKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectDelimiter(line: string): string {
  const counts: Array<[string, number]> = [
    ['\t', (line.match(/\t/g) || []).length],
    [',', (line.match(/,/g) || []).length],
    [';', (line.match(/;/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

export function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNumericCell(raw?: string): number | undefined {
  if (!raw) return undefined;
  let trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '--' || /^n\/?a$/i.test(trimmed)) {
    return undefined;
  }
  // Accounting negative format: ($123.45)
  let negative = false;
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    negative = true;
    trimmed = trimmed.slice(1, -1);
  }
  const cleaned = trimmed.replace(/[^0-9.\-+]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '-' || cleaned === '+') {
    return undefined;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return undefined;
  return negative ? -Math.abs(num) : num;
}

/**
 * Normalizes brokerage ticker variations into Yahoo Finance compatible symbols:
 * - "TSX:VFV" / "TSE:VFV" -> "VFV.TO"
 * - "TSXV:XYZ" / "CVE:XYZ" -> "XYZ.V"
 * - "NEO:XYZ" -> "XYZ.NE"
 * - "NASDAQ:AAPL" / "NYSE:BRK.B" -> "AAPL" / "BRK-B"
 * - "VFV.CA" / "VFV.TSX" / "VFV-T" -> "VFV.TO"
 * - Exchange column "TSX" / "TOR" / "TSE" on unsuffixed symbol -> appends ".TO"
 */
export function normalizeImportedSymbol(
  rawSymbol: string,
  rawExchange?: string,
  assumeTsxForCad = false,
  rawCurrency?: string
): string {
  let sym = (rawSymbol || '').trim().toUpperCase().replace(/^['"$]+|['"]+$/g, '');
  if (!sym) return '';

  // Strip trailing annotations like "AAPL - Apple Inc" if user pasted "AAPL - Apple"
  if (sym.includes(' - ')) {
    sym = sym.split(' - ')[0].trim();
  }

  let prefixExchange = '';
  if (sym.includes(':')) {
    const [ex, rest] = sym.split(':', 2);
    prefixExchange = ex.trim();
    sym = rest.trim();
  }

  const exch = (prefixExchange || rawExchange || '').trim().toUpperCase();

  // Convert common brokerage suffixes to Yahoo Finance conventions
  if (/\.(TSX|CA|TOR|TSE)$/.test(sym) || /-T$/.test(sym) || /-CA$/.test(sym)) {
    sym = sym.replace(/(\.(TSX|CA|TOR|TSE)|-T|-CA)$/, '') + '.TO';
  } else if (/\.(VN|TSXV|CVE)$/.test(sym)) {
    sym = sym.replace(/\.(VN|TSXV|CVE)$/, '') + '.V';
  } else if (/\.NEO$/.test(sym)) {
    sym = sym.replace(/\.NEO$/, '') + '.NE';
  } else if (/\.US$/.test(sym)) {
    sym = sym.replace(/\.US$/, '');
  }

  // Handle share classes on US exchanges like BRK.B -> BRK-B (while keeping .TO, .V, .NE, .L, etc.)
  const knownMarketSuffix = /\.(TO|V|NE|CN|L|AX|HK|DE|PA|SW|T|AS|MI|MC)$/.test(sym);
  if (!knownMarketSuffix && /^[A-Z]{1,5}\.[A-Z]$/.test(sym)) {
    sym = sym.replace('.', '-');
  }

  // Apply explicit exchange column / prefix if symbol has no market suffix yet
  if (!sym.includes('.')) {
    if (['TSX', 'TSE', 'TOR', 'TORONTO', 'XTSE', 'CAN', 'CA'].includes(exch)) {
      sym = `${sym}.TO`;
    } else if (['TSXV', 'CVE', 'XTSX', 'VENTURE'].includes(exch)) {
      sym = `${sym}.V`;
    } else if (['NEO', 'CBOE CANADA', 'XNEO'].includes(exch)) {
      sym = `${sym}.NE`;
    } else if (
      assumeTsxForCad &&
      !['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'NYSEARCA', 'BATS', 'US', 'USA', 'XNYS', 'XNAS'].includes(exch) &&
      (!rawCurrency || rawCurrency.trim().toUpperCase() === 'CAD')
    ) {
      sym = `${sym}.TO`;
    }
  }

  return sym;
}

function isValidTickerToken(sym: string): boolean {
  if (!sym || sym.length > 15) return false;
  if (IGNORED_SYMBOLS.has(sym)) return false;
  if (!/^[A-Z0-9][A-Z0-9.\-]*$/.test(sym)) return false;
  // Must contain at least one letter (unless 4-digit HK/JP ticker with suffix)
  if (!/[A-Z]/.test(sym)) return false;
  return true;
}

function findColumnIndex(
  headers: string[],
  candidates: string[],
  excludeSubstrings: string[] = []
): number {
  for (const cand of candidates) {
    const idx = headers.indexOf(cand);
    if (idx !== -1 && !excludeSubstrings.some((ex) => headers[idx].includes(ex))) {
      return idx;
    }
  }
  // Fallback partial match in candidate priority order
  for (const cand of candidates) {
    if (cand.length < 4) continue;
    const idx = headers.findIndex(
      (h) => h && h.includes(cand) && !excludeSubstrings.some((ex) => h.includes(ex))
    );
    if (idx !== -1) return idx;
  }
  return -1;
}

function mergeParsedDuplicates(rows: ParsedStockImportRow[]): ParsedStockImportRow[] {
  const map = new Map<string, ParsedStockImportRow>();
  for (const row of rows) {
    const existing = map.get(row.symbol);
    if (!existing) {
      map.set(row.symbol, { ...row });
      continue;
    }
    const combinedShares = existing.shares + row.shares;
    let combinedAvgCost = existing.avgCost;
    if (existing.avgCost !== undefined && row.avgCost !== undefined && combinedShares > 0) {
      combinedAvgCost = Number(
        ((existing.shares * existing.avgCost + row.shares * row.avgCost) / combinedShares).toFixed(4)
      );
    } else if (row.avgCost !== undefined) {
      combinedAvgCost = row.avgCost;
    }
    map.set(row.symbol, {
      ...existing,
      shares: Number(combinedShares.toFixed(6)),
      avgCost: combinedAvgCost,
      name: existing.name || row.name,
      fallbackPrice: existing.fallbackPrice ?? row.fallbackPrice,
      currency: existing.currency || row.currency,
      exchange: existing.exchange || row.exchange,
    });
  }
  return Array.from(map.values());
}

function parseJsonHoldings(
  text: string,
  assumeTsxForCad: boolean
): StockImportParseResult | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.holdings)
      ? parsed.holdings
      : Array.isArray(parsed?.positions)
      ? parsed.positions
      : null;
    if (!list) return null;

    const rows: ParsedStockImportRow[] = [];
    let skippedCount = 0;
    for (const item of list) {
      if (!item || typeof item !== 'object') {
        skippedCount++;
        continue;
      }
      const rawSym = String(item.symbol ?? item.ticker ?? item.code ?? '');
      const rawExch = item.exchange ? String(item.exchange) : undefined;
      const rawCcy = item.currency ? String(item.currency).toUpperCase() : undefined;
      const symbol = normalizeImportedSymbol(rawSym, rawExch, assumeTsxForCad, rawCcy);
      const shares = Number(item.shares ?? item.quantity ?? item.qty ?? item.units);
      const avgCostRaw = item.avgCost ?? item.averageCost ?? item.avg_cost ?? item.unitCost;
      const avgCost = avgCostRaw !== undefined && avgCostRaw !== '' ? Number(avgCostRaw) : undefined;
      const priceRaw = item.lastPrice ?? item.price ?? item.marketPrice;
      const fallbackPrice = priceRaw !== undefined && priceRaw !== '' ? Number(priceRaw) : undefined;

      if (!isValidTickerToken(symbol) || !Number.isFinite(shares) || shares <= 0) {
        skippedCount++;
        continue;
      }
      rows.push({
        symbol,
        name: item.name ? String(item.name) : undefined,
        shares: Number(shares.toFixed(6)),
        avgCost: avgCost !== undefined && Number.isFinite(avgCost) && avgCost >= 0 ? avgCost : undefined,
        fallbackPrice:
          fallbackPrice !== undefined && Number.isFinite(fallbackPrice) && fallbackPrice > 0
            ? fallbackPrice
            : undefined,
        currency: rawCcy,
        exchange: rawExch,
      });
    }
    return {
      rows: mergeParsedDuplicates(rows),
      skippedCount,
      warnings: [],
    };
  } catch {
    return null;
  }
}

/**
 * Parses CSV, TSV, JSON, or freeform pasted lines ("AAPL, 25, 185.50" or "VFV.TO 100 124.10")
 * into normalized stock holdings ready for account import.
 */
export function parseHoldingsImportText(
  rawText: string,
  options: { assumeTsxForCad?: boolean } = {}
): StockImportParseResult {
  const assumeTsxForCad = Boolean(options.assumeTsxForCad);
  const cleanedText = (rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanedText) {
    return { rows: [], skippedCount: 0, warnings: [] };
  }

  const jsonAttempt = parseJsonHoldings(cleanedText, assumeTsxForCad);
  if (jsonAttempt) return jsonAttempt;

  const lines = cleanedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (lines.length === 0) {
    return { rows: [], skippedCount: 0, warnings: [] };
  }

  // Scan the first 15 lines for a recognizable header row (supports brokerage preamble metadata)
  let headerLineIdx = -1;
  let delimiter = ',';
  let symIdx = -1;
  let sharesIdx = -1;
  let avgCostIdx = -1;
  let totalCostIdx = -1;
  let priceIdx = -1;
  let nameIdx = -1;
  let exchIdx = -1;
  let ccyIdx = -1;

  const scanLimit = Math.min(lines.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const candDelim = detectDelimiter(lines[i]);
    const rawCols = splitDelimitedLine(lines[i], candDelim);
    if (rawCols.length < 2) continue;
    const normCols = rawCols.map(normalizeHeaderKey);
    const sIdx = findColumnIndex(normCols, SYMBOL_HEADERS, ['description', 'name', 'type']);
    const qIdx = findColumnIndex(normCols, SHARES_HEADERS, ['price', 'cost', 'value']);
    if (sIdx !== -1 && qIdx !== -1 && sIdx !== qIdx) {
      headerLineIdx = i;
      delimiter = candDelim;
      symIdx = sIdx;
      sharesIdx = qIdx;
      avgCostIdx = findColumnIndex(normCols, AVG_COST_PER_SHARE_HEADERS);
      totalCostIdx = findColumnIndex(normCols, TOTAL_COST_HEADERS);
      priceIdx = findColumnIndex(normCols, PRICE_HEADERS);
      nameIdx = findColumnIndex(normCols, NAME_HEADERS);
      exchIdx = findColumnIndex(normCols, EXCHANGE_HEADERS);
      ccyIdx = findColumnIndex(normCols, CURRENCY_HEADERS);
      break;
    }
  }

  const rows: ParsedStockImportRow[] = [];
  const warnings: string[] = [];
  let skippedCount = 0;

  if (headerLineIdx !== -1) {
    for (let i = headerLineIdx + 1; i < lines.length; i++) {
      const cols = splitDelimitedLine(lines[i], delimiter);
      if (cols.length <= Math.max(symIdx, sharesIdx)) {
        skippedCount++;
        continue;
      }
      const rawSym = cols[symIdx] || '';
      const rawExch = exchIdx !== -1 ? cols[exchIdx] : undefined;
      const rawCcy = ccyIdx !== -1 ? (cols[ccyIdx] || '').trim().toUpperCase() : undefined;
      const symbol = normalizeImportedSymbol(rawSym, rawExch, assumeTsxForCad, rawCcy);
      if (!isValidTickerToken(symbol)) {
        skippedCount++;
        continue;
      }

      const shares = parseNumericCell(cols[sharesIdx]);
      if (shares === undefined || shares <= 0) {
        skippedCount++;
        continue;
      }

      let avgCost = avgCostIdx !== -1 ? parseNumericCell(cols[avgCostIdx]) : undefined;
      if ((avgCost === undefined || avgCost <= 0) && totalCostIdx !== -1) {
        const totalCost = parseNumericCell(cols[totalCostIdx]);
        if (totalCost !== undefined && totalCost > 0) {
          avgCost = Number((totalCost / shares).toFixed(4));
        }
      }

      const fallbackPrice = priceIdx !== -1 ? parseNumericCell(cols[priceIdx]) : undefined;
      const rawName = nameIdx !== -1 ? (cols[nameIdx] || '').trim() : undefined;

      rows.push({
        symbol,
        name: rawName || undefined,
        shares: Number(shares.toFixed(6)),
        avgCost: avgCost !== undefined && avgCost >= 0 ? Number(avgCost.toFixed(4)) : undefined,
        fallbackPrice:
          fallbackPrice !== undefined && fallbackPrice > 0
            ? Number(fallbackPrice.toFixed(4))
            : undefined,
        currency: rawCcy && /^[A-Z]{3}$/.test(rawCcy) ? rawCcy : undefined,
        exchange: rawExch ? rawExch.trim().toUpperCase() : undefined,
      });
    }
  } else {
    // Headerless mode: supports "SYMBOL, SHARES, AVG_COST" or "SYMBOL SHARES AVG_COST"
    for (const line of lines) {
      let cols: string[];
      if (line.includes('\t')) {
        cols = splitDelimitedLine(line, '\t');
      } else if (line.includes(',')) {
        cols = splitDelimitedLine(line, ',');
      } else if (line.includes(';')) {
        cols = splitDelimitedLine(line, ';');
      } else {
        cols = line.split(/\s+/);
      }

      if (cols.length < 2) {
        skippedCount++;
        continue;
      }

      const symbol = normalizeImportedSymbol(cols[0], undefined, assumeTsxForCad);
      const shares = parseNumericCell(cols[1]);
      if (!isValidTickerToken(symbol) || shares === undefined || shares <= 0) {
        skippedCount++;
        continue;
      }

      const avgCost = cols.length >= 3 ? parseNumericCell(cols[2]) : undefined;
      const rawCcy = cols.length >= 4 ? (cols[3] || '').trim().toUpperCase() : undefined;

      rows.push({
        symbol,
        shares: Number(shares.toFixed(6)),
        avgCost: avgCost !== undefined && avgCost >= 0 ? Number(avgCost.toFixed(4)) : undefined,
        currency: rawCcy && /^[A-Z]{3}$/.test(rawCcy) ? rawCcy : undefined,
      });
    }
  }

  const merged = mergeParsedDuplicates(rows);
  if (rows.length > merged.length) {
    warnings.push(
      `Combined ${rows.length - merged.length} duplicate ticker row${
        rows.length - merged.length === 1 ? '' : 's'
      } using weighted average cost.`
    );
  }

  return {
    rows: merged,
    skippedCount,
    warnings,
  };
}

export function parseMultipleHoldingsTexts(
  texts: string[],
  options: { assumeTsxForCad?: boolean } = {}
): StockImportParseResult {
  const allRows: ParsedStockImportRow[] = [];
  const allWarnings: string[] = [];
  let totalSkipped = 0;

  for (const t of texts) {
    if (!t || !t.trim()) continue;
    const res = parseHoldingsImportText(t, options);
    allRows.push(...res.rows);
    totalSkipped += res.skippedCount;
  }

  const merged = mergeParsedDuplicates(allRows);
  if (allRows.length > merged.length) {
    allWarnings.push(
      `Combined ${allRows.length - merged.length} duplicate ticker row${
        allRows.length - merged.length === 1 ? '' : 's'
      } across imported entries using weighted average cost.`
    );
  }

  return {
    rows: merged,
    skippedCount: totalSkipped,
    warnings: allWarnings,
  };
}

export function serializeRowsToCsv(rows: ParsedStockImportRow[]): string {
  if (rows.length === 0) return '';
  const header = 'Symbol,Shares,Avg Cost,Currency,Name';
  const lines = rows.map((r) => {
    const avg = r.avgCost !== undefined ? String(r.avgCost) : '';
    const ccy = r.currency || '';
    const name = r.name ? `"${r.name.replace(/"/g, '""')}"` : '';
    return `${r.symbol},${r.shares},${avg},${ccy},${name}`;
  });
  return [header, ...lines].join('\n');
}

export const SAMPLE_HOLDINGS_CSV = [
  'Symbol,Name,Shares,Avg Cost,Exchange,Currency',
  'VFV.TO,Vanguard S&P 500 Index ETF,120,132.45,TSX,CAD',
  'XEQT.TO,iShares Core Equity ETF Portfolio,250,31.80,TSX,CAD',
  'SHOP.TO,Shopify Inc.,40,108.50,TSX,CAD',
  'AAPL,Apple Inc.,25,185.00,NASDAQ,USD',
  'MSFT,Microsoft Corporation,15,410.25,NASDAQ,USD',
].join('\n');
