"""
Bank of Canada Interest Rate Service (Valet API + optional custom API key override).

Fetches official Bank of Canada policy rate (V39079 - Target for the overnight rate)
and Chartered Bank Prime Rate (V80691311), tracks rate hikes/cuts over time,
and caches results in memory with a built-in fallback if offline.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import os
import time
from typing import Any, Dict, List, Optional
import urllib.error
import urllib.request

DEFAULT_BOC_VALET_URL = (
    "https://www.bankofcanada.ca/valet/observations/V39079,V80691311/json?start_date=2020-01-01"
)
CACHE_TTL_SECONDS = 6 * 60 * 60  # 6 hours
ERROR_RETRY_TTL_SECONDS = 60     # Retry after 60s when running on fallback/stale cache
STANDARD_PRIME_SPREAD = 2.20     # Canadian chartered bank prime = BoC overnight target + 2.20%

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


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class BankOfCanadaRatesService:
    """Fetches and caches live Bank of Canada policy and prime rates."""

    def __init__(self) -> None:
        self._cache: Optional[Dict[str, Any]] = None
        self._cache_expires_at: float = 0.0

    def get_canada_rates(
        self,
        force_refresh: bool = False,
        api_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = time.monotonic()
        if not force_refresh and self._cache is not None and now < self._cache_expires_at:
            return self._cache

        url = os.getenv("BOC_API_URL", DEFAULT_BOC_VALET_URL)
        resolved_key = (api_key or os.getenv("BOC_API_KEY") or "").strip()

        headers = {
            "Accept": "application/json",
            "User-Agent": "FinanceAI/1.1 (+https://bankofcanada.ca/valet)",
        }
        if resolved_key:
            headers["Authorization"] = f"Bearer {resolved_key}"
            headers["X-API-Key"] = resolved_key

        try:
            req = urllib.request.Request(url, headers=headers, method="GET")
            with urllib.request.urlopen(req, timeout=8) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            parsed = self._parse_valet_payload(raw, source="bank_of_canada_valet")
            is_live = parsed.get("source") == "bank_of_canada_valet"
            self._cache = parsed
            self._cache_expires_at = now + (CACHE_TTL_SECONDS if is_live else ERROR_RETRY_TTL_SECONDS)
            return parsed
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as exc:
            if self._cache is not None:
                # Preserve previous valid snapshot during transient outage, retry in 60s
                self._cache_expires_at = now + ERROR_RETRY_TTL_SECONDS
                return self._cache
            fallback = self._build_fallback(error=str(exc))
            self._cache = fallback
            self._cache_expires_at = now + ERROR_RETRY_TTL_SECONDS
            return fallback

    def _parse_valet_payload(
        self, payload: Dict[str, Any], source: str
    ) -> Dict[str, Any]:
        observations = payload.get("observations") or []
        latest_policy: Optional[float] = None
        latest_prime: Optional[float] = None
        latest_date: str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        last_policy: Optional[float] = None
        observed_prime: Optional[float] = None
        observed_prime_policy_anchor: Optional[float] = None
        prime_spread: float = STANDARD_PRIME_SPREAD
        rate_events: List[Dict[str, Any]] = []

        for obs in observations:
            d = str(obs.get("d") or "").strip()
            if not d:
                continue
            pol_raw = (obs.get("V39079") or {}).get("v")
            pri_raw = (obs.get("V80691311") or {}).get("v")

            pol: Optional[float] = None
            if pol_raw is not None:
                try:
                    pol = float(pol_raw)
                except (TypeError, ValueError):
                    pol = None

            pri: Optional[float] = None
            if pri_raw is not None:
                try:
                    pri = float(pri_raw)
                except (TypeError, ValueError):
                    pri = None

            policy_changed_today = (
                pol is not None
                and last_policy is not None
                and abs(pol - last_policy) >= 0.001
            )

            # Weekly V80691311 prints on Wednesdays BEFORE commercial banks move Prime on Thursday.
            # Ignore a same-Wednesday pre-announcement V80691311 print when V39079 changed that day.
            if pri is not None and not policy_changed_today:
                observed_prime = pri
                ref_pol = pol if pol is not None else last_policy
                if ref_pol is not None:
                    observed_prime_policy_anchor = ref_pol
                    inferred_spread = round(pri - ref_pol, 2)
                    if 1.50 <= inferred_spread <= 3.00:
                        prime_spread = inferred_spread
                latest_prime = pri

            if pol is not None:
                latest_policy = pol
                latest_date = d

                # If V39079 moved since the last weekly V80691311 observation, project the effective
                # Prime Rate immediately using the established bank spread (+2.20%) so rate-change
                # events and variable mortgages don't lag by 6 days until next Wednesday's V80691311.
                if (
                    observed_prime is not None
                    and observed_prime_policy_anchor is not None
                    and abs(pol - observed_prime_policy_anchor) < 0.001
                ):
                    effective_prime = round(observed_prime, 2)
                else:
                    effective_prime = round(pol + prime_spread, 2)

                latest_prime = effective_prime

                if last_policy is None:
                    rate_events.append(
                        {
                            "date": d,
                            "policyRate": round(pol, 2),
                            "primeRate": effective_prime,
                            "changeBps": 0,
                        }
                    )
                elif policy_changed_today and last_policy is not None:
                    change_bps = int(round((pol - last_policy) * 100))
                    rate_events.append(
                        {
                            "date": d,
                            "policyRate": round(pol, 2),
                            "primeRate": effective_prime,
                            "changeBps": change_bps,
                        }
                    )
                last_policy = pol

        if latest_policy is None:
            return self._build_fallback(error="No V39079 observations returned")

        if latest_prime is None:
            latest_prime = round(latest_policy + prime_spread, 2)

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
            "fetchedAt": _utc_now_iso(),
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
            "fetchedAt": _utc_now_iso(),
        }
        if error:
            result["note"] = f"Live Bank of Canada Valet API unavailable ({error}); using cached rate history."
        return result
