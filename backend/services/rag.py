"""Hybrid RAG retrieval for Indian MSME government schemes.

Retrieval order:
1. PostgreSQL + pgvector cosine distance (``<=>``) when connected and seeded.
2. In-memory cosine similarity using Gemini 768-dim embeddings when API key is set.
3. Deterministic multilingual keyword / token-overlap fallback (works offline).
"""

from __future__ import annotations

import logging
import math
import re
from typing import Any

from services.db import (
    is_postgres_active,
    load_seed_schemes,
    search_schemes_pgvector,
)
from services.llm import (
    embed_text,
    embed_texts,
    get_embedding_dimensions,
    get_embedding_model,
    is_llm_configured,
)

logger = logging.getLogger(__name__)

# Cached in-memory embeddings keyed by (model, dims, scheme_code)
_memory_embeddings: dict[tuple[str, int, str], list[float]] = {}

# Lightweight multilingual intent synonyms for offline keyword fallback
SYNONYM_GROUPS: dict[str, list[str]] = {
    "loan": [
        "loan",
        "mudra",
        "pmmy",
        "credit",
        "borrow",
        "shishu",
        "kishor",
        "tarun",
        "collateral",
        "लोन",
        "ऋण",
        "कर्ज",
        "मुद्रा",
        "கடன்",
        "முத்ரா",
    ],
    "subsidy": [
        "subsidy",
        "pmegp",
        "grant",
        "margin",
        "rural",
        "women",
        "special",
        "kviconline",
        "सब्सिडी",
        "अनुदान",
        "छूट",
        "महिला",
        "மானியம்",
        "பெண்கள்",
    ],
    "fssai": [
        "fssai",
        "food",
        "dairy",
        "papad",
        "pickle",
        "bakery",
        "tiffin",
        "license",
        "licence",
        "खाद्य",
        "पापड़",
        "अचार",
        "बेकरी",
        "लाइसेंस",
        "உணவு",
        "உரிமம்",
    ],
    "udyam": [
        "udyam",
        "msme",
        "registration",
        "register",
        "certificate",
        "उद्यम",
        "रजिस्ट्रेशन",
        "पंजीकरण",
        "உத்யம்",
        "பதிவு",
    ],
    "gst": [
        "gst",
        "tax",
        "composition",
        "turnover",
        "filing",
        "टैक्स",
        "कर",
        "जीएसटी",
        "வரி",
        "ஜிஎஸ்டி",
    ],
}


def build_scheme_document_text(scheme: dict[str, Any]) -> str:
    """Flatten a scheme record into rich multilingual text for embedding."""
    docs = ", ".join(scheme.get("documents_required", []))
    return (
        f"{scheme['scheme_name']} ({scheme['scheme_code']}). "
        f"Category: {scheme['category']}. "
        f"Target: {scheme['target_segment']} "
        f"Summary EN: {scheme['summary_en']} "
        f"Summary HI: {scheme['summary_hi']} "
        f"Summary TA: {scheme['summary_ta']} "
        f"Documents: {docs}. "
        f"Portal: {scheme['official_portal']}"
    )


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _tokenize(text: str) -> set[str]:
    cleaned = re.sub(r"[^\w\u0900-\u097F\u0B80-\u0BFF]+", " ", text.lower())
    return {tok for tok in cleaned.split() if len(tok) >= 2}


def _keyword_score(query: str, scheme: dict[str, Any]) -> float:
    q_lower = query.lower()
    q_tokens = _tokenize(query)
    doc_text = build_scheme_document_text(scheme).lower()
    doc_tokens = _tokenize(doc_text)

    if not q_tokens:
        return 0.1

    overlap = len(q_tokens & doc_tokens)
    score = overlap / max(1, len(q_tokens))

    # Boost category & multilingual synonym intent matches
    category = scheme.get("category", "")
    code_lower = scheme.get("scheme_code", "").lower()

    for intent, terms in SYNONYM_GROUPS.items():
        if any(term in q_lower for term in terms):
            if intent == "loan" and category == "loan":
                score += 0.65
            elif intent == "subsidy" and (category == "subsidy" or "pmegp" in code_lower):
                score += 0.85
            elif intent == "fssai" and "fssai" in code_lower:
                score += 0.9
            elif intent == "udyam" and "udyam" in code_lower:
                score += 0.85
            elif intent == "gst" and "gst" in code_lower:
                score += 0.95

    # Amount hints for Mudra tiers
    amounts = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*", query)]
    for amt in amounts:
        if 1000 <= amt <= 50000 and code_lower == "pmmy_shishu":
            score += 0.6
        elif 50001 <= amt <= 500000 and code_lower == "pmmy_kishor":
            score += 0.6
        elif 500001 <= amt <= 2000000 and code_lower == "pmmy_tarun_plus":
            score += 0.6

    return round(score, 4)


def retrieve_schemes(
    query: str, top_k: int = 3
) -> tuple[list[dict[str, Any]], str]:
    """Retrieve ``top_k`` relevant schemes and report the retrieval mode."""
    k = max(1, min(int(top_k), 6))

    # Mode 1: PostgreSQL + pgvector (skip redundant COUNT(*) pre-query to save a Neon round-trip)
    embed_failed = False
    if is_postgres_active() and is_llm_configured():
        try:
            q_vec = embed_text(query)
            results = search_schemes_pgvector(q_vec, top_k=k)
            if results:
                return results, "pgvector"
        except Exception as exc:
            embed_failed = True
            logger.warning("pgvector retrieval failed (%s); falling back.", exc)

    schemes = load_seed_schemes()
    if not schemes:
        return [], "keyword_fallback"

    # Mode 2: In-memory Gemini embedding cosine similarity (batched in 1 call)
    # Skip if Mode 1 already failed inside Gemini embedding so we don't double-wait.
    if is_llm_configured() and not embed_failed:
        try:
            model_name = get_embedding_model()
            dims = get_embedding_dimensions()
            missing = [
                s for s in schemes if (model_name, dims, s["scheme_code"]) not in _memory_embeddings
            ]
            if missing:
                docs = [build_scheme_document_text(s) for s in missing]
                batch_vecs = embed_texts(docs + [query])
                for s, vec in zip(missing, batch_vecs[:-1]):
                    _memory_embeddings[(model_name, dims, s["scheme_code"])] = vec
                q_vec = batch_vecs[-1]
            else:
                q_vec = embed_text(query)

            scored: list[dict[str, Any]] = []
            for scheme in schemes:
                vec = _memory_embeddings[(model_name, dims, scheme["scheme_code"])]
                sim = _cosine_similarity(q_vec, vec)
                item = dict(scheme)
                item["score"] = round(sim, 4)
                scored.append(item)
            scored.sort(key=lambda x: x["score"], reverse=True)
            return scored[:k], "memory_embedding"
        except Exception as exc:
            logger.warning("In-memory embedding search failed (%s); using keyword fallback.", exc)

    # Mode 3: Deterministic multilingual keyword fallback
    scored_kw: list[dict[str, Any]] = []
    for scheme in schemes:
        item = dict(scheme)
        item["score"] = _keyword_score(query, scheme)
        scored_kw.append(item)
    scored_kw.sort(key=lambda x: x["score"], reverse=True)
    return scored_kw[:k], "keyword_fallback"
