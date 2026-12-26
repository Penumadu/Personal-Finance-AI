"""
Stocks & Market Quotes API Router (Yahoo Finance)
"""
from typing import List
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.yahoo_finance_service import fetch_quotes_batch, fetch_single_quote

router = APIRouter()


class QuotesRequest(BaseModel):
    symbols: List[str] = Field(..., min_length=1, max_length=50)


@router.get("/quote/{symbol}")
async def get_stock_quote(symbol: str):
    """Fetch a single stock/ETF quote from Yahoo Finance (e.g. AAPL, VFV.TO, XEQT.TO)."""
    try:
        return fetch_single_quote(symbol)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"Could not fetch quote for {symbol}: {exc}")


@router.post("/quotes")
async def get_stock_quotes(req: QuotesRequest):
    """Batch fetch daily market quotes from Yahoo Finance for portfolio holdings."""
    return fetch_quotes_batch(req.symbols)
