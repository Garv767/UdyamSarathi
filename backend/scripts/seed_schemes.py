"""Seed PostgreSQL ``msme_schemes`` with 768-dim Gemini embeddings.

Usage (from ``backend/``):
    python scripts/seed_schemes.py
"""

from __future__ import annotations

import sys
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(BACKEND_DIR / ".env")

from services.db import is_postgres_active, load_seed_schemes, upsert_scheme_pg
from services.llm import embed_text, get_embedding_dimensions, is_llm_configured
from services.rag import build_scheme_document_text


def main() -> int:
    if not is_postgres_active():
        print("ERROR: DATABASE_URL is not set or PostgreSQL is unreachable.", file=sys.stderr)
        return 1
    if not is_llm_configured():
        print("ERROR: GEMINI_API_KEY is not configured in backend/.env.", file=sys.stderr)
        return 1

    schemes = load_seed_schemes()
    dims = get_embedding_dimensions()
    print(f"Seeding {len(schemes)} schemes with {dims}-dim embeddings...")

    for scheme in schemes:
        doc_text = build_scheme_document_text(scheme)
        embedding = embed_text(doc_text)
        upsert_scheme_pg(scheme, embedding)
        print(f"  [OK] {scheme['scheme_code']} -> {len(embedding)}-dim vector")

    print("Done! PostgreSQL msme_schemes table is seeded.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
