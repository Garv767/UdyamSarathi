"""Integration tests for FastAPI endpoints in fallback (no Postgres) mode."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from main import MAX_IMAGE_BYTES, app
from services import db as db_service
from services import llm as llm_service
from services import rag as rag_service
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
    assert data["scheme_count"] == 9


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


def test_security_headers_sanitization_and_password_hashing(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert resp.headers.get("Cache-Control") == "no-store"
    assert "Strict-Transport-Security" in resp.headers

    from middleware.security import hash_password, sanitize_text, verify_password

    cleaned = sanitize_text("<script>alert(1)</script><b>Papad ₹120</b>\x00")
    assert "<script>" not in cleaned
    assert "alert(1)" not in cleaned
    assert "Papad ₹120" in cleaned

    hashed = hash_password("StrongPass!2026")
    assert hashed.startswith("scrypt$")
    assert verify_password("StrongPass!2026", hashed) is True
    assert verify_password("wrong", hashed) is False


def test_ledger_seed_create_edit_and_admin_reset(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    # Idempotent starter seed
    seed_resp = client.post("/api/ledger/seed")
    assert seed_resp.status_code == 200
    assert seed_resp.json()["summary"]["entry_count"] == 2
    # Calling seed again does not duplicate
    seed_again = client.post("/api/ledger/seed")
    assert seed_again.json()["summary"]["entry_count"] == 2

    # Create manual entry with HTML tag & PII
    create_resp = client.post(
        "/api/ledger/entries",
        json={
            "founder_name": "Meena",
            "language_pref": "hi",
            "item_name": "<b>Oil Tin</b> 9876543210",
            "entry_type": "expense",
            "quantity": 2,
            "unit_price_inr": 500,
        },
    )
    assert create_resp.status_code == 200
    added = create_resp.json()["added_entry"]
    assert "<b>" not in added["item_name"]
    assert "[REDACTED_PHONE]" in added["item_name"]
    assert added["total_inr"] == 1000.0

    # Inline edit entry and confirm totals recompute
    patch_resp = client.patch(
        f"/api/ledger/{added['id']}",
        json={"quantity": 3, "unit_price_inr": 400},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["updated_entry"]["total_inr"] == 1200.0

    # Admin reset fails closed when ADMIN_API_KEY is unset
    monkeypatch.delenv("ADMIN_API_KEY", raising=False)
    assert client.delete("/api/admin/ledger/reset").status_code == 503

    # Fails with 403 on wrong key
    monkeypatch.setenv("ADMIN_API_KEY", "super-secret-admin-token")
    assert (
        client.delete(
            "/api/admin/ledger/reset", headers={"X-Admin-Key": "wrong"}
        ).status_code
        == 403
    )

    # Succeeds on matching key
    ok_resp = client.delete(
        "/api/admin/ledger/reset", headers={"X-Admin-Key": "super-secret-admin-token"}
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["summary"]["entry_count"] == 0


def test_workspace_isolation_and_invalid_workspace_id(client: TestClient):
    # Invalid workspace id rejected
    bad = client.get("/api/ledger", headers={"X-Workspace-Id": "a; DROP TABLE"})
    assert bad.status_code == 400

    # Shop A creates an entry
    r_a = client.post(
        "/api/ledger/entries",
        headers={"X-Workspace-Id": "SHOP-1001"},
        json={
            "founder_name": "Meena",
            "language_pref": "hi",
            "item_name": "Papad Batch A",
            "entry_type": "sale",
            "quantity": 10,
            "unit_price_inr": 100,
        },
    )
    assert r_a.status_code == 200
    entry_a_id = r_a.json()["added_entry"]["id"]

    # Shop B sees ZERO entries from Shop A
    r_b = client.get("/api/ledger", headers={"X-Workspace-Id": "SHOP-2002"})
    assert r_b.status_code == 200
    assert r_b.json()["entries"] == []

    # Shop B cannot edit or delete Shop A's entry
    assert (
        client.patch(
            f"/api/ledger/{entry_a_id}",
            headers={"X-Workspace-Id": "SHOP-2002"},
            json={"quantity": 99},
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/ledger/{entry_a_id}",
            headers={"X-Workspace-Id": "SHOP-2002"},
        ).status_code
        == 404
    )


def test_voice_ledger_pitch_with_ledger_and_catalog(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("DEMO_MODE", "true")

    # Offline catalog endpoint
    cat = client.get("/api/schemes/catalog")
    assert cat.status_code == 200
    assert cat.json()["count"] == 9

    # Voice-to-ledger parses sale + expense and masks PII
    v_resp = client.post(
        "/api/ledger/voice",
        headers={"X-Workspace-Id": "MEENA-4829"},
        json={
            "transcript": "आज 12 ब्लाउज़ सिले ₹250 में और ₹400 का धागा खरीदा, phone 9876543210",
            "founder_name": "Meena",
            "language_pref": "hi",
        },
    )
    assert v_resp.status_code == 200
    v_data = v_resp.json()
    assert v_data["pii_redacted_counts"]["phone"] == 1
    assert len(v_data["added_entries"]) == 2
    assert v_data["summary"]["total_sales_inr"] == 3000.0
    assert v_data["summary"]["total_expenses_inr"] == 400.0
    assert v_data["summary"]["net_profit_inr"] == 2600.0

    # Loan Pitch includes Verified Digital Bahi-Khata Summary
    p_resp = client.post(
        "/api/pitch/generate",
        json={
            "founder_name": "Meena Devi",
            "business_summary": "Tailoring shop",
            "language": "hi",
            "financials": {"total_project_cost_inr": 250000, "monthly_emi_inr": 5000},
            "ledger_summary": v_data["summary"],
        },
    )
    assert p_resp.status_code == 200
    p_data = p_resp.json()
    assert "Verified Digital Bahi-Khata Summary" in p_data["english_markdown"]
    assert "3,000.00" in p_data["english_markdown"]
    assert "बही-खाता" in p_data["regional_markdown"]


def test_recalculate_endpoint_is_deterministic_without_llm_key(client: TestClient):
    resp = client.post(
        "/api/advisor/recalculate",
        json={
            "inputs": {
                "sector": "manufacturing",
                "area_type": "rural",
                "is_special_category": True,
                "capex_inr": 200000,
                "monthly_fixed_cost_inr": 15000,
                "unit_selling_price_inr": 120,
                "unit_variable_cost_inr": 60,
                "expected_monthly_units": 600,
                "annual_interest_rate_pct": 10.5,
                "tenure_months": 60,
            },
            "language": "en",
            "refresh_advice": False,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["financials"]["total_project_cost_inr"] == 353000.0
    assert data["financials"]["govt_subsidy_pct"] == 35.0
    assert "advice_text" not in data


def test_gemini_fallback_retries_503_and_429_but_stops_on_403(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.8-flash")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.7-flash,gemini-3.6-flash")

    class _FakeApiError(RuntimeError):
        def __init__(self, code: int, message: str) -> None:
            super().__init__(message)
            self.code = code

    called_models: list[str] = []

    class _FakeModels:
        def generate_content(self, *, model: str, **_kwargs):
            called_models.append(model)
            if model == "gemini-3.8-flash":
                raise _FakeApiError(503, "UNAVAILABLE: high demand")
            if model == "gemini-3.7-flash":
                raise _FakeApiError(429, "RESOURCE_EXHAUSTED")
            return type("Resp", (), {"text": "OK"})()

    fake_client = type("Client", (), {"models": _FakeModels()})()
    res = llm_service._generate_content_fast(fake_client, contents="hi")
    assert res.text == "OK"
    assert called_models == ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"]

    # Non-retryable 403 must abort immediately without trying fallbacks
    called_models.clear()

    class _AuthFailModels:
        def generate_content(self, *, model: str, **_kwargs):
            called_models.append(model)
            raise _FakeApiError(403, "PERMISSION_DENIED")

    auth_client = type("Client", (), {"models": _AuthFailModels()})()
    with pytest.raises(_FakeApiError):
        llm_service._generate_content_fast(auth_client, contents="hi")
    assert called_models == ["gemini-3.8-flash"]


def test_hybrid_rag_weights_and_sqlite_pgvector_transition(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    db_file = tmp_path / "rag_transition.db"
    monkeypatch.setenv("LEDGER_SQLITE_PATH", str(db_file))
    monkeypatch.setenv("RAG_VECTOR_WEIGHT", "0.4")
    monkeypatch.setenv("RAG_KEYWORD_WEIGHT", "0.6")
    monkeypatch.setenv("RAG_SQLITE_TRANSITION_WEIGHT", "0.3")
    rag_service._memory_embeddings.clear()

    weights = rag_service.get_hybrid_weights()
    assert weights.vector_weight == pytest.approx(0.4)
    assert weights.keyword_weight == pytest.approx(0.6)
    assert weights.sqlite_transition_weight == pytest.approx(0.3)

    # Seed SQLite mirror and verify cached embedding survives transition when pgvector is partial/down
    seed = db_service.load_seed_schemes()
    assert len(seed) == 9
    fake_vecs = {
        s["scheme_code"]: [1.0 if idx == 0 else 0.0, 0.0, 0.0]
        for idx, s in enumerate(seed)
    }
    db_service.sync_schemes_to_sqlite(seed, fake_vecs)
    cached = db_service.load_sqlite_schemes()
    assert len(cached) == 9
    assert cached[0]["embedding"] == [1.0, 0.0, 0.0]

    # Simulate partial pgvector returning only 1 row while SQLite fills remaining top_k via transition blend
    monkeypatch.setattr(rag_service, "is_postgres_active", lambda: True)
    monkeypatch.setattr(rag_service, "is_llm_configured", lambda: True)
    monkeypatch.setattr(rag_service, "embed_text", lambda _q: [1.0, 0.0, 0.0])
    partial_pg_row = dict(seed[0])
    partial_pg_row["score"] = 0.85
    monkeypatch.setattr(
        rag_service,
        "search_schemes_pgvector",
        lambda _qvec, top_k=10: [partial_pg_row],
    )

    results, mode = rag_service.retrieve_schemes("GST tax filing turnover", top_k=3)
    assert mode == "pgvector"
    assert len(results) == 3
    assert all("score_breakdown" in item for item in results)
    assert any(
        item["score_breakdown"]["source"] == "sqlite_transition" for item in results
    )
    # High keyword weight should surface GST scheme inside top 3 even if pgvector didn't return it
    assert any(item["scheme_code"] == "GST_COMPOSITION_SCHEME" for item in results)

    # Simulate Postgres dropping mid-flight -> smooth transition to SQLite cached embeddings
    def _pg_drop(_qvec, top_k=10):
        raise RuntimeError("pgvector connection dropped")

    monkeypatch.setattr(rag_service, "search_schemes_pgvector", _pg_drop)
    fallback_results, fallback_mode = rag_service.retrieve_schemes(
        "rural women subsidy PMEGP", top_k=3
    )
    assert fallback_mode == "keyword_fallback"
    assert len(fallback_results) == 3
    assert fallback_results[0]["scheme_code"] == "PMEGP_NEW_UNIT"
    assert fallback_results[0]["score_breakdown"]["source"] == "sqlite_keyword"
    rag_service._memory_embeddings.clear()


def test_extended_pii_headers_and_telemetry_endpoint(client: TestClient):
    resp = client.post(
        "/api/schemes/match",
        json={
            "query": "GST loan with GSTIN 29ABCDE1234F1Z5 and UPI meena@okaxis",
            "language": "en",
            "top_k": 2,
        },
    )
    assert resp.status_code == 200
    assert "gstin" in resp.headers.get("X-PII-Patterns", "")
    counts = resp.json()["pii_redacted_counts"]
    assert counts["gstin"] == 1
    assert counts["upi"] == 1

    tel = client.post(
        "/api/telemetry",
        json={
            "event_type": "speech_error",
            "message": "Mic failed for phone 9876543210, GSTIN 29ABCDE1234F1Z5",
            "scope": "advisor",
            "language": "hi",
            "metadata": {"error": "not-allowed"},
        },
    )
    assert tel.status_code == 200
    body = tel.json()
    assert body["accepted"] is True
    assert body["pii_redacted_counts"]["phone"] == 1
    assert body["pii_redacted_counts"]["gstin"] == 1


def test_gemini_sticky_preferred_model_and_thinking_skip(monkeypatch: pytest.MonkeyPatch):
    llm_service.reset_model_health_cache()
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.8-flash")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.7-flash,gemini-3.5-flash-lite")

    class _FakeErr(RuntimeError):
        def __init__(self, code: int, msg: str) -> None:
            super().__init__(msg)
            self.code = code

    calls: list[tuple[str, bool]] = []

    class _SmartFakeModels:
        def generate_content(self, *, model: str, config=None, **_kwargs):
            has_thinking = bool(getattr(config, "thinking_config", None)) if config else False
            calls.append((model, has_thinking))
            if model == "gemini-3.8-flash":
                raise _FakeErr(503, "UNAVAILABLE")
            if model == "gemini-3.7-flash":
                if has_thinking:
                    raise _FakeErr(400, "Unknown field thinking_config")
                raise _FakeErr(429, "RESOURCE_EXHAUSTED")
            return type("Resp", (), {"text": "OK"})()

    client = type("Client", (), {"models": _SmartFakeModels()})()
    # Call 1 discovers 3.8 fails, 3.7 rejects thinking + fails 429, 3.5-lite succeeds
    r1 = llm_service._generate_content_fast(client, contents="hello")
    assert r1.text == "OK"
    assert ("gemini-3.7-flash", True) in calls
    assert ("gemini-3.7-flash", False) in calls

    # Call 2 on same client jumps directly to working preferred model
    calls.clear()
    r2 = llm_service._generate_content_fast(client, contents="world")
    assert r2.text == "OK"
    assert calls == [("gemini-3.5-flash-lite", True)]

    llm_service.reset_model_health_cache()
