"""
Personal Finance Assistant - FastAPI Backend
"""
from datetime import datetime, timezone
import os
import sys

# Ensure backend directory is on sys.path whether invoked from project root (api/index.py) or backend/
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import mortgage, credit_card, debt, income, chat, stocks

app = FastAPI(
    title="Personal Finance Assistant API",
    description="AI-powered personal finance assistant for mortgage analysis, credit card optimization, and debt payoff planning.",
    version="1.1.0",
)

raw_origins = (os.getenv("CORS_ORIGINS") or "*").strip()
allowed_origins = (
    ["*"]
    if raw_origins == "*"
    else [o.strip() for o in raw_origins.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=(allowed_origins != ["*"]),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(mortgage.router, prefix="/api/v1/mortgage", tags=["Mortgage"])
app.include_router(credit_card.router, prefix="/api/v1/cards", tags=["Credit Cards"])
app.include_router(debt.router, prefix="/api/v1/debts", tags=["Debt"])
app.include_router(income.router, prefix="/api/v1/income", tags=["Income"])
app.include_router(chat.router, prefix="/api/v1/chat", tags=["AI Chat"])
app.include_router(stocks.router, prefix="/api/v1/stocks", tags=["Stocks"])


@app.get("/")
def root():
    return {
        "message": "Personal Finance Assistant API",
        "version": "1.1.0",
        "status": "running",
    }


@app.get("/health")
@app.get("/api/health")
@app.get("/api/v1/health")
def health_check():
    return {
        "status": "healthy",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
