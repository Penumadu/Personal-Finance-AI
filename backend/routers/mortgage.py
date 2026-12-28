"""
Mortgage Analyzer API Router
"""
from typing import Annotated, List, Optional
from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field
from services.boc_rates_service import BankOfCanadaRatesService
from services.mortgage_service import MortgageService

router = APIRouter()
mortgage_service = MortgageService()
boc_rates_service = BankOfCanadaRatesService()

RateFloat = Annotated[float, Field(ge=0, le=30)]
TermYearsInt = Annotated[int, Field(gt=0, le=40)]


class MortgageInput(BaseModel):
    original_principal: float = Field(..., gt=0, description="Original loan amount")
    current_principal: float = Field(..., ge=0, description="Current remaining balance")
    interest_rate: float = Field(..., ge=0, le=30, description="Current APR (%)")
    monthly_payment: float = Field(..., ge=0, description="Current monthly payment")
    start_date: str = Field(..., min_length=7, max_length=30, description="Loan start date (YYYY-MM-DD)")
    term_months: int = Field(..., gt=0, le=600, description="Total loan term in months")
    property_value: float = Field(..., gt=0, description="Current property value")
    loan_type: str = Field(
        default="fixed",
        pattern="^(fixed|variable|heloc)$",
        description="Loan type (fixed, variable, heloc)",
    )


class RefinanceInput(BaseModel):
    current_principal: float = Field(..., gt=0)
    current_rate: float = Field(..., ge=0, le=30)
    remaining_months: int = Field(..., gt=0, le=600)
    credit_score: int = Field(..., ge=300, le=850)
    property_value: float = Field(..., gt=0)
    new_rate_options: List[RateFloat] = Field(..., min_length=1, max_length=15)
    term_options: List[TermYearsInt] = Field(..., min_length=1, max_length=10)


@router.post("/analyze")
def analyze_mortgage(data: MortgageInput):
    """Analyze current mortgage and provide recommendations."""
    try:
        return mortgage_service.analyze(
            original_principal=data.original_principal,
            current_principal=data.current_principal,
            interest_rate=data.interest_rate,
            monthly_payment=data.monthly_payment,
            start_date=data.start_date,
            term_months=data.term_months,
            property_value=data.property_value,
            loan_type=data.loan_type,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/refinance")
def calculate_refinance(data: RefinanceInput):
    """Calculate refinance scenarios."""
    try:
        return mortgage_service.calculate_refinance(
            current_principal=data.current_principal,
            current_rate=data.current_rate,
            remaining_months=data.remaining_months,
            credit_score=data.credit_score,
            property_value=data.property_value,
            new_rate_options=data.new_rate_options,
            term_options=data.term_options,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/options")
def get_refi_options():
    """Get current refinance rate options."""
    return mortgage_service.get_current_rates()


@router.get("/canada-rates")
def get_canada_rates(
    refresh: bool = Query(default=False, description="Bypass cache and fetch latest Bank of Canada rates"),
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
):
    """Get live Bank of Canada overnight policy rate, prime rate, and hike/cut history."""
    return boc_rates_service.get_canada_rates(force_refresh=refresh, api_key=x_api_key)
