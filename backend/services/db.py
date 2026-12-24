"""Database persistence layer: PostgreSQL + pgvector with local SQLite fallback.

When ``DATABASE_URL`` is set and reachable, schemes (with 768-dim pgvector
embeddings) and founder ledger entries are stored in PostgreSQL. Otherwise, the
app runs out of the box using a local SQLite database for ledger entries and
``schemes_seed.json`` for schemes.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_PATH = BASE_DIR / "data" / "ledger_fallback.db"
TEMP_SQLITE_PATH = Path(tempfile.gettempdir()) / "udyamsarathi_ledger_fallback.db"
SEED_JSON_PATH = BASE_DIR / "data" / "schemes_seed.json"

_PG_RETRY_COOLDOWN_SECONDS = 10.0
_pg_available: bool | None = None
_pg_checked_url: str | None = None
_pg_failed_at: float | None = None


def _get_database_url() -> str:
    return os.getenv("DATABASE_URL", "").strip()


def _is_writable_dir(directory: Path) -> bool:
    try:
        directory.mkdir(parents=True, exist_ok=True)
        return os.access(directory, os.W_OK)
    except OSError:
        return False


def _get_sqlite_path() -> Path:
    custom = os.getenv("LEDGER_SQLITE_PATH", "").strip()
    if custom:
        return Path(custom)
    # Serverless bundles mount code read-only; only /tmp is writable on Vercel/Lambda.
    if os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return TEMP_SQLITE_PATH
    if _is_writable_dir(DEFAULT_SQLITE_PATH.parent):
        return DEFAULT_SQLITE_PATH
    return TEMP_SQLITE_PATH


def _ensure_sqlite_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS founder_ledgers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            founder_name TEXT NOT NULL DEFAULT 'Founder',
            language_pref TEXT DEFAULT 'hi',
            item_name TEXT NOT NULL,
            entry_type TEXT NOT NULL CHECK (entry_type IN ('expense', 'sale')),
            quantity REAL DEFAULT 1,
            unit_price_inr REAL NOT NULL,
            total_inr REAL NOT NULL,
            raw_ocr_text TEXT,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.commit()


def _connect_sqlite() -> sqlite3.Connection:
    path = _get_sqlite_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    _ensure_sqlite_schema(conn)
    return conn


def _connect_pg():
    import psycopg
    from pgvector.psycopg import register_vector

    url = _get_database_url()
    connect_kwargs: dict[str, Any] = {"autocommit": False}
    if "connect_timeout=" not in url:
        connect_kwargs["connect_timeout"] = 10
    conn = psycopg.connect(url, **connect_kwargs)
    try:
        register_vector(conn)
    except Exception:
        # pgvector extension might not be created yet during setup
        pass
    return conn


def is_postgres_active() -> bool:
    """Return True if DATABASE_URL is configured and PostgreSQL responds."""
    global _pg_available, _pg_checked_url, _pg_failed_at
    url = _get_database_url()
    if not url:
        _pg_available = False
        _pg_checked_url = ""
        _pg_failed_at = None
        return False

    if _pg_checked_url == url and _pg_available is True:
        return True

    if (
        _pg_checked_url == url
        and _pg_available is False
        and _pg_failed_at is not None
        and (time.monotonic() - _pg_failed_at) < _PG_RETRY_COOLDOWN_SECONDS
    ):
        return False

    try:
        with _connect_pg() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        _pg_available = True
        _pg_checked_url = url
        _pg_failed_at = None
        return True
    except Exception as exc:
        logger.warning("PostgreSQL unavailable (%s). Falling back to local SQLite.", exc)
        _pg_available = False
        _pg_checked_url = url
        _pg_failed_at = time.monotonic()
        return False


def reset_db_state() -> None:
    """Reset cached Postgres probe (useful in tests)."""
    global _pg_available, _pg_checked_url, _pg_failed_at
    _pg_available = None
    _pg_checked_url = None
    _pg_failed_at = None


def get_db_mode() -> str:
    """Return 'postgres' when Postgres is connected, else 'fallback'."""
    return "postgres" if is_postgres_active() else "fallback"


def load_seed_schemes() -> list[dict[str, Any]]:
    """Load the verified static schemes catalog from JSON."""
    if not SEED_JSON_PATH.exists():
        return []
    with SEED_JSON_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def get_scheme_count() -> int:
    """Return number of schemes available from active store."""
    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT COUNT(*) FROM msme_schemes")
                    count = cur.fetchone()[0]
                    if count > 0:
                        return int(count)
        except Exception as exc:
            logger.warning("Could not count msme_schemes in Postgres: %s", exc)
    return len(load_seed_schemes())


def has_pgvector_embeddings() -> bool:
    """Check if msme_schemes in Postgres contains at least one embedded row."""
    if not is_postgres_active():
        return False
    try:
        with _connect_pg() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT COUNT(*) FROM msme_schemes WHERE embedding IS NOT NULL"
                )
                return int(cur.fetchone()[0]) > 0
    except Exception:
        return False


def search_schemes_pgvector(
    query_embedding: list[float], top_k: int = 3
) -> list[dict[str, Any]]:
    """Query Postgres msme_schemes ordered by cosine similarity (<=>)."""
    with _connect_pg() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    scheme_code,
                    scheme_name,
                    category,
                    target_segment,
                    max_limit_inr,
                    summary_en,
                    summary_hi,
                    summary_ta,
                    eligibility_rules,
                    documents_required,
                    official_portal,
                    1 - (embedding <=> %s::vector) AS similarity
                FROM msme_schemes
                WHERE embedding IS NOT NULL
                ORDER BY embedding <=> %s::vector ASC
                LIMIT %s
                """,
                (query_embedding, query_embedding, top_k),
            )
            rows = cur.fetchall()

    results: list[dict[str, Any]] = []
    for row in rows:
        results.append(
            {
                "scheme_code": row[0],
                "scheme_name": row[1],
                "category": row[2],
                "target_segment": row[3],
                "max_limit_inr": int(row[4]) if row[4] is not None else None,
                "summary_en": row[5],
                "summary_hi": row[6],
                "summary_ta": row[7],
                "eligibility_rules": row[8] if isinstance(row[8], dict) else json.loads(row[8]),
                "documents_required": (
                    row[9] if isinstance(row[9], list) else json.loads(row[9])
                ),
                "official_portal": row[10],
                "score": round(float(row[11]), 4),
            }
        )
    return results


def upsert_scheme_pg(scheme: dict[str, Any], embedding: list[float]) -> None:
    """Insert or update a scheme row with its 768-dim vector in PostgreSQL."""
    with _connect_pg() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO msme_schemes (
                    scheme_code, scheme_name, category, target_segment,
                    max_limit_inr, summary_en, summary_hi, summary_ta,
                    eligibility_rules, documents_required, official_portal, embedding
                ) VALUES (
                    %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    %s::jsonb, %s::jsonb, %s, %s::vector
                )
                ON CONFLICT (scheme_code) DO UPDATE SET
                    scheme_name = EXCLUDED.scheme_name,
                    category = EXCLUDED.category,
                    target_segment = EXCLUDED.target_segment,
                    max_limit_inr = EXCLUDED.max_limit_inr,
                    summary_en = EXCLUDED.summary_en,
                    summary_hi = EXCLUDED.summary_hi,
                    summary_ta = EXCLUDED.summary_ta,
                    eligibility_rules = EXCLUDED.eligibility_rules,
                    documents_required = EXCLUDED.documents_required,
                    official_portal = EXCLUDED.official_portal,
                    embedding = EXCLUDED.embedding
                """,
                (
                    scheme["scheme_code"],
                    scheme["scheme_name"],
                    scheme["category"],
                    scheme["target_segment"],
                    scheme.get("max_limit_inr"),
                    scheme["summary_en"],
                    scheme["summary_hi"],
                    scheme["summary_ta"],
                    json.dumps(scheme["eligibility_rules"]),
                    json.dumps(scheme["documents_required"]),
                    scheme["official_portal"],
                    embedding,
                ),
            )
        conn.commit()


def insert_ledger_entries(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Persist one or more sanitized ledger entries and return them with IDs."""
    if not entries:
        return []

    inserted: list[dict[str, Any]] = []
    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    for entry in entries:
                        cur.execute(
                            """
                            INSERT INTO founder_ledgers (
                                founder_name, language_pref, item_name, entry_type,
                                quantity, unit_price_inr, total_inr, raw_ocr_text
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                            RETURNING id, created_at
                            """,
                            (
                                entry.get("founder_name", "Founder"),
                                entry.get("language_pref", "hi"),
                                entry["item_name"],
                                entry["entry_type"],
                                float(entry.get("quantity", 1)),
                                float(entry["unit_price_inr"]),
                                float(entry["total_inr"]),
                                entry.get("raw_ocr_text", ""),
                            ),
                        )
                        row_id, created_at = cur.fetchone()
                        inserted.append(
                            {
                                "id": int(row_id),
                                "founder_name": entry.get("founder_name", "Founder"),
                                "language_pref": entry.get("language_pref", "hi"),
                                "item_name": entry["item_name"],
                                "entry_type": entry["entry_type"],
                                "quantity": round(float(entry.get("quantity", 1)), 2),
                                "unit_price_inr": round(float(entry["unit_price_inr"]), 2),
                                "total_inr": round(float(entry["total_inr"]), 2),
                                "raw_ocr_text": entry.get("raw_ocr_text", ""),
                                "created_at": created_at.isoformat()
                                if hasattr(created_at, "isoformat")
                                else str(created_at),
                            }
                        )
                conn.commit()
            return inserted
        except Exception as exc:
            logger.warning("Postgres insert failed (%s); falling back to SQLite.", exc)

    now_iso = datetime.now(timezone.utc).isoformat()
    with _connect_sqlite() as conn:
        for entry in entries:
            cur = conn.execute(
                """
                INSERT INTO founder_ledgers (
                    founder_name, language_pref, item_name, entry_type,
                    quantity, unit_price_inr, total_inr, raw_ocr_text, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry.get("founder_name", "Founder"),
                    entry.get("language_pref", "hi"),
                    entry["item_name"],
                    entry["entry_type"],
                    float(entry.get("quantity", 1)),
                    float(entry["unit_price_inr"]),
                    float(entry["total_inr"]),
                    entry.get("raw_ocr_text", ""),
                    now_iso,
                ),
            )
            inserted.append(
                {
                    "id": int(cur.lastrowid),
                    "founder_name": entry.get("founder_name", "Founder"),
                    "language_pref": entry.get("language_pref", "hi"),
                    "item_name": entry["item_name"],
                    "entry_type": entry["entry_type"],
                    "quantity": round(float(entry.get("quantity", 1)), 2),
                    "unit_price_inr": round(float(entry["unit_price_inr"]), 2),
                    "total_inr": round(float(entry["total_inr"]), 2),
                    "raw_ocr_text": entry.get("raw_ocr_text", ""),
                    "created_at": now_iso,
                }
            )
        conn.commit()
    return inserted


def list_ledger_entries() -> list[dict[str, Any]]:
    """Return all saved ledger entries ordered newest-first."""
    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, founder_name, language_pref, item_name, entry_type,
                               quantity, unit_price_inr, total_inr, raw_ocr_text, created_at
                        FROM founder_ledgers
                        ORDER BY created_at DESC, id DESC
                        """
                    )
                    rows = cur.fetchall()
            return [
                {
                    "id": int(r[0]),
                    "founder_name": r[1],
                    "language_pref": r[2],
                    "item_name": r[3],
                    "entry_type": r[4],
                    "quantity": round(float(r[5]), 2),
                    "unit_price_inr": round(float(r[6]), 2),
                    "total_inr": round(float(r[7]), 2),
                    "raw_ocr_text": r[8] or "",
                    "created_at": r[9].isoformat() if hasattr(r[9], "isoformat") else str(r[9]),
                }
                for r in rows
            ]
        except Exception as exc:
            logger.warning("Postgres list failed (%s); falling back to SQLite.", exc)

    with _connect_sqlite() as conn:
        rows = conn.execute(
            """
            SELECT id, founder_name, language_pref, item_name, entry_type,
                   quantity, unit_price_inr, total_inr, raw_ocr_text, created_at
            FROM founder_ledgers
            ORDER BY id DESC
            """
        ).fetchall()
    return [
        {
            "id": int(r["id"]),
            "founder_name": r["founder_name"],
            "language_pref": r["language_pref"],
            "item_name": r["item_name"],
            "entry_type": r["entry_type"],
            "quantity": round(float(r["quantity"]), 2),
            "unit_price_inr": round(float(r["unit_price_inr"]), 2),
            "total_inr": round(float(r["total_inr"]), 2),
            "raw_ocr_text": r["raw_ocr_text"] or "",
            "created_at": r["created_at"],
        }
        for r in rows
    ]


def update_ledger_entry(
    entry_id: int, updates: dict[str, Any]
) -> dict[str, Any] | None:
    """Update an existing ledger entry with parameterized SQL and recompute total."""
    allowed_fields = {"item_name", "entry_type", "quantity", "unit_price_inr", "total_inr"}
    clean = {k: v for k, v in updates.items() if k in allowed_fields and v is not None}
    if not clean:
        return None

    # Fetch current row to recompute total cleanly if qty or unit_price changed
    existing = next((e for e in list_ledger_entries() if e["id"] == entry_id), None)
    if existing is None:
        return None

    item_name = str(clean.get("item_name", existing["item_name"])).strip()[:200]
    entry_type = str(clean.get("entry_type", existing["entry_type"]))
    if entry_type not in {"sale", "expense"}:
        entry_type = existing["entry_type"]
    quantity = float(clean.get("quantity", existing["quantity"]))
    unit_price_inr = float(clean.get("unit_price_inr", existing["unit_price_inr"]))
    if "total_inr" in clean and "quantity" not in clean and "unit_price_inr" not in clean:
        total_inr = float(clean["total_inr"])
    else:
        total_inr = round(quantity * unit_price_inr, 2)

    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE founder_ledgers
                        SET item_name = %s,
                            entry_type = %s,
                            quantity = %s,
                            unit_price_inr = %s,
                            total_inr = %s
                        WHERE id = %s
                        RETURNING id, founder_name, language_pref, item_name, entry_type,
                                  quantity, unit_price_inr, total_inr, raw_ocr_text, created_at
                        """,
                        (item_name, entry_type, quantity, unit_price_inr, total_inr, entry_id),
                    )
                    r = cur.fetchone()
                conn.commit()
            if r is None:
                return None
            return {
                "id": int(r[0]),
                "founder_name": r[1],
                "language_pref": r[2],
                "item_name": r[3],
                "entry_type": r[4],
                "quantity": round(float(r[5]), 2),
                "unit_price_inr": round(float(r[6]), 2),
                "total_inr": round(float(r[7]), 2),
                "raw_ocr_text": r[8] or "",
                "created_at": r[9].isoformat() if hasattr(r[9], "isoformat") else str(r[9]),
            }
        except Exception as exc:
            logger.warning("Postgres update failed (%s); falling back to SQLite.", exc)

    with _connect_sqlite() as conn:
        cur = conn.execute(
            """
            UPDATE founder_ledgers
            SET item_name = ?,
                entry_type = ?,
                quantity = ?,
                unit_price_inr = ?,
                total_inr = ?
            WHERE id = ?
            """,
            (item_name, entry_type, quantity, unit_price_inr, total_inr, entry_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return None
        row = conn.execute(
            """
            SELECT id, founder_name, language_pref, item_name, entry_type,
                   quantity, unit_price_inr, total_inr, raw_ocr_text, created_at
            FROM founder_ledgers WHERE id = ?
            """,
            (entry_id,),
        ).fetchone()
    if row is None:
        return None
    return {
        "id": int(row["id"]),
        "founder_name": row["founder_name"],
        "language_pref": row["language_pref"],
        "item_name": row["item_name"],
        "entry_type": row["entry_type"],
        "quantity": round(float(row["quantity"]), 2),
        "unit_price_inr": round(float(row["unit_price_inr"]), 2),
        "total_inr": round(float(row["total_inr"]), 2),
        "raw_ocr_text": row["raw_ocr_text"] or "",
        "created_at": row["created_at"],
    }


def delete_all_ledger_entries() -> int:
    """Delete all ledger entries (used strictly by admin-authenticated reset)."""
    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM founder_ledgers")
                    removed = cur.rowcount or 0
                conn.commit()
            return int(removed)
        except Exception as exc:
            logger.warning("Postgres reset failed (%s); falling back to SQLite.", exc)

    with _connect_sqlite() as conn:
        cur = conn.execute("DELETE FROM founder_ledgers")
        conn.commit()
        return int(cur.rowcount or 0)


def seed_demo_ledger_if_empty() -> list[dict[str, Any]]:
    """Seed 2 realistic micro-enterprise entries if the ledger is currently empty."""
    existing = list_ledger_entries()
    if existing:
        return existing
    sample_entries = [
        {
            "founder_name": "Meena Devi",
            "language_pref": "hi",
            "item_name": "Urad Dal & Spices (Raw Material)",
            "entry_type": "expense",
            "quantity": 10.0,
            "unit_price_inr": 120.0,
            "total_inr": 1200.0,
            "raw_ocr_text": "Sample Starter Entry — Raw Material Bill",
        },
        {
            "founder_name": "Meena Devi",
            "language_pref": "hi",
            "item_name": "Handmade Papad Packs (Retail)",
            "entry_type": "sale",
            "quantity": 25.0,
            "unit_price_inr": 120.0,
            "total_inr": 3000.0,
            "raw_ocr_text": "Sample Starter Entry — Daily Sales",
        },
    ]
    insert_ledger_entries(sample_entries)
    return list_ledger_entries()


def delete_ledger_entry(entry_id: int) -> bool:
    """Delete a ledger entry by ID. Return True if a row was removed."""
    if is_postgres_active():
        try:
            with _connect_pg() as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM founder_ledgers WHERE id = %s", (entry_id,))
                    deleted = cur.rowcount > 0
                conn.commit()
            return deleted
        except Exception as exc:
            logger.warning("Postgres delete failed (%s); falling back to SQLite.", exc)

    with _connect_sqlite() as conn:
        cur = conn.execute("DELETE FROM founder_ledgers WHERE id = ?", (entry_id,))
        conn.commit()
        return cur.rowcount > 0


def compute_ledger_summary(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministically sum sales, expenses, and net profit from ledger entries."""
    total_sales = sum(
        float(e["total_inr"]) for e in entries if e.get("entry_type") == "sale"
    )
    total_expenses = sum(
        float(e["total_inr"]) for e in entries if e.get("entry_type") == "expense"
    )
    return {
        "total_sales_inr": round(total_sales, 2),
        "total_expenses_inr": round(total_expenses, 2),
        "net_profit_inr": round(total_sales - total_expenses, 2),
        "entry_count": len(entries),
    }
