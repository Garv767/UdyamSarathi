"""UdyamSarathi FastAPI application.

Voice-first, vernacular Generative AI co-founder and compliance navigator for
Indian micro-entrepreneurs. All financial math runs deterministically in Python
(``calculator.py``) and all PII is redacted before reaching Gemini or storage.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

from calculator import UnitEconomicsInput, evaluate_business_viability
from middleware.pii import PIIRedactionMiddleware, merge_counts, redact_nested, redact_pii
from services.db import (
    compute_ledger_summary,
    delete_ledger_entry,
    get_db_mode,
    get_scheme_count,
    insert_ledger_entries,
    list_ledger_entries,
)
from services.llm import (
    LLMNotConfiguredError,
    extract_ledger_from_image,
    extract_unit_economics,
    generate_advisor_explanation,
    generate_grounded_scheme_answer,
    generate_loan_pitch,
    is_demo_mode,
    is_llm_configured,
)
from services.rag import retrieve_schemes

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_IMAGE_BYTES = 4 * 1024 * 1024  # < 4 MB (keeps multipart payload under Vercel's 4.5 MB cap)

app = FastAPI(
    title="UdyamSarathi API",
    description=(
        "Vernacular GenAI co-founder & compliance navigator for Indian "
        "micro-entrepreneurs (GHCI 27 Hackathon)."
    ),
    version="1.0.0",
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
if not allowed_origins:
    allowed_origins = ["http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(PIIRedactionMiddleware)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------


class StressTestRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Literal["hi", "ta", "en"] = "hi"
    overrides: dict[str, Any] | None = None


class SchemeMatchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1500)
    language: Literal["hi", "ta", "en"] = "hi"
    top_k: int = Field(default=3, ge=1, le=6)


class LoanPitchRequest(BaseModel):
    founder_name: str = Field(min_length=1, max_length=120)
    business_summary: str = Field(min_length=1, max_length=4000)
    language: Literal["hi", "ta"] = "hi"
    financials: dict[str, Any]
    recommended_schemes: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _handle_llm_error(exc: LLMNotConfiguredError) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    """Return service health, storage mode, LLM readiness, and scheme count."""
    return {
        "status": "ok",
        "db_mode": get_db_mode(),
        "llm_configured": is_llm_configured(),
        "demo_mode": is_demo_mode(),
        "scheme_count": get_scheme_count(),
    }


@app.post("/api/advisor/stress-test")
def advisor_stress_test(payload: StressTestRequest) -> dict[str, Any]:
    """Extract business parameters, run deterministic Python math, and explain."""
    clean_message, pii_counts = redact_pii(payload.message)
    clean_overrides, override_counts = (
        redact_nested(payload.overrides) if payload.overrides else ({}, {"aadhaar": 0, "pan": 0, "phone": 0})
    )
    total_pii = merge_counts(pii_counts, override_counts)

    try:
        extracted_inputs, assumptions = extract_unit_economics(
            clean_message, payload.language
        )
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.exception("Parameter extraction failed")
        raise HTTPException(status_code=502, detail=f"LLM extraction error: {exc}") from exc

    # Apply any explicit user overrides safely via Pydantic validation
    merged_dict = extracted_inputs.model_dump()
    if isinstance(clean_overrides, dict):
        valid_fields = set(UnitEconomicsInput.model_fields.keys())
        for key, value in clean_overrides.items():
            if key in valid_fields and value is not None:
                merged_dict[key] = value
                assumptions.append(f"User override applied: {key}={value}")

    try:
        final_inputs = UnitEconomicsInput(**merged_dict)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid override value: {exc}") from exc

    financials = evaluate_business_viability(final_inputs)

    try:
        advice_text = generate_advisor_explanation(
            message=clean_message,
            language=payload.language,
            inputs=final_inputs.model_dump(),
            assumptions=assumptions,
            financials=financials,
        )
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.exception("Advisor explanation failed")
        raise HTTPException(status_code=502, detail=f"LLM explanation error: {exc}") from exc

    return {
        "extracted_inputs": final_inputs.model_dump(),
        "assumptions": assumptions,
        "financials": financials,
        "advice_text": advice_text,
        "language": payload.language,
        "pii_redacted_counts": total_pii,
    }


@app.post("/api/schemes/match")
def match_schemes(payload: SchemeMatchRequest) -> dict[str, Any]:
    """Retrieve matching MSME schemes and generate a grounded response."""
    clean_query, pii_counts = redact_pii(payload.query)
    schemes, retrieval_mode = retrieve_schemes(clean_query, top_k=payload.top_k)

    # Always build a deduplicated document checklist as baseline
    fallback_checklist: list[str] = []
    for scheme in schemes:
        for doc in scheme.get("documents_required", []):
            if doc not in fallback_checklist:
                fallback_checklist.append(doc)

    # If LLM is configured or DEMO_MODE is true, enrich with grounded synthesis.
    # Otherwise, return deterministic grounded summary from verified seed JSON so
    # offline scheme search remains immediately useful.
    if is_llm_configured() or is_demo_mode():
        try:
            grounded_answer, checklist = generate_grounded_scheme_answer(
                clean_query, payload.language, schemes
            )
            if not checklist:
                checklist = fallback_checklist
        except Exception as exc:
            logger.warning("Grounded LLM synthesis failed (%s); using catalog summaries.", exc)
            grounded_answer = _build_catalog_summary(schemes, payload.language)
            checklist = fallback_checklist
    else:
        grounded_answer = _build_catalog_summary(schemes, payload.language)
        checklist = fallback_checklist

    return {
        "schemes": schemes,
        "grounded_answer": grounded_answer,
        "checklist": checklist,
        "retrieval_mode": retrieval_mode,
        "pii_redacted_counts": pii_counts,
    }


def _build_catalog_summary(schemes: list[dict[str, Any]], language: str) -> str:
    if not schemes:
        return "No matching schemes found in the verified catalog."
    lines = []
    summary_key = f"summary_{language}" if language in {"hi", "ta", "en"} else "summary_en"
    for scheme in schemes:
        summary = scheme.get(summary_key) or scheme.get("summary_en", "")
        lines.append(
            f"{scheme['scheme_name']} ({scheme['official_portal']}): {summary}"
        )
    return "\n\n".join(lines)


@app.post("/api/pitch/generate")
def pitch_generate(payload: LoanPitchRequest) -> dict[str, Any]:
    """Generate a bilingual, bank-ready loan pitch echoing deterministic numbers."""
    clean_name, name_pii = redact_pii(payload.founder_name)
    clean_summary, summary_pii = redact_pii(payload.business_summary)
    clean_financials, fin_pii = redact_nested(payload.financials)
    total_pii = merge_counts(name_pii, summary_pii, fin_pii)

    try:
        result = generate_loan_pitch(
            founder_name=clean_name,
            business_summary=clean_summary,
            language=payload.language,
            financials=clean_financials,
            recommended_schemes=payload.recommended_schemes,
        )
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.exception("Loan pitch generation failed")
        raise HTTPException(status_code=502, detail=f"LLM pitch error: {exc}") from exc

    return {
        "regional_language": payload.language,
        "regional_markdown": result["regional_markdown"],
        "english_markdown": result["english_markdown"],
        "printable_title": result["printable_title"],
        "pii_redacted_counts": total_pii,
    }


@app.post("/api/ledger/ocr")
async def ledger_ocr(
    file: UploadFile = File(...),
    founder_name: str = Form("Founder"),
    language_pref: Literal["hi", "ta", "en"] = Form("hi"),
) -> dict[str, Any]:
    """Extract receipt/ledger entries via Gemini Vision, redact PII, and persist."""
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=415,
            detail=(
                f"Unsupported file type '{file.content_type}'. "
                "Please upload a JPEG, PNG, or WebP image."
            ),
        )

    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")
    if len(image_bytes) >= MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image must be smaller than 4 MB. Please upload a smaller photo.",
        )

    clean_founder, founder_pii = redact_pii(founder_name.strip() or "Founder")

    try:
        ocr_result = extract_ledger_from_image(
            image_bytes=image_bytes,
            mime_type=file.content_type,
            language_pref=language_pref,
        )
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.exception("Ledger OCR extraction failed")
        raise HTTPException(status_code=502, detail=f"OCR error: {exc}") from exc

    clean_raw_text, raw_pii = redact_pii(ocr_result.get("raw_text", ""))
    total_pii = merge_counts(founder_pii, raw_pii)

    to_insert: list[dict[str, Any]] = []
    for item in ocr_result.get("items", []):
        clean_item_name, item_pii = redact_pii(str(item.get("item_name", "Item")))
        total_pii = merge_counts(total_pii, item_pii)
        qty = float(item.get("quantity", 1.0) or 1.0)
        unit_price = float(item.get("unit_price_inr", 0.0) or 0.0)
        total_inr = float(item.get("total_inr", 0.0) or (qty * unit_price))
        entry_type = item.get("entry_type", "expense")
        if entry_type not in {"sale", "expense"}:
            entry_type = "expense"
        to_insert.append(
            {
                "founder_name": clean_founder,
                "language_pref": language_pref,
                "item_name": clean_item_name,
                "entry_type": entry_type,
                "quantity": qty,
                "unit_price_inr": unit_price,
                "total_inr": total_inr,
                "raw_ocr_text": clean_raw_text,
            }
        )

    saved_entries = insert_ledger_entries(to_insert)
    all_entries = list_ledger_entries()
    summary = compute_ledger_summary(all_entries)

    return {
        "raw_text": clean_raw_text,
        "added_entries": saved_entries,
        "entries": all_entries,
        "summary": summary,
        "pii_redacted_counts": total_pii,
        "db_mode": get_db_mode(),
    }


@app.get("/api/ledger")
def get_ledger() -> dict[str, Any]:
    """List saved ledger entries along with deterministic totals."""
    entries = list_ledger_entries()
    return {
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "db_mode": get_db_mode(),
    }


@app.delete("/api/ledger/{entry_id}")
def remove_ledger_entry(entry_id: int) -> dict[str, Any]:
    """Delete a single ledger entry and return updated summary totals."""
    deleted = delete_ledger_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Ledger entry {entry_id} not found.")
    entries = list_ledger_entries()
    return {
        "deleted_id": entry_id,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "db_mode": get_db_mode(),
    }
