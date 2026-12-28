"""
Income Aggregation Service
"""
from typing import Any, Dict, List

FREQUENCY_TO_MONTHLY: Dict[str, float] = {
    "weekly": 52.0 / 12.0,
    "biweekly": 26.0 / 12.0,
    "monthly": 1.0,
    "quarterly": 4.0 / 12.0,
    "yearly": 1.0 / 12.0,
}

FREQUENCY_TO_ANNUAL: Dict[str, float] = {
    "weekly": 52.0,
    "biweekly": 26.0,
    "monthly": 12.0,
    "quarterly": 4.0,
    "yearly": 1.0,
}


class IncomeService:

    def __init__(self) -> None:
        self.sources: List[Dict[str, Any]] = []

    def get_sources(self) -> List[Dict[str, Any]]:
        """Get all income sources."""
        return list(self.sources)

    def add_source(self, source: Dict[str, Any]) -> Dict[str, Any]:
        """Add a new income source."""
        self.sources.append(source)
        return source

    def remove_source(self, source_id: str) -> bool:
        """Remove an income source."""
        for i, s in enumerate(self.sources):
            if s.get("id") == source_id:
                self.sources.pop(i)
                return True
        return False

    def get_summary(self) -> Dict[str, Any]:
        """Get income summary with exact calendar frequency conversion."""
        if not self.sources:
            return {
                "total_monthly": 0.0,
                "total_annual": 0.0,
                "sources": [],
                "monthly_average": 0.0,
            }

        total_annual = 0.0
        sources_data = []
        for s in self.sources:
            freq = str(s.get("frequency") or "monthly").lower()
            amt = float(s.get("amount") or 0.0)
            annual_amt = amt * FREQUENCY_TO_ANNUAL.get(freq, 12.0)
            monthly_amt = annual_amt / 12.0
            total_annual += annual_amt
            sources_data.append({
                "id": s.get("id"),
                "name": s.get("source_name"),
                "type": s.get("source_type"),
                "amount": amt,
                "frequency": freq,
                "monthly_amount": round(monthly_amt, 2),
                "annual_amount": round(annual_amt, 2),
            })

        total_monthly = total_annual / 12.0
        return {
            "total_monthly": round(total_monthly, 2),
            "total_annual": round(total_annual, 2),
            "sources": sources_data,
            "monthly_average": round(total_monthly / max(len(self.sources), 1), 2),
        }

    def get_trends(self, months: int = 12) -> Dict[str, Any]:
        """Get income trends over time."""
        summary = self.get_summary()
        monthly = summary["total_monthly"]

        return {
            "months": list(range(months, 0, -1)),
            "projected": [monthly] * months,
            "average": monthly,
        }

    def get_by_type(self) -> Dict[str, Any]:
        """Get monthly income breakdown by type."""
        type_totals: Dict[str, float] = {}
        for source in self.sources:
            income_type = str(source.get("source_type") or "other")
            freq = str(source.get("frequency") or "monthly").lower()
            amt = float(source.get("amount") or 0.0)
            multiplier = FREQUENCY_TO_MONTHLY.get(freq, 1.0)
            type_totals[income_type] = type_totals.get(income_type, 0.0) + (amt * multiplier)

        return {
            "by_type": {k: round(v, 2) for k, v in type_totals.items()},
        }
