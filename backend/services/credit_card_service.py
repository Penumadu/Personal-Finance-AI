"""
Credit Card Optimization Service
"""
from typing import List, Dict, Any
import csv
import io
import json
import math
import os
import re
from datetime import datetime
try:
    import google.generativeai as genai
except ImportError:
    genai = None  # type: ignore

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


class CreditCardService:

    def __init__(self):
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
        return self.cards

    def optimize(self, total_debt: float, monthly_payment: float, credit_score: int) -> Dict[str, Any]:
        """Generate credit card optimization recommendations."""
        avg_apr = 20.99
        monthly_interest = (total_debt * avg_apr / 100) / 12

        recommendations = []
        if total_debt > 0 and avg_apr > 15:
            recommendations.append({
                "type": "balance_transfer",
                "action": "Transfer balance to 0%–1.99% promotional APR card",
                "estimated_savings": round(total_debt * 0.14, 2),
                "promotional_period": 12,
                "transfer_fee": 3,
                "top_cards": ["MBNA True Line Mastercard", "CIBC Select Visa", "Scotiabank Value Visa"],
            })

        recommendations.append({
            "type": "rate_negotiation",
            "action": "Switch to a low-rate card (12.99% APR) while carrying a balance",
            "potential_apr_reduction": 8 if credit_score >= 700 else 5,
            "estimated_savings": round(total_debt * 0.07, 2),
            "success_rate": "high" if credit_score >= 720 else "medium",
        })

        recommendations.append({
            "type": "payment_strategy",
            "action": "Use debt avalanche — pay highest APR first",
            "interest_savings": round(monthly_payment * 1.5, 2),
            "additional_months_saved": 5,
        })

        recommendations.append({
            "type": "credit_utilization",
            "action": "Keep per-card and overall utilization below 30%",
            "impact_on_score": "+15–35 points",
            "current_utilization": 30,
        })

        return {
            "current_state": {
                "total_debt": total_debt,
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
        """Calculate balance transfer savings without double-counting transfer fee."""
        current_monthly_interest = (current_balance * current_apr / 100) / 12
        fee_amount = current_balance * (transfer_fee / 100)
        transferred_principal = current_balance + fee_amount
        promo_monthly_interest = (
            0.0 if promo_apr == 0 else (transferred_principal * promo_apr / 100) / 12
        )

        interest_without_transfer = current_monthly_interest * promo_months
        promo_interest_total = promo_monthly_interest * promo_months
        gross_interest_saved = interest_without_transfer - promo_interest_total
        net_savings = gross_interest_saved - fee_amount
        post_promo_interest = current_balance * 0.2099 / 12

        return {
            "current_balance": current_balance,
            "current_apr": current_apr,
            "current_monthly_interest": round(current_monthly_interest, 2),
            "transfer_details": {
                "transfer_fee": round(fee_amount, 2),
                "fee_percent": transfer_fee,
                "promotional_apr": promo_apr,
                "promotional_months": promo_months,
                "monthly_interest_during_promo": round(promo_monthly_interest, 2),
            },
            "savings": {
                "gross_interest_saved": round(gross_interest_saved, 2),
                "during_promo": round(net_savings, 2),
                "total_with_promo": round(net_savings, 2),
            },
            "post_promo": {
                "estimated_apr": 20.99,
                "monthly_interest": round(post_promo_interest, 2),
            },
            "recommendation": "Balance transfer recommended" if net_savings > 100 else "Consider paying down directly",
        }

    def calculate_rewards_value(
        self,
        monthly_spending: float,
        rewards_rate: float,
        annual_fee: float = 0,
    ) -> Dict[str, Any]:
        """Calculate annual rewards value."""
        annual_spending = monthly_spending * 12
        gross_rewards = annual_spending * (rewards_rate / 100)
        net_rewards = gross_rewards - annual_fee

        return {
            "annual_spending": annual_spending,
            "rewards_rate": rewards_rate,
            "gross_annual_rewards": round(gross_rewards, 2),
            "annual_fee": annual_fee,
            "net_annual_rewards": round(net_rewards, 2),
            "monthly_rewards": round(gross_rewards / 12, 2),
            "break_even_spending": round((annual_fee / (rewards_rate / 100)), 2) if rewards_rate > 0 else 0,
        }

    def add_card(self, card: Dict[str, Any]) -> None:
        """Add a credit card to track."""
        bal = float(card.get("current_balance", 0) or 0)
        apr = float(card.get("apr", 0) or 0)
        limit = max(1.0, float(card.get("credit_limit", 1) or 1))
        min_pmt = float(card.get("minimum_payment", max(25.0, bal * 0.03)) or 25.0)
        self.cards.append({
            "card_name": card.get("card_name"),
            "balance": bal,
            "apr": apr,
            "utilization_rate": round((bal / limit) * 100, 2),
            "monthly_interest": round((bal * apr / 100) / 12, 2),
            "payoff_months": self._calculate_payoff_months(bal, apr, min_pmt),
            "total_interest": self._estimate_total_interest(bal, apr, min_pmt),
        })

    def _calculate_payoff_months(self, balance: float, apr: float, payment: float) -> int:
        """Calculate exact months to pay off a revolving balance."""
        if balance <= 0 or payment <= 0:
            return 0
        monthly_rate = apr / 100 / 12
        if monthly_rate <= 0:
            return math.ceil(balance / payment)
        if payment <= balance * monthly_rate:
            return 999
        n = -math.log(1 - (balance * monthly_rate) / payment) / math.log(1 + monthly_rate)
        return min(math.ceil(n), 999)

    def _estimate_total_interest(self, balance: float, apr: float, payment: float) -> float:
        """Simulate declining-balance interest paid over payoff period."""
        if balance <= 0 or payment <= 0:
            return 0.0
        monthly_rate = apr / 100 / 12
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

    def parse_statement(self, file_content: bytes, filename: str) -> List[Dict[str, Any]]:
        """Parse credit card or bank statement CSV with quote-aware & sign-convention detection."""
        try:
            content_str = file_content.decode("utf-8-sig", errors="replace")
            reader = list(csv.reader(io.StringIO(content_str)))
            rows = [r for r in reader if any(cell.strip() for cell in r)]
            if len(rows) < 2:
                return []

            headers = [h.strip().lower() for h in rows[0]]

            def find_idx(patterns: List[str], fallback: int) -> int:
                for p in patterns:
                    for idx, col in enumerate(headers):
                        if p in col:
                            return idx
                return fallback

            date_idx = find_idx(["date", "day", "posted"], 0)
            desc_idx = find_idx(["desc", "merchant", "transaction", "name", "details", "payee"], 1 if len(headers) > 1 else 0)
            debit_idx = find_idx(["debit", "charge", "withdrawal"], -1)
            amt_idx = debit_idx if debit_idx >= 0 else find_idx(["amount", "price", "value", "cost", "amt", "total"], len(headers) - 1)

            parsed_rows = []
            for idx, row in enumerate(rows[1:]):
                if len(row) <= max(date_idx, desc_idx, amt_idx):
                    continue
                desc = (row[desc_idx] or "Transaction").strip()
                raw_amt = (row[amt_idx] or "").strip()
                is_paren_neg = raw_amt.startswith("(") and raw_amt.endswith(")")
                cleaned_amt = re.sub(r"[^\d.-]", "", raw_amt)
                if not cleaned_amt or cleaned_amt == "-":
                    continue
                try:
                    amount = float(cleaned_amt)
                except ValueError:
                    continue
                if amount == 0:
                    continue
                if is_paren_neg and amount > 0:
                    amount = -amount

                desc_lower = desc.lower()
                is_payment = any(
                    k in desc_lower
                    for k in ["payment", "thank you", "credit card pmnt", "online pmt", "autopay", "auto pay", "transfer from"]
                )
                if is_payment and not any(k in desc_lower for k in ["rent", "mortgage", "lease"]):
                    continue

                parsed_rows.append({
                    "idx": idx,
                    "date": (row[date_idx] or datetime.now().strftime("%Y-%m-%d")).strip(),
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
        except Exception as e:
            print(f"Error parsing statement ({filename}): {e}")
            return []

    def batch_categorize(self, transactions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Categorize transactions using configured Gemini model or deterministic heuristics."""
        if not transactions:
            return []
        api_key = os.getenv("GOOGLE_API_KEY")
        model_name = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")

        if api_key and genai is not None and len(transactions) <= 80:
            try:
                genai.configure(api_key=api_key)
                model = genai.GenerativeModel(model_name)
                tx_list = [f"{i}: {t['description']} (${t['amount']})" for i, t in enumerate(transactions)]
                prompt = (
                    f"Categorize each transaction into exact one of: {', '.join(VALID_CATEGORIES)}.\n"
                    f"Transactions:\n" + "\n".join(tx_list) + "\n"
                    "Return ONLY a valid JSON array of category strings in the exact same order."
                )
                response = model.generate_content(prompt)
                raw_text = (response.text or "").strip()
                match = re.search(r"\[.*\]", raw_text, re.DOTALL)
                if match:
                    categories = json.loads(match.group(0))
                    if isinstance(categories, list) and len(categories) == len(transactions):
                        for i, cat in enumerate(categories):
                            transactions[i]["category"] = cat if cat in VALID_CATEGORIES else self.categorize_transaction(transactions[i]["description"])
                        return transactions
            except Exception as e:
                print(f"Gemini categorization fallback to heuristics: {e}")

        for tx in transactions:
            tx["category"] = self.categorize_transaction(tx["description"])
        return transactions

    def categorize_transaction(self, description: str) -> str:
        """Smart Canadian & US merchant categorization heuristics."""
        desc = description.lower()
        cat_map = {
            "Housing": ["rent", "mortgage", "lease", "home depot", "lowes", "rona", "canadian tire", "ikea", "condo", "property tax", "storage"],
            "Childcare & Family": ["daycare", "childcare", "school", "tuition", "kids", "baby", "camp", "ymca"],
            "Insurance": ["insurance", "intact", "aviva", "desjardins", "manulife", "sun life", "canada life", "geico", "allstate"],
            "Utilities": ["hydro", "enbridge", "epcor", "fortis", "electric", "water", "internet", "rogers", "bell", "telus", "fido", "koodo", "freedom mobile", "verizon", "comcast", "at&t", "utility"],
            "Food": ["grocery", "loblaws", "no frills", "superstore", "sobeys", "metro", "freshco", "farm boy", "costco", "walmart", "whole foods", "trader joe", "kroger", "safeway", "restaurant", "cafe", "tim hortons", "starbucks", "mcdonald", "subway", "ubereats", "doordash", "skip", "instacart", "pizza", "sushi", "bakery"],
            "Transportation": ["uber", "lyft", "gas", "esso", "petro", "shell", "chevron", "husky", "pioneer", "parking", "presto", "ttc", "translink", "go transit", "via rail", "air canada", "westjet", "airline", "auto", "tire", "garage"],
            "Healthcare": ["pharmacy", "shoppers drug", "rexall", "jean coutu", "cvs", "walgreens", "doctor", "hospital", "medical", "dental", "dentist", "optometrist", "clinic", "physio", "gym", "goodlife", "fitness"],
            "Entertainment": ["netflix", "spotify", "disney", "crave", "apple.com/bill", "prime video", "hulu", "cinema", "cineplex", "movie", "steam", "playstation", "xbox", "nintendo", "ticketmaster", "concert"],
            "Shopping": ["amazon", "amzn", "best buy", "apple", "winners", "homesense", "marshalls", "indigo", "chapters", "lululemon", "aritzia", "uniqlo", "zara", "h&m", "nike", "sephora", "dollarama", "target", "ebay", "etsy"],
        }
        for category, keywords in cat_map.items():
            if any(k in desc for k in keywords):
                return category
        return "Other"
