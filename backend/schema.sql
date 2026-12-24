CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS msme_schemes (
    id SERIAL PRIMARY KEY,
    scheme_code VARCHAR(50) UNIQUE NOT NULL,
    scheme_name TEXT NOT NULL,
    category VARCHAR(50) NOT NULL, -- 'loan' | 'subsidy' | 'compliance'
    target_segment TEXT NOT NULL,
    max_limit_inr BIGINT,
    summary_en TEXT NOT NULL,
    summary_hi TEXT NOT NULL,
    summary_ta TEXT NOT NULL,
    eligibility_rules JSONB NOT NULL,
    documents_required JSONB NOT NULL,
    official_portal TEXT NOT NULL,
    embedding vector(768),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS msme_schemes_embedding_idx
ON msme_schemes USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS founder_ledgers (
    id SERIAL PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'default',
    founder_name TEXT NOT NULL DEFAULT 'Founder',
    language_pref VARCHAR(10) DEFAULT 'hi',
    item_name TEXT NOT NULL,
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('expense', 'sale')),
    quantity NUMERIC(10, 2) DEFAULT 1,
    unit_price_inr NUMERIC(12, 2) NOT NULL,
    total_inr NUMERIC(12, 2) NOT NULL,
    raw_ocr_text TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safe migration for existing deployments
ALTER TABLE founder_ledgers
    ADD COLUMN IF NOT EXISTS workspace_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS founder_ledgers_workspace_idx
ON founder_ledgers (workspace_id, created_at DESC);
