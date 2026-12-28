"""Hybrid RAG retrieval for Indian MSME government schemes.

Retrieval order with weighted hybrid scoring and smooth pgvector ↔ SQLite transitions:
1. PostgreSQL + pgvector cosine similarity fused with multilingual keyword/intent
   weights, syncing candidates into the local SQLite cache and blending SQLite
   fallback candidates during partial-index or connection transitions.
2. In-memory / SQLite-cached Gemini embedding cosine similarity fused with keyword
   weights when PostgreSQL/pgvector is unavailable.
3. Deterministic multilingual keyword / token-overlap fallback (works offline).
"""

from __future__ import annotations

import logging
import math
import os
import re
from dataclasses import dataclass
from typing import Any

from services.db import (
    is_postgres_active,
    load_sqlite_schemes,
    search_schemes_pgvector,
    sync_schemes_to_sqlite,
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
    "standup": [
        "stand-up",
        "standup",
        "greenfield",
        "crore",
        "sc/st",
        "स्टैंड-अप",
        "स्टैंडअप",
        "करोड़",
        "ஸ்டாண்ட்-அப்",
        "கோடி",
    ],
    "cgtmse": [
        "cgtmse",
        "guarantee",
        "collateral",
        "5 crore",
        "गारंटी",
        "कोलेटरल",
        "உத்தரவாதம்",
        "பிணையம்",
    ],
    "svanidhi": [
        "svanidhi",
        "street vendor",
        "vendor",
        "hawker",
        "cart",
        "thela",
        "vegetable",
        "स्वनिधि",
        "रेहड़ी",
        "ठेला",
        "पटरी",
        "सब्जी",
        "சுவநிதி",
        "சாலையோர",
        "தள்ளுவண்டி",
        "காய்கறி",
    ],
}


@dataclass(frozen=True)
class HybridSearchWeights:
    """Normalized weights for hybrid vector + lexical/intent + SQLite transition retrieval."""

    vector_weight: float = 0.65
    keyword_weight: float = 0.35
    sqlite_transition_weight: float = 0.25
    rrf_weight: float = 0.10
    rrf_k: int = 60


def _read_float_env(name: str, default: float, low: float = 0.0, high: float = 10.0) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return max(low, min(high, float(raw)))
    except ValueError:
        return default


def get_hybrid_weights(
    vector_weight: float | None = None,
    keyword_weight: float | None = None,
    sqlite_transition_weight: float | None = None,
    rrf_weight: float | None = None,
) -> HybridSearchWeights:
    """Resolve and normalize hybrid scoring weights from arguments or environment."""
    raw_vec = (
        max(0.0, float(vector_weight))
        if vector_weight is not None
        else _read_float_env("RAG_VECTOR_WEIGHT", 0.65)
    )
    raw_kw = (
        max(0.0, float(keyword_weight))
        if keyword_weight is not None
        else _read_float_env("RAG_KEYWORD_WEIGHT", 0.35)
    )
    total = raw_vec + raw_kw
    if total <= 0.0:
        norm_vec, norm_kw = 0.65, 0.35
    else:
        norm_vec, norm_kw = raw_vec / total, raw_kw / total

    trans = (
        max(0.0, min(1.0, float(sqlite_transition_weight)))
        if sqlite_transition_weight is not None
        else _read_float_env("RAG_SQLITE_TRANSITION_WEIGHT", 0.25, 0.0, 1.0)
    )
    rrf_w = (
        max(0.0, min(1.0, float(rrf_weight)))
        if rrf_weight is not None
        else _read_float_env("RAG_RRF_WEIGHT", 0.10, 0.0, 1.0)
    )
    return HybridSearchWeights(
        vector_weight=round(norm_vec, 4),
        keyword_weight=round(norm_kw, 4),
        sqlite_transition_weight=round(trans, 4),
        rrf_weight=round(rrf_w, 4),
    )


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
            elif intent == "standup" and "stand_up" in code_lower:
                score += 0.95
            elif intent == "cgtmse" and "cgtmse" in code_lower:
                score += 0.95
            elif intent == "svanidhi" and "svanidhi" in code_lower:
                score += 1.05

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


def _normalize_keyword_score(raw_score: float) -> float:
    """Normalize unbounded keyword/intent score into [0.0, 1.0]."""
    return round(min(1.0, max(0.0, float(raw_score) / 1.8)), 4)


def _strip_internal_fields(scheme: dict[str, Any]) -> dict[str, Any]:
    out = dict(scheme)
    out.pop("embedding", None)
    return out


def _fuse_hybrid_candidates(
    query: str,
    candidates: list[dict[str, Any]],
    weights: HybridSearchWeights,
    *,
    source_tag: str,
) -> list[dict[str, Any]]:
    """Compute weighted hybrid score + RRF consensus across vector & keyword ranks."""
    if not candidates:
        return []

    enriched: list[dict[str, Any]] = []
    for cand in candidates:
        item = _strip_internal_fields(cand)
        vec_raw = float(cand.get("_vector_score", cand.get("score", 0.0)) or 0.0)
        vec_score = round(max(0.0, min(1.0, vec_raw)), 4)
        kw_raw = _keyword_score(query, item)
        kw_score = _normalize_keyword_score(kw_raw)
        item["_vec"] = vec_score
        item["_kw"] = kw_score
        item["_kw_raw"] = kw_raw
        item["_source"] = cand.get("_source", source_tag)
        enriched.append(item)

    vec_ranked = sorted(enriched, key=lambda x: x["_vec"], reverse=True)
    kw_ranked = sorted(enriched, key=lambda x: x["_kw"], reverse=True)
    vec_rank_map = {item["scheme_code"]: idx + 1 for idx, item in enumerate(vec_ranked)}
    kw_rank_map = {item["scheme_code"]: idx + 1 for idx, item in enumerate(kw_ranked)}
    max_rrf = 2.0 / (weights.rrf_k + 1)

    for item in enriched:
        code = item["scheme_code"]
        rrf_raw = (1.0 / (weights.rrf_k + vec_rank_map[code])) + (
            1.0 / (weights.rrf_k + kw_rank_map[code])
        )
        rrf_norm = round(rrf_raw / max_rrf, 4) if max_rrf > 0 else 0.0
        base_blend = (
            weights.vector_weight * item["_vec"]
            + weights.keyword_weight * item["_kw"]
        )
        if item["_source"] == "sqlite_transition":
            # Blend SQLite fallback candidates smoothly when pgvector is partially seeded
            base_blend = (
                weights.sqlite_transition_weight * base_blend
                + (1.0 - weights.sqlite_transition_weight) * item["_kw"]
            )
        hybrid_score = (1.0 - weights.rrf_weight) * base_blend + weights.rrf_weight * rrf_norm

        item["score"] = round(hybrid_score, 4)
        item["score_breakdown"] = {
            "vector_score": item.pop("_vec"),
            "keyword_score": item.pop("_kw"),
            "keyword_raw": item.pop("_kw_raw"),
            "rrf_score": rrf_norm,
            "vector_weight": weights.vector_weight,
            "keyword_weight": weights.keyword_weight,
            "sqlite_transition_weight": weights.sqlite_transition_weight,
            "source": item.pop("_source"),
        }
        item.pop("_vector_score", None)

    enriched.sort(key=lambda x: x["score"], reverse=True)
    return enriched


def retrieve_schemes(
    query: str,
    top_k: int = 3,
    *,
    vector_weight: float | None = None,
    keyword_weight: float | None = None,
    sqlite_transition_weight: float | None = None,
) -> tuple[list[dict[str, Any]], str]:
    """Retrieve ``top_k`` relevant schemes with hybrid weights and report retrieval mode."""
    k = max(1, min(int(top_k), 6))
    weights = get_hybrid_weights(
        vector_weight=vector_weight,
        keyword_weight=keyword_weight,
        sqlite_transition_weight=sqlite_transition_weight,
    )

    # Mode 1: PostgreSQL + pgvector hybrid retrieval + SQLite transition blending
    embed_failed = False
    if is_postgres_active() and is_llm_configured():
        try:
            q_vec = embed_text(query)
            pg_results = search_schemes_pgvector(q_vec, top_k=max(k * 2, 10))
            if pg_results:
                sqlite_schemes = load_sqlite_schemes()
                sync_schemes_to_sqlite(pg_results)

                seen_codes = {r["scheme_code"] for r in pg_results}
                merged_candidates: list[dict[str, Any]] = [
                    {**r, "_vector_score": r.get("score", 0.0), "_source": "pgvector"}
                    for r in pg_results
                ]
                # Blend un-embedded or transition schemes from SQLite cache
                for sq in sqlite_schemes:
                    if sq["scheme_code"] in seen_codes:
                        continue
                    cached_emb = sq.get("embedding")
                    cached_sim = (
                        _cosine_similarity(q_vec, cached_emb)
                        if isinstance(cached_emb, list) and len(cached_emb) == len(q_vec)
                        else 0.0
                    )
                    merged_candidates.append(
                        {**sq, "_vector_score": cached_sim, "_source": "sqlite_transition"}
                    )

                fused = _fuse_hybrid_candidates(
                    query, merged_candidates, weights, source_tag="pgvector"
                )
                return fused[:k], "pgvector"
        except Exception as exc:
            embed_failed = True
            logger.warning("pgvector retrieval failed (%s); transitioning to SQLite fallback.", exc)

    schemes = load_sqlite_schemes()
    if not schemes:
        return [], "keyword_fallback"

    # Mode 2: SQLite-cached / In-memory Gemini embedding + hybrid keyword weighting
    if is_llm_configured() and not embed_failed:
        try:
            model_name = get_embedding_model()
            dims = get_embedding_dimensions()

            for scheme in schemes:
                code = scheme["scheme_code"]
                cached_emb = scheme.get("embedding")
                if (
                    (model_name, dims, code) not in _memory_embeddings
                    and isinstance(cached_emb, list)
                    and len(cached_emb) == dims
                ):
                    _memory_embeddings[(model_name, dims, code)] = cached_emb

            missing = [
                s for s in schemes if (model_name, dims, s["scheme_code"]) not in _memory_embeddings
            ]
            if missing:
                docs = [build_scheme_document_text(s) for s in missing]
                batch_vecs = embed_texts(docs + [query])
                new_embeddings: dict[str, list[float]] = {}
                for s, vec in zip(missing, batch_vecs[:-1]):
                    _memory_embeddings[(model_name, dims, s["scheme_code"])] = vec
                    new_embeddings[s["scheme_code"]] = vec
                sync_schemes_to_sqlite(missing, new_embeddings)
                q_vec = batch_vecs[-1]
            else:
                q_vec = embed_text(query)

            candidates: list[dict[str, Any]] = []
            for scheme in schemes:
                vec = _memory_embeddings[(model_name, dims, scheme["scheme_code"])]
                sim = _cosine_similarity(q_vec, vec)
                candidates.append(
                    {**scheme, "_vector_score": sim, "_source": "memory_embedding"}
                )

            fused = _fuse_hybrid_candidates(
                query, candidates, weights, source_tag="memory_embedding"
            )
            return fused[:k], "memory_embedding"
        except Exception as exc:
            logger.warning("In-memory/SQLite embedding search failed (%s); using keyword fallback.", exc)

    # Mode 3: Deterministic multilingual keyword fallback (vector_weight=0.0, keyword_weight=1.0)
    offline_weights = HybridSearchWeights(
        vector_weight=0.0,
        keyword_weight=1.0,
        sqlite_transition_weight=weights.sqlite_transition_weight,
        rrf_weight=0.0,
    )
    kw_candidates = [
        {**scheme, "_vector_score": 0.0, "_source": "sqlite_keyword"}
        for scheme in schemes
    ]
    fused_kw = _fuse_hybrid_candidates(
        query, kw_candidates, offline_weights, source_tag="sqlite_keyword"
    )
    for item in fused_kw:
        item["score"] = item["score_breakdown"]["keyword_raw"]
    return fused_kw[:k], "keyword_fallback"
