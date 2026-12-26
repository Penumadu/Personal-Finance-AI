"""
Yahoo Finance quote fetcher using the public v8 chart endpoint (no extra dependencies).
"""
from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List


_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)


def fetch_single_quote(symbol: str, timeout: float = 6.0) -> Dict[str, Any]:
    clean_symbol = symbol.strip().upper()
    if not clean_symbol:
        raise ValueError("Empty ticker symbol")

    encoded = urllib.parse.quote(clean_symbol, safe="")
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?interval=1d&range=5d"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": _USER_AGENT,
            "Accept": "application/json",
        },
    )

    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    chart = payload.get("chart") or {}
    if chart.get("error"):
        raise ValueError(chart["error"].get("description") or f"Yahoo error for {clean_symbol}")

    results = chart.get("result") or []
    if not results:
        raise ValueError(f"No market data returned for {clean_symbol}")

    meta = results[0].get("meta") or {}
    price = meta.get("regularMarketPrice")
    prev_close = meta.get("chartPreviousClose") or meta.get("previousClose") or price

    if price is None:
        # Fallback to last non-null close in indicators
        closes = (
            ((results[0].get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
        )
        valid_closes = [c for c in closes if c is not None]
        if not valid_closes:
            raise ValueError(f"No price available for {clean_symbol}")
        price = valid_closes[-1]
        if len(valid_closes) >= 2 and prev_close is None:
            prev_close = valid_closes[-2]

    price_f = float(price)
    prev_f = float(prev_close) if prev_close is not None else price_f
    day_change = price_f - prev_f
    day_change_pct = (day_change / prev_f * 100.0) if prev_f > 0 else 0.0

    return {
        "symbol": meta.get("symbol") or clean_symbol,
        "name": meta.get("longName") or meta.get("shortName") or clean_symbol,
        "price": round(price_f, 4),
        "previousClose": round(prev_f, 4),
        "dayChange": round(day_change, 4),
        "dayChangePercent": round(day_change_pct, 2),
        "currency": meta.get("currency") or "USD",
        "exchange": meta.get("exchangeName") or "",
        "marketState": meta.get("marketState") or "",
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }


def fetch_quotes_batch(symbols: List[str]) -> Dict[str, Any]:
    quotes: Dict[str, Dict[str, Any]] = {}
    errors: Dict[str, str] = {}

    seen = set()
    for raw in symbols:
        sym = (raw or "").strip().upper()
        if not sym or sym in seen:
            continue
        seen.add(sym)
        try:
            quotes[sym] = fetch_single_quote(sym)
        except urllib.error.HTTPError as exc:
            errors[sym] = f"HTTP {exc.code}"
        except Exception as exc:
            errors[sym] = str(exc)

    return {
        "quotes": quotes,
        "errors": errors,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
    }
