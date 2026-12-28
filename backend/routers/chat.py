"""
AI Financial Advisor Chat Router (Gemini-powered with structured context)
"""
import json
import os
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.gemini_service import generate_gemini_text, is_gemini_configured

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

router = APIRouter()


class ChatHistoryItem(BaseModel):
    role: str = Field(default="user", max_length=30)
    text: str = Field(default="", max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    history: Optional[List[ChatHistoryItem]] = Field(default_factory=list)
    portfolio_context: Optional[Dict[str, Any]] = Field(default_factory=dict)


@router.post("")
@router.post("/", include_in_schema=False)
def chat_with_advisor(req: ChatRequest):
    """Answer personal finance questions using Gemini with the user's live portfolio context."""
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=422, detail="Message cannot be empty.")

    if not is_gemini_configured():
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_API_KEY is not configured on the server.",
        )

    model_name = (os.getenv("GEMINI_MODEL") or "gemini-2.0-flash").strip()

    try:
        ctx = req.portfolio_context or {}
        ctx_json = json.dumps(ctx, indent=2, default=str)[:12000]
        history_lines = "\n".join(
            f"{'User' if h.role == 'user' else 'Advisor'}: {h.text.strip()[:800]}"
            for h in (req.history or [])[-6:]
            if h.text and h.text.strip()
        )

        system_instruction = (
            "You are FinanceAI Advisor, a senior personal financial analyst specializing in "
            "Canadian & North American personal finance (semi-annual fixed & BoC Prime variable "
            "mortgages, TFSA/RRSP/FHSA/RESP tax shelters, GDS/TDS ratios, debt avalanche/snowball, "
            "credit utilization, and cash-flow budgeting). Give concise, specific, actionable advice "
            "grounded strictly in the user's exact numbers. Keep responses under 150 words unless "
            "a detailed breakdown is requested, and never invent account balances not in the snapshot."
        )

        prompt = (
            f"User's Live Portfolio Snapshot (JSON):\n{ctx_json}\n\n"
            f"Recent Conversation:\n{history_lines or '(New conversation)'}\n\n"
            f"User Question:\n{msg}"
        )

        reply_text = generate_gemini_text(
            prompt,
            system_instruction=system_instruction,
            model_name=model_name,
            temperature=0.35,
            max_output_tokens=700,
        )

        return {
            "reply": reply_text,
            "model": model_name,
            "source": "gemini",
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini chat error: {exc}") from exc
