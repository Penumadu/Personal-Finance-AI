"""
Income Aggregation API Router
"""
import uuid
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from services.income_service import IncomeService

router = APIRouter()
income_service = IncomeService()


class IncomeSourceInput(BaseModel):
    source_type: str = Field(..., pattern="^(salary|freelance|investment|rental|benefits|other)$")
    source_name: str = Field(..., min_length=1, max_length=150)
    amount: float = Field(..., gt=0)
    frequency: str = Field(..., pattern="^(weekly|biweekly|monthly|quarterly|yearly)$")


@router.get("")
@router.get("/", include_in_schema=False)
def list_income_sources():
    """List all income sources."""
    return {"sources": income_service.get_sources()}


@router.post("/add")
def add_income_source(data: IncomeSourceInput):
    """Add a new income source."""
    source = data.model_dump()
    source["source_name"] = source["source_name"].strip()
    source["id"] = f"inc_{uuid.uuid4().hex[:8]}"
    return income_service.add_source(source)


@router.delete("/{source_id}")
def remove_income_source(source_id: str):
    """Remove an income source."""
    if income_service.remove_source(source_id):
        return {"message": "Income source removed"}
    raise HTTPException(status_code=404, detail="Income source not found")


@router.get("/summary")
def get_income_summary():
    """Get income summary with calculations."""
    return income_service.get_summary()


@router.get("/trends")
def get_income_trends(months: int = Query(default=12, ge=1, le=60)):
    """Get income trends over time."""
    return income_service.get_trends(months)


@router.get("/by-type")
def get_by_type():
    """Get income breakdown by type."""
    return income_service.get_by_type()
