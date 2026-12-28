"""
Credit Card Optimizer API Router
"""
import asyncio
from typing import List, Optional
from fastapi import APIRouter, Body, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from services.credit_card_service import CreditCardService

router = APIRouter()
card_service = CreditCardService()

MAX_UPLOAD_FILES = 10
MAX_UPLOAD_BYTES_PER_FILE = 5 * 1024 * 1024  # 5 MB


class OptimizeInput(BaseModel):
    total_debt: float = Field(..., ge=0)
    monthly_payment_capacity: float = Field(..., ge=0)
    credit_score: int = Field(..., ge=300, le=850)


class BalanceTransferInput(BaseModel):
    current_balance: float = Field(..., gt=0)
    current_apr: float = Field(..., ge=0, le=100)
    transfer_fee_percent: float = Field(default=3.0, ge=0, le=25)
    promotional_apr: float = Field(default=0.0, ge=0, le=100)
    promotional_months: int = Field(default=18, ge=1, le=120)


class RewardsInput(BaseModel):
    monthly_spending: float = Field(..., ge=0)
    rewards_rate: float = Field(..., ge=0, le=100)
    annual_fee: float = Field(default=0.0, ge=0)


@router.get("")
@router.get("/", include_in_schema=False)
def list_cards():
    """List all credit cards with analysis."""
    return {"cards": card_service.get_cards()}


@router.post("/optimize")
def optimize_cards(data: OptimizeInput):
    """Get credit card optimization recommendations."""
    try:
        return card_service.optimize(
            total_debt=data.total_debt,
            monthly_payment=data.monthly_payment_capacity,
            credit_score=data.credit_score,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/balance-transfer")
def calculate_balance_transfer(data: BalanceTransferInput):
    """Calculate balance transfer savings with declining principal simulation."""
    return card_service.balance_transfer_calculator(
        current_balance=data.current_balance,
        current_apr=data.current_apr,
        transfer_fee=data.transfer_fee_percent,
        promo_apr=data.promotional_apr,
        promo_months=data.promotional_months,
    )


@router.post("/rewards")
def calculate_rewards(
    data: Optional[RewardsInput] = Body(default=None),
    monthly_spending: Optional[float] = Query(default=None, ge=0),
    rewards_rate: Optional[float] = Query(default=None, ge=0, le=100),
    annual_fee: float = Query(default=0.0, ge=0),
):
    """Calculate annual rewards value (accepts JSON body or query parameters)."""
    if data is not None:
        return card_service.calculate_rewards_value(
            monthly_spending=data.monthly_spending,
            rewards_rate=data.rewards_rate,
            annual_fee=data.annual_fee,
        )
    if monthly_spending is None or rewards_rate is None:
        raise HTTPException(
            status_code=422,
            detail="Provide JSON body {monthly_spending, rewards_rate, annual_fee} or query parameters.",
        )
    return card_service.calculate_rewards_value(
        monthly_spending=monthly_spending,
        rewards_rate=rewards_rate,
        annual_fee=annual_fee,
    )


@router.post("/upload-statement")
async def upload_statement(files: List[UploadFile] = File(...)):
    """Upload and parse credit card or bank statements (CSV)."""
    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_UPLOAD_FILES} files allowed per upload.",
        )

    all_transactions = []
    for file in files:
        content = await file.read(MAX_UPLOAD_BYTES_PER_FILE + 1)
        if len(content) > MAX_UPLOAD_BYTES_PER_FILE:
            raise HTTPException(
                status_code=413,
                detail=f"File '{file.filename or 'statement.csv'}' exceeds 5 MB limit.",
            )
        filename = file.filename or "statement.csv"
        transactions = await asyncio.to_thread(card_service.parse_statement, content, filename)
        all_transactions.extend(transactions)

    return {"transactions": all_transactions}
