# UdyamSarathi (GHCI 27 Hackathon MVP)

**Problem Statement 1: Founder's Edge, GenAI for Equitable Entrepreneurship**

UdyamSarathi is a voice-first Generative AI co-founder and compliance navigator for first-time, women, and small-town Indian micro-entrepreneurs working in Hindi, Tamil, and English.

## Core Design

1. **Vernacular voice and text across Hindi (`hi`), Tamil (`ta`), and English (`en`):** Uses browser Web Speech API (`hi-IN`, `ta-IN`, `en-IN`), falls back to `MediaRecorder` audio capture sent to `/api/voice/transcribe` when speech recognition is unavailable, and selects matching regional TTS voices via `voiceschanged`.
2. **Deterministic financial math in Python:** Gemini extracts unit-economics inputs and writes plain-language explanations, while all financial formulas run in Python (`backend/calculator.py`): 3-month working capital, PMEGP subsidy caps and 3-year lock-in adjustment, reducing-balance EMI, break-even volume, Mudra tiers (`Shishu`, `Kishor`, `Tarun`), and negative-margin/cashflow warnings.
3. **Localized PII redaction before AI and storage:** Middleware (`backend/middleware/pii.py`) strips Aadhaar numbers, PAN cards, Indian mobile numbers, GSTINs, Udyam IDs, payment cards, contextual multilingual bank account numbers (`en`/`hi`/`ta`), IFSC codes, UPI handles, and email addresses while keeping currency amounts and ordinary order IDs intact.
4. **Hybrid RAG with SQLite fallback:** Queries PostgreSQL with `pgvector` when `DATABASE_URL` is configured, syncs scheme snapshots to SQLite (`msme_schemes_cache`), blends vector similarity, keyword scores, and reciprocal rank fusion via configurable weights, and falls back to offline multilingual keyword search when no DB or LLM key is present.
5. **Isolated multi-tenant workspaces and offline resilience:** Scopes ledger storage per browser workspace (`X-Workspace-Id`), includes PWA offline caching (`manifest.json`, `sw.js`), client-side image compression under 4 MB for serverless uploads, React `ErrorBoundary` panels with retry recovery, and PII-scrubbing telemetry (`POST /api/telemetry`).

---

## Architecture Overview

```text
React 18 + Vite + Tailwind + PWA (hi / ta / en, Web Speech / MediaRecorder, @media print)
        |  REST / multipart (/api/* + X-Workspace-Id)
        v
FastAPI Backend (CORS + Security Headers + Rate Limiting + PII Redaction Middleware)
  |-- calculator.py          -> Deterministic unit economics, PMEGP subsidy, EMI, Mudra tier
  |-- middleware/pii.py      -> Masks Aadhaar, PAN, phone, GSTIN, Udyam, IFSC, UPI, card, account, email
  |-- middleware/security.py -> Security headers, sliding-window IP rate limits, fail-closed admin auth
  |-- services/llm.py        -> google-genai wrapper with model failover, cooldowns, and Vision/audio OCR
  |-- services/rag.py        -> Hybrid pgvector / SQLite cache / in-memory cosine / keyword RAG
  `-- services/db.py         -> PostgreSQL + pgvector OR local SQLite fallback (workspace-scoped ledgers)
```

---

## Repository Layout

```text
UdyamSarathi/
|-- .github/workflows/ci.yml
|-- vercel.json
|-- README.md
|-- backend/
|   |-- main.py
|   |-- calculator.py
|   |-- schema.sql
|   |-- requirements.txt
|   |-- requirements-dev.txt
|   |-- .env.example
|   |-- data/schemes_seed.json
|   |-- middleware/
|   |   |-- pii.py
|   |   `-- security.py
|   |-- scripts/
|   |   `-- seed_schemes.py
|   |-- services/
|   |   |-- db.py
|   |   |-- llm.py
|   |   `-- rag.py
|   `-- tests/
|       |-- test_api.py
|       |-- test_calculator.py
|       `-- test_pii.py
`-- frontend/
    |-- package.json
    |-- vite.config.ts
    |-- vitest.config.ts
    |-- tsconfig.json
    |-- index.html
    |-- public/
    |   |-- favicon.svg
    |   |-- manifest.json
    |   |-- sw.js
    |   |-- icon-192.png
    |   `-- icon-512.png
    `-- src/
        |-- main.tsx
        |-- App.tsx
        |-- types/api.ts
        |-- hooks/useSpeech.ts
        |-- lib/
        |   |-- api.ts
        |   |-- i18n.ts
        |   |-- image.ts
        |   |-- share.ts
        |   |-- telemetry.ts
        |   |-- workspace.ts
        |   `-- __tests__/
        |-- test/
        |   |-- setup.ts
        |   |-- mockSpeech.ts
        |   `-- voiceInteractions.test.tsx
        `-- components/
            |-- Header.tsx
            |-- MicButton.tsx
            |-- ListenButton.tsx
            |-- ErrorBoundary.tsx
            |-- NotFoundPage.tsx
            |-- ViabilityGauge.tsx
            |-- WhatIfSliders.tsx
            |-- IdeaStressTestTab.tsx
            |-- SchemesFinderTab.tsx
            |-- LoanPitchTab.tsx
            |-- PhotoLedgerTab.tsx
            `-- __tests__/
```

---

## Prerequisites

- **Python 3.11+**
- **Node.js 18+** and **npm**
- *(Optional)* **Gemini API Key** (`GEMINI_API_KEY`) — or set `DEMO_MODE=true` for deterministic offline previews
- *(Optional)* **PostgreSQL with `pgvector`** (for example Neon or Supabase)

---

## Local Setup and Launch

### 1. Backend Setup (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Set `GEMINI_API_KEY` (or `DEMO_MODE=true`) in `backend/.env`, then start the API server:

```powershell
uvicorn main:app --reload --port 8000
```

Run backend tests (`33` tests covering unit economics, PII redaction, workspace isolation, hybrid RAG transitions, model failover, and API endpoints):

```powershell
pytest -v
```

### 2. Optional PostgreSQL / `pgvector` Setup

1. Apply `backend/schema.sql` to your Neon or Supabase Postgres database.
2. Set `DATABASE_URL=postgresql://...` and `GEMINI_API_KEY=...` in `backend/.env`.
3. Seed verified MSME schemes and generate 768-dimension embeddings:

```powershell
cd backend
python scripts/seed_schemes.py
```

### 3. Frontend Setup (React + Vite + Vitest)

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:8000`.

Run frontend tests (`17` Vitest tests across `6` files) and type-check build:

```powershell
npm test
npm run build
```

---

## Environment Variables (`backend/.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | *(empty)* | Google GenAI API key. Returns HTTP `503` on AI endpoints if unset unless `DEMO_MODE=true`. |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Primary Gemini model ID. |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Optional single fallback override prepended to `GEMINI_FALLBACK_MODELS`. |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite` | Ordered failover chain on `429`, `5xx`, or timeout errors. |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model used for RAG queries and seeding. |
| `EMBEDDING_DIMENSIONS` | `768` | Passed as `output_dimensionality` to match Postgres `vector(768)`. |
| `GEMINI_TIMEOUT_MS` | `8000` | Per-model HTTP timeout (clamped between 3,000 ms and 25,000 ms). |
| `RAG_VECTOR_WEIGHT` | `0.65` | Vector similarity weight in hybrid scheme scoring. |
| `RAG_KEYWORD_WEIGHT` | `0.35` | Multilingual keyword overlap weight in hybrid scheme scoring. |
| `RAG_SQLITE_TRANSITION_WEIGHT` | `0.25` | Weight applied to cached SQLite candidates during DB transitions. |
| `DATABASE_URL` | *(empty)* | PostgreSQL (`pgvector`) URL. Empty or unreachable Postgres falls back to SQLite. |
| `ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated CORS allowlist. |
| `DEMO_MODE` | `false` | Enables deterministic offline fallback parsing/templates without an API key. |
| `ENV` | `development` | Set to `production` to disable Swagger/OpenAPI routes (`/docs`, `/redoc`). |
| `ADMIN_API_KEY` | *(empty)* | Optional secret required via `X-Admin-Key` for `DELETE /api/admin/ledger/reset` (fails closed when unset). |

Frontend optional build env: set `VITE_API_BASE_URL` if deploying the frontend separately from the API origin. Leave empty when using unified Vercel rewrites.

---

## API Endpoints

- `GET /api/health` -> Service status, `db_mode` (`postgres` or `fallback`), `llm_configured`, `demo_mode`, and `scheme_count`.
- `POST /api/advisor/stress-test` -> Redacts PII, extracts business parameters, computes Python unit economics/EMI/PMEGP/Mudra results, and returns vernacular explanations.
- `POST /api/advisor/recalculate` -> Deterministic recalculation for `WhatIfSliders` with optional AI narrative refresh.
- `POST /api/schemes/match` -> Redacts PII, retrieves top-*k* schemes via hybrid `pgvector`/SQLite/keyword fusion with `score_breakdown`, portal links, and document checklist.
- `GET /api/schemes/catalog` -> Returns the curated verified scheme catalog directly (works offline without Postgres or LLM).
- `POST /api/voice/transcribe` -> Transcribes short `MediaRecorder` audio clips (`hi`/`ta`/`en`) under 4 MB when Web Speech recognition is unavailable.
- `POST /api/pitch/generate` -> Builds a bilingual printable project report (`hi`/`ta` + formal English) grounded in verified numbers and optional ledger proof.
- `POST /api/ledger/ocr` -> Accepts JPEG/PNG/WebP uploads under 4 MB, runs Vision OCR, masks PII, saves rows to the caller's `X-Workspace-Id`, and returns daily totals.
- `POST /api/ledger/voice` -> Parses spoken/typed daily sales and expenses into structured ledger entries for the caller's workspace.
- `GET /api/ledger` -> Lists workspace ledger entries and sales/expense/profit summary.
- `POST /api/ledger/entries` -> Creates a manual sale or expense entry in the caller's workspace.
- `POST /api/ledger/seed` -> Seeds sample starter rows once into an empty workspace.
- `PATCH /api/ledger/{entry_id}` -> Edits an existing workspace ledger row and recomputes totals.
- `DELETE /api/ledger/{entry_id}` -> Deletes a workspace ledger row and updates totals.
- `DELETE /api/admin/ledger/reset` -> Clears all ledger rows (requires valid `X-Admin-Key`).
- `POST /api/telemetry` -> Accepts client resilience telemetry (`network_dropout`, `network_restored`, `api_error`, `speech_error`, `tts_error`, `react_error_boundary`, `app_info`) and redacts PII before logging.

---

## Deployment

### Unified Monorepo on Vercel (Default — `vercel.json`)

The repository deploys both `frontend/` (`vite`) and `backend/` (`fastapi`) as Vercel Services on one origin:
1. Connect the repository to Vercel and configure `GEMINI_API_KEY`, `DATABASE_URL` (Neon Postgres), and optional `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` in Vercel project settings.
2. `vercel.json` builds the Vite frontend, deploys `backend/main:app` with 60s function duration and hardened CSP/security headers, and routes `/api/(.*)` directly to the FastAPI service.
3. For external public testing on `.vercel.app`, ensure a verified custom domain or appropriate Vercel Deployment Protection settings are configured.

### Split Hosting Alternative (Render + Vercel)

Deploy `backend/` on Render (`pip install -r requirements.txt`, start command `uvicorn main:app --host 0.0.0.0 --port $PORT`, `ALLOWED_ORIGINS=https://your-app.vercel.app`) and `frontend/` on Vercel with `VITE_API_BASE_URL=https://your-api.onrender.com`.

---

## CI Checks

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request to `main`:
1. `pytest -v` in `backend/`
2. `npm ci && npm run build && npm test` in `frontend/`

---

## 3-Minute Demo Flow

1. **Idea Stress-Test (`0:00–0:45`):** In **हिंदी**, tap a sample persona pill (or record via mic with a test phone/GSTIN to confirm automatic redaction), run the check, point out deterministic PMEGP subsidy, full-sanction EMI, Mudra tier, adjust sliders live, click **Test Losing Idea (₹50 vs ₹60)** to show Python `FATAL_FLAW` warnings, and tap **सुनें** for regional voice playback.
2. **Schemes and Licenses (`0:45–1:30`):** Open **योजनाएँ व लाइसेंस**, filter subsidies/compliance, inspect retrieved portals (`jansamarth.in`, `kviconline.gov.in`, `udyamregistration.gov.in`, `gst.gov.in`), check off documents, and open WhatsApp checklist share.
3. **Loan Pitch Builder (`1:30–2:15`):** Send verified numbers to **लोन रिपोर्ट**, attach workspace ledger proof if populated, generate the bilingual Hindi/Tamil + English project summary, and preview the print PDF layout (`@media print`).
4. **Photo and Voice Ledger (`2:15–3:00`):** Open **फ़ोटो बही-खाता**, upload a shop receipt (compressed under 4 MB) or add a voice/manual sale, edit a row inline, confirm masked OCR output, and export CSV.
