"""
Bank of Canada Interest Rate Service (Valet API + optional custom API key override).

Fetches official Bank of Canada policy rate (V39079 - Target for the overnight rate)
and Chartered Bank Prime Rate (V80691311), tracks rate hikes/cuts over time,
and caches results in memory with a built-in fallback if offline.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime
from typing import Any, Dict, List, Optional

DEFAULT_BOC_VALET_URL = (
    "https://www.bankofcanada.ca/valet/observations/V39079,V80691311/json?start_date=2020-01-01"
)
CACHE_TTL_SECONDS = 6 * 60 * 60  # 6 hours

# Fallback Bank of Canada policy & prime rate milestones (used only if network is unreachable)
FALLBACK_RATE_EVENTS: List[Dict[str, Any]] = [
    {"date": "2022-03-02", "policyRate": 0.50, "primeRate": 2.70, "changeBps": 25},
    {"date": "2022-04-13", "policyRate": 1.00, "primeRate": 3.20, "changeBps": 50},
    {"date": "2022-06-01", "policyRate": 1.50, "primeRate": 3.70, "changeBps": 50},
    {"date": "2022-07-13", "policyRate": 2.50, "primeRate": 4.70, "changeBps": 100},
    {"date": "2022-09-07", "policyRate": 3.25, "primeRate": 5.45, "changeBps": 75},
    {"date": "2022-10-26", "policyRate": 3.75, "primeRate": 5.95, "changeBps": 50},
    {"date": "2022-12-07", "policyRate": 4.25, "primeRate": 6.45, "changeBps": 50},
    {"date": "2023-01-25", "policyRate": 4.50, "primeRate": 6.70, "changeBps": 25},
    {"date": "2023-06-07", "policyRate": 4.75, "primeRate": 6.95, "changeBps": 25},
    {"date": "2023-07-12", "policyRate": 5.00, "primeRate": 7.20, "changeBps": 25},
    {"date": "2024-06-05", "policyRate": 4.75, "primeRate": 6.95, "changeBps": -25},
    {"date": "2024-07-24", "policyRate": 4.50, "primeRate": 6.70, "changeBps": -25},
    {"date": "2024-09-04", "policyRate": 4.25, "primeRate": 6.45, "changeBps": -25},
    {"date": "2024-10-23", "policyRate": 3.75, "primeRate": 5.95, "changeBps": -50},
    {"date": "2024-12-11", "policyRate": 3.25, "primeRate": 5.45, "changeBps": -50},
    {"date": "2025-01-29", "policyRate": 3.00, "primeRate": 5.20, "changeBps": -25},
    {"date": "2025-03-12", "policyRate": 2.75, "primeRate": 4.95, "changeBps": -25},
]


class BankOfCanadaRatesService:
    """Fetches and caches live Bank of Canada policy and prime rates."""

    def __init__(self) -> None:
        self._cache: Optional[Dict[str, Any]] = None
        self._cache_timestamp: float = 0.0

    def get_canada_rates(
        self,
        force_refresh: bool = False,
        api_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = time.monotonic()
        if (
            not force_refresh
            and self._cache is not None
            and (now - self._cache_timestamp) < CACHE_TTL_SECONDS
        ):
            return self._cache

        url = os.getenv("BOC_API_URL", DEFAULT_BOC_VALET_URL)
        resolved_key = (api_key or os.getenv("BOC_API_KEY") or "").strip()

        headers = {
            "Accept": "application/json",
            "User-Agent": "FinanceAI/1.0 (+https://bankofcanada.ca/valet)",
        }
        if resolved_key:
            headers["Authorization"] = f"Bearer {resolved_key}"
            headers["X-API-Key"] = resolved_key

        try:
            req = urllib.request.Request(url, headers=headers, method="GET")
            with urllib.request.urlopen(req, timeout=8) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            parsed = self._parse_valet_payload(raw, source="bank_of_canada_valet")
            self._cache = parsed
            self._cache_timestamp = now
            return parsed
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as exc:
            fallback = self._build_fallback(error=str(exc))
            if self._cache is None:
                self._cache = fallback
                self._cache_timestamp = now
            return self._cache

    def _parse_valet_payload(
        self, payload: Dict[str, Any], source: str
    ) -> Dict[str, Any]:
        observations = payload.get("observations") or []
        latest_policy: Optional[float] = None
        latest_prime: Optional[float] = None
        latest_date: str = datetime.utcnow().strftime("%Y-%m-%d")

        last_policy: Optional[float] = None
        last_prime: Optional[float] = None
        rate_events: List[Dict[str, Any]] = []

        for obs in observations:
            d = str(obs.get("d") or "").strip()
            if not d:
                continue
            pol_raw = (obs.get("V39079") or {}).get("v")
            pri_raw = (obs.get("V80691311") or {}).get("v")

            if pri_raw is not None:
                try:
                    last_prime = float(pri_raw)
                except (TypeError, ValueError):
                    pass

            if pol_raw is not None:
                try:
                    pol = float(pol_raw)
                except (TypeError, ValueError):
                    continue

                latest_policy = pol
                latest_date = d
                effective_prime = (
                    last_prime if last_prime is not None else round(pol + 2.20, 2)
                )
                latest_prime = effective_prime

                if last_policy is None:
                    rate_events.append(
                        {
                            "date": d,
                            "policyRate": round(pol, 2),
                            "primeRate": round(effective_prime, 2),
                            "changeBps": 0,
                        }
                    )
                elif abs(pol - last_policy) >= 0.001:
                    change_bps = int(round((pol - last_policy) * 100))
                    rate_events.append(
                        {
                            "date": d,
                            "policyRate": round(pol, 2),
                            "primeRate": round(effective_prime, 2),
                            "changeBps": change_bps,
                        }
                    )
                last_policy = pol

        if latest_policy is None:
            return self._build_fallback(error="No V39079 observations returned")

        if latest_prime is None:
            latest_prime = round(latest_policy + 2.20, 2)

        # Keep most recent 24 rate-change decisions (excluding initial baseline if >1)
        decisions = [e for e in rate_events if e["changeBps"] != 0]
        if not decisions and rate_events:
            decisions = rate_events[-1:]
        last_decision = decisions[-1] if decisions else {
            "date": latest_date,
            "policyRate": round(latest_policy, 2),
            "primeRate": round(latest_prime, 2),
            "changeBps": 0,
        }

        return {
            "policyRate": round(latest_policy, 2),
            "primeRate": round(latest_prime, 2),
            "asOfDate": latest_date,
            "lastChangeBps": last_decision["changeBps"],
            "lastChangeDate": last_decision["date"],
            "rateChanges": decisions[-24:],
            "source": source,
            "fetchedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        }

    def _build_fallback(self, error: Optional[str] = None) -> Dict[str, Any]:
        latest = FALLBACK_RATE_EVENTS[-1]
        result: Dict[str, Any] = {
            "policyRate": latest["policyRate"],
            "primeRate": latest["primeRate"],
            "asOfDate": latest["date"],
            "lastChangeBps": latest["changeBps"],
            "lastChangeDate": latest["date"],
            "rateChanges": FALLBACK_RATE_EVENTS,
            "source": "fallback_cache",
            "fetchedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        }
        if error:
            result["note"] = f"Live Bank of Canada Valet API unavailable ({error}); using cached rate history."
        return result
