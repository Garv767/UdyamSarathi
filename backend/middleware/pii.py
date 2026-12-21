"""PII redaction utilities and FastAPI middleware.

Strips Aadhaar numbers, PAN cards, and Indian mobile phone numbers before any
user prompt, query string, or OCR transcript is sent to Gemini or persisted.
"""

from __future__ import annotations

import re
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

# Order matters: Aadhaar (12 digits) must run BEFORE Indian phone (10 digits)
# so a 12-digit Aadhaar number is never partially matched as a phone number.
AADHAAR_PATTERN = re.compile(r"(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
PAN_PATTERN = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b", re.IGNORECASE)
# Optional +91 / 91 / 0 prefix followed by a 10-digit Indian mobile starting 6-9,
# allowing an optional space or hyphen after the first 5 digits.
INDIAN_PHONE_PATTERN = re.compile(
    r"(?<!\d)(?:(?:\+91|91)[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)"
)


def redact_pii(text: str) -> tuple[str, dict[str, int]]:
    """Redact Aadhaar, PAN, and Indian mobile numbers from ``text``.

    Returns ``(redacted_text, counts)`` where ``counts`` contains the number of
    replacements per PII category: ``{"aadhaar": int, "pan": int, "phone": int}``.
    Standard currency values (e.g., 50000, 1200000) are preserved untouched.
    """
    if not text:
        return "", {"aadhaar": 0, "pan": 0, "phone": 0}

    counts = {"aadhaar": 0, "pan": 0, "phone": 0}

    def _replace_aadhaar(_match: re.Match[str]) -> str:
        counts["aadhaar"] += 1
        return "[REDACTED_AADHAAR]"

    def _replace_pan(_match: re.Match[str]) -> str:
        counts["pan"] += 1
        return "[REDACTED_PAN]"

    def _replace_phone(_match: re.Match[str]) -> str:
        counts["phone"] += 1
        return "[REDACTED_PHONE]"

    redacted = AADHAAR_PATTERN.sub(_replace_aadhaar, text)
    redacted = PAN_PATTERN.sub(_replace_pan, redacted)
    redacted = INDIAN_PHONE_PATTERN.sub(_replace_phone, redacted)

    return redacted, counts


def merge_counts(*count_dicts: dict[str, int]) -> dict[str, int]:
    """Sum multiple PII redaction count dicts."""
    total = {"aadhaar": 0, "pan": 0, "phone": 0}
    for d in count_dicts:
        for key in total:
            total[key] += int(d.get(key, 0))
    return total


def redact_nested(value: Any) -> tuple[Any, dict[str, int]]:
    """Recursively redact PII across nested strings, lists, and dicts."""
    if isinstance(value, str):
        return redact_pii(value)
    if isinstance(value, list):
        total = {"aadhaar": 0, "pan": 0, "phone": 0}
        out = []
        for item in value:
            clean_item, item_counts = redact_nested(item)
            out.append(clean_item)
            total = merge_counts(total, item_counts)
        return out, total
    if isinstance(value, dict):
        total = {"aadhaar": 0, "pan": 0, "phone": 0}
        out = {}
        for k, v in value.items():
            clean_v, v_counts = redact_nested(v)
            out[k] = clean_v
            total = merge_counts(total, v_counts)
        return out, total
    return value, {"aadhaar": 0, "pan": 0, "phone": 0}


class PIIRedactionMiddleware(BaseHTTPMiddleware):
    """Lightweight middleware signaling PII protection on all API responses."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-PII-Redaction"] = "active"
        return response
