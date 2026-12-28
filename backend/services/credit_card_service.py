"""
Credit Card Optimization Service
"""
import csv
from datetime import datetime
import io
import json
import math
import re
from typing import Any, Dict, List, Optional

from services.gemini_service import generate_gemini_text, is_gemini_configured

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

VALID_CATEGORIES = [
    "Housing",
    "Food",
    "Utilities",
    "Transportation",
    "Childcare & Family",
    "Insurance",
    "Healthcare",
    "Entertainment",
    "Shopping",
    "Other",
]


def _normalize_statement_date(raw_date: str) -> str:
    """Normalize common bank CSV date strings (MM/DD/YYYY, DD-MMM-YYYY, YYYY/MM/DD) to YYYY-MM-DD."""
    s = (raw_date or "").strip()
    if not s:
        return datetime.now().strftime("%Y-%m-%d")

    # Already ISO YYYY-MM-DD
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        return s[:10]

    for fmt in (
        "%Y/%m/%d",
        "%m/%d/%Y",
        "%m-%d-%Y",
        "%m/%d/%y",
        "%d-%b-%Y",
        "%d %b %Y",
        "%b %d, %Y",
        "%b %d %Y",
        "%B %d, %Y",
        "%d/%m/%Y",
    ):
        try:
            return datetime.strptime(s[:24].strip(), fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    return s[:40]


def _parse_statement_amount(raw_amt: str) -> Optional[float]:
    """Parse bank/card statement amounts supporting ($45.20), 45.20-, -45.20, and 50.00 CR/DR."""
    s = (raw_amt or "").strip()
    if not s:
        return None
    upper = s.upper()
    is_paren_neg = s.startswith("(") and s.endswith(")")
    is_trailing_neg = s.endswith("-")
    is_cr = bool(re.search(r"\bCR\b", upper))

    cleaned = re.sub(r"[^\d.]", "", s)
    if not cleaned or cleaned == ".":
        return None
    try:
        val = float(cleaned)
    except ValueError:
        return None
    if val == 0:
        return None

    has_leading_neg = s.lstrip().startswith("-")
    if is_paren_neg or is_trailing_neg or has_leading_neg or is_cr:
        return -abs(val)
    return abs(val)


class CreditCardService:

    def __init__(self) -> None:
        self.cards: List[Dict[str, Any]] = []

    def get_cards(self) -> List[Dict[str, Any]]:
        """Get all credit cards with analysis."""
        if not self.cards:
            return [{
                "card_name": "Add your cards",
                "balance": 0,
                "apr": 0,
                "utilization_rate": 0,
                "monthly_interest": 0,
                "payoff_months": 0,
                "total_interest": 0,
            }]
        return list(self.cards)

    def optimize(self, total_debt: float, monthly_payment: float, credit_score: int) -> Dict[str, Any]:
        """Generate mathematically consistent credit card optimization recommendations."""
        avg_apr = 20.99 if total_debt > 0 else 0.0
        monthly_interest = (total_debt * avg_apr / 100.0) / 12.0 if total_debt > 0 else 0.0

        recommendations: List[Dict[str, Any]] = []
        if total_debt > 0:
            bt_calc = self.balance_transfer_calculator(
                current_balance=total_debt,
                current_apr=avg_apr,
                transfer_fee=3.0,
                promo_apr=0.99,
                promo_months=12,
            )
            recommendations.append({
                "type": "balance_transfer",
                "action": "Transfer balance to 0%–0.99% promotional APR card",
                "estimated_savings": max(0.0, bt_calc["savings"]["during_promo"]),
                "promotional_period": 12,
                "transfer_fee": 3,
                "top_cards": ["MBNA True Line Mastercard", "CIBC Select Visa", "Scotiabank Value Visa"],
            })

            low_rate_apr = 12.99 if credit_score >= 680 else 15.99
            apr_reduction = round(max(0.0, avg_apr - low_rate_apr), 2)
            min_pmt = max(25.0, total_debt * 0.03)
            eff_pmt = max(monthly_payment, min_pmt)
            high_int = self._estimate_total_interest(total_debt, avg_apr, eff_pmt)
            low_int = self._estimate_total_interest(total_debt, low_rate_apr, eff_pmt)
            rate_savings = round(max(0.0, high_int - low_int), 2)

            recommendations.append({
                "type": "rate_negotiation",
                "action": f"Switch to a low-rate card ({low_rate_apr}% APR) while carrying a balance",
                "potential_apr_reduction": apr_reduction,
                "estimated_savings": rate_savings,
                "success_rate": "high" if credit_score >= 720 else "medium",
            })

            min_only_int = self._estimate_total_interest(total_debt, avg_apr, min_pmt)
            min_only_months = self._calculate_payoff_months(total_debt, avg_apr, min_pmt)
            accel_months = self._calculate_payoff_months(total_debt, avg_apr, eff_pmt)
            recommendations.append({
                "type": "payment_strategy",
                "action": "Use debt avalanche — direct surplus above minimums to highest APR first",
                "interest_savings": round(max(0.0, min_only_int - high_int), 2),
                "additional_months_saved": max(0, min_only_months - accel_months),
            })

        recommendations.append({
            "type": "credit_utilization",
            "action": "Keep per-card and overall utilization below 30% (ideally <10%)",
            "impact_on_score": "+15–35 points",
        })

        return {
            "current_state": {
                "total_debt": round(total_debt, 2),
                "average_apr": avg_apr,
                "monthly_interest": round(monthly_interest, 2),
            },
            "recommendations": recommendations,
            "action_plan": [
                {"step": 1, "action": "Compare 0% promotional balance transfer offers", "timeline": "This week", "impact": "high"},
                {"step": 2, "action": "Automate minimum payments + avalanche surplus", "timeline": "Immediately", "impact": "high"},
                {"step": 3, "action": "Lower utilization under 30% before major renewals", "timeline": "Next 60 days", "impact": "medium"},
            ],
        }

    def balance_transfer_calculator(
        self,
        current_balance: float,
        current_apr: float,
        transfer_fee: float,
        promo_apr: float,
        promo_months: int,
    ) -> Dict[str, Any]:
        """Calculate balance transfer savings with declining-principal monthly payment simulation."""
        current_monthly_interest = (current_balance * current_apr / 100.0) / 12.0
        fee_amount = current_balance * (transfer_fee / 100.0)
        transferred_principal = current_balance + fee_amount

        # Assume borrower pays a consistent monthly payment capable of retiring principal
        # (at least standard 3% of starting balance or $25, whichever is greater)
        monthly_payment = min(
            max(current_balance, transferred_principal),
            max(25.0, current_balance * 0.03),
        )

        # Simulate staying on current APR for promo_months
        bal_stay = current_balance
        interest_without_transfer = 0.0
        cur_r = current_apr / 100.0 / 12.0
        for _ in range(promo_months):
            if bal_stay <= 0.01:
                break
            intr = bal_stay * cur_r
            interest_without_transfer += intr
            pay = min(bal_stay + intr, monthly_payment)
            bal_stay = max(0.0, bal_stay + intr - pay)

        # Simulate transferring to promo APR for promo_months
        bal_promo = transferred_principal
        promo_interest_total = 0.0
        promo_r = promo_apr / 100.0 / 12.0
        first_month_promo_interest = bal_promo * promo_r
        for _ in range(promo_months):
            if bal_promo <= 0.01:
                break
            intr = bal_promo * promo_r
            promo_interest_total += intr
            pay = min(bal_promo + intr, monthly_payment)
            bal_promo = max(0.0, bal_promo + intr - pay)

        gross_interest_saved = max(0.0, interest_without_transfer - promo_interest_total)
        net_savings = gross_interest_saved - fee_amount
        revert_apr = 20.99
        post_promo_interest = bal_promo * (revert_apr / 100.0) / 12.0

        return {
            "current_balance": round(current_balance, 2),
            "current_apr": current_apr,
            "current_monthly_interest": round(current_monthly_interest, 2),
            "assumed_monthly_payment": round(monthly_payment, 2),
            "transfer_details": {
                "transfer_fee": round(fee_amount, 2),
                "fee_percent": transfer_fee,
                "promotional_apr": promo_apr,
                "promotional_months": promo_months,
                "monthly_interest_during_promo": round(first_month_promo_interest, 2),
                "remaining_balance_after_promo": round(bal_promo, 2),
            },
            "savings": {
                "gross_interest_saved": round(gross_interest_saved, 2),
                "during_promo": round(net_savings, 2),
                "total_with_promo": round(net_savings, 2),
            },
            "post_promo": {
                "estimated_apr": revert_apr,
                "remaining_balance": round(bal_promo, 2),
                "monthly_interest": round(post_promo_interest, 2),
            },
            "recommendation": "Balance transfer recommended" if net_savings > 50 else "Consider paying down directly",
        }

    def calculate_rewards_value(
        self,
        monthly_spending: float,
        rewards_rate: float,
        annual_fee: float = 0,
    ) -> Dict[str, Any]:
        """Calculate annual rewards value."""
        annual_spending = monthly_spending * 12.0
        gross_rewards = annual_spending * (rewards_rate / 100.0)
        net_rewards = gross_rewards - annual_fee

        return {
            "annual_spending": round(annual_spending, 2),
            "rewards_rate": rewards_rate,
            "gross_annual_rewards": round(gross_rewards, 2),
            "annual_fee": round(annual_fee, 2),
            "net_annual_rewards": round(net_rewards, 2),
            "monthly_rewards": round(gross_rewards / 12.0, 2),
            "break_even_spending": round((annual_fee / (rewards_rate / 100.0)), 2) if rewards_rate > 0 else 0.0,
        }

    def add_card(self, card: Dict[str, Any]) -> None:
        """Add a credit card to track."""
        bal = float(card.get("current_balance", 0) or 0)
        apr = float(card.get("apr", 0) or 0)
        limit = max(1.0, float(card.get("credit_limit", 1) or 1))
        default_min = min(bal, max(25.0, bal * 0.03)) if bal > 0 else 0.0
        min_pmt = float(card.get("minimum_payment", default_min) or default_min)
        self.cards.append({
            "card_name": card.get("card_name"),
            "balance": bal,
            "apr": apr,
            "utilization_rate": round((bal / limit) * 100.0, 2),
            "monthly_interest": round((bal * apr / 100.0) / 12.0, 2),
            "payoff_months": self._calculate_payoff_months(bal, apr, min_pmt),
            "total_interest": self._estimate_total_interest(bal, apr, min_pmt),
        })

    def _calculate_payoff_months(self, balance: float, apr: float, payment: float) -> int:
        """Calculate exact months to pay off a revolving balance."""
        if balance <= 0 or payment <= 0:
            return 0
        monthly_rate = apr / 100.0 / 12.0
        if monthly_rate <= 0:
            return math.ceil(balance / payment)
        if payment <= balance * monthly_rate:
            return 999
        n = -math.log(1.0 - (balance * monthly_rate) / payment) / math.log(1.0 + monthly_rate)
        return min(math.ceil(n), 999)

    def _estimate_total_interest(self, balance: float, apr: float, payment: float) -> float:
        """Simulate declining-balance interest paid over payoff period."""
        if balance <= 0 or payment <= 0:
            return 0.0
        monthly_rate = apr / 100.0 / 12.0
        if payment <= balance * monthly_rate:
            return 999999.0
        bal = balance
        total_interest = 0.0
        months = 0
        while bal > 0.01 and months < 999:
            months += 1
            interest = bal * monthly_rate
            total_interest += interest
            bal = max(0.0, bal + interest - payment)
        return round(total_interest, 2)

    def parse_statement(self, file_content: bytes, filename: str = "statement.csv") -> List[Dict[str, Any]]:
        """Parse credit card or bank statement CSV with quote-aware, column-safe & sign-convention detection."""
        try:
            content_str = file_content.decode("utf-8-sig", errors="replace")
            reader = list(csv.reader(io.StringIO(content_str)))
            rows = [r for r in reader if any(cell.strip() for cell in r)]
            if len(rows) < 2:
                return []

            headers = [h.strip().lower() for h in rows[0]]

            def find_idx(patterns: List[str], fallback: int, exclude: set[int] | None = None) -> int:
                blocked = exclude or set()
                for p in patterns:
                    for idx, col in enumerate(headers):
                        if idx not in blocked and p in col:
                            return idx
                for idx in range(len(headers)):
                    if idx not in blocked:
                        return idx
                return fallback

            date_idx = find_idx(["date", "posted", "day"], 0)
            debit_idx = find_idx(["debit", "charge", "withdrawal", "outflow"], -1, exclude={date_idx})
            has_explicit_debit = (
                debit_idx >= 0
                and any(p in headers[debit_idx] for p in ("debit", "charge", "withdrawal", "outflow"))
            )
            amt_idx = (
                debit_idx
                if has_explicit_debit
                else find_idx(["amount", "price", "value", "cost", "amt", "total"], len(headers) - 1, exclude={date_idx})
            )
            desc_idx = find_idx(
                ["desc", "merchant", "payee", "memo", "name", "details", "narrative", "transaction"],
                1 if len(headers) > 1 else 0,
                exclude={date_idx, amt_idx},
            )

            parsed_rows = []
            for idx, row in enumerate(rows[1:]):
                if len(row) <= max(date_idx, desc_idx, amt_idx):
                    continue
                desc = (row[desc_idx] or "").strip()[:300] or "Transaction"
                amount = _parse_statement_amount(row[amt_idx] or "")
                if amount is None or amount == 0:
                    continue

                desc_lower = desc.lower()
                is_card_payment = any(
                    k in desc_lower
                    for k in [
                        "payment - thank you",
                        "payment thank you",
                        "thank you - payment",
                        "credit card payment",
                        "credit card pmnt",
                        "online pmt",
                        "autopay",
                        "auto pay",
                        "paiement merci",
                        "pre-authorized payment",
                        "transfer from chequing",
                        "transfer from savings",
                    ]
                ) or desc_lower in {"payment", "online payment", "mobile payment", "paiement"}
                if is_card_payment:
                    continue

                norm_date = _normalize_statement_date(row[date_idx] or "")
                parsed_rows.append({
                    "idx": idx,
                    "date": norm_date,
                    "description": desc,
                    "amount": amount,
                })

            neg_count = sum(1 for r in parsed_rows if r["amount"] < 0)
            pos_count = sum(1 for r in parsed_rows if r["amount"] > 0)
            purchases_are_negative = neg_count > pos_count

            transactions: List[Dict[str, Any]] = []
            ts = int(datetime.now().timestamp())
            for r in parsed_rows:
                amt = r["amount"]
                if purchases_are_negative and amt > 0 and neg_count > 0:
                    continue
                if not purchases_are_negative and amt < 0 and pos_count > 0:
                    continue
                transactions.append({
                    "id": f"import_{ts}_{r['idx']}",
                    "date": r["date"],
                    "description": r["description"],
                    "amount": round(abs(amt), 2),
                    "category": "Other",
                })

            return self.batch_categorize(transactions)
        except Exception as exc:
            print(f"Error parsing statement ({filename}): {exc}")
            return []

    def batch_categorize(self, transactions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Categorize transactions using Gemini REST API or deterministic Canadian/US merchant heuristics."""
        if not transactions:
            return []

        if is_gemini_configured() and len(transactions) <= 80:
            try:
                tx_list = [f"{i}: {t['description']} (${t['amount']})" for i, t in enumerate(transactions)]
                prompt = (
                    f"Categorize each transaction into exact one of: {', '.join(VALID_CATEGORIES)}.\n"
                    f"Transactions:\n" + "\n".join(tx_list) + "\n"
                    "Return ONLY a valid JSON array of category strings in the exact same order."
                )
                raw_text = generate_gemini_text(prompt, temperature=0.1, max_output_tokens=900)
                match = re.search(r"\[.*\]", raw_text, re.DOTALL)
                if match:
                    categories = json.loads(match.group(0))
                    if isinstance(categories, list) and len(categories) == len(transactions):
                        for i, cat in enumerate(categories):
                            transactions[i]["category"] = (
                                cat
                                if cat in VALID_CATEGORIES
                                else self.categorize_transaction(transactions[i]["description"])
                            )
                        return transactions
            except Exception as exc:
                print(f"Gemini categorization fallback to heuristics: {exc}")

        for tx in transactions:
            tx["category"] = self.categorize_transaction(tx["description"])
        return transactions

    def categorize_transaction(self, description: str) -> str:
        """Smart Canadian & US merchant categorization heuristics."""
        desc = description.lower()
        cat_map = {
            "Housing": ["rent", "mortgage", "lease", "home depot", "lowes", "rona", "canadian tire", "ikea", "condo", "property tax", "storage"],
            "Childcare & Family": ["daycare", "childcare", "school", "tuition", "kids", "baby", "camp", "ymca", "kumon"],
            "Insurance": ["insurance", "intact", "aviva", "desjardins", "manulife", "sun life", "canada life", "geico", "allstate"],
            "Utilities": ["hydro", "enbridge", "epcor", "fortis", "electric", "water", "internet", "rogers", "bell", "telus", "fido", "koodo", "freedom mobile", "verizon", "comcast", "at&t", "utility"],
            "Food": ["grocery", "loblaws", "no frills", "superstore", "sobeys", "metro", "freshco", "farm boy", "costco", "walmart", "whole foods", "trader joe", "kroger", "safeway", "restaurant", "cafe", "tim hortons", "starbucks", "mcdonald", "subway", "ubereats", "doordash", "skip", "instacart", "pizza", "sushi", "bakery"],
            "Transportation": ["uber", "lyft", "gas", "esso", "petro", "shell", "chevron", "husky", "pioneer", "parking", "presto", "ttc", "translink", "go transit", "via rail", "air canada", "westjet", "airline", "auto", "tire", "garage", "407 etr"],
            "Healthcare": ["pharmacy", "shoppers drug", "rexall", "jean coutu", "cvs", "walgreens", "doctor", "hospital", "medical", "dental", "dentist", "optometrist", "clinic", "physio", "gym", "goodlife", "fitness"],
            "Entertainment": ["netflix", "spotify", "disney", "crave", "apple.com/bill", "prime video", "hulu", "cinema", "cineplex", "movie", "steam", "playstation", "xbox", "nintendo", "ticketmaster", "concert"],
            "Shopping": ["amazon", "amzn", "best buy", "apple", "winners", "homesense", "marshalls", "indigo", "chapters", "lululemon", "aritzia", "uniqlo", "zara", "h&m", "nike", "sephora", "dollarama", "target", "ebay", "etsy"],
        }
        for category, keywords in cat_map.items():
            if any(k in desc for k in keywords):
                return category
        return "Other"
