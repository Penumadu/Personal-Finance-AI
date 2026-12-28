"""
Debt Payoff Planning Service
"""
import calendar
from datetime import datetime
from typing import Any, Dict, List, Tuple


def _add_months(dt: datetime, months: int) -> datetime:
    total_month = (dt.month - 1) + max(0, months)
    year = dt.year + total_month // 12
    month = (total_month % 12) + 1
    day = min(dt.day, calendar.monthrange(year, month)[1])
    return dt.replace(year=year, month=month, day=day)


class DebtService:

    def __init__(self) -> None:
        self.debts: List[Dict[str, Any]] = []

    def get_debts(self) -> List[Dict[str, Any]]:
        """Get all debts."""
        return list(self.debts)

    def _simulate_payoff(
        self,
        sorted_debts: List[Dict[str, Any]],
        monthly_budget: float,
        minimums_only: bool = False,
        max_months: int = 360,
    ) -> Tuple[float, int, List[Dict[str, Any]], bool]:
        balances = {d["id"]: float(d["balance"]) for d in sorted_debts}
        total_interest_paid = 0.0
        month = 0
        projections: List[Dict[str, Any]] = []

        while any(b > 0.01 for b in balances.values()) and month < max_months:
            month += 1
            month_payments: Dict[str, float] = {}
            month_remaining: Dict[str, float] = {}

            # 1. Accrue monthly interest on all active debts
            for debt in sorted_debts:
                debt_id = debt["id"]
                if balances[debt_id] <= 0.01:
                    balances[debt_id] = 0.0
                    month_payments[debt_id] = 0.0
                    continue
                monthly_rate = float(debt["interest_rate"]) / 100.0 / 12.0
                interest = balances[debt_id] * monthly_rate
                total_interest_paid += interest
                balances[debt_id] += interest
                month_payments[debt_id] = 0.0

            # 2. Pay minimum payments on all active debts first
            total_min = sum(
                float(d["minimum_payment"])
                for d in sorted_debts
                if balances[d["id"]] > 0.01
            )
            remaining_budget = total_min if minimums_only else max(monthly_budget, total_min)

            for debt in sorted_debts:
                debt_id = debt["id"]
                if balances[debt_id] <= 0.01:
                    continue
                pay = min(float(debt["minimum_payment"]), balances[debt_id], remaining_budget)
                balances[debt_id] = max(0.0, balances[debt_id] - pay)
                month_payments[debt_id] += pay
                remaining_budget -= pay

            # 3. Roll over remaining / freed budget to top-priority active debt(s)
            if not minimums_only:
                for debt in sorted_debts:
                    if remaining_budget <= 0.01:
                        break
                    debt_id = debt["id"]
                    if balances[debt_id] <= 0.01:
                        continue
                    extra = min(balances[debt_id], remaining_budget)
                    balances[debt_id] = max(0.0, balances[debt_id] - extra)
                    month_payments[debt_id] += extra
                    remaining_budget -= extra

            for debt in sorted_debts:
                debt_id = debt["id"]
                if balances[debt_id] <= 0.01:
                    balances[debt_id] = 0.0
                month_payments[debt_id] = round(month_payments[debt_id], 2)
                month_remaining[debt_id] = round(balances[debt_id], 2)

            projections.append({
                "month": month,
                "payments": month_payments,
                "remaining": month_remaining,
            })

        paid_off = all(b <= 0.01 for b in balances.values())
        return total_interest_paid, month, projections, paid_off

    def calculate_payoff_plan(
        self,
        debts: List[Dict[str, Any]],
        monthly_budget: float,
        strategy: str = "avalanche",
    ) -> Dict[str, Any]:
        """Calculate optimal debt payoff plan with true minimum-only interest baseline."""
        if not debts:
            raise ValueError("At least one debt is required.")

        sorted_debts = self._sort_debts(debts, strategy)
        initial_total_min = sum(float(d["minimum_payment"]) for d in sorted_debts if float(d["balance"]) > 0.01)
        effective_budget = max(float(monthly_budget), initial_total_min)

        total_interest_paid, month, projections, paid_off = self._simulate_payoff(
            sorted_debts,
            effective_budget,
            minimums_only=False,
        )
        min_only_interest, min_only_months, _, _ = self._simulate_payoff(
            sorted_debts,
            initial_total_min,
            minimums_only=True,
        )

        milestones = self._calculate_milestones(projections, sorted_debts)
        payoff_date = _add_months(datetime.now(), month)
        vs_minimum_savings = max(0.0, min_only_interest - total_interest_paid)

        return {
            "strategy": strategy,
            "monthly_budget": round(float(monthly_budget), 2),
            "effective_monthly_budget": round(effective_budget, 2),
            "minimum_required_budget": round(initial_total_min, 2),
            "payoff_order": [
                {"id": d["id"], "name": d["name"], "balance": d["balance"], "interest_rate": d["interest_rate"]}
                for d in sorted_debts
            ],
            "projections": projections[:24],
            "summary": {
                "total_interest_paid": round(total_interest_paid, 2),
                "months_to_payoff": month,
                "payoff_date": payoff_date.strftime("%Y-%m-%d"),
                "paid_off_within_horizon": paid_off,
                "minimum_only_months": min_only_months,
                "vs_minimum_savings": round(vs_minimum_savings, 2),
            },
            "milestones": milestones,
        }

    def _sort_debts(self, debts: List[Dict[str, Any]], strategy: str) -> List[Dict[str, Any]]:
        """Sort debts based on payoff strategy with deterministic tie-breakers."""
        if strategy == "snowball":
            return sorted(debts, key=lambda x: (float(x["balance"]), -float(x["interest_rate"])))
        if strategy == "avalanche":
            return sorted(debts, key=lambda x: (-float(x["interest_rate"]), float(x["balance"])))
        return list(debts)

    def _calculate_milestones(self, projections: List[Dict[str, Any]], debts: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Calculate debt payoff milestones for all debts."""
        milestones = []
        paid_off = set()

        for projection in projections:
            for debt_id, remaining in projection["remaining"].items():
                if debt_id not in paid_off and remaining == 0:
                    paid_off.add(debt_id)
                    debt_name = next((d["name"] for d in debts if d["id"] == debt_id), debt_id)
                    total_remaining = sum(r for r in projection["remaining"].values())
                    milestones.append({
                        "month": projection["month"],
                        "celebration": f"{debt_name} paid off!",
                        "remaining_debt": round(total_remaining, 2),
                    })

        return milestones

    def get_snowball_plan(self, debt_ids: List[str]) -> Dict[str, Any]:
        """Get debt payoff plan using snowball method."""
        debts = [d for d in self.debts if d["id"] in debt_ids]
        return self.calculate_payoff_plan(debts, 500, "snowball")

    def get_avalanche_plan(self, debt_ids: List[str]) -> Dict[str, Any]:
        """Get debt payoff plan using avalanche method."""
        debts = [d for d in self.debts if d["id"] in debt_ids]
        return self.calculate_payoff_plan(debts, 500, "avalanche")

    def add_debt(self, debt: Dict[str, Any]) -> None:
        """Add a debt to track."""
        self.debts.append(debt)
