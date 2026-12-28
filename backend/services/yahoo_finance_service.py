"""
Market Quote, FX, and Ticker Search Service (stdlib-only, zero extra dependencies).

Resilient multi-provider pipeline to avoid Yahoo Finance HTTP 429 rate limits
(especially on shared cloud / serverless IPs):
  1. In-memory TTL cache (5m quotes, 30m FX, 15m search) + stale-on-error fallback
  2. Yahoo Finance (query2/query1 + fc.yahoo.com cookie/crumb handshake + 429 circuit breaker)
  3. TradingView Scanner API (supports US NASDAQ/NYSE/AMEX + Canadian TSX/TSXV/NEO tickers)
  4. CNBC REST Quote JSON API (fast US equities & ETFs fallback)
  5. Stooq Direct CSV API (US .us & Canadian .ca/.to EOD quotes fallback)

FX conversion uses official Bank of Canada Valet API (for CAD pairs) and
Frankfurter (ECB) public FX API before falling back to Yahoo FX or static rates.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import http.cookiejar
import io
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

_BROWSER_HEADERS = {
    "User-Agent": _USER_AGENT,
    "Accept": "application/json,text/plain,*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

# Fallback spot FX approximations if all live FX providers are unreachable offline
_FALLBACK_TO_USD: Dict[str, float] = {
    "USD": 1.0,
    "CAD": 0.72,
    "EUR": 1.08,
    "GBP": 1.27,
}

# Popular Canadian & US ETFs and equities for instant search & offline resilience
_POPULAR_CATALOGUE: List[Dict[str, str]] = [
    {"symbol": "VFV.TO", "name": "Vanguard S&P 500 Index ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "XEQT.TO", "name": "iShares Core Equity ETF Portfolio", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "VEQT.TO", "name": "Vanguard All-Equity ETF Portfolio", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "VGRO.TO", "name": "Vanguard Growth ETF Portfolio", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "VBAL.TO", "name": "Vanguard Balanced ETF Portfolio", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "XIU.TO", "name": "iShares S&P/TSX 60 Index ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "XIC.TO", "name": "iShares Core S&P/TSX Capped Composite Index ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "ZSP.TO", "name": "BMO S&P 500 Index ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "VDY.TO", "name": "Vanguard FTSE Canadian High Dividend Yield Index ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "CASH.TO", "name": "Global X High Interest Savings ETF", "exchange": "TSX", "quoteType": "ETF"},
    {"symbol": "SHOP.TO", "name": "Shopify Inc.", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "RY.TO", "name": "Royal Bank of Canada", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "TD.TO", "name": "The Toronto-Dominion Bank", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "BNS.TO", "name": "The Bank of Nova Scotia", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "BMO.TO", "name": "Bank of Montreal", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "CM.TO", "name": "Canadian Imperial Bank of Commerce", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "ENB.TO", "name": "Enbridge Inc.", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "CNR.TO", "name": "Canadian National Railway Company", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "CP.TO", "name": "Canadian Pacific Kansas City Limited", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "CSU.TO", "name": "Constellation Software Inc.", "exchange": "TSX", "quoteType": "EQUITY"},
    {"symbol": "AAPL", "name": "Apple Inc.", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "MSFT", "name": "Microsoft Corporation", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "NVDA", "name": "NVIDIA Corporation", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "GOOGL", "name": "Alphabet Inc.", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "AMZN", "name": "Amazon.com, Inc.", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "META", "name": "Meta Platforms, Inc.", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "TSLA", "name": "Tesla, Inc.", "exchange": "NASDAQ", "quoteType": "EQUITY"},
    {"symbol": "BRK-B", "name": "Berkshire Hathaway Inc. Class B", "exchange": "NYSE", "quoteType": "EQUITY"},
    {"symbol": "SPY", "name": "SPDR S&P 500 ETF Trust", "exchange": "NYSEArca", "quoteType": "ETF"},
    {"symbol": "VOO", "name": "Vanguard S&P 500 ETF", "exchange": "NYSEArca", "quoteType": "ETF"},
    {"symbol": "QQQ", "name": "Invesco QQQ Trust", "exchange": "NASDAQ", "quoteType": "ETF"},
    {"symbol": "VTI", "name": "Vanguard Total Stock Market ETF", "exchange": "NYSEArca", "quoteType": "ETF"},
]

# TTL Caches
_QUOTE_TTL_SECONDS = 300.0   # 5 minutes
_FX_TTL_SECONDS = 1800.0     # 30 minutes
_SEARCH_TTL_SECONDS = 900.0  # 15 minutes
_YAHOO_COOLDOWN_SECONDS = 90.0

_MAX_CACHE_ENTRIES = 512
_QUOTE_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_FX_CACHE: Dict[str, Tuple[float, float]] = {}
_SEARCH_CACHE: Dict[str, Tuple[float, List[Dict[str, Any]]]] = {}


def _cache_put(cache: Dict[str, Any], key: str, value: Any) -> None:
    if len(cache) >= _MAX_CACHE_ENTRIES and key not in cache:
        oldest_key = min(cache, key=lambda k: cache[k][0])
        cache.pop(oldest_key, None)
    cache[key] = (time.monotonic(), value)

# Yahoo session state (cookie jar + crumb + 429 cooldown)
_yahoo_cookie_jar: Optional[http.cookiejar.CookieJar] = None
_yahoo_opener: Optional[urllib.request.OpenerDirector] = None
_yahoo_crumb: Optional[str] = None
_yahoo_crumb_ts: float = 0.0
_yahoo_cooldown_until: float = 0.0


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _build_quote_dict(
    symbol: str,
    name: str,
    price: float,
    prev_close: float,
    currency: str,
    exchange: str = "",
    market_state: str = "",
    day_change_override: Optional[float] = None,
    day_change_pct_override: Optional[float] = None,
) -> Dict[str, Any]:
    price_f = float(price)
    prev_f = float(prev_close) if prev_close and prev_close > 0 else price_f
    day_change = (
        float(day_change_override)
        if day_change_override is not None
        else (price_f - prev_f)
    )
    day_change_pct = (
        float(day_change_pct_override)
        if day_change_pct_override is not None
        else ((day_change / prev_f * 100.0) if prev_f > 0 else 0.0)
    )
    return {
        "symbol": symbol,
        "name": name or symbol,
        "price": round(price_f, 4),
        "previousClose": round(prev_f, 4),
        "dayChange": round(day_change, 4),
        "dayChangePercent": round(day_change_pct, 2),
        "currency": (currency or "USD").strip().upper(),
        "exchange": exchange or "",
        "marketState": market_state or "",
        "updatedAt": _now_iso(),
    }


def _ensure_yahoo_session(timeout: float = 4.0, force: bool = False) -> Tuple[Optional[urllib.request.OpenerDirector], Optional[str]]:
    """Acquire and cache a Yahoo Finance cookie + crumb session for 30 minutes."""
    global _yahoo_cookie_jar, _yahoo_opener, _yahoo_crumb, _yahoo_crumb_ts, _yahoo_cooldown_until

    now = time.monotonic()
    if now < _yahoo_cooldown_until:
        return None, None

    if (
        not force
        and _yahoo_opener is not None
        and _yahoo_crumb
        and (now - _yahoo_crumb_ts) < 1800.0
    ):
        return _yahoo_opener, _yahoo_crumb

    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    headers = {
        **_BROWSER_HEADERS,
        "Referer": "https://finance.yahoo.com/",
    }

    try:
        req_init = urllib.request.Request("https://fc.yahoo.com", headers=headers)
        try:
            with opener.open(req_init, timeout=timeout):
                pass
        except urllib.error.HTTPError as exc:
            # fc.yahoo.com intentionally returns 404 while setting the B/A3 session cookies
            if exc.code == 429:
                _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS
                return None, None

        req_crumb = urllib.request.Request(
            "https://query2.finance.yahoo.com/v1/test/getcrumb",
            headers=headers,
        )
        with opener.open(req_crumb, timeout=timeout) as resp:
            crumb = resp.read().decode("utf-8", errors="replace").strip()

        if not crumb or "<" in crumb or len(crumb) > 64:
            return None, None

        _yahoo_cookie_jar = jar
        _yahoo_opener = opener
        _yahoo_crumb = crumb
        _yahoo_crumb_ts = time.monotonic()
        return opener, crumb
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS
        return None, None
    except Exception:
        return None, None


def _parse_yahoo_chart_payload(payload: Dict[str, Any], clean_symbol: str) -> Dict[str, Any]:
    chart = payload.get("chart") or {}
    if chart.get("error"):
        raise ValueError(chart["error"].get("description") or f"Yahoo error for {clean_symbol}")

    results = chart.get("result") or []
    if not results:
        raise ValueError(f"No market data returned for {clean_symbol}")

    meta = results[0].get("meta") or {}
    price = meta.get("regularMarketPrice")
    prev_close = meta.get("chartPreviousClose") or meta.get("previousClose")

    closes = ((results[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    valid_closes = [float(c) for c in closes if c is not None]

    if price is None:
        if not valid_closes:
            raise ValueError(f"No price available for {clean_symbol}")
        price = valid_closes[-1]

    if prev_close is None:
        prev_close = valid_closes[-2] if len(valid_closes) >= 2 else price

    return _build_quote_dict(
        symbol=meta.get("symbol") or clean_symbol,
        name=meta.get("longName") or meta.get("shortName") or clean_symbol,
        price=float(price),
        prev_close=float(prev_close),
        currency=(meta.get("currency") or "USD").upper(),
        exchange=meta.get("exchangeName") or "",
        market_state=meta.get("marketState") or "",
    )


def _fetch_from_yahoo(clean_symbol: str, timeout: float = 4.5) -> Dict[str, Any]:
    """Tier 1: Fetch quote from Yahoo Finance (query2/query1 + cookie/crumb fallback)."""
    global _yahoo_cooldown_until

    if time.monotonic() < _yahoo_cooldown_until:
        raise RuntimeError("Yahoo Finance temporarily in rate-limit cooldown")

    encoded = urllib.parse.quote(clean_symbol, safe="")
    headers = {
        **_BROWSER_HEADERS,
        "Referer": "https://finance.yahoo.com/",
    }

    last_err: Optional[Exception] = None

    # 1a. Try query2 and query1 chart endpoints directly
    for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{encoded}?interval=1d&range=5d"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            return _parse_yahoo_chart_payload(payload, clean_symbol)
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code == 404:
                # Symbol genuinely not found on Yahoo
                break
            if exc.code == 429:
                # Yahoo ATS edge rate-limited this IP; trip cooldown immediately to avoid
                # wasting extra round-trips on query1/getcrumb and fail over to Tier 2 fast.
                _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS
                raise
            if exc.code in (401, 403):
                # Missing crumb/cookie auth — fall through to cookie+crumb session below
                break
        except Exception as exc:
            last_err = exc

    # 1b. Try authenticated cookie + crumb request on v7/finance/quote & v8/finance/chart
    opener, crumb = _ensure_yahoo_session(timeout=min(timeout, 4.0))
    if opener is not None and crumb:
        crumb_q = urllib.parse.quote(crumb, safe="")
        quote_url = f"https://query2.finance.yahoo.com/v7/finance/quote?symbols={encoded}&crumb={crumb_q}"
        try:
            req = urllib.request.Request(quote_url, headers=headers)
            with opener.open(req, timeout=timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            items = ((payload.get("quoteResponse") or {}).get("result")) or []
            if items:
                item = items[0]
                price = item.get("regularMarketPrice")
                if price is not None and float(price) > 0:
                    prev_close = item.get("regularMarketPreviousClose") or price
                    return _build_quote_dict(
                        symbol=item.get("symbol") or clean_symbol,
                        name=item.get("longName") or item.get("shortName") or clean_symbol,
                        price=float(price),
                        prev_close=float(prev_close),
                        currency=(item.get("currency") or "USD").upper(),
                        exchange=item.get("fullExchangeName") or item.get("exchange") or "",
                        market_state=item.get("marketState") or "",
                        day_change_override=item.get("regularMarketChange"),
                        day_change_pct_override=item.get("regularMarketChangePercent"),
                    )
        except urllib.error.HTTPError as exc:
            last_err = exc
            if exc.code == 429:
                _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS
        except Exception as exc:
            last_err = exc

    if isinstance(last_err, urllib.error.HTTPError) and last_err.code == 429:
        _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS

    raise last_err or RuntimeError(f"Yahoo Finance unavailable for {clean_symbol}")


def _tradingview_targets(clean_symbol: str) -> List[Tuple[str, List[str], List[str], str]]:
    """
    Map a Yahoo-style ticker (e.g. AAPL, BRK-B, VFV.TO, XEQT.TO, CVE.V, BIP-UN.TO)
    to TradingView (market, exchanges, candidate_names, default_currency) tuples.
    """
    upper = clean_symbol.upper()
    if upper.endswith(".TO"):
        base = upper[:-3]
        names = list(dict.fromkeys([base, base.replace("-", ".")]))
        return [("canada", ["TSX", "NEO", "TSXV"], names, "CAD")]
    if upper.endswith(".V") or upper.endswith(".VN"):
        base = upper.rsplit(".", 1)[0]
        names = list(dict.fromkeys([base, base.replace("-", ".")]))
        return [("canada", ["TSXV", "TSX"], names, "CAD")]
    if upper.endswith(".NE"):
        base = upper[:-3]
        names = list(dict.fromkeys([base, base.replace("-", ".")]))
        return [("canada", ["NEO", "TSX"], names, "CAD")]

    names = list(dict.fromkeys([upper, upper.replace("-", ".")]))
    return [
        ("america", ["NASDAQ", "NYSE", "AMEX"], names, "USD"),
        ("canada", ["TSX", "NEO", "TSXV"], names, "CAD"),
    ]


def _fetch_from_tradingview(clean_symbol: str, timeout: float = 5.0) -> Dict[str, Any]:
    """
    Tier 2: Fetch quote from TradingView's public scanner API.
    Supports both US (AAPL, MSFT, NVDA, VOO) and Canadian TSX/TSXV/NEO (VFV.TO, XEQT.TO, SHOP.TO).
    """
    if clean_symbol.endswith("=X"):
        raise ValueError("FX pair handled by FX pipeline")

    headers = {
        **_BROWSER_HEADERS,
        "Content-Type": "application/json",
        "Origin": "https://www.tradingview.com",
        "Referer": "https://www.tradingview.com/",
    }
    columns = [
        "name",
        "description",
        "close",
        "change",
        "change_abs",
        "currency",
        "exchange",
    ]

    for market, exchanges, candidate_names, default_ccy in _tradingview_targets(clean_symbol):
        url = f"https://scanner.tradingview.com/{market}/scan"
        for tv_name in candidate_names:
            payload = {
                "filter": [
                    {"left": "name", "operation": "equal", "right": tv_name},
                    {"left": "exchange", "operation": "in_range", "right": exchanges},
                ],
                "options": {"lang": "en"},
                "symbols": {"query": {"types": []}, "tickers": []},
                "columns": columns,
                "sort": {"sortBy": "volume", "sortOrder": "desc"},
                "range": [0, 5],
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = json.loads(resp.read().decode("utf-8"))

            rows = body.get("data") or []
            for row in rows:
                vals = row.get("d") or []
                if len(vals) < 7:
                    continue
                row_name, desc, close_val, change_pct, change_abs, ccy, exch = vals[:7]
                if str(row_name or "").upper() != tv_name.upper():
                    continue
                if close_val is None or float(close_val) <= 0:
                    continue
                price_f = float(close_val)
                chg_abs_f = float(change_abs) if change_abs is not None else 0.0
                chg_pct_f = float(change_pct) if change_pct is not None else 0.0
                prev_f = price_f - chg_abs_f
                if prev_f <= 0 and chg_pct_f != -100.0:
                    prev_f = price_f / (1.0 + chg_pct_f / 100.0)
                return _build_quote_dict(
                    symbol=clean_symbol,
                    name=str(desc or clean_symbol),
                    price=price_f,
                    prev_close=prev_f if prev_f > 0 else price_f,
                    currency=str(ccy or default_ccy).upper(),
                    exchange=str(exch or ""),
                    market_state="REGULAR",
                    day_change_override=chg_abs_f,
                    day_change_pct_override=chg_pct_f,
                )

    raise ValueError(f"Symbol {clean_symbol} not found on TradingView")


def _clean_num(val: Any) -> Optional[float]:
    if val is None:
        return None
    cleaned = re.sub(r"[^0-9.\-+]", "", str(val))
    if not cleaned or cleaned in {"+", "-", "."}:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _fetch_from_cnbc(clean_symbol: str, timeout: float = 4.5) -> Dict[str, Any]:
    """Tier 3: Fetch quote from CNBC's public JSON quote service (US stocks & ETFs)."""
    if "." in clean_symbol or clean_symbol.endswith("=X"):
        raise ValueError("Non-US or FX ticker skipped for CNBC")

    cnbc_sym = clean_symbol.replace("-", ".")
    encoded = urllib.parse.quote(cnbc_sym, safe="")
    url = (
        "https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol"
        f"?symbols={encoded}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=0&output=json&events=1"
    )
    req = urllib.request.Request(url, headers=_BROWSER_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    raw_items = (payload.get("FormattedQuoteResult") or {}).get("FormattedQuote") or []
    items = [raw_items] if isinstance(raw_items, dict) else raw_items
    if not items:
        raise ValueError(f"No CNBC quote for {clean_symbol}")

    item = items[0]
    price_f = _clean_num(item.get("last"))
    if price_f is None or price_f <= 0:
        raise ValueError(f"Invalid CNBC price for {clean_symbol}")

    prev_f = _clean_num(item.get("previous_day_closing"))
    chg_f = _clean_num(item.get("change"))
    chg_pct_f = _clean_num(item.get("change_pct"))

    if prev_f is None or prev_f <= 0:
        prev_f = (price_f - chg_f) if (chg_f is not None and price_f > chg_f) else price_f

    return _build_quote_dict(
        symbol=clean_symbol,
        name=str(item.get("name") or item.get("altName") or clean_symbol),
        price=price_f,
        prev_close=prev_f,
        currency=str(item.get("currencyCode") or item.get("currency") or "USD").upper(),
        exchange=str(item.get("exchange") or ""),
        market_state="REGULAR",
        day_change_override=chg_f,
        day_change_pct_override=chg_pct_f,
    )


def _fetch_from_stooq(clean_symbol: str, timeout: float = 5.0) -> Dict[str, Any]:
    """Tier 4: Fetch daily quote from Stooq's zero-key CSV endpoint."""
    if clean_symbol.endswith("=X"):
        raise ValueError("FX pair skipped for Stooq equity helper")

    upper = clean_symbol.upper()
    if upper.endswith(".TO"):
        base = upper[:-3].lower().replace("-", ".")
        candidates = [(f"{base}.ca", "CAD", "TSX"), (f"{base}.to", "CAD", "TSX")]
    elif upper.endswith(".V") or upper.endswith(".VN"):
        base = upper.rsplit(".", 1)[0].lower().replace("-", ".")
        candidates = [(f"{base}.ca", "CAD", "TSXV")]
    elif upper.endswith(".NE"):
        base = upper[:-3].lower().replace("-", ".")
        candidates = [(f"{base}.ca", "CAD", "NEO")]
    else:
        base = upper.lower().replace("-", ".")
        candidates = [(f"{base}.us", "USD", "US"), (f"{base}.ca", "CAD", "TSX")]

    catalogue_names = {c["symbol"]: c["name"] for c in _POPULAR_CATALOGUE}
    for stooq_sym, ccy, exch in candidates:
        for url in (
            f"https://stooq.com/q/l/?s={urllib.parse.quote(stooq_sym)}&f=sd2t2ohlcvn&h&e=csv",
            f"https://stooq.com/q/d/l/?s={urllib.parse.quote(stooq_sym)}&i=d",
        ):
            req = urllib.request.Request(url, headers=_BROWSER_HEADERS)
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    text = resp.read().decode("utf-8", errors="replace").strip()
            except Exception:
                continue

            if not text or "No data" in text or "Exceeded" in text or "Close" not in text:
                continue

            reader = list(csv.DictReader(io.StringIO(text)))
            valid_rows = [
                r for r in reader
                if _clean_num(r.get("Close")) and (_clean_num(r.get("Close")) or 0) > 0
            ]
            if not valid_rows:
                continue

            last_row = valid_rows[-1]
            price_f = float(_clean_num(last_row["Close"]) or 0.0)
            prev_f = (
                float(_clean_num(valid_rows[-2]["Close"]) or price_f)
                if len(valid_rows) >= 2
                else float(_clean_num(last_row.get("Open")) or price_f)
            )
            raw_name = (last_row.get("Name") or "").strip()
            return _build_quote_dict(
                symbol=clean_symbol,
                name=raw_name or catalogue_names.get(clean_symbol, clean_symbol),
                price=price_f,
                prev_close=prev_f,
                currency=ccy,
                exchange=exch,
                market_state="CLOSED",
            )

    raise ValueError(f"Symbol {clean_symbol} not found on Stooq")


def fetch_single_quote(symbol: str, timeout: float = 6.0) -> Dict[str, Any]:
    """
    Fetch a single stock/ETF quote with in-memory TTL caching and multi-provider fallbacks
    so HTTP 429 rate limits from Yahoo Finance never block adding or syncing holdings.
    """
    clean_symbol = (symbol or "").strip().upper()
    if not clean_symbol:
        raise ValueError("Empty ticker symbol")

    now = time.monotonic()
    cached = _QUOTE_CACHE.get(clean_symbol)
    if cached and (now - cached[0]) < _QUOTE_TTL_SECONDS:
        return cached[1]

    providers = (
        _fetch_from_yahoo,
        _fetch_from_tradingview,
        _fetch_from_cnbc,
        _fetch_from_stooq,
    )

    errors: List[str] = []
    for provider in providers:
        try:
            quote = provider(clean_symbol, timeout=min(timeout, 5.0))
            _cache_put(_QUOTE_CACHE, clean_symbol, quote)
            return quote
        except urllib.error.HTTPError as exc:
            errors.append(f"{provider.__name__}: HTTP {exc.code}")
        except Exception as exc:
            errors.append(f"{provider.__name__}: {exc}")

    # Stale-if-error fallback if we previously fetched this symbol during the runtime session
    if cached:
        return cached[1]

    raise ValueError(f"Ticker '{clean_symbol}' could not be resolved ({'; '.join(errors[:2])})")


def _fetch_boc_fx_to_cad(currency: str, timeout: float = 4.5) -> Optional[float]:
    """Fetch official daily exchange rate to CAD from the Bank of Canada Valet API."""
    ccy = currency.strip().upper()
    if ccy == "CAD":
        return 1.0
    series = f"FX{ccy}CAD"
    url = f"https://www.bankofcanada.ca/valet/observations/{series}/json?recent=1"
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "FinanceAI/1.0 (+https://www.bankofcanada.ca/valet)",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    observations = payload.get("observations") or []
    if not observations:
        return None
    raw_val = (observations[-1].get(series) or {}).get("v")
    rate = _clean_num(raw_val)
    return rate if (rate is not None and rate > 0) else None


def _fetch_frankfurter_fx(src: str, dst: str, timeout: float = 4.5) -> Optional[float]:
    """Fetch spot exchange rate from the public ECB/Frankfurter API (no API key)."""
    url = (
        f"https://api.frankfurter.dev/v1/latest"
        f"?base={urllib.parse.quote(src)}&symbols={urllib.parse.quote(dst)}"
    )
    req = urllib.request.Request(url, headers=_BROWSER_HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    rate = _clean_num((payload.get("rates") or {}).get(dst))
    return rate if (rate is not None and rate > 0) else None


def fetch_fx_rate(from_currency: str, to_currency: str, timeout: float = 5.0) -> float:
    """Resolve exchange rate from `from_currency` to `to_currency` with caching & official APIs."""
    src = (from_currency or "USD").strip().upper()
    dst = (to_currency or "USD").strip().upper()
    if src == dst:
        return 1.0

    cache_key = f"{src}->{dst}"
    now = time.monotonic()
    cached = _FX_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _FX_TTL_SECONDS:
        return cached[1]

    # 1. Official Bank of Canada Valet API for CAD conversions (zero 429s)
    try:
        if dst == "CAD":
            rate = _fetch_boc_fx_to_cad(src, timeout=timeout)
            if rate and rate > 0:
                _cache_put(_FX_CACHE, cache_key, round(rate, 6))
                return round(rate, 6)
        elif src == "CAD":
            inv = _fetch_boc_fx_to_cad(dst, timeout=timeout)
            if inv and inv > 0:
                rate = round(1.0 / inv, 6)
                _cache_put(_FX_CACHE, cache_key, rate)
                return rate
    except Exception:
        pass

    # 2. Frankfurter (ECB) open FX API
    try:
        rate = _fetch_frankfurter_fx(src, dst, timeout=timeout)
        if rate and rate > 0:
            _cache_put(_FX_CACHE, cache_key, round(rate, 6))
            return round(rate, 6)
    except Exception:
        pass

    # 3. Yahoo FX pair fallback (only if Yahoo is not in 429 cooldown)
    if time.monotonic() >= _yahoo_cooldown_until:
        try:
            q = _fetch_from_yahoo(f"{src}{dst}=X", timeout=timeout)
            if q["price"] > 0:
                rate = round(float(q["price"]), 6)
                _cache_put(_FX_CACHE, cache_key, rate)
                return rate
        except Exception:
            pass

    # 4. Offline static fallback
    if cached:
        return cached[1]
    src_usd = _FALLBACK_TO_USD.get(src, 1.0)
    dst_usd = _FALLBACK_TO_USD.get(dst, 1.0)
    return round(src_usd / dst_usd, 6) if dst_usd > 0 else 1.0


def fetch_quotes_batch(symbols: List[str], target_currency: str = "CAD") -> Dict[str, Any]:
    quotes: Dict[str, Dict[str, Any]] = {}
    errors: Dict[str, str] = {}
    target_ccy = (target_currency or "CAD").strip().upper()

    unique_symbols: List[str] = []
    seen = set()
    for raw in symbols:
        sym = (raw or "").strip().upper()
        if sym and sym not in seen:
            seen.add(sym)
            unique_symbols.append(sym)

    currencies_found = set()
    if len(unique_symbols) <= 1:
        for sym in unique_symbols:
            try:
                q = fetch_single_quote(sym)
                quotes[sym] = q
                currencies_found.add(q.get("currency", "USD"))
            except urllib.error.HTTPError as exc:
                errors[sym] = f"HTTP {exc.code}"
            except Exception as exc:
                errors[sym] = str(exc)
    else:
        max_workers = min(6, len(unique_symbols))
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            future_map = {pool.submit(fetch_single_quote, sym): sym for sym in unique_symbols}
            for fut in as_completed(future_map):
                sym = future_map[fut]
                try:
                    q = fut.result()
                    quotes[sym] = q
                    currencies_found.add(q.get("currency", "USD"))
                except urllib.error.HTTPError as exc:
                    errors[sym] = f"HTTP {exc.code}"
                except Exception as exc:
                    errors[sym] = str(exc)

    fx_rates: Dict[str, float] = {target_ccy: 1.0}
    for ccy in currencies_found:
        if ccy and ccy not in fx_rates:
            fx_rates[ccy] = fetch_fx_rate(ccy, target_ccy)

    return {
        "quotes": quotes,
        "fxRatesToTarget": fx_rates,
        "targetCurrency": target_ccy,
        "errors": errors,
        "fetchedAt": _now_iso(),
    }


def _search_catalogue(query: str, limit: int = 8) -> List[Dict[str, Any]]:
    q_up = query.upper()
    q_low = query.lower()
    exact_or_prefix: List[Dict[str, Any]] = []
    substring: List[Dict[str, Any]] = []
    for item in _POPULAR_CATALOGUE:
        sym = item["symbol"]
        name_low = item["name"].lower()
        if sym == q_up or sym.startswith(q_up):
            exact_or_prefix.append(dict(item))
        elif q_up in sym or q_low in name_low:
            substring.append(dict(item))
    return (exact_or_prefix + substring)[:limit]


def _search_yahoo_tickers(query: str, limit: int = 8, timeout: float = 4.0) -> List[Dict[str, Any]]:
    global _yahoo_cooldown_until
    if time.monotonic() < _yahoo_cooldown_until:
        return []

    encoded = urllib.parse.quote(query, safe="")
    url = (
        f"https://query2.finance.yahoo.com/v1/finance/search"
        f"?q={encoded}&quotesCount={max(1, min(limit, 15))}&newsCount=0"
    )
    req = urllib.request.Request(
        url,
        headers={
            **_BROWSER_HEADERS,
            "Referer": "https://finance.yahoo.com/",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            _yahoo_cooldown_until = time.monotonic() + _YAHOO_COOLDOWN_SECONDS
        return []
    except Exception:
        return []

    matches: List[Dict[str, Any]] = []
    for item in payload.get("quotes") or []:
        qtype = (item.get("quoteType") or "").upper()
        if qtype not in {"EQUITY", "ETF", "MUTUALFUND", "INDEX"}:
            continue
        sym = item.get("symbol")
        if not sym:
            continue
        matches.append({
            "symbol": sym,
            "name": item.get("longname") or item.get("shortname") or sym,
            "exchange": item.get("exchDisp") or item.get("exchange") or "",
            "quoteType": qtype,
        })
    return matches


def _search_tradingview_tickers(query: str, limit: int = 8, timeout: float = 4.0) -> List[Dict[str, Any]]:
    encoded = urllib.parse.quote(query, safe="")
    url = f"https://symbol-search.tradingview.com/symbol_search/?text={encoded}&type="
    req = urllib.request.Request(
        url,
        headers={
            **_BROWSER_HEADERS,
            "Origin": "https://www.tradingview.com",
            "Referer": "https://www.tradingview.com/",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            items = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return []

    allowed_exchanges = {"NASDAQ", "NYSE", "AMEX", "NYSE ARCA", "TSX", "TSXV", "NEO"}
    results: List[Dict[str, Any]] = []
    if not isinstance(items, list):
        return []

    for item in items:
        exch = str(item.get("exchange") or "").upper().strip()
        raw_sym = re.sub(r"<[^>]+>", "", str(item.get("symbol") or "")).strip().upper()
        desc = re.sub(r"<[^>]+>", "", str(item.get("description") or raw_sym)).strip()
        itype = str(item.get("type") or "").lower()
        if not raw_sym or exch not in allowed_exchanges:
            continue
        if itype not in {"stock", "fund", "dr", "etf", "index", ""}:
            continue

        yahoo_sym = raw_sym.replace(".", "-")
        if exch == "TSX":
            yahoo_sym = f"{yahoo_sym}.TO"
        elif exch == "TSXV":
            yahoo_sym = f"{yahoo_sym}.V"
        elif exch == "NEO":
            yahoo_sym = f"{yahoo_sym}.NE"

        qtype = "ETF" if ("etf" in itype or "fund" in itype or "ETF" in desc) else "EQUITY"
        results.append({
            "symbol": yahoo_sym,
            "name": desc,
            "exchange": exch,
            "quoteType": qtype,
        })
        if len(results) >= limit:
            break
    return results


def search_tickers(query: str, limit: int = 8, timeout: float = 5.0) -> List[Dict[str, Any]]:
    q = (query or "").strip()
    if not q:
        return []

    cache_key = f"{q.lower()}:{limit}"
    now = time.monotonic()
    cached = _SEARCH_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _SEARCH_TTL_SECONDS:
        return cached[1]

    local_matches = _search_catalogue(q, limit=limit)
    remote_matches = _search_yahoo_tickers(q, limit=limit, timeout=timeout)
    if not remote_matches:
        remote_matches = _search_tradingview_tickers(q, limit=limit, timeout=timeout)

    merged: List[Dict[str, Any]] = []
    seen = set()
    for item in [*remote_matches, *local_matches]:
        sym = item["symbol"].upper()
        if sym in seen:
            continue
        seen.add(sym)
        merged.append(item)
        if len(merged) >= limit:
            break

    if merged:
        _cache_put(_SEARCH_CACHE, cache_key, merged)
    return merged
