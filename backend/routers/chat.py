"""
AI Financial Advisor Chat Router (Gemini-powered with structured context)
"""
import os
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
try:
    import google.generativeai as genai
except ImportError:
    genai = None  # type: ignore

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

router = APIRouter()


class ChatHistoryItem(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    message: str
    history: Optional[List[ChatHistoryItem]] = []
    portfolio_context: Optional[Dict[str, Any]] = {}


@router.post("/")
async def chat_with_advisor(req: ChatRequest):
    """Answer personal finance questions using Gemini with the user's live portfolio context."""
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key or genai is None:
        raise HTTPException(
            status_code=503,
            detail="GOOGLE_API_KEY or google-generativeai is not configured on the server."
        )

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")

    try:
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel(model_name)

        ctx = req.portfolio_context or {}
        history_lines = "\n".join(
            f"{'User' if h.role == 'user' else 'Advisor'}: {h.text}"
            for h in (req.history or [])[-6:]
        )

        prompt = f"""You are FinanceAI Advisor, a senior personal financial analyst (specializing in Canadian & North American personal finance: mortgages, TFSA/RRSP, debt avalanche/snowball, credit utilization, and budgeting).

User's Live Portfolio Snapshot:
{ctx}

Recent Conversation:
{history_lines}

User Question:
{req.message}

Instructions:
- Give concise, specific, actionable advice grounded in the user's exact numbers above.
- Keep responses under 140 words unless a breakdown is requested.
- Never invent account balances not present in the snapshot.
"""
        response = model.generate_content(prompt)
        reply_text = (response.text or "").strip()
        if not reply_text:
            raise ValueError("Empty response from Gemini")

        return {
            "reply": reply_text,
            "model": model_name,
            "source": "gemini",
        }
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Gemini chat error: {str(e)}")
