"""Unit tests for Aadhaar, PAN, and Indian mobile PII redaction."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from middleware.pii import redact_pii


def test_aadhaar_variants_redacted():
    text = (
        "Spaced: 2345 6789 0123, "
        "Hyphenated: 3456-7890-1234, "
        "Plain: 456789012345."
    )
    redacted, counts = redact_pii(text)
    assert counts["aadhaar"] == 3
    assert counts["phone"] == 0
    assert "2345" not in redacted
    assert "3456-7890-1234" not in redacted
    assert "456789012345" not in redacted
    assert redacted.count("[REDACTED_AADHAAR]") == 3


def test_pan_upper_and_lower_redacted():
    text = "Upper ABCDE1234F and lower abcde9876z."
    redacted, counts = redact_pii(text)
    assert counts["pan"] == 2
    assert "ABCDE1234F" not in redacted
    assert "abcde9876z" not in redacted
    assert redacted.count("[REDACTED_PAN]") == 2


def test_indian_phone_variants_redacted():
    text = "Call +91 9876543210 or 09123456789 or 8765432109 or +91-76543 21098."
    redacted, counts = redact_pii(text)
    assert counts["phone"] == 4
    assert "9876543210" not in redacted
    assert "09123456789" not in redacted
    assert "8765432109" not in redacted
    assert "76543 21098" not in redacted
    assert redacted.count("[REDACTED_PHONE]") == 4


def test_rupee_amounts_and_long_ids_not_redacted():
    text = (
        "Loan of ₹50000 or 500000 or 1200000 and 15000000. "
        "Order ID 1234567890123456 should not match phone or Aadhaar."
    )
    redacted, counts = redact_pii(text)
    assert counts == {"aadhaar": 0, "pan": 0, "phone": 0}
    assert redacted == text


def test_mixed_pii_sentence():
    text = "My Aadhaar 5432 1098 7654, PAN PQRSX4321K, phone 9988776655, need ₹250000 loan."
    redacted, counts = redact_pii(text)
    assert counts == {"aadhaar": 1, "pan": 1, "phone": 1}
    assert "[REDACTED_AADHAAR]" in redacted
    assert "[REDACTED_PAN]" in redacted
    assert "[REDACTED_PHONE]" in redacted
    assert "₹250000" in redacted
