"""Integration tests for FastAPI endpoints in fallback (no Postgres) mode."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from main import MAX_IMAGE_BYTES, app
from services import db as db_service
from services.db import insert_ledger_entries, reset_db_state
from services.llm import (
    LedgerOCRResult,
    LoanPitchResult,
    SchemeGuidanceResult,
    UnitEconomicsExtraction,
)


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_ledger.db"
    monkeypatch.setenv("LEDGER_SQLITE_PATH", str(db_file))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("DEMO_MODE", "false")
    reset_db_state()
    return TestClient(app)


def test_health_endpoint(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-PII-Redaction") == "active"
    data = resp.json()
    assert data["status"] == "ok"
    assert data["db_mode"] == "fallback"
    assert data["llm_configured"] is False
    assert data["scheme_count"] == 6


def test_schemes_match_keyword_fallback_and_pii_redaction(client: TestClient):
    resp = client.post(
        "/api/schemes/match",
        json={
            "query": "I want a rural women food FSSAI subsidy loan, phone 9876543210",
            "language": "en",
            "top_k": 3,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["retrieval_mode"] == "keyword_fallback"
    assert len(data["schemes"]) == 3
    assert len(data["checklist"]) > 0
    assert data["pii_redacted_counts"]["phone"] == 1
    assert any(s["official_portal"].startswith("https://") for s in data["schemes"])


def test_stress_test_returns_503_without_api_key_or_demo_mode(client: TestClient):
    resp = client.post(
        "/api/advisor/stress-test",
        json={"message": "I want to start a papad unit", "language": "en"},
    )
    assert resp.status_code == 503
    assert "GEMINI_API_KEY" in resp.json()["detail"]


def test_stress_test_demo_mode_uses_python_calculator(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("DEMO_MODE", "true")
    resp = client.post(
        "/api/advisor/stress-test",
        json={
            "message": "Rural papad making unit, Aadhaar 2345 6789 0123",
            "language": "hi",
            "overrides": {"capex_inr": 200000, "expected_monthly_units": 600},
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["pii_redacted_counts"]["aadhaar"] == 1
    assert data["financials"]["capex_inr"] == 200000.0
    assert data["financials"]["govt_subsidy_pct"] == 35.0
    assert data["language"] == "hi"
    assert len(data["advice_text"]) > 20


def test_ledger_get_and_delete(client: TestClient):
    # Initially empty
    empty_resp = client.get("/api/ledger")
    assert empty_resp.status_code == 200
    assert empty_resp.json()["summary"] == {
        "total_sales_inr": 0,
        "total_expenses_inr": 0,
        "net_profit_inr": 0,
        "entry_count": 0,
    }

    # Seed two entries via DB helper
    saved = insert_ledger_entries(
        [
            {
                "founder_name": "Lakshmi",
                "language_pref": "ta",
                "item_name": "Spice Sale",
                "entry_type": "sale",
                "quantity": 5,
                "unit_price_inr": 200,
                "total_inr": 1000,
                "raw_ocr_text": "Sale",
            },
            {
                "founder_name": "Lakshmi",
                "language_pref": "ta",
                "item_name": "Raw Turmeric",
                "entry_type": "expense",
                "quantity": 2,
                "unit_price_inr": 150,
                "total_inr": 300,
                "raw_ocr_text": "Expense",
            },
        ]
    )
    assert len(saved) == 2

    list_resp = client.get("/api/ledger")
    assert list_resp.status_code == 200
    summary = list_resp.json()["summary"]
    assert summary["total_sales_inr"] == 1000.0
    assert summary["total_expenses_inr"] == 300.0
    assert summary["net_profit_inr"] == 700.0
    assert summary["entry_count"] == 2

    # Delete expense entry
    expense_id = saved[1]["id"]
    del_resp = client.delete(f"/api/ledger/{expense_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted_id"] == expense_id
    assert del_resp.json()["summary"]["net_profit_inr"] == 1000.0
    assert del_resp.json()["summary"]["entry_count"] == 1

    # Deleting non-existent returns 404
    missing_resp = client.delete("/api/ledger/999999")
    assert missing_resp.status_code == 404


def test_ledger_ocr_rejects_4mb_or_larger_image(client: TestClient):
    oversized = b"x" * MAX_IMAGE_BYTES
    resp = client.post(
        "/api/ledger/ocr",
        files={"file": ("receipt.jpg", oversized, "image/jpeg")},
        data={"founder_name": "Meena", "language_pref": "hi"},
    )
    assert resp.status_code == 413
    assert "4 MB" in resp.json()["detail"]


def test_sqlite_path_falls_back_to_temp_on_vercel_or_readonly(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.delenv("LEDGER_SQLITE_PATH", raising=False)
    monkeypatch.setenv("VERCEL", "1")
    assert db_service._get_sqlite_path() == db_service.TEMP_SQLITE_PATH

    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    monkeypatch.setattr(db_service, "_is_writable_dir", lambda _d: False)
    assert db_service._get_sqlite_path() == db_service.TEMP_SQLITE_PATH


def test_postgres_probe_recovers_after_cooldown(monkeypatch: pytest.MonkeyPatch):
    reset_db_state()
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@localhost:5432/db")

    class _FakeCursor:
        def execute(self, _sql: str) -> None:
            return None

        def fetchone(self):
            return (1,)

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    class _FakeConn:
        def cursor(self):
            return _FakeCursor()

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    now = [100.0]
    monkeypatch.setattr(db_service.time, "monotonic", lambda: now[0])

    # 1. Transient failure (e.g., Neon cold wake) caches False briefly
    def _fail_connect():
        raise RuntimeError("cold wake timeout")

    monkeypatch.setattr(db_service, "_connect_pg", _fail_connect)
    assert db_service.is_postgres_active() is False

    # 2. Within cooldown, returns False without re-probing
    monkeypatch.setattr(db_service, "_connect_pg", lambda: _FakeConn())
    now[0] = 102.0
    assert db_service.is_postgres_active() is False

    # 3. After cooldown expires, re-probes and recovers to True
    now[0] = 115.0
    assert db_service.is_postgres_active() is True
    reset_db_state()


def test_gemini_response_schemas_compatible_with_google_genai():
    from google.genai import _transformers, types

    for schema_cls in (
        UnitEconomicsExtraction,
        SchemeGuidanceResult,
        LoanPitchResult,
        LedgerOCRResult,
    ):
        types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema_cls,
            temperature=0.1,
        )
        converted = _transformers.t_schema(None, schema_cls)
        assert converted is not None
