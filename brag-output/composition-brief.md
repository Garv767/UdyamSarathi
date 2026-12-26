# Hyperframes Composition Brief: UdyamSarathi

## Objective
Create a 20-second landscape (`1920x1080`, 30 fps) product launch film for **UdyamSarathi**.

## Output
- Composition directory: `brag-output/composition/`
- Rendered video: `brag-output/brag.mp4`
- Poster frame: `brag-output/brag.jpg`
- Format: landscape — `1920x1080`
- Duration: `20s`

## Source Material
- Project root: `c:/Users/garvr/Cooking/UdyamSarathi`
- Primary files read: `frontend/index.html`, `frontend/src/index.css`, `frontend/tailwind.config.js`, `frontend/public/favicon.svg`, `frontend/src/components/IdeaStressTestTab.tsx`, `frontend/src/components/ViabilityGauge.tsx`, `frontend/src/components/SchemesFinderTab.tsx`, `frontend/src/components/LoanPitchTab.tsx`, `frontend/src/components/PhotoLedgerTab.tsx`, `README.md`
- Product name: **UdyamSarathi**
- Tagline / strongest claim: `Calculated deterministically in Python — Zero LLM math`
- Key UI / visual moments to recreate:
  1. Official emerald `उ` logo mark (`frontend/public/favicon.svg`) and pre-AI PII redaction badge (`[REDACTED_GSTIN]`, `[REDACTED_PHONE]`).
  2. Live `IdeaStressTestTab` + `ViabilityGauge` SVG bar gauge flipping from red `FATAL FLAW` (sell Rs.50 vs cost Rs.60) to green `HEALTHY` (600 packs @ Rs.120) with deterministic KPI cards (`Rs.3,53,000 Project Cost`, `35% PMEGP Subsidy`, `Rs.7,208/mo EMI`, `Mudra Kishor`).
  3. Three-module workflow trio: `Schemes & Licenses` (hybrid `pgvector` + SQLite + `3/3 Docs Checked`), `Loan Pitch Builder` (bilingual regional + English `Print / Save PDF` + TTS), and `Photo & Voice Ledger` (`<4 MB Compressed · Masked OCR · Net +Rs.2,550`).
- Copy that must appear verbatim:
  - `UdyamSarathi`
  - `Calculated deterministically in Python — Zero LLM math`
  - `FATAL FLAW` / `HEALTHY`
  - `PII Shield Active`
  - Synthetic demo data only: `"Meena Devi · Papad & Dairy Unit"`, dummy `[REDACTED_GSTIN]`, `[REDACTED_PHONE]` (no private user rows or real secrets).

## Creative Direction
- Tone preset: `app-store`
- Creative direction: Crisp founder-first product film highlighting real UI cards, generous readable holds, and tactile state flips.
- Interpretation: Sharp 0.3–0.45s `expo.out` entrances that settle completely still for 2.5s+ readable holds, bookended by deep emerald focus frames and clean light slate UI scenes.
- Angle: AI advisors normally flatter every idea; UdyamSarathi strips sensitive IDs before AI and hands every number to Python so unit-economics truth wins.
- Hook: Prompt with GSTIN & phone snaps cleanly into `[REDACTED_GSTIN]` / `[REDACTED_PHONE]` under `"Voice AI for Bharat's micro-entrepreneurs"`.
- Outro / punchline: `उ` emblem + `UdyamSarathi` + `"Hindi · Tamil · English | Deterministic Python Math | 10-Pattern Indian PII Shield"`.
- Avoid: Generic SaaS claims ("streamline your workflow"), waveform visualizers, floating continuous text loops, or unreadable sub-1s flashes.

## Visual Identity
- LOOK: Deep forest emerald `#062c22` ground with soft local radial emerald halo (`#047857`) on bookends; light `#f8fafc` ground with white `#ffffff` crisp-bordered cards (`#e2e8f0`) on UI scenes; `#0f172a` slate-900 ink; `#047857` emerald-700 primary accent; `#059669` healthy accent; `#dc2626` fatal-flaw badge; `Poppins` display headings, `Inter` body/UI labels, `JetBrains Mono` metric codes and redaction tokens. BANNED: linear gradient bands on dark backgrounds, unstyled 1px shadows that vanish on compression, placeholder lorem copy.
- Visual references from project: `उ` SVG mark (`#047857` rounded square), dual SVG bar gauge (`ViabilityGauge`), red/emerald status badges, and bilingual print card pairs.

## Storyboard Summary
1. `Scene 1 — Hook & Privacy Shield` (`0.0s -> 3.5s`): Hook line, language pills (`Hindi · Tamil · English`), live PII token masking (`[REDACTED_GSTIN]`, `[REDACTED_PHONE]`), `"PII Shield Active"`.
2. `Scene 2 — Zero-LLM-Math Stress-Test` (`3.5s -> 9.5s`): `FATAL FLAW` (Rs.50 vs Rs.60) slides slider to healthy rural unit (`600 @ Rs.120` -> `HEALTHY`) alongside 4 deterministic KPI blocks.
3. `Scene 3 — Schemes, Bank Pitch & Photo Ledger` (`9.5s -> 16.0s`): Staggered trio of `Schemes & Licenses` (hybrid `pgvector`), `Loan Pitch Builder` (`Print PDF` + TTS `Listen`), and `Photo & Voice Ledger` (`<4 MB · Net +Rs.2,550`).
4. `Scene 4 — Hero Lockup & Outro` (`16.0s -> 20.0s`): `उ` emblem tile + `UdyamSarathi` + capability strip holding clean through `20.0s`.

## Audio
- Audio role: Warm upbeat instrumental bed with low-HF-risk UI clicks, card slides, and payoff bell.
- Music: `assets/music/happy-beats-business-moves-vol-1-by-ende-dot-app.mp3` (Sascha Ende, CC BY 4.0)
- Music treatment: Fade in 0.5s (`data-volume="0.22"`), fade out cleanly over final 1.6s.
- Music cue guidance: `brag/assets/music/cues/happy-beats-business-moves-vol-1-by-ende-dot-app.music-cues.md` (120.19 BPM, strong beat at `17.02s`).
- Audio-reactive treatment: Subtle if `extract-audio-data.py` runs cleanly; never add waveforms/equalizers or delay rendering if unavailable.
- Selected local SFX under `composition/assets/sfx/`:
  - `assets/sfx/interface/click_003.ogg`
  - `assets/sfx/interface/switch_007.ogg`
  - `assets/sfx/impact/impactSoft_medium_001.ogg`
  - `assets/sfx/casino/card-slide-1.ogg`
  - `assets/sfx/casino/chip-lay-1.ogg`
  - `assets/sfx/impact/impactBell_heavy_000.ogg`

## Hyperframes Requirements
- Strictly follow sub-composition `<template>` format (`index.html` mounts 4 scenes under `compositions/` with matching `data-composition-id` and `window.__timelines[id]`).
- All `.clip` elements declare `data-start` and `data-duration`, using `gsap.fromTo(...)` on child wrappers (never CSS `transform` conflict on GSAP-animated elements, never animate `display`/`visibility`/`autoAlpha` directly on `.clip`).
- Keep 100% of legible copy inside 80% title-safe margins (`padding >= 120px` horizontal, `>= 96px` vertical) with high WCAG AA/AAA contrast verified by `npx hyperframes check`.
