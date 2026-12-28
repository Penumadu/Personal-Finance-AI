"""
Debt Payoff Planner API Router
"""
from typing import List
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from services.debt_service import DebtService

router = APIRouter()
debt_service = DebtService()


class DebtInput(BaseModel):
    id: str = Field(..., min_length=1, max_length=100)
    name: str = Field(..., min_length=1, max_length=150)
    balance: float = Field(..., gt=0)
    interest_rate: float = Field(..., ge=0, le=100)
    minimum_payment: float = Field(..., gt=0)


class PayoffPlanRequest(BaseModel):
    debts: List[DebtInput] = Field(..., min_length=1, max_length=100)
    monthly_budget: float = Field(..., gt=0)
    strategy: str = Field(default="avalanche", pattern="^(avalanche|snowball)$")


@router.get("")
@router.get("/", include_in_schema=False)
def list_debts():
    """List all debts."""
    return {"debts": debt_service.get_debts()}


@router.post("/payoff-plan")
def generate_payoff_plan(data: PayoffPlanRequest):
    """Generate optimal debt payoff plan."""
    try:
        return debt_service.calculate_payoff_plan(
            debts=[d.model_dump() for d in data.debts],
            monthly_budget=data.monthly_budget,
            strategy=data.strategy,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/compare")
def compare_strategies(data: PayoffPlanRequest):
    """Compare snowball vs avalanche strategies."""
    try:
        snowball = debt_service.calculate_payoff_plan(
            debts=[d.model_dump() for d in data.debts],
            monthly_budget=data.monthly_budget,
            strategy="snowball",
        )
        avalanche = debt_service.calculate_payoff_plan(
            debts=[d.model_dump() for d in data.debts],
            monthly_budget=data.monthly_budget,
            strategy="avalanche",
        )
        if "summary" not in snowball or "summary" not in avalanche:
            raise ValueError("Unable to compute payoff comparison.")
        return {
            "snowball": snowball,
            "avalanche": avalanche,
            "comparison": {
                "interest_saved_avalanche": round(
                    snowball["summary"]["total_interest_paid"]
                    - avalanche["summary"]["total_interest_paid"],
                    2,
                ),
                "time_difference_months": (
                    snowball["summary"]["months_to_payoff"]
                    - avalanche["summary"]["months_to_payoff"]
                ),
            },
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
