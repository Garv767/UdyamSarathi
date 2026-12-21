"""Integration tests for FastAPI endpoints in fallback (no Postgres) mode."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from main import app
from services.db import insert_ledger_entries, reset_db_state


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
