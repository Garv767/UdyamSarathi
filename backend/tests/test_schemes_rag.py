"""Unit tests for multilingual scheme RAG retrieval and expanded catalog."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from services.db import load_seed_schemes, reset_db_state
from services.rag import retrieve_schemes


@pytest.fixture(autouse=True)
def _offline_rag(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LEDGER_SQLITE_PATH", str(tmp_path / "rag_test.db"))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    reset_db_state()


def test_seed_catalog_has_nine_complete_https_schemes():
    schemes = load_seed_schemes()
    codes = {s["scheme_code"] for s in schemes}
    assert len(schemes) == 9
    assert {"STAND_UP_INDIA", "CGTMSE_GUARANTEE", "PM_SVANIDHI"} <= codes
    for s in schemes:
        assert s["official_portal"].startswith("https://")
        assert s["summary_en"] and s["summary_hi"] and s["summary_ta"]
        assert len(s["documents_required"]) >= 3


@pytest.mark.parametrize(
    "query,expected_code",
    [
        ("street vendor vegetable cart loan 20000", "PM_SVANIDHI"),
        ("रेहड़ी पटरी सब्जी ठेला स्वनिधि लोन", "PM_SVANIDHI"),
        ("சாலையோர காய்கறி தள்ளுவண்டி கடன்", "PM_SVANIDHI"),
        ("महिला SC/ST ग्रीनफील्ड 1 करोड़ स्टैंड-अप लोन", "STAND_UP_INDIA"),
        ("CGTMSE collateral free guarantee 5 crore", "CGTMSE_GUARANTEE"),
        ("गाँव की महिला के लिए सब्सिडी योजना", "PMEGP_NEW_UNIT"),
        ("உணவு தொழில் FSSAI உரிமம்", "UDYAM_FSSAI_COMPLIANCE"),
        ("GST flat tax composition turnover", "GST_COMPOSITION_SCHEME"),
    ],
)
def test_multilingual_keyword_synonym_retrieval(query: str, expected_code: str):
    results, mode = retrieve_schemes(query, top_k=3)
    assert mode == "keyword_fallback"
    assert len(results) == 3
    codes = [r["scheme_code"] for r in results]
    assert expected_code in codes, f"Expected {expected_code} in {codes} for query={query!r}"
