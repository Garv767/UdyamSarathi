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
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

from calculator import UnitEconomicsInput, evaluate_business_viability
from middleware.pii import PIIRedactionMiddleware, merge_counts, redact_nested, redact_pii
from middleware.security import (
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
    sanitize_text,
    verify_admin_token,
)
from services.db import (
    compute_ledger_summary,
    delete_all_ledger_entries,
    delete_ledger_entry,
    get_db_mode,
    get_scheme_count,
    insert_ledger_entries,
    list_ledger_entries,
    load_seed_schemes,
    seed_demo_ledger_if_empty,
    update_ledger_entry,
    validate_workspace_id,
)
from services.llm import (
    LLMNotConfiguredError,
    _demo_advisor_explanation,
    _demo_extract_unit_economics,
    _demo_loan_pitch,
    _demo_parse_voice_ledger,
    classify_llm_error,
    extract_ledger_from_image,
    extract_unit_economics,
    generate_advisor_explanation,
    generate_grounded_scheme_answer,
    generate_loan_pitch,
    is_demo_mode,
    is_llm_configured,
    parse_voice_ledger_entries,
    transcribe_audio_clip,
)
from services.rag import retrieve_schemes

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/wav",
    "audio/mpeg",
    "audio/x-m4a",
}
MAX_IMAGE_BYTES = 4 * 1024 * 1024  # < 4 MB (keeps multipart payload under Vercel's 4.5 MB cap)
MAX_AUDIO_BYTES = 4 * 1024 * 1024  # < 4 MB

IS_PROD = (
    os.getenv("ENV", "").strip().lower() == "production"
    or bool(os.getenv("VERCEL", "").strip())
)

app = FastAPI(
    title="UdyamSarathi API",
    description=(
        "Vernacular GenAI co-founder & compliance navigator for Indian "
        "micro-entrepreneurs (GHCI 27 Hackathon)."
    ),
    version="1.0.0",
    docs_url=None if IS_PROD else "/docs",
    redoc_url=None if IS_PROD else "/redoc",
    openapi_url=None if IS_PROD else "/openapi.json",
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
if not allowed_origins:
    allowed_origins = ["http://localhost:5173"]

allow_wildcard = "*" in allowed_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=not allow_wildcard,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Key", "X-Workspace-Id"],
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(PIIRedactionMiddleware)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------


class StressTestRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    language: Literal["hi", "ta", "en"] = "hi"
    overrides: dict[str, Any] | None = None


class RecalculateRequest(BaseModel):
    inputs: UnitEconomicsInput
    language: Literal["hi", "ta", "en"] = "hi"
    message: str = Field(default="", max_length=4000)
    assumptions: list[str] = Field(default_factory=list)
    refresh_advice: bool = False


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
    ledger_summary: dict[str, Any] | None = None


class LedgerVoiceRequest(BaseModel):
    transcript: str = Field(min_length=1, max_length=2000)
    founder_name: str = Field(default="Founder", min_length=1, max_length=120)
    language_pref: Literal["hi", "ta", "en"] = "hi"


class LedgerEntryCreate(BaseModel):
    founder_name: str = Field(default="Founder", min_length=1, max_length=120)
    language_pref: Literal["hi", "ta", "en"] = "hi"
    item_name: str = Field(min_length=1, max_length=200)
    entry_type: Literal["sale", "expense"] = "expense"
    quantity: float = Field(default=1.0, gt=0, le=1_000_000)
    unit_price_inr: float = Field(ge=0, le=100_000_000)


class LedgerEntryUpdate(BaseModel):
    item_name: str | None = Field(default=None, min_length=1, max_length=200)
    entry_type: Literal["sale", "expense"] | None = None
    quantity: float | None = Field(default=None, gt=0, le=1_000_000)
    unit_price_inr: float | None = Field(default=None, ge=0, le=100_000_000)


class ClientTelemetryEvent(BaseModel):
    event_type: Literal[
        "network_dropout",
        "network_restored",
        "api_error",
        "speech_error",
        "tts_error",
        "react_error_boundary",
        "app_info",
    ]
    message: str = Field(min_length=1, max_length=500)
    scope: str = Field(default="app", max_length=64)
    language: Literal["hi", "ta", "en"] = "hi"
    metadata: dict[str, Any] = Field(default_factory=dict)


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
    clean_message, pii_counts = redact_pii(sanitize_text(payload.message, 4000))
    if not clean_message:
        raise HTTPException(status_code=422, detail="Please enter a valid business idea.")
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
        logger.warning(
            "Parameter extraction failed (%s); falling back to deterministic parser.",
            classify_llm_error(exc),
        )
        extracted_inputs, assumptions = _demo_extract_unit_economics(clean_message)
        assumptions = [
            f"Live AI extraction was temporarily unavailable ({classify_llm_error(exc)}); "
            "deterministic defaults/overrides were used. All financial math below is exact Python."
        ] + assumptions[1:]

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
        logger.warning("Advisor explanation failed (%s); returning verified template.", exc)
        advice_text = _demo_advisor_explanation(payload.language, financials)

    return {
        "extracted_inputs": final_inputs.model_dump(),
        "assumptions": assumptions,
        "financials": financials,
        "advice_text": advice_text,
        "language": payload.language,
        "pii_redacted_counts": total_pii,
    }


@app.post("/api/advisor/recalculate")
def advisor_recalculate(payload: RecalculateRequest) -> dict[str, Any]:
    """Recompute deterministic unit economics for What-If sliders (zero LLM extraction)."""
    financials = evaluate_business_viability(payload.inputs)
    response: dict[str, Any] = {
        "extracted_inputs": payload.inputs.model_dump(),
        "financials": financials,
        "language": payload.language,
    }

    if payload.refresh_advice:
        clean_message, msg_pii = redact_pii(sanitize_text(payload.message, 4000))
        clean_assumptions, assumption_pii = redact_nested(payload.assumptions)
        try:
            advice_text = generate_advisor_explanation(
                message=clean_message or "Scenario simulation",
                language=payload.language,
                inputs=payload.inputs.model_dump(),
                assumptions=clean_assumptions,
                financials=financials,
            )
        except LLMNotConfiguredError as exc:
            raise _handle_llm_error(exc) from exc
        except Exception as exc:
            logger.warning("Advisor recalculation explanation failed (%s); returning verified template.", exc)
            advice_text = _demo_advisor_explanation(payload.language, financials)
        response["advice_text"] = advice_text
        response["pii_redacted_counts"] = merge_counts(msg_pii, assumption_pii)

    return response


@app.post("/api/schemes/match")
def match_schemes(payload: SchemeMatchRequest) -> dict[str, Any]:
    """Retrieve matching MSME schemes and generate a grounded response."""
    clean_query, pii_counts = redact_pii(sanitize_text(payload.query, 1500))
    if not clean_query:
        raise HTTPException(status_code=422, detail="Please enter a search query.")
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


def _resolve_workspace(x_workspace_id: str | None) -> str:
    try:
        return validate_workspace_id(x_workspace_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/schemes/catalog")
def get_schemes_catalog() -> dict[str, Any]:
    """Return full verified scheme catalog (cacheable by PWA service worker)."""
    schemes = load_seed_schemes()
    return {"schemes": schemes, "count": len(schemes)}


@app.post("/api/voice/transcribe")
async def voice_transcribe(
    file: UploadFile = File(...),
    language_pref: Literal["hi", "ta", "en"] = Form("hi"),
) -> dict[str, Any]:
    """Transcribe a short audio clip via Gemini (fallback when SpeechRecognition is missing)."""
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(
            status_code=415,
            detail=(
                f"Unsupported audio type '{file.content_type}'. "
                "Please upload WebM, MP4, OGG, WAV, or MP3 audio."
            ),
        )
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio clip is empty.")
    if len(audio_bytes) >= MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio clip must be smaller than 4 MB.")

    try:
        raw_transcript = transcribe_audio_clip(audio_bytes, content_type, language_pref)
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.warning("Audio transcription failed: %s", classify_llm_error(exc))
        raise HTTPException(
            status_code=502,
            detail=f"Audio transcription unavailable ({classify_llm_error(exc)}).",
        ) from exc

    clean_transcript, pii_counts = redact_pii(sanitize_text(raw_transcript, 2000))
    return {"transcript": clean_transcript, "pii_redacted_counts": pii_counts}


@app.post("/api/pitch/generate")
def pitch_generate(payload: LoanPitchRequest) -> dict[str, Any]:
    """Generate a bilingual, bank-ready loan pitch echoing deterministic numbers."""
    clean_name, name_pii = redact_pii(sanitize_text(payload.founder_name, 120))
    clean_summary, summary_pii = redact_pii(sanitize_text(payload.business_summary, 4000))
    if not clean_name or not clean_summary:
        raise HTTPException(status_code=422, detail="Founder name and business summary are required.")
    clean_financials, fin_pii = redact_nested(payload.financials)
    clean_ledger, ledger_pii = (
        redact_nested(payload.ledger_summary)
        if payload.ledger_summary
        else (None, {"aadhaar": 0, "pan": 0, "phone": 0})
    )
    total_pii = merge_counts(name_pii, summary_pii, fin_pii, ledger_pii)

    try:
        result = generate_loan_pitch(
            founder_name=clean_name,
            business_summary=clean_summary,
            language=payload.language,
            financials=clean_financials,
            recommended_schemes=payload.recommended_schemes,
            ledger_summary=clean_ledger,
        )
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.warning("Loan pitch LLM failed (%s); returning deterministic bilingual report.", exc)
        result = _demo_loan_pitch(
            founder_name=clean_name,
            business_summary=clean_summary,
            language=payload.language,
            financials=clean_financials,
            recommended_schemes=payload.recommended_schemes,
            ledger_summary=clean_ledger,
        )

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
    x_workspace_id: str | None = Header(default=None),
) -> dict[str, Any]:
    """Extract receipt/ledger entries via Gemini Vision, redact PII, and persist."""
    ws_id = _resolve_workspace(x_workspace_id)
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

    clean_founder, founder_pii = redact_pii(
        sanitize_text(founder_name, 120) or "Founder"
    )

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
        raise HTTPException(
            status_code=502,
            detail=f"Could not read the receipt image ({classify_llm_error(exc)}). Try a brighter photo or add items manually.",
        ) from exc

    clean_raw_text, raw_pii = redact_pii(
        sanitize_text(ocr_result.get("raw_text", ""), 4000)
    )
    total_pii = merge_counts(founder_pii, raw_pii)

    to_insert: list[dict[str, Any]] = []
    for item in ocr_result.get("items", []):
        clean_item_name, item_pii = redact_pii(
            sanitize_text(str(item.get("item_name", "Item")), 200) or "Item"
        )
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

    saved_entries = insert_ledger_entries(to_insert, workspace_id=ws_id)
    all_entries = list_ledger_entries(workspace_id=ws_id)
    summary = compute_ledger_summary(all_entries)

    return {
        "workspace_id": ws_id,
        "raw_text": clean_raw_text,
        "added_entries": saved_entries,
        "entries": all_entries,
        "summary": summary,
        "pii_redacted_counts": total_pii,
        "db_mode": get_db_mode(),
    }


@app.post("/api/ledger/voice")
def ledger_voice(
    payload: LedgerVoiceRequest,
    x_workspace_id: str | None = Header(default=None),
) -> dict[str, Any]:
    """Convert a spoken daily bahi-khata note into sanitized sale/expense ledger entries."""
    ws_id = _resolve_workspace(x_workspace_id)
    clean_founder, founder_pii = redact_pii(sanitize_text(payload.founder_name, 120) or "Founder")
    clean_transcript, tr_pii = redact_pii(sanitize_text(payload.transcript, 2000))
    if not clean_transcript:
        raise HTTPException(status_code=422, detail="Please speak or type a ledger entry.")

    try:
        parsed = parse_voice_ledger_entries(clean_transcript, payload.language_pref)
    except LLMNotConfiguredError as exc:
        raise _handle_llm_error(exc) from exc
    except Exception as exc:
        logger.warning("Voice ledger LLM failed (%s); using deterministic fallback.", classify_llm_error(exc))
        parsed = _demo_parse_voice_ledger(clean_transcript)

    total_pii = merge_counts(founder_pii, tr_pii)
    to_insert: list[dict[str, Any]] = []
    for item in parsed.get("items", []):
        clean_item_name, item_pii = redact_pii(
            sanitize_text(str(item.get("item_name", "Item")), 200) or "Item"
        )
        total_pii = merge_counts(total_pii, item_pii)
        qty = max(0.01, float(item.get("quantity", 1.0) or 1.0))
        unit_price = max(0.0, float(item.get("unit_price_inr", 0.0) or 0.0))
        total_inr = float(item.get("total_inr", 0.0) or round(qty * unit_price, 2))
        entry_type = item.get("entry_type", "expense")
        if entry_type not in {"sale", "expense"}:
            entry_type = "expense"
        to_insert.append(
            {
                "founder_name": clean_founder,
                "language_pref": payload.language_pref,
                "item_name": clean_item_name,
                "entry_type": entry_type,
                "quantity": qty,
                "unit_price_inr": unit_price,
                "total_inr": total_inr,
                "raw_ocr_text": clean_transcript,
            }
        )

    saved_entries = insert_ledger_entries(to_insert, workspace_id=ws_id)
    all_entries = list_ledger_entries(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "raw_text": clean_transcript,
        "added_entries": saved_entries,
        "entries": all_entries,
        "summary": compute_ledger_summary(all_entries),
        "pii_redacted_counts": total_pii,
        "db_mode": get_db_mode(),
    }


@app.get("/api/ledger")
def get_ledger(x_workspace_id: str | None = Header(default=None)) -> dict[str, Any]:
    """List saved ledger entries for ``workspace_id`` along with deterministic totals."""
    ws_id = _resolve_workspace(x_workspace_id)
    entries = list_ledger_entries(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "db_mode": get_db_mode(),
    }


@app.post("/api/ledger/entries")
def create_ledger_entry(
    payload: LedgerEntryCreate,
    x_workspace_id: str | None = Header(default=None),
) -> dict[str, Any]:
    """Create a manual ledger entry with PII masking and input sanitization."""
    ws_id = _resolve_workspace(x_workspace_id)
    clean_founder, founder_pii = redact_pii(sanitize_text(payload.founder_name, 120) or "Founder")
    clean_item, item_pii = redact_pii(sanitize_text(payload.item_name, 200))
    if not clean_item:
        raise HTTPException(status_code=422, detail="Item name cannot be empty.")
    total_inr = round(payload.quantity * payload.unit_price_inr, 2)
    saved = insert_ledger_entries(
        [
            {
                "founder_name": clean_founder,
                "language_pref": payload.language_pref,
                "item_name": clean_item,
                "entry_type": payload.entry_type,
                "quantity": payload.quantity,
                "unit_price_inr": payload.unit_price_inr,
                "total_inr": total_inr,
                "raw_ocr_text": "Manual entry",
            }
        ],
        workspace_id=ws_id,
    )
    entries = list_ledger_entries(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "added_entry": saved[0] if saved else None,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "pii_redacted_counts": merge_counts(founder_pii, item_pii),
        "db_mode": get_db_mode(),
    }


@app.post("/api/ledger/seed")
def seed_ledger_demo(x_workspace_id: str | None = Header(default=None)) -> dict[str, Any]:
    """Idempotently seed 2 realistic starter entries when ``workspace_id`` is empty."""
    ws_id = _resolve_workspace(x_workspace_id)
    entries = seed_demo_ledger_if_empty(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "db_mode": get_db_mode(),
    }


@app.patch("/api/ledger/{entry_id}")
def edit_ledger_entry(
    entry_id: int,
    payload: LedgerEntryUpdate,
    x_workspace_id: str | None = Header(default=None),
) -> dict[str, Any]:
    """Inline-edit a ledger entry within ``workspace_id`` and recompute totals."""
    ws_id = _resolve_workspace(x_workspace_id)
    updates: dict[str, Any] = {}
    pii_total = {"aadhaar": 0, "pan": 0, "phone": 0}
    if payload.item_name is not None:
        clean_name, name_pii = redact_pii(sanitize_text(payload.item_name, 200))
        if not clean_name:
            raise HTTPException(status_code=422, detail="Item name cannot be empty.")
        updates["item_name"] = clean_name
        pii_total = merge_counts(pii_total, name_pii)
    if payload.entry_type is not None:
        updates["entry_type"] = payload.entry_type
    if payload.quantity is not None:
        updates["quantity"] = payload.quantity
    if payload.unit_price_inr is not None:
        updates["unit_price_inr"] = payload.unit_price_inr

    updated = update_ledger_entry(entry_id, updates, workspace_id=ws_id)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Ledger entry {entry_id} not found.")
    entries = list_ledger_entries(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "updated_entry": updated,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "pii_redacted_counts": pii_total,
        "db_mode": get_db_mode(),
    }


@app.delete("/api/ledger/{entry_id}")
def remove_ledger_entry(
    entry_id: int,
    x_workspace_id: str | None = Header(default=None),
) -> dict[str, Any]:
    """Delete a single ledger entry within ``workspace_id`` and return updated totals."""
    ws_id = _resolve_workspace(x_workspace_id)
    deleted = delete_ledger_entry(entry_id, workspace_id=ws_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Ledger entry {entry_id} not found.")
    entries = list_ledger_entries(workspace_id=ws_id)
    return {
        "workspace_id": ws_id,
        "deleted_id": entry_id,
        "entries": entries,
        "summary": compute_ledger_summary(entries),
        "db_mode": get_db_mode(),
    }


@app.delete("/api/admin/ledger/reset")
def admin_reset_ledger(x_admin_key: str | None = Header(default=None)) -> dict[str, Any]:
    """Protected admin endpoint requiring ``X-Admin-Key`` matching ``ADMIN_API_KEY``."""
    ok, status_code, message = verify_admin_token(x_admin_key)
    if not ok:
        raise HTTPException(status_code=status_code, detail=message)
    removed = delete_all_ledger_entries()
    return {
        "deleted_count": removed,
        "entries": [],
        "summary": compute_ledger_summary([]),
        "db_mode": get_db_mode(),
    }


@app.post("/api/telemetry")
def ingest_client_telemetry(payload: ClientTelemetryEvent) -> dict[str, Any]:
    """Sanitize, redact PII, and log frontend resilience telemetry events."""
    clean_msg, msg_pii = redact_pii(sanitize_text(payload.message, 500))
    clean_scope = sanitize_text(payload.scope, 64) or "app"
    clean_meta, meta_pii = redact_nested(payload.metadata)
    logger.info(
        "client_telemetry type=%s scope=%s lang=%s msg=%s meta=%s",
        payload.event_type,
        clean_scope,
        payload.language,
        clean_msg,
        clean_meta,
    )
    return {
        "accepted": True,
        "pii_redacted_counts": merge_counts(msg_pii, meta_pii),
    }
