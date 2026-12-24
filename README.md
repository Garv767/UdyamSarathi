# UdyamSarathi — GHCI 27 Hackathon MVP

**Problem Statement 1: Founder's Edge — GenAI for Equitable Entrepreneurship**

UdyamSarathi is a voice-first, vernacular Generative AI co-founder and compliance navigator built for first-time, women, and small-town Indian micro-entrepreneurs with low digital literacy.

## Core Principles
1. **Vernacular & Voice-First:** Full UI, AI explanations, speech recognition (`hi-IN`, `ta-IN`, `en-IN`), and text-to-speech playback in **Hindi (`hi`)**, **Tamil (`ta`)**, and **English (`en`)**.
2. **Zero Financial Hallucination:** The LLM extracts business inputs and explains outcomes in warm, jargon-free language; **100% of financial math runs deterministically in Python** (`backend/calculator.py`).
3. **Privacy First:** Regex middleware (`backend/middleware/pii.py`) strips Aadhaar numbers, PAN cards, and Indian mobile numbers *before* user text or OCR transcripts reach Gemini or any database.
4. **Runs Out of the Box:** Uses PostgreSQL + `pgvector` when `DATABASE_URL` is configured, and automatically falls back to local SQLite persistence + in-memory/keyword RAG so the MVP starts cleanly without Docker or Supabase.

---

## Architecture Overview

```text
React + Vite + Tailwind (hi / ta / en, Web Speech API, @media print PDF)
        │  REST / multipart (/api/*)
        ▼
FastAPI Backend (CORS + PII Redaction Middleware)
  ├── calculator.py       ──▶ Deterministic unit economics, PMEGP subsidy, EMI, Mudra tier
  ├── middleware/pii.py   ──▶ Masks Aadhaar, PAN, Indian mobile before AI/DB
  ├── services/llm.py     ──▶ google-genai SDK (configurable model IDs, DEMO_MODE optional)
  ├── services/rag.py     ──▶ pgvector <=> OR in-memory cosine OR multilingual keyword fallback
  └── services/db.py      ──▶ PostgreSQL + pgvector OR local SQLite fallback
```

---

## Repository Layout

```text
UdyamSarathi/
├── README.md
├── .gitignore
├── backend/
│   ├── requirements.txt
│   ├── .env.example
│   ├── schema.sql
│   ├── calculator.py
│   ├── middleware/
│   │   ├── __init__.py
│   │   └── pii.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── llm.py
│   │   ├── rag.py
│   │   └── db.py
│   ├── scripts/
│   │   └── seed_schemes.py
│   ├── data/
│   │   └── schemes_seed.json
│   ├── main.py
│   └── tests/
│       ├── test_calculator.py
│       ├── test_pii.py
│       └── test_api.py
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── index.html
    └── src/
        ├── main.tsx
        ├── index.css
        ├── vite-env.d.ts
        ├── App.tsx
        ├── types/api.ts
        ├── lib/api.ts
        ├── lib/i18n.ts
        ├── hooks/useSpeech.ts
        └── components/
            ├── Header.tsx
            ├── ListenButton.tsx
            ├── MicButton.tsx
            ├── IdeaStressTestTab.tsx
            ├── SchemesFinderTab.tsx
            ├── LoanPitchTab.tsx
            └── PhotoLedgerTab.tsx
```

---

## Prerequisites
- **Python 3.11+**
- **Node.js 18+** & **npm**
- *(Optional)* A **Gemini API Key** (`GEMINI_API_KEY`) — or set `DEMO_MODE=true` for offline preview without a key.
- *(Optional)* **PostgreSQL with `pgvector`** (e.g., Supabase) for vector search and cloud ledger persistence.

---

## Local Setup & Launch

### 1. Backend Setup (FastAPI)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set your `GEMINI_API_KEY` (or `DEMO_MODE=true` for offline preview).

Start the backend server:
```powershell
uvicorn main:app --reload --port 8000
```

Run backend tests:
```powershell
pytest -v
```

### 2. Optional: PostgreSQL / Supabase `pgvector` Setup
If you want cloud vector search instead of the out-of-the-box fallback:
1. Run `backend/schema.sql` against your PostgreSQL / Supabase database.
2. Set `DATABASE_URL=postgresql://...` and `GEMINI_API_KEY=...` in `backend/.env`.
3. Seed the 6 verified MSME schemes with 768-dim embeddings:
   ```powershell
   cd backend
   python scripts/seed_schemes.py
   ```

### 3. Frontend Setup (React + Vite)

In a second terminal:
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests automatically to `http://localhost:8000`.

Production build check:
```powershell
cd frontend
npm run build
```

---

## Environment Variables (`backend/.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | *(required for live AI)* | Google GenAI API key. Returns HTTP `503` if missing unless `DEMO_MODE=true`. |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Configurable primary Gemini model for extraction, advice, pitch, and Vision OCR. |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Single fallback Gemini model override (prepended to `GEMINI_FALLBACK_MODELS`). |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite` | Automatic fallback chain used on `503`/`429`/timeout errors. |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Embedding model used for RAG queries and seeding. |
| `EMBEDDING_DIMENSIONS` | `768` | Explicitly passed as `output_dimensionality` to match `vector(768)`. |
| `DATABASE_URL` | *(empty)* | Optional PostgreSQL connection string (`pgvector`). Empty = SQLite fallback. |
| `ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated CORS allowlist. |
| `DEMO_MODE` | `false` | Optional offline deterministic preview when no API key is present. |

For the frontend in production, optionally set `VITE_API_BASE_URL=https://your-render-api.onrender.com`.

---

## API Endpoints

- `GET /api/health` — Returns `{ status, db_mode, llm_configured, demo_mode, scheme_count }`.
- `POST /api/advisor/stress-test` — Redacts PII → extracts structured parameters → runs Python `calculator.py` → explains exact figures in `hi` / `ta` / `en`.
- `POST /api/advisor/recalculate` — Pure-Python deterministic recalculation for interactive What-If sliders (plus optional AI advice refresh).
- `POST /api/schemes/match` — Redacts PII → retrieves top-k verified schemes (`pgvector` / `memory_embedding` / `keyword_fallback`) → returns cited portals & checklist.
- `POST /api/pitch/generate` — Generates bilingual bank-ready report (Hindi/Tamil + English) strictly echoing provided financial figures.
- `POST /api/ledger/ocr` — Validates image (JPEG/PNG/WebP < 4 MB) → Gemini Vision OCR → redacts PII → stores entries → returns daily totals.
- `GET /api/ledger` — Lists saved ledger entries and deterministic sales/expense/profit summary.
- `DELETE /api/ledger/{entry_id}` — Deletes a single entry and returns updated totals.

---

## Deployment Tips (Render + Vercel)

- **Backend (Render Web Service):**
  - Root Directory: `backend`
  - Build Command: `pip install -r requirements.txt`
  - Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
  - Env Vars: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS=768`, `DATABASE_URL` (Supabase), `ALLOWED_ORIGINS=https://your-app.vercel.app`.
- **Frontend (Vercel):**
  - Root Directory: `frontend`
  - Framework Preset: `Vite`
  - Build Command: `npm run build`
  - Output Directory: `dist`
  - Env Var: `VITE_API_BASE_URL=https://your-render-service.onrender.com`.

---

## 3-Minute Hackathon Demo Script (Hindi + English)

1. **0:00–0:40 — Problem & Vernacular Voice Entry (Idea Stress-Test):**
   - Switch to **हिंदी (Hindi)** and click the **ग्रामीण पापड़/डेयरी** persona pill (or speak into the Mic button).
   - *Pitch:* "First-time women founders often take loans without knowing break-even or the 3-year PMEGP lock-in rule. Notice our privacy banner—even if she speaks her Aadhaar or phone number, regex middleware masks it *before* Gemini sees it."
   - Click **व्यवसाय जाँचें** → point at the deterministic KPI cards (Total Project Cost, 3-month Working Capital, 35% PMEGP Subsidy, Full-Sanction EMI, Kishor tier) and tap **सुनें (Listen)** for Hindi voice playback.

2. **0:40–1:25 — Verified Schemes & Interactive Checklist:**
   - Open **योजनाएँ व लाइसेंस (Schemes & Licenses)** → click the **सब्सिडी (PMEGP)** or **लाइसेंस व GST** quick filter chip.
   - Show the official portal links (`jansamarth.in`, `kviconline.gov.in`, `udyamregistration.gov.in`, `gst.gov.in`) and check off documents interactively.

3. **1:25–2:15 — Bilingual Bank-Ready Loan Pitch:**
   - Back on Idea Stress-Test, click **लोन रिपोर्ट में भेजें (Send to Loan Pitch Builder)**.
   - Enter founder name *"मीना देवी"* and click **द्विभाषी लोन रिपोर्ट बनाएं**.
   - Show the side-by-side Hindi + formal English project summary echoing the **exact** Python figures, then click **प्रिंट / PDF सेव करें** to preview the clean print layout.

4. **2:15–3:00 — Photo Ledger (Bahi-Khata OCR) & Closing:**
   - Open **फ़ोटो बही-खाता (Photo Ledger)**, upload a handwritten shop receipt photo, and click **पर्ची पढ़ें और सेव करें**.
   - Highlight the masked OCR transcript, updated Sales / Expenses / Net Profit KPIs, and **CSV डाउनलोड**.
   - *Closing:* "Zero hallucinated math, privacy-first PII masking, works in Hindi, Tamil, and English, and runs out of the box with or without Postgres."
