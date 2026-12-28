"""
Mortgage Analysis Service (Canadian semi-annual fixed & monthly variable/HELOC compounding)
"""
from datetime import datetime, timezone
import math
from typing import Any, Dict, List, Tuple


class MortgageService:

    BENCHMARK_5YR_FIXED = 4.45

    def get_current_rates(self) -> Dict[str, Any]:
        """Return typical Canadian mortgage term benchmark rates."""
        return {
            "rates": [
                {"term": 5, "label": "5-Year Fixed", "rate": 4.45, "apr": 4.52},
                {"term": 3, "label": "3-Year Fixed", "rate": 4.65, "apr": 4.72},
                {"term": 5, "label": "5-Year Variable (Prime - 0.65%)", "rate": 4.30, "apr": 4.35},
                {"term": 2, "label": "2-Year Fixed", "rate": 4.95, "apr": 5.02},
            ],
            "last_updated": datetime.now(timezone.utc).isoformat(),
            "note": "Rates are illustrative Canadian market benchmarks. Actual rates depend on LTV, insured status, and lender.",
        }

    def _effective_monthly_rate(self, annual_rate: float, loan_type: str = "fixed") -> float:
        """Canadian semi-annual compounding for fixed loans; monthly for variable/HELOC."""
        r = annual_rate / 100.0
        if r <= 0:
            return 0.0
        if loan_type.lower() == "fixed":
            return (1.0 + r / 2.0) ** (1.0 / 6.0) - 1.0
        return r / 12.0

    def _standard_payment(self, principal: float, monthly_rate: float, months: int) -> float:
        if principal <= 0 or months <= 0:
            return 0.0
        if monthly_rate <= 0:
            return principal / months
        factor = (1.0 + monthly_rate) ** months
        return principal * (monthly_rate * factor) / (factor - 1.0)

    def _simulate_remaining(
        self,
        principal: float,
        monthly_rate: float,
        monthly_payment: float,
        max_months: int,
    ) -> Tuple[float, int, bool]:
        """
        Simulate declining balance month-by-month.
        Returns (total_interest_remaining, actual_months_to_payoff, triggers_negative_amortization).
        """
        if principal <= 0.01 or max_months <= 0:
            return 0.0, 0, False

        effective_pmt = (
            monthly_payment
            if monthly_payment > 0
            else self._standard_payment(principal, monthly_rate, max_months)
        )
        balance = principal
        total_interest = 0.0
        months = 0
        hit_trigger = False

        for _ in range(max_months):
            if balance <= 0.01:
                break
            months += 1
            interest = balance * monthly_rate
            total_interest += interest
            if effective_pmt <= interest:
                hit_trigger = True
                # Static payment below interest accrues unpaid interest
                balance += (interest - effective_pmt)
            else:
                actual_pay = min(effective_pmt, balance + interest)
                principal_paid = max(0.0, actual_pay - interest)
                balance = max(0.0, balance - principal_paid)

        return total_interest, months, hit_trigger

    def analyze(
        self,
        original_principal: float,
        current_principal: float,
        interest_rate: float,
        monthly_payment: float,
        start_date: str,
        term_months: int,
        property_value: float,
        loan_type: str,
    ) -> Dict[str, Any]:
        """Analyze current mortgage with accurate elapsed amortization and live balance support."""
        start = datetime.strptime(start_date[:10], "%Y-%m-%d")
        now = datetime.now()
        months_elapsed = (now.year - start.year) * 12 + (now.month - start.month)
        if now.day < start.day:
            months_elapsed -= 1
        months_elapsed = max(0, months_elapsed)

        monthly_rate = self._effective_monthly_rate(interest_rate, loan_type)
        effective_pmt = (
            monthly_payment
            if monthly_payment > 0
            else self._standard_payment(original_principal, monthly_rate, term_months)
        )

        # Simulate from origination to compute scheduled balance & interest paid to date
        sched_balance = original_principal
        principal_paid_to_date = 0.0
        interest_paid_to_date = 0.0
        trigger_rate_hit = False

        for _ in range(min(months_elapsed, term_months)):
            if sched_balance <= 0.01:
                sched_balance = 0.0
                break
            interest = sched_balance * monthly_rate
            interest_paid_to_date += interest
            if effective_pmt <= interest:
                trigger_rate_hit = True
                sched_balance += (interest - effective_pmt)
            else:
                actual_pay = min(effective_pmt, sched_balance + interest)
                principal_paid = max(0.0, actual_pay - interest)
                sched_balance = max(0.0, sched_balance - principal_paid)
                principal_paid_to_date += principal_paid

        # Respect explicit current_principal if caller provided an updated statement balance
        # that differs from original_principal; otherwise use the amortized schedule balance.
        if current_principal >= 0 and abs(current_principal - original_principal) > 0.01:
            live_balance = round(current_principal, 2)
            principal_paid_to_date = max(0.0, original_principal - live_balance)
        else:
            live_balance = round(sched_balance, 2)

        horizon_remaining = max(0, term_months - months_elapsed) if live_balance > 0.01 else 0
        remaining_interest, actual_remaining_months, future_trigger = self._simulate_remaining(
            live_balance,
            monthly_rate,
            effective_pmt,
            max(horizon_remaining, 1) if live_balance > 0.01 else 0,
        )

        ltv = (live_balance / property_value) * 100.0 if property_value > 0 else 0.0
        equity = property_value - live_balance
        pmi_required = ltv > 80.0

        recommendations = self._generate_recommendations(
            principal=live_balance,
            ltv=ltv,
            equity=equity,
            property_value=property_value,
            current_rate=interest_rate,
            monthly_payment=effective_pmt,
            remaining_months=actual_remaining_months,
            pmi_required=pmi_required,
            loan_type=loan_type,
            trigger_rate_hit=(trigger_rate_hit or future_trigger),
        )

        return {
            "live_balance": live_balance,
            "principal_paid_to_date": round(principal_paid_to_date, 2),
            "interest_paid_to_date": round(interest_paid_to_date, 2),
            "months_elapsed": months_elapsed,
            "remaining_months": actual_remaining_months,
            "total_interest_remaining": round(remaining_interest, 2),
            "monthly_payment": round(effective_pmt, 2),
            "current_ltv": round(ltv, 2),
            "pmi_required": pmi_required,
            "trigger_rate_hit": trigger_rate_hit or future_trigger,
            "equity_accumulated": round(equity, 2),
            "recommendations": recommendations,
        }

    def calculate_refinance(
        self,
        current_principal: float,
        current_rate: float,
        remaining_months: int,
        credit_score: int,
        property_value: float,
        new_rate_options: List[float],
        term_options: List[int],
    ) -> Dict[str, Any]:
        """Calculate refinance scenarios using Canadian semi-annual compounding."""
        ltv = (current_principal / property_value) * 100.0 if property_value > 0 else 0.0
        # Estimate Canadian legal/appraisal + 3-month interest penalty (~1.5% base, adjusted for high LTV)
        closing_costs = round(
            max(1500.0, current_principal * (0.015 + (current_rate / 100.0) * 0.25)),
            2,
        )

        current_monthly_rate = self._effective_monthly_rate(current_rate, "fixed")
        current_payment = self._standard_payment(current_principal, current_monthly_rate, remaining_months)
        total_current_cost = current_payment * remaining_months

        # Slight credit-score adjustment awareness in recommendation confidence
        credit_tier = "excellent" if credit_score >= 740 else ("good" if credit_score >= 680 else "fair")

        scenarios = []
        for rate in new_rate_options:
            for term in term_options:
                n_payments = term * 12
                monthly_rate = self._effective_monthly_rate(rate, "fixed")
                new_payment = self._standard_payment(current_principal, monthly_rate, n_payments)

                total_new_cost = new_payment * n_payments
                monthly_savings = current_payment - new_payment
                net_interest_savings = (total_current_cost - total_new_cost) - closing_costs
                breakeven_months = (
                    math.ceil(closing_costs / monthly_savings)
                    if monthly_savings > 0 and net_interest_savings > -closing_costs
                    else None
                )

                scenarios.append({
                    "new_rate": rate,
                    "term": term,
                    "new_monthly_payment": round(new_payment, 2),
                    "monthly_savings": round(monthly_savings, 2),
                    "total_interest_savings": round(net_interest_savings, 2),
                    "is_beneficial": net_interest_savings > 0,
                    "closing_costs": closing_costs,
                    "breakeven_months": breakeven_months if (breakeven_months and breakeven_months < 600) else "N/A",
                })

        beneficial = [s for s in scenarios if s["total_interest_savings"] > 0]
        best = (
            max(beneficial, key=lambda x: x["total_interest_savings"])
            if beneficial
            else None
        )

        return {
            "scenarios": scenarios,
            "recommended_scenario": best,
            "closing_cost_estimate": closing_costs,
            "current_ltv": round(ltv, 2),
            "credit_tier": credit_tier,
        }

    def _generate_recommendations(
        self,
        *,
        principal: float,
        ltv: float,
        equity: float,
        property_value: float,
        current_rate: float,
        monthly_payment: float,
        remaining_months: int,
        pmi_required: bool,
        loan_type: str,
        trigger_rate_hit: bool,
    ) -> List[Dict[str, Any]]:
        """Generate mathematically grounded mortgage recommendations."""
        recommendations: List[Dict[str, Any]] = []
        if principal <= 0.01:
            return recommendations

        if trigger_rate_hit:
            req_interest = principal * self._effective_monthly_rate(current_rate, loan_type)
            shortfall = max(0.0, req_interest - monthly_payment)
            recommendations.append({
                "type": "trigger_rate_alert",
                "action": f"Payment is below monthly interest by ${shortfall:,.2f}/mo — increase payment to stop negative amortization",
                "monthly_shortfall": round(shortfall, 2),
                "impact": "critical",
            })

        benchmark = self.BENCHMARK_5YR_FIXED
        if current_rate > benchmark + 0.50 and remaining_months >= 12 and ltv <= 80.0:
            cur_r = self._effective_monthly_rate(current_rate, loan_type)
            new_r = self._effective_monthly_rate(benchmark, "fixed")
            cur_pmt = self._standard_payment(principal, cur_r, remaining_months)
            new_pmt = self._standard_payment(principal, new_r, remaining_months)
            monthly_diff = max(0.0, cur_pmt - new_pmt)
            est_penalty = max(1500.0, principal * (current_rate / 100.0) * 0.25)
            horizon = min(60, remaining_months)
            net_5yr_savings = max(0.0, monthly_diff * horizon - est_penalty)
            if net_5yr_savings > 500:
                breakeven = math.ceil(est_penalty / monthly_diff) if monthly_diff > 0 else 999
                recommendations.append({
                    "type": "refinance",
                    "action": f"Compare refinancing from {current_rate:.2f}% to ~{benchmark:.2f}% ({int(round(ltv))}% LTV)",
                    "potential_savings": round(net_5yr_savings, 2),
                    "new_rate_estimate": benchmark,
                    "breakeven_months": breakeven,
                    "confidence": "high" if (current_rate - benchmark) >= 1.0 else "medium",
                })

        if pmi_required and property_value > 0:
            equity_needed = max(0.0, property_value * 0.20 - equity)
            if equity_needed > 0:
                cur_r = self._effective_monthly_rate(current_rate, loan_type)
                monthly_prin = max(1.0, monthly_payment - principal * cur_r)
                recommendations.append({
                    "type": "pmi_removal",
                    "action": "Build 20% home equity (<=80% LTV) to unlock uninsured refinance rates",
                    "equity_needed": round(equity_needed, 2),
                    "estimated_months": math.ceil(equity_needed / monthly_prin),
                })

        if remaining_months > 60:
            cur_r = self._effective_monthly_rate(current_rate, loan_type)
            base_int, _, _ = self._simulate_remaining(principal, cur_r, monthly_payment, remaining_months)
            boost_pmt = monthly_payment * 1.10
            boost_int, boost_months, _ = self._simulate_remaining(principal, cur_r, boost_pmt, remaining_months)
            saved = max(0.0, base_int - boost_int)
            if saved > 250:
                recommendations.append({
                    "type": "extra_payments",
                    "action": f"A 10% payment top-up (+${monthly_payment * 0.10:,.0f}/mo) cuts {max(0, remaining_months - boost_months)} months",
                    "potential_interest_savings": round(saved, 2),
                    "months_saved": max(0, remaining_months - boost_months),
                    "impact": "high",
                })

        return recommendations
