"""
Lightweight, zero-dependency Google Gemini REST API helper.
Avoids the deprecated `google-generativeai` SDK and heavy `grpcio` serverless binary bloat.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Optional


def is_gemini_configured() -> bool:
    return bool((os.getenv("GOOGLE_API_KEY") or "").strip())


def generate_gemini_text(
    prompt: str,
    *,
    system_instruction: Optional[str] = None,
    model_name: Optional[str] = None,
    temperature: float = 0.35,
    max_output_tokens: int = 700,
    timeout: float = 18.0,
) -> str:
    """Call Gemini `generateContent` over HTTPS using stdlib `urllib.request`."""
    api_key = (os.getenv("GOOGLE_API_KEY") or "").strip()
    if not api_key:
        raise RuntimeError("GOOGLE_API_KEY is not configured on the server.")

    resolved_model = (model_name or os.getenv("GEMINI_MODEL") or "gemini-2.0-flash").strip()
    if resolved_model.startswith("models/"):
        resolved_model = resolved_model[len("models/"):]

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(resolved_model, safe='')}:generateContent"
    )

    body: dict = {
        "contents": [
            {
                "role": "user",
                "parts": [{"text": prompt}],
            }
        ],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        },
    }
    if system_instruction:
        body["systemInstruction"] = {
            "parts": [{"text": system_instruction}],
        }

    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_detail = ""
        try:
            err_json = json.loads(exc.read().decode("utf-8", errors="replace"))
            err_detail = (err_json.get("error") or {}).get("message") or ""
        except Exception:
            pass
        raise RuntimeError(
            f"Gemini API HTTP {exc.code}" + (f": {err_detail}" if err_detail else "")
        ) from exc
    except Exception as exc:
        raise RuntimeError(f"Gemini API request failed: {exc}") from exc

    candidates = payload.get("candidates") or []
    if not candidates:
        block_reason = ((payload.get("promptFeedback") or {}).get("blockReason")) or "no candidates returned"
        raise ValueError(f"Gemini returned empty response ({block_reason})")

    parts = ((candidates[0].get("content") or {}).get("parts")) or []
    text_chunks = [str(p.get("text") or "") for p in parts if isinstance(p, dict) and p.get("text")]
    reply = "".join(text_chunks).strip()
    if not reply:
        finish_reason = candidates[0].get("finishReason") or "empty text"
        raise ValueError(f"Gemini returned no text ({finish_reason})")

    return reply
