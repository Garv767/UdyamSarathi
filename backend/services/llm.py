"""Google GenAI (Gemini) wrapper for UdyamSarathi.

Uses the official ``google-genai`` SDK with configurable model IDs from
environment variables. Never crashes on startup if ``GEMINI_API_KEY`` is missing;
instead raises ``LLMNotConfiguredError`` (mapped to HTTP 503) unless
``DEMO_MODE=true`` is explicitly enabled.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Literal

from pydantic import BaseModel, Field

from calculator import UnitEconomicsInput

logger = logging.getLogger(__name__)

PLACEHOLDER_KEYS = {"", "your_gemini_api_key_here", "changeme", "none"}
DEFAULT_FALLBACK_MODELS = (
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
)

LANGUAGE_NAMES = {
    "hi": "Hindi (Devanagari script, simple everyday phrasing)",
    "ta": "Tamil (Tamil script, simple everyday phrasing)",
    "en": "English (simple, jargon-free Indian English)",
}


class LLMNotConfiguredError(RuntimeError):
    """Raised when Gemini is called without a valid API key and DEMO_MODE is off."""


class UnitEconomicsExtraction(BaseModel):
    sector: Literal["manufacturing", "service"] = "manufacturing"
    area_type: Literal["rural", "urban"] = "rural"
    is_special_category: bool = True
    capex_inr: float = Field(default=150000.0, ge=1.0)
    monthly_fixed_cost_inr: float = Field(default=12000.0, ge=0)
    unit_selling_price_inr: float = Field(default=120.0, ge=0.01)
    unit_variable_cost_inr: float = Field(default=70.0, ge=0)
    expected_monthly_units: int = Field(default=500, ge=1)
    annual_interest_rate_pct: float = Field(default=10.5, ge=0, le=30)
    tenure_months: int = Field(default=60, ge=6, le=84)
    assumptions: list[str] = Field(default_factory=list)


class SchemeGuidanceResult(BaseModel):
    grounded_answer: str
    checklist: list[str] = Field(default_factory=list)


class LoanPitchResult(BaseModel):
    printable_title: str
    regional_markdown: str
    english_markdown: str


class LedgerOCRItem(BaseModel):
    item_name: str
    quantity: float = Field(default=1.0, ge=0.01)
    unit_price_inr: float = Field(ge=0)
    total_inr: float = Field(ge=0)
    entry_type: Literal["sale", "expense"] = "expense"


class LedgerOCRResult(BaseModel):
    raw_text: str = ""
    items: list[LedgerOCRItem] = Field(default_factory=list)


def get_api_key() -> str:
    return os.getenv("GEMINI_API_KEY", "").strip()


def get_model_name() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip() or "gemini-3.8-flash"


def get_fallback_model_name() -> str:
    return (
        os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite").strip()
        or "gemini-3.5-flash-lite"
    )


def get_model_candidates() -> list[str]:
    """Return ordered list of Gemini models: primary plus deduplicated fallbacks."""
    primary = get_model_name()
    raw_fallbacks = os.getenv("GEMINI_FALLBACK_MODELS")
    if raw_fallbacks is None:
        explicit_single = os.getenv("GEMINI_FALLBACK_MODEL", "").strip()
        fallbacks = (
            [explicit_single, *DEFAULT_FALLBACK_MODELS]
            if explicit_single
            else list(DEFAULT_FALLBACK_MODELS)
        )
    elif raw_fallbacks.strip().lower() in {"", "none", "off", "false"}:
        fallbacks = []
    else:
        fallbacks = [m.strip() for m in raw_fallbacks.split(",") if m.strip()]

    ordered: list[str] = []
    for model in [primary, *fallbacks]:
        if model and model not in ordered:
            ordered.append(model)
    return ordered


def get_embedding_model() -> str:
    return (
        os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001").strip()
        or "gemini-embedding-001"
    )


def get_embedding_dimensions() -> int:
    raw = os.getenv("EMBEDDING_DIMENSIONS", "768").strip()
    try:
        return max(64, int(raw))
    except ValueError:
        return 768


def is_demo_mode() -> bool:
    return os.getenv("DEMO_MODE", "false").strip().lower() in {"1", "true", "yes"}


def is_llm_configured() -> bool:
    key = get_api_key()
    return key.lower() not in PLACEHOLDER_KEYS


_client_cache: dict[tuple[str, int], Any] = {}
_no_thinking_models: set[str] = set()
_client_health_cache: dict[int, dict[str, Any]] = {}
_MODEL_COOLDOWN_SECONDS = 120.0


def reset_model_health_cache() -> None:
    """Clear cached per-client model health and thinking capability flags."""
    _no_thinking_models.clear()
    _client_health_cache.clear()


def _get_client_health(client: Any) -> dict[str, Any]:
    key = id(client)
    state = _client_health_cache.get(key)
    if state is None:
        state = {"preferred": None, "unhealthy_until": {}}
        _client_health_cache[key] = state
    return state


def _get_timeout_ms() -> int:
    raw = os.getenv("GEMINI_TIMEOUT_MS", "8000").strip()
    try:
        return max(3000, min(int(raw), 25000))
    except ValueError:
        return 8000


def _get_client():
    if not is_llm_configured():
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add a valid key to backend/.env "
            "(or set DEMO_MODE=true for offline demo previews) and restart the server."
        )
    api_key = get_api_key()
    timeout_ms = _get_timeout_ms()
    cache_key = (api_key, timeout_ms)
    cached = _client_cache.get(cache_key)
    if cached is not None:
        return cached

    from google import genai
    from google.genai import types

    # Keep attempts=1 so Vercel's 60s serverless limit is never blown by SDK retry loops.
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=timeout_ms,
            retry_options=types.HttpRetryOptions(
                attempts=1,
            ),
        ),
    )
    _client_cache[cache_key] = client
    return client


def classify_llm_error(exc: Exception) -> str:
    """Return a safe, short error code without leaking secrets or stack traces."""
    msg = str(exc).lower()
    if "api_key" in msg or "api key" in msg or "unauthenticated" in msg or "401" in msg:
        return "API_KEY_INVALID"
    if "not found" in msg or "404" in msg:
        return f"MODEL_NOT_FOUND ({get_model_name()})"
    if "quota" in msg or "resource_exhausted" in msg or "429" in msg:
        return "QUOTA_EXCEEDED"
    if "timeout" in msg or "timed out" in msg or "deadline" in msg:
        return "TIMEOUT"
    if "permission" in msg or "403" in msg:
        return "PERMISSION_DENIED"
    return type(exc).__name__


def _call_model_fast(client: Any, model: str, contents: Any, **config_kwargs: Any) -> Any:
    """Invoke a single Gemini model with minimal thinking latency when supported."""
    from google.genai import types

    fast_kwargs = dict(config_kwargs)
    use_thinking = (
        model not in _no_thinking_models
        and hasattr(types, "ThinkingConfig")
        and hasattr(types, "ThinkingLevel")
    )
    if use_thinking:
        fast_kwargs["thinking_config"] = types.ThinkingConfig(
            thinking_level=types.ThinkingLevel.MINIMAL
        )
    try:
        return client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(**fast_kwargs) if fast_kwargs else None,
        )
    except Exception as exc:
        err_text = str(exc).lower()
        if "thinking" in err_text and "thinking_config" in fast_kwargs:
            _no_thinking_models.add(model)
            fallback_kwargs = {
                k: v for k, v in config_kwargs.items() if k != "thinking_config"
            }
            return client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(**fallback_kwargs)
                if fallback_kwargs
                else None,
            )
        raise


def _is_non_retryable_auth_error(exc: Exception) -> bool:
    """Return True for invalid API key / permission errors that should fail immediately."""
    code = getattr(exc, "code", None)
    if code is None:
        code = getattr(exc, "status_code", None)
    if isinstance(code, int) and code in {401, 403}:
        return True
    return classify_llm_error(exc) in {"API_KEY_INVALID", "PERMISSION_DENIED"}


def _generate_content_fast(client: Any, contents: Any, **config_kwargs: Any) -> Any:
    """Call primary Gemini model, failing over across fallback models on 5xx/429/timeout.

    Caches per-client healthy/failing model status briefly so subsequent calls in the same
    request (e.g., extraction + advisory) or warm serverless container skip degraded models.
    """
    import time

    base_candidates = get_model_candidates()
    state = _get_client_health(client)
    now = time.monotonic()
    unhealthy_until: dict[str, float] = state["unhealthy_until"]
    preferred: str | None = state.get("preferred")

    # Purge expired cooldown entries
    expired = [m for m, exp in unhealthy_until.items() if exp <= now]
    for m in expired:
        unhealthy_until.pop(m, None)

    healthy_order: list[str] = []
    if preferred and preferred in base_candidates and preferred not in unhealthy_until:
        healthy_order.append(preferred)
    for model_name in base_candidates:
        if model_name not in unhealthy_until and model_name not in healthy_order:
            healthy_order.append(model_name)
    cooled_order = [m for m in base_candidates if m not in healthy_order]
    candidates = healthy_order + cooled_order

    for idx, model_name in enumerate(candidates):
        try:
            response = _call_model_fast(client, model_name, contents, **config_kwargs)
            unhealthy_until.pop(model_name, None)
            state["preferred"] = model_name
            return response
        except Exception as exc:
            if _is_non_retryable_auth_error(exc):
                raise
            unhealthy_until[model_name] = time.monotonic() + _MODEL_COOLDOWN_SECONDS
            if state.get("preferred") == model_name:
                state["preferred"] = None
            has_next = idx < len(candidates) - 1
            if has_next:
                logger.warning(
                    "Gemini model '%s' failed (%s); falling back to '%s'.",
                    model_name,
                    classify_llm_error(exc),
                    candidates[idx + 1],
                )
                continue
            raise


def _parse_structured_response(response: Any, schema_cls: type[BaseModel]) -> BaseModel:
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, schema_cls):
        return parsed
    text = (getattr(response, "text", "") or "").strip()
    # Strip optional markdown code fences if present
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return schema_cls.model_validate(json.loads(text))
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            return schema_cls.model_validate(json.loads(match.group(0)))
        raise


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Batch-embed multiple texts in a single API call with explicit dimensionality."""
    if not texts:
        return []
    from google.genai import types

    client = _get_client()
    dims = get_embedding_dimensions()
    response = client.models.embed_content(
        model=get_embedding_model(),
        contents=texts,
        config=types.EmbedContentConfig(output_dimensionality=dims),
    )
    embeddings = getattr(response, "embeddings", None)
    if embeddings and len(embeddings) == len(texts):
        return [[float(x) for x in emb.values] for emb in embeddings]
    raise RuntimeError("Batch embedding response did not match input count.")


def embed_text(text: str) -> list[float]:
    """Generate a vector embedding with explicit ``output_dimensionality``."""
    from google.genai import types

    client = _get_client()
    dims = get_embedding_dimensions()
    response = client.models.embed_content(
        model=get_embedding_model(),
        contents=text,
        config=types.EmbedContentConfig(output_dimensionality=dims),
    )
    embeddings = getattr(response, "embeddings", None)
    if embeddings and len(embeddings) > 0:
        return [float(x) for x in embeddings[0].values]
    single = getattr(response, "embedding", None)
    if single and hasattr(single, "values"):
        return [float(x) for x in single.values]
    raise RuntimeError("Embedding response did not contain vector values.")


def _demo_extract_unit_economics(message: str) -> tuple[UnitEconomicsInput, list[str]]:
    """Heuristic parser used strictly when DEMO_MODE=true and no API key is set."""
    lower = message.lower()
    is_service = any(
        w in lower
        for w in [
            "tailor",
            "salon",
            "service",
            "stitch",
            "repair",
            "सिलाई",
            "तैयार",
            "सेवा",
            "தையல்",
            "சேவை",
        ]
    )
    is_urban = any(
        w in lower
        for w in [
            "urban",
            "city",
            "mumbai",
            "delhi",
            "chennai",
            "bengaluru",
            "bakery",
            "शहर",
            "शहरी",
            "நகரம்",
            "சென்னை",
        ]
    )
    is_special = not any(w in lower for w in ["general category", "सामान्य वर्ग", "பொதுப் பிரிவு"])

    # Extract any numeric hints (rupee amounts / units) conservatively
    numbers = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*", message)]
    capex = 120000.0 if is_service else 200000.0
    fixed_cost = 10000.0 if not is_urban else 25000.0
    selling_price = 250.0 if is_service else 120.0
    variable_cost = 90.0 if is_service else 65.0
    expected_units = 250 if is_service else 600

    large_nums = [n for n in numbers if n >= 20000]
    if large_nums:
        capex = large_nums[0]

    assumptions = [
        "DEMO_MODE active: estimated defaults were applied because GEMINI_API_KEY is not set.",
        f"Sector inferred as '{'service' if is_service else 'manufacturing'}' and area as '{'urban' if is_urban else 'rural'}'.",
        "All financial metrics below are computed strictly by the deterministic Python calculator.",
    ]
    data = UnitEconomicsInput(
        sector="service" if is_service else "manufacturing",
        area_type="urban" if is_urban else "rural",
        is_special_category=is_special,
        capex_inr=capex,
        monthly_fixed_cost_inr=fixed_cost,
        unit_selling_price_inr=selling_price,
        unit_variable_cost_inr=variable_cost,
        expected_monthly_units=expected_units,
        annual_interest_rate_pct=10.5,
        tenure_months=60,
    )
    return data, assumptions


def extract_unit_economics(
    message: str, language: str
) -> tuple[UnitEconomicsInput, list[str]]:
    """Extract structured UnitEconomicsInput + assumptions list from founder text."""
    if not is_llm_configured():
        if is_demo_mode():
            return _demo_extract_unit_economics(message)
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    client = _get_client()
    prompt = (
        "You are an Indian MSME financial analyst extracting structured inputs from a "
        "micro-entrepreneur's business idea. Extract explicit numbers mentioned by the user. "
        "For any field not stated, pick a realistic Indian micro-enterprise default and "
        "explicitly record every assumption in the `assumptions` list (in simple "
        f"{LANGUAGE_NAMES.get(language, 'English')}).\n\n"
        "Notes:\n"
        "- Women, SC/ST, OBC, Minority, PwD, Ex-Servicemen => is_special_category=true.\n"
        "- Tailor, salon, repair, tiffin delivery, coaching => sector='service'.\n"
        "- Papad, pickle, dairy processing, bakery, spice grinding => sector='manufacturing'.\n"
        "- Village/town/rural => area_type='rural'; metro/city/urban => area_type='urban'.\n"
        f"\nFounder message:\n{message}"
    )
    response = _generate_content_fast(
        client,
        prompt,
        response_mime_type="application/json",
        response_schema=UnitEconomicsExtraction,
        temperature=0.1,
    )
    extracted = _parse_structured_response(response, UnitEconomicsExtraction)
    assumptions = list(extracted.assumptions)
    unit_input = UnitEconomicsInput(
        sector=extracted.sector,
        area_type=extracted.area_type,
        is_special_category=extracted.is_special_category,
        capex_inr=extracted.capex_inr,
        monthly_fixed_cost_inr=extracted.monthly_fixed_cost_inr,
        unit_selling_price_inr=extracted.unit_selling_price_inr,
        unit_variable_cost_inr=extracted.unit_variable_cost_inr,
        expected_monthly_units=extracted.expected_monthly_units,
        annual_interest_rate_pct=extracted.annual_interest_rate_pct,
        tenure_months=extracted.tenure_months,
    )
    return unit_input, assumptions


def _demo_advisor_explanation(language: str, financials: dict[str, Any]) -> str:
    cost = f"₹{financials['total_project_cost_inr']:,.0f}"
    sub_pct = f"{financials['govt_subsidy_pct']:.0f}%"
    sub_amt = f"₹{financials['govt_subsidy_inr']:,.0f}"
    emi = f"₹{financials['monthly_emi_inr']:,.0f}"
    be = financials["breakeven_units_monthly"]
    surplus = f"₹{financials['net_monthly_surplus_after_emi_inr']:,.0f}"
    tier = financials["mudra_tier"]
    flags = " | ".join(financials["risk_flags"])

    if language == "hi":
        return (
            f"आपका कुल प्रोजेक्ट खर्च {cost} है। PMEGP के तहत आपको {sub_pct} यानी {sub_amt} तक की सरकारी "
            f"सब्सिडी मिल सकती है (3 साल की लॉक-इन अवधि के बाद लोन में समायोजित)। "
            f"पूरी बैंक राशि पर अनुमानित मासिक EMI {emi} होगी। खर्च बराबर करने (ब्रेक-ईवन) के लिए हर महीने "
            f"{be} यूनिट बेचनी होंगी। EMI के बाद आपका मासिक शुद्ध बचत अनुमान {surplus} है। "
            f"उपयुक्त मुद्रा श्रेणी: {tier}। स्थिति: {flags}"
        )
    if language == "ta":
        return (
            f"உங்கள் மொத்த திட்டச் செலவு {cost}. PMEGP திட்டத்தில் {sub_pct} அதாவது {sub_amt} வரை அரசு மானியம் "
            f"கிடைக்கலாம் (3 ஆண்டு பூட்டுக் காலத்திற்குப் பிறகு கடனில் சரிசெய்யப்படும்). "
            f"முழு வங்கிக் கடன் தொகைக்கான மாதத் தவணை (EMI) {emi}. செலவைச் சமன் செய்ய மாதத்திற்கு {be} "
            f"அலகுகள் விற்க வேண்டும். EMI-க்குப் பிந்தைய மாத நிகர உபரி {surplus}. "
            f"பொருத்தமான முத்ரா பிரிவு: {tier}. நிலை: {flags}"
        )
    return (
        f"Your total project cost is {cost}. Under PMEGP, you may qualify for a {sub_pct} subsidy "
        f"({sub_amt}), adjusted after the 3-year lock-in period. Your estimated EMI on the full bank "
        f"sanction is {emi}/month. You need to sell {be} units/month to break even, leaving an estimated "
        f"monthly surplus of {surplus} after EMI. Matched Mudra tier: {tier}. Status: {flags}"
    )


def generate_advisor_explanation(
    message: str,
    language: str,
    inputs: dict[str, Any],
    assumptions: list[str],
    financials: dict[str, Any],
) -> str:
    """Produce a warm, jargon-free explanation referencing exact Python math."""
    if not is_llm_configured():
        if is_demo_mode():
            return _demo_advisor_explanation(language, financials)
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    client = _get_client()
    prompt = (
        f"You are UdyamSarathi, a warm, supportive co-founder guiding a first-time Indian "
        f"micro-entrepreneur. Respond ONLY in {LANGUAGE_NAMES.get(language, 'English')}.\n"
        "STRICT RULES:\n"
        "1. NEVER recalculate, alter, or invent any number. Quote the exact figures from "
        "VERIFIED_FINANCIALS below.\n"
        "2. Explain briefly in 4-6 short, easy-to-read sentences (no heavy jargon) covering:\n"
        "   - Total project cost & 3-month working capital buffer\n"
        "   - Break-even units vs expected units\n"
        "   - PMEGP subsidy & the 3-year lock-in rule (EMI is on full sanction first)\n"
        "   - Monthly EMI, post-EMI surplus, and matched Mudra tier\n"
        "   - Practical next step addressing any risk flag (or encouragement if HEALTHY).\n"
        "3. Do not use markdown tables; write friendly spoken-style text suitable for TTS playback.\n\n"
        f"Founder Idea: {message}\n"
        f"Assumptions Used: {json.dumps(assumptions, ensure_ascii=False)}\n"
        f"Inputs: {json.dumps(inputs, ensure_ascii=False)}\n"
        f"VERIFIED_FINANCIALS: {json.dumps(financials, ensure_ascii=False)}"
    )
    response = _generate_content_fast(
        client,
        prompt,
        temperature=0.2,
    )
    text = (response.text or "").strip()
    return text or _demo_advisor_explanation(language, financials)


def _demo_scheme_guidance(
    language: str, schemes: list[dict[str, Any]]
) -> tuple[str, list[str]]:
    if not schemes:
        msg = (
            "कोई सीधी योजना नहीं मिली।"
            if language == "hi"
            else "நேரடித் திட்டம் கிடைக்கவில்லை."
            if language == "ta"
            else "No matching schemes found."
        )
        return msg, []

    names = ", ".join(s["scheme_name"] for s in schemes)
    checklist: list[str] = []
    for s in schemes:
        for doc in s.get("documents_required", []):
            if doc not in checklist:
                checklist.append(doc)

    if language == "hi":
        answer = (
            f"आपके प्रश्न के लिए ये सत्यापित सरकारी योजनाएं सबसे उपयुक्त हैं: {names}। "
            "कृपया केवल आधिकारिक पोर्टल पर ही आवेदन करें और नीचे दी गई दस्तावेज़ सूची तैयार रखें।"
        )
    elif language == "ta":
        answer = (
            f"உங்கள் கேள்விக்கு இந்தச் சரிபார்க்கப்பட்ட அரசுத் திட்டங்கள் மிகவும் பொருத்தமானவை: {names}. "
            "அதிகாரப்பூர்வ இணையதளத்தில் மட்டுமே விண்ணப்பிக்கவும் மற்றும் கீழே உள்ள ஆவணங்களைத் தயாராக வைக்கவும்."
        )
    else:
        answer = (
            f"Based on your need, the most relevant verified government options are: {names}. "
            "Always apply through the official portals listed below and keep the document checklist ready."
        )
    return answer, checklist


def generate_grounded_scheme_answer(
    query: str, language: str, schemes: list[dict[str, Any]]
) -> tuple[str, list[str]]:
    """Generate a strictly grounded answer citing only retrieved schemes & portals."""
    if not is_llm_configured():
        if is_demo_mode():
            return _demo_scheme_guidance(language, schemes)
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    client = _get_client()
    compact_schemes = [
        {
            "scheme_name": s["scheme_name"],
            "category": s["category"],
            "max_limit_inr": s["max_limit_inr"],
            "summary": s.get(f"summary_{language}") or s["summary_en"],
            "eligibility_rules": s["eligibility_rules"],
            "documents_required": s["documents_required"],
            "official_portal": s["official_portal"],
        }
        for s in schemes
    ]
    prompt = (
        f"You are UdyamSarathi. Answer the entrepreneur's question strictly in "
        f"{LANGUAGE_NAMES.get(language, 'English')} using ONLY the verified schemes provided below.\n"
        "RULES:\n"
        "- Explicitly cite exact `scheme_name`, `official_portal`, and key rules.\n"
        "- Do not invent any scheme, fee, limit, or portal URL.\n"
        "- Return `checklist` as a deduplicated list of required documents from those schemes.\n\n"
        f"Query: {query}\n"
        f"VERIFIED_SCHEMES: {json.dumps(compact_schemes, ensure_ascii=False)}"
    )
    response = _generate_content_fast(
        client,
        prompt,
        response_mime_type="application/json",
        response_schema=SchemeGuidanceResult,
        temperature=0.1,
    )
    parsed = _parse_structured_response(response, SchemeGuidanceResult)
    return parsed.grounded_answer, parsed.checklist


def _demo_loan_pitch(
    founder_name: str,
    business_summary: str,
    language: str,
    financials: dict[str, Any],
    recommended_schemes: list[str],
    ledger_summary: dict[str, Any] | None = None,
) -> dict[str, str]:
    schemes_text = ", ".join(recommended_schemes) if recommended_schemes else "PMMY Mudra / PMEGP"
    tpc = f"₹{financials.get('total_project_cost_inr', 0):,.2f}"
    wc = f"₹{financials.get('working_capital_3m_inr', 0):,.2f}"
    own = f"₹{financials.get('own_contribution_inr', 0):,.2f}"
    loan = f"₹{financials.get('bank_loan_sanction_inr', 0):,.2f}"
    sub = f"₹{financials.get('govt_subsidy_inr', 0):,.2f}"
    sub_pct = financials.get("govt_subsidy_pct", 0)
    emi = f"₹{financials.get('monthly_emi_inr', 0):,.2f}"
    be = financials.get("breakeven_units_monthly", "N/A")
    surplus = f"₹{financials.get('net_monthly_surplus_after_emi_inr', 0):,.2f}"
    tier = financials.get("mudra_tier", "Mudra / PMEGP")

    ledger_en = ""
    ledger_reg = ""
    if ledger_summary and int(ledger_summary.get("entry_count", 0)) > 0:
        ls_sales = f"₹{float(ledger_summary.get('total_sales_inr', 0)):,.2f}"
        ls_exp = f"₹{float(ledger_summary.get('total_expenses_inr', 0)):,.2f}"
        ls_net = f"₹{float(ledger_summary.get('net_profit_inr', 0)):,.2f}"
        ls_cnt = int(ledger_summary.get("entry_count", 0))
        ledger_en = (
            "\n## Verified Digital Bahi-Khata Summary (Live Cash-Flow Proof)\n"
            f"- **Recorded Ledger Entries:** {ls_cnt}\n"
            f"- **Total Verified Sales:** {ls_sales}\n"
            f"- **Total Verified Expenses:** {ls_exp}\n"
            f"- **Verified Net Profit:** {ls_net}\n"
        )
        if language == "ta":
            ledger_reg = (
                "\n## சரிபார்க்கப்பட்ட டிஜிட்டல் கணக்குப் புத்தகம் (நேரடி பணப்புழக்க ஆதாரம்)\n"
                f"- **பதிவு செய்யப்பட்ட கணக்குகள்:** {ls_cnt}\n"
                f"- **மொத்த விற்பனை:** {ls_sales}\n"
                f"- **மொத்த செலவு:** {ls_exp}\n"
                f"- **நிகர லாபம்:** {ls_net}\n"
            )
        else:
            ledger_reg = (
                "\n## सत्यापित डिजिटल बही-खाता सारांश (लाइव नकदी प्रवाह प्रमाण)\n"
                f"- **दर्ज प्रविष्टियाँ:** {ls_cnt}\n"
                f"- **कुल सत्यापित बिक्री:** {ls_sales}\n"
                f"- **कुल सत्यापित खर्च:** {ls_exp}\n"
                f"- **सत्यापित शुद्ध लाभ:** {ls_net}\n"
            )

    english_md = (
        f"# Loan Project Summary — {founder_name}\n\n"
        f"**Business Overview:** {business_summary}\n\n"
        f"**Recommended Scheme(s):** {schemes_text}\n"
        f"**Matched Mudra Tier:** {tier}\n\n"
        "## Financial Snapshot (Verified Deterministic Calculation)\n"
        f"- **Total Project Cost:** {tpc} (includes 3-month working capital: {wc})\n"
        f"- **Founder Own Contribution:** {own} ({financials.get('own_contribution_pct', 5)}%)\n"
        f"- **Bank Loan Sanction Requested:** {loan}\n"
        f"- **Eligible PMEGP Subsidy:** {sub} ({sub_pct}%, adjusted after 3-year lock-in TDR)\n"
        f"- **Estimated Monthly EMI (Full Sanction):** {emi} "
        f"({financials.get('annual_interest_rate_pct', 10.5)}% p.a., {financials.get('tenure_months', 60)} months)\n"
        f"- **Monthly Break-Even Volume:** {be} units\n"
        f"- **Projected Monthly Surplus After EMI:** {surplus}\n"
        f"{ledger_en}\n"
        "## Repayment & Compliance Commitment\n"
        "- Free Udyam Registration completed / in progress via `udyamregistration.gov.in`.\n"
        "- Daily digital sales and expense ledger maintained via UdyamSarathi Photo Ledger.\n"
        "- Note: EMI is serviced on the full bank sanction; subsidy is adjusted after the 3-year lock-in period.\n"
    )

    if language == "ta":
        regional_md = (
            f"# கடன் திட்டச் சுருக்கம் — {founder_name}\n\n"
            f"**தொழில் விவரம்:** {business_summary}\n\n"
            f"**பரிந்துரைக்கப்பட்ட திட்டங்கள்:** {schemes_text}\n"
            f"**பொருத்தமான முத்ரா பிரிவு:** {tier}\n\n"
            "## நிதி விவரங்கள் (துல்லியக் கணக்கீடு)\n"
            f"- **மொத்த திட்டச் செலவு:** {tpc} (3 மாத நடைமுறை மூலதனம்: {wc})\n"
            f"- **சொந்தப் பங்களிப்பு:** {own} ({financials.get('own_contribution_pct', 5)}%)\n"
            f"- **கோரும் வங்கிக் கடன்:** {loan}\n"
            f"- **தகுதியான PMEGP மானியம்:** {sub} ({sub_pct}%, 3 ஆண்டு பூட்டுக் காலத்திற்குப் பிறகு)\n"
            f"- **மாதத் தவணை (EMI):** {emi}\n"
            f"- **மாதாந்திர பிரேக்-ஈவன் அளவு:** {be} அலகுகள்\n"
            f"- **EMI-க்குப் பிந்தைய மாத நிகர உபரி:** {surplus}\n"
            f"{ledger_reg}"
        )
    else:
        regional_md = (
            f"# ऋण परियोजना सारांश — {founder_name}\n\n"
            f"**व्यवसाय विवरण:** {business_summary}\n\n"
            f"**अनुशंसित योजनाएं:** {schemes_text}\n"
            f"**मुद्रा ऋण श्रेणी:** {tier}\n\n"
            "## वित्तीय विवरण (सत्यापित गणना)\n"
            f"- **कुल प्रोजेक्ट लागत:** {tpc} (3 माह की कार्यशील पूंजी: {wc})\n"
            f"- **उद्यमी का स्वयं का योगदान:** {own} ({financials.get('own_contribution_pct', 5)}%)\n"
            f"- **अनुरोधित बैंक लोन राशि:** {loan}\n"
            f"- **संभावित PMEGP सब्सिडी:** {sub} ({sub_pct}%, 3 साल की लॉक-इन TDR के बाद समायोजित)\n"
            f"- **अनुमानित मासिक EMI (पूरी स्वीकृत राशि पर):** {emi}\n"
            f"- **ब्रेक-ईवन बिक्री मात्रा:** {be} यूनिट/माह\n"
            f"- **EMI के बाद मासिक शुद्ध बचत:** {surplus}\n"
            f"{ledger_reg}"
        )

    return {
        "printable_title": f"Bank Loan Pitch - {founder_name}",
        "regional_markdown": regional_md,
        "english_markdown": english_md,
    }


def generate_loan_pitch(
    founder_name: str,
    business_summary: str,
    language: str,
    financials: dict[str, Any],
    recommended_schemes: list[str],
    ledger_summary: dict[str, Any] | None = None,
) -> dict[str, str]:
    """Generate a bank-ready bilingual project summary strictly using Python figures."""
    if not is_llm_configured():
        if is_demo_mode():
            return _demo_loan_pitch(
                founder_name,
                business_summary,
                language,
                financials,
                recommended_schemes,
                ledger_summary=ledger_summary,
            )
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    client = _get_client()
    ledger_block = (
        "\nVERIFIED_DIGITAL_BAHI_KHATA (MUST include a 'Verified Digital Bahi-Khata Summary' section echoing these EXACT totals verbatim):\n"
        f"{json.dumps(ledger_summary, ensure_ascii=False)}\n"
        if ledger_summary and int(ledger_summary.get("entry_count", 0)) > 0
        else ""
    )
    prompt = (
        "You are an Indian MSME bank loan counselor creating a crisp, bank-ready project summary "
        "suitable for submitting to a PSU bank branch manager under Mudra / PMEGP.\n"
        f"Generate TWO versions:\n"
        f"1. `regional_markdown`: written in {LANGUAGE_NAMES.get(language, 'Hindi')}.\n"
        "2. `english_markdown`: written in formal, polite Indian banking English.\n"
        "STRICT RULES:\n"
        "- Echo EVERY financial number verbatim from VERIFIED_FINANCIALS. Do NOT change or round differently.\n"
        "- Clearly note that EMI is calculated on full bank sanction and PMEGP subsidy is adjusted after the 3-year lock-in period.\n"
        "- Include sections: Business Overview, Funding Structure, Repayment Capacity, Recommended Schemes, Compliance Readiness"
        + (", and Verified Digital Bahi-Khata Summary.\n" if ledger_block else ".\n")
        + "- Use clean Markdown headings and bullet points (no HTML).\n\n"
        f"Founder Name: {founder_name}\n"
        f"Business Summary: {business_summary}\n"
        f"Recommended Schemes: {json.dumps(recommended_schemes, ensure_ascii=False)}\n"
        f"VERIFIED_FINANCIALS: {json.dumps(financials, ensure_ascii=False)}"
        f"{ledger_block}"
    )
    response = _generate_content_fast(
        client,
        prompt,
        response_mime_type="application/json",
        response_schema=LoanPitchResult,
        temperature=0.2,
    )
    parsed = _parse_structured_response(response, LoanPitchResult)
    return {
        "printable_title": parsed.printable_title,
        "regional_markdown": parsed.regional_markdown,
        "english_markdown": parsed.english_markdown,
    }


def _demo_parse_voice_ledger(transcript: str) -> dict[str, Any]:
    """Deterministic fallback parser for spoken daily sales/expense entries."""
    lower = transcript.lower()
    amounts = [float(n.replace(",", "")) for n in re.findall(r"(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)", lower)]
    sale_kw = any(w in lower for w in ["sold", "sale", "earned", "बेचा", "बिक्री", "सिले", "कमाए", "விற்றேன்", "விற்பனை"])
    expense_kw = any(w in lower for w in ["bought", "paid", "spent", "expense", "खरीदा", "खर्च", "दिया", "வாங்கினேன்", "செலவு"])

    items: list[dict[str, Any]] = []
    if sale_kw and expense_kw and len(amounts) >= 2:
        # Handle sentences like "12 blouse @ 250 sale and 400 thread expense"
        if len(amounts) >= 3:
            qty, price, exp_amt = amounts[0], amounts[1], amounts[-1]
            items.append(
                {
                    "item_name": "Spoken Sale Entry",
                    "quantity": max(1.0, qty),
                    "unit_price_inr": price,
                    "total_inr": round(max(1.0, qty) * price, 2),
                    "entry_type": "sale",
                }
            )
            items.append(
                {
                    "item_name": "Spoken Expense Entry",
                    "quantity": 1.0,
                    "unit_price_inr": exp_amt,
                    "total_inr": exp_amt,
                    "entry_type": "expense",
                }
            )
        else:
            items.append(
                {
                    "item_name": "Spoken Sale Entry",
                    "quantity": 1.0,
                    "unit_price_inr": amounts[0],
                    "total_inr": amounts[0],
                    "entry_type": "sale",
                }
            )
            items.append(
                {
                    "item_name": "Spoken Expense Entry",
                    "quantity": 1.0,
                    "unit_price_inr": amounts[1],
                    "total_inr": amounts[1],
                    "entry_type": "expense",
                }
            )
    elif amounts:
        entry_type = "sale" if sale_kw and not expense_kw else "expense"
        amt = amounts[-1]
        items.append(
            {
                "item_name": transcript[:60].strip() or ("Sale" if entry_type == "sale" else "Expense"),
                "quantity": 1.0,
                "unit_price_inr": amt,
                "total_inr": amt,
                "entry_type": entry_type,
            }
        )
    return {"raw_text": transcript, "items": items}


def parse_voice_ledger_entries(transcript: str, language_pref: str) -> dict[str, Any]:
    """Extract one or more sale/expense ledger items from a spoken transcript."""
    if not is_llm_configured():
        if is_demo_mode():
            return _demo_parse_voice_ledger(transcript)
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    client = _get_client()
    prompt = (
        "You are an Indian micro-enterprise bookkeeper converting a spoken Hindi, Tamil, "
        "English, or Hinglish daily cash statement into structured bahi-khata entries.\n"
        f"Preferred item_name language: {LANGUAGE_NAMES.get(language_pref, 'English')}.\n"
        "Extract EVERY sale and expense mentioned. For each item return:\n"
        "- item_name (concise label)\n"
        "- quantity (>= 0.01, default 1)\n"
        "- unit_price_inr (>= 0)\n"
        "- total_inr (quantity * unit_price_inr or stated total)\n"
        "- entry_type ('sale' for income/sold/stitched for customers, 'expense' for bought/spent/paid).\n"
        "Example: 'आज 12 ब्लाउज़ सिले ₹250 में और ₹400 का धागा खरीदा' -> "
        "1 sale (12 x 250 = 3000) and 1 expense (1 x 400 = 400).\n"
        f"\nSpoken transcript:\n{transcript}"
    )
    response = _generate_content_fast(
        client,
        prompt,
        response_mime_type="application/json",
        response_schema=LedgerOCRResult,
        temperature=0.1,
    )
    parsed = _parse_structured_response(response, LedgerOCRResult)
    return {
        "raw_text": parsed.raw_text or transcript,
        "items": [item.model_dump() for item in parsed.items],
    }


def transcribe_audio_clip(audio_bytes: bytes, mime_type: str, language_pref: str) -> str:
    """Transcribe a short audio clip using Gemini multimodal audio (fallback for non-Chrome browsers)."""
    if not is_llm_configured():
        if is_demo_mode():
            return "DEMO_MODE audio sample: 12 blouse stitched at 250 and 400 thread bought"
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    from google.genai import types

    client = _get_client()
    prompt = (
        f"Transcribe this short spoken audio accurately in {LANGUAGE_NAMES.get(language_pref, 'English')}. "
        "Preserve all numbers, rupee amounts, and item names verbatim. "
        "Return ONLY the transcript text with no extra commentary."
    )
    response = _generate_content_fast(
        client,
        [
            types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
            prompt,
        ],
        temperature=0.0,
    )
    return (response.text or "").strip()


def extract_ledger_from_image(
    image_bytes: bytes, mime_type: str, language_pref: str
) -> dict[str, Any]:
    """Use Gemini multimodal vision to extract receipt/ledger items from an image."""
    if not is_llm_configured():
        if is_demo_mode():
            return {
                "raw_text": "DEMO_MODE Sample Bill: Raw Milk 20L x ₹50 = ₹1000; Paneer Sale 4kg x ₹380 = ₹1520",
                "items": [
                    {
                        "item_name": "Raw Milk (Expense - Demo)",
                        "quantity": 20.0,
                        "unit_price_inr": 50.0,
                        "total_inr": 1000.0,
                        "entry_type": "expense",
                    },
                    {
                        "item_name": "Paneer Sale (Sale - Demo)",
                        "quantity": 4.0,
                        "unit_price_inr": 380.0,
                        "total_inr": 1520.0,
                        "entry_type": "sale",
                    },
                ],
            }
        raise LLMNotConfiguredError(
            "GEMINI_API_KEY is not configured. Add it to backend/.env or set DEMO_MODE=true."
        )

    from google.genai import types

    client = _get_client()
    prompt = (
        "You are an expert OCR bookkeeper reading handwritten or printed Indian shop bills, "
        "bahi-khata notebooks, or receipts (which may be in Hindi, Tamil, English, or Hinglish).\n"
        f"Preferred output language for `item_name` labels: {LANGUAGE_NAMES.get(language_pref, 'English')}.\n"
        "Extract:\n"
        "1. `raw_text`: faithful transcription of text visible on the receipt.\n"
        "2. `items`: each line item with `item_name`, `quantity` (default 1), `unit_price_inr`, "
        "`total_inr` (quantity * unit_price_inr or printed total), and `entry_type` ('sale' if "
        "customer payment/income, 'expense' if purchase/supplier bill/raw material cost). "
        "If ambiguous, classify purchase receipts as 'expense'."
    )
    response = _generate_content_fast(
        client,
        [
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
        response_mime_type="application/json",
        response_schema=LedgerOCRResult,
        temperature=0.1,
    )
    parsed = _parse_structured_response(response, LedgerOCRResult)
    return {
        "raw_text": parsed.raw_text,
        "items": [item.model_dump() for item in parsed.items],
    }
