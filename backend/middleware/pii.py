"""PII redaction utilities and FastAPI middleware.

Strips Aadhaar numbers, PAN cards, Indian mobile phone numbers, GSTINs,
Udyam registration IDs, IFSC codes, UPI VPAs, grouped payment card numbers,
contextual bank account numbers, and email addresses before any user prompt,
query string, or OCR transcript is sent to Gemini or persisted.
"""

from __future__ import annotations

import re
from typing import Any

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

BASE_PII_KEYS: tuple[str, ...] = ("aadhaar", "pan", "phone")
EXTENDED_PII_KEYS: tuple[str, ...] = (
    "gstin",
    "udyam",
    "card",
    "bank_account",
    "ifsc",
    "upi",
    "email",
)
ALL_PII_KEYS: tuple[str, ...] = BASE_PII_KEYS + EXTENDED_PII_KEYS

# Order matters:
# 1. GSTIN (15 chars) contains an embedded 10-char PAN, so GSTIN runs BEFORE PAN.
# 2. Udyam ID runs before generic digits/codes.
# 3. Grouped 16-digit payment cards run BEFORE Aadhaar (12 digits) and Phone (10 digits).
# 4. Contextual bank account numbers (requiring explicit bank/account context in EN/HI/TA)
#    run BEFORE Aadhaar and Phone so labeled 10- or 12-digit accounts keep ACCOUNT tags.
# 5. Aadhaar (12 digits) runs BEFORE Indian phone (10 digits).
# 6. UPI runs BEFORE generic email so handles like user@okaxis classify as UPI.
GSTIN_PATTERN = re.compile(
    r"\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b",
    re.IGNORECASE,
)
UDYAM_PATTERN = re.compile(
    r"\bUDYAM-[A-Z]{2}-\d{2}-\d{7}\b",
    re.IGNORECASE,
)
CARD_PATTERN = re.compile(
    r"(?<!\d)\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4}(?!\d)"
)
BANK_ACCOUNT_PATTERN = re.compile(
    r"(?P<prefix>(?:bank\s*(?:a/c|acct|account)|a/c|acct|account|khata|(?:बैंक\s*)?खाता(?:\s*(?:संख्या|नंबर))?|வங்கி\s*கணக்கு|கணக்கு\s*எண்)\s*(?:no\.?|number|#|is|:|-)*\s*)(?P<acct>\d(?:[\s-]?\d){8,17})(?!\d)",
    re.IGNORECASE,
)
AADHAAR_PATTERN = re.compile(r"(?<!\d)[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")
PAN_PATTERN = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b", re.IGNORECASE)
IFSC_PATTERN = re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b", re.IGNORECASE)
UPI_PATTERN = re.compile(
    r"\b[a-zA-Z0-9._-]{2,}@(?:upi|ybl|oksbi|okaxis|okicici|okhdfcbank|paytm|ibl|axl|sbi|icici|hdfcbank|apl|waicici|fbl|indus|kotak|barodampay|pnb|cnrb|unionbank|airtel|jio|pthdfc|ptsbi|ptaxis|ptyes|yesbank|hdfc|axisbank|freecharge|slice|cred)\b",
    re.IGNORECASE,
)
EMAIL_PATTERN = re.compile(
    r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b"
)
# Optional +91 / 91 / 0 prefix followed by a 10-digit Indian mobile starting 6-9,
# allowing an optional space or hyphen after the first 5 digits.
INDIAN_PHONE_PATTERN = re.compile(
    r"(?<!\d)(?:(?:\+91|91)[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)"
)


def empty_counts() -> dict[str, int]:
    """Return baseline zeroed PII redaction counts."""
    return {k: 0 for k in BASE_PII_KEYS}


def total_pii_count(counts: dict[str, int]) -> int:
    """Return the sum of all redacted PII matches."""
    return sum(int(v) for v in counts.values())


def redact_pii(text: str) -> tuple[str, dict[str, int]]:
    """Redact localized Indian compliance & financial PII from ``text``.

    Returns ``(redacted_text, counts)``. Baseline keys ``aadhaar``, ``pan``, and
    ``phone`` are always present; extended identifier keys (``gstin``, ``udyam``,
    ``card``, ``bank_account``, ``ifsc``, ``upi``, ``email``) are included when
    matched. Standard currency values (e.g., ₹50000, 1200000) and plain order IDs
    without bank context are preserved untouched.
    """
    if not text:
        return "", empty_counts()

    counts = empty_counts()
    extended: dict[str, int] = {}

    def _inc_ext(key: str) -> None:
        extended[key] = extended.get(key, 0) + 1

    def _replace_gstin(_match: re.Match[str]) -> str:
        _inc_ext("gstin")
        return "[REDACTED_GSTIN]"

    def _replace_udyam(_match: re.Match[str]) -> str:
        _inc_ext("udyam")
        return "[REDACTED_UDYAM]"

    def _replace_card(_match: re.Match[str]) -> str:
        _inc_ext("card")
        return "[REDACTED_CARD]"

    def _replace_bank_account(match: re.Match[str]) -> str:
        _inc_ext("bank_account")
        return f"{match.group('prefix')}[REDACTED_ACCOUNT]"

    def _replace_aadhaar(_match: re.Match[str]) -> str:
        counts["aadhaar"] += 1
        return "[REDACTED_AADHAAR]"

    def _replace_pan(_match: re.Match[str]) -> str:
        counts["pan"] += 1
        return "[REDACTED_PAN]"

    def _replace_ifsc(_match: re.Match[str]) -> str:
        _inc_ext("ifsc")
        return "[REDACTED_IFSC]"

    def _replace_upi(_match: re.Match[str]) -> str:
        _inc_ext("upi")
        return "[REDACTED_UPI]"

    def _replace_email(_match: re.Match[str]) -> str:
        _inc_ext("email")
        return "[REDACTED_EMAIL]"

    def _replace_phone(_match: re.Match[str]) -> str:
        counts["phone"] += 1
        return "[REDACTED_PHONE]"

    redacted = GSTIN_PATTERN.sub(_replace_gstin, text)
    redacted = UDYAM_PATTERN.sub(_replace_udyam, redacted)
    redacted = CARD_PATTERN.sub(_replace_card, redacted)
    redacted = BANK_ACCOUNT_PATTERN.sub(_replace_bank_account, redacted)
    redacted = AADHAAR_PATTERN.sub(_replace_aadhaar, redacted)
    redacted = PAN_PATTERN.sub(_replace_pan, redacted)
    redacted = IFSC_PATTERN.sub(_replace_ifsc, redacted)
    redacted = UPI_PATTERN.sub(_replace_upi, redacted)
    redacted = EMAIL_PATTERN.sub(_replace_email, redacted)
    redacted = INDIAN_PHONE_PATTERN.sub(_replace_phone, redacted)

    counts.update(extended)
    return redacted, counts


def merge_counts(*count_dicts: dict[str, int]) -> dict[str, int]:
    """Sum multiple PII redaction count dicts preserving baseline and extended keys."""
    total = empty_counts()
    for d in count_dicts:
        if not d:
            continue
        for key, value in d.items():
            num = int(value)
            if key in total or num > 0:
                total[key] = total.get(key, 0) + num
    return total


def redact_nested(value: Any) -> tuple[Any, dict[str, int]]:
    """Recursively redact PII across nested strings, lists, and dicts."""
    if isinstance(value, str):
        return redact_pii(value)
    if isinstance(value, list):
        total = empty_counts()
        out = []
        for item in value:
            clean_item, item_counts = redact_nested(item)
            out.append(clean_item)
            total = merge_counts(total, item_counts)
        return out, total
    if isinstance(value, dict):
        total = empty_counts()
        out = {}
        for k, v in value.items():
            clean_v, v_counts = redact_nested(v)
            out[k] = clean_v
            total = merge_counts(total, v_counts)
        return out, total
    return value, empty_counts()


class PIIRedactionMiddleware(BaseHTTPMiddleware):
    """Lightweight middleware signaling PII protection on all API responses."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-PII-Redaction"] = "active"
        response.headers["X-PII-Patterns"] = ",".join(ALL_PII_KEYS)
        return response
