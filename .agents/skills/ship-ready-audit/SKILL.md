---
name: ship-ready-audit
description: >-
  Run a complete pre-demo and production readiness audit across four pillars:
  (1) Hackathon/Live AI App QA (cold starts, regional voice/TTS, deterministic
  math, citations, PII masking, OCR editing, print PDF, mobile 390px),
  (2) Web Security Hardening (secrets, git history, auth/admin routes, XSS,
  SQLi, rate limiting, CORS, security headers, dependency audits),
  (3) UI/UX Polish & Mobile Fixes (zero horizontal scroll, favicon, meta,
  404, clickable logo/phone/email, feedback messages), and
  (4) Humanising Copy using Wikipedia's "Signs of AI writing" patterns.
  Use before launching, pushing, recording a demo video, or reviewing copy.
---

# Ship-Ready Audit (QA, Security, UX Fixes & Humanise)

Run every section below systematically. Report concrete findings with file paths,
apply fixes where authorized, and finish with verified test/build results.

---

## 1. Live AI App QA Checklist

- **Cold-start & CORS check:** Test in an incognito window with DevTools Network
  tab open. Show a clear loading message (e.g., *"Waking up advisor..."*) after
  ~3 seconds so cold wakes on free-tier/serverless hosts never look frozen.
  Add client `AbortController` timeouts so spinners never hang forever.
- **Regional Voice & TTS:** Confirm language switches update
  `SpeechRecognition.lang` (`hi-IN`, `ta-IN`, `en-IN`), listen for
  `voiceschanged`, select a matching regional voice (warn if missing instead of
  reading Hindi/Tamil in an English accent), and cancel speech on language change.
- **Zero-mic Demo Flow:** Keep one-click sample persona buttons visible on the
  primary tab (plus a deliberately bad-economics test button) so silent testers
  can trigger full flows in under 2 seconds.
- **Deterministic Math vs. LLM Check:** Feed a losing idea (e.g., selling price
  ₹50, variable cost ₹60). Confirm Python returns `FATAL_FLAW` / `CASHFLOW_RISK`
  and the UI surfaces it loudly rather than polite generic LLM encouragement.
- **Citations & PII Proof:** Verify scheme/source cards display clickable
  `https://` official links and interactive document checklists. Paste a dummy
  12-digit Aadhaar, PAN, or Indian mobile number and verify the backend masks
  it before LLM/DB calls and surfaces a visible `"PII Redacted"` badge.
- **Responsible AI / Architecture Badges:** Display concise badges beside
  financial outputs (`Calculated deterministically in Python — Zero LLM math`
  and `PII Protected`) so reviewers grasp the architecture at a glance.
- **Photo Ledger OCR Fallback:** Compress large images under serverless payload
  limits (< 4 MB on Vercel), handle slow Vision responses gracefully, allow
  **inline editing** of misread line items, and immediately recompute totals.
- **Pre-seeded Demo State:** Seed 2–3 realistic rows when the ledger is empty so
  summaries and charts never open blank.
- **Print / Export PDF:** Confirm `@media print` hides navbar, banners, buttons,
  and footer, outputting a clean, bank-ready bilingual report.
- **Mobile 390px Viewport:** Inspect at `390px` width; convert wide desktop
  tables into stacked cards on mobile and keep touch targets `>= 44px`.

---

## 2. Security Audit & Hardening Checklist

- **Secrets & Environment Variables:**
  - Verify `.env`, `*.db`, `*.sqlite*`, `*.pem`, `*.key` are in `.gitignore` and
    not tracked (`git ls-files`).
  - Scan full git history (`git log -p --all`) for leaked keys/tokens/DB URLs
    (`AIza...`, `sk-...`, `ghp_...`, `github_pat_...`, `PRIVATE KEY`,
    credentialed `postgres://` URLs).
  - Never expose server API keys via `VITE_*` / `NEXT_PUBLIC_*` prefixes.
- **Admin Routes & Auth:**
  - Protect admin/destructive endpoints with a fail-closed secret (e.g.,
    `X-Admin-Key` verified with constant-time `hmac.compare_digest`; return
    `503` when unset and `403` when wrong).
  - Enforce least-privilege access so users can only modify their own records.
- **Passwords (when auth accounts exist):** Hash with `scrypt`, `Argon2id`, or
  `bcrypt` with per-user random salt and verify in constant time. Never store
  plaintext passwords or use MD5/SHA-1/unsalted SHA-256.
- **Input Sanitization & XSS Protection:**
  - Strip null bytes, control chars, and raw HTML tags server-side.
  - Reject any `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, or
    `new Function` on untrusted data.
  - Validate user/catalog link URLs with an `https:` protocol allowlist.
- **SQL Injection:** Confirm 100% parameterized queries (no string interpolation
  or f-strings in SQL).
- **Rate Limiting:** Apply sliding-window IP rate limiting (`429` +
  `Retry-After`), stricter on AI/OCR/mutating routes.
- **CORS:** Allowlist explicit origins from env; never pair `*` with
  `allow_credentials=True`; specify explicit methods and headers.
- **Security Headers:** Set on both API and static hosting responses:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `Content-Security-Policy`
  - `Cache-Control: no-store` on sensitive `/api/*` endpoints
- **Debug Mode Off in Production:** Disable `/docs`, `/redoc`, `/openapi.json`
  when `ENV=production` / serverless, and never leak raw exception tracebacks
  in HTTP `5xx` responses.
- **Dependencies & Exposed Files:** Run `npm audit --omit=dev` (and Python
  checks), remove unused packages, verify no internal backups/logs/config are
  served publicly.

---

## 3. UI/UX Polish & Fix Checklist

- Remove horizontal scrolling (`overflow-x-hidden` on `html`/`body`, mobile card
  layouts for tables).
- Audit links for broken URLs and remove unused nav items.
- Add a mobile hamburger navigation menu below `md`.
- Add a favicon (`/favicon.svg`), dynamic page `<title>`, `<meta name="description">`,
  `theme-color`, and Open Graph tags.
- Add a custom `404` view for unknown client routes with a clear home button.
- Use dynamic copyright year (`new Date().getFullYear()`).
- Make the brand logo clickable (returns home / resets view).
- Make phone numbers (`tel:`) and email addresses (`mailto:`) clickable.
- Compress uploaded images client-side before sending.
- Remove fake/lorem placeholder copy; keep every button wired to real feedback.
- Show clear inline **success** and **error** messages on every async action.

---

## 4. Humanise Copy — Wikipedia "Signs of AI Writing" Checklist

Reference: `https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing` (`WP:AISIGNS`).
Before publishing README copy, pitches, or UI text, scan and rewrite clusters of:

### Content
1. **Undue emphasis on significance & legacy** — calling ordinary things
   *"pivotal"*, *"historic milestone"*, *"enduring legacy"*, *"transformative"*.
2. **Superficial analyses** — trailing vague interpretive clauses that add no
   concrete fact.
3. **Vague attributions / weasel words** — *"experts argue"*, *"observers note"*,
   *"some critics claim"* without naming sources.
4. **Advert-like / promotional tone** — marketing superlatives instead of plain facts.
5. **Formulaic "Challenges and Future Prospects" outlines** — generic
   *"Despite its advantages, X faces several challenges..."* wrap-ups.

### Language & Grammar
6. **Rule of three (triplets)** — forcing adjectives/examples/bullets into
   sets of three (*"fast, secure, and reliable"*).
7. **Negative parallelisms** — *"not just X, it's Y"*, *"not only... but also..."*,
   *"not merely X, rather Y"*.
8. **Copula avoidance** — replacing *"is/are"* with *"serves as"*, *"stands as"*,
   *"acts as"*.
9. **Trailing participle (`-ing`) clauses** — tacking on *"...highlighting the
   importance of..."*, *"...fostering..."*, *"...ensuring..."*.
10. **Elegant variation** — cycling through ornate synonyms instead of repeating
    the clear noun.
11. **False ranges** — pseudo-precise *"ranging from X to Y"* phrases.
12. **Excessive hedging & didactic/editorializing asides** — *"it is important
    to note"*, preachy disclaimers, or passive filler.

### Style & Formatting
13. **Em dash (`—`) overuse** — dramatic dashes where commas, colons, or
    parentheses read cleaner. (Historical indicator, still worth trimming.)
14. **Boldface overkill** — scattering `**bold**` inside normal prose paragraphs.
15. **Inline-header bullet lists** — every bullet starting with `**Label:** ...`.
16. **Irregular Title Case in headings** — capitalizing every word instead of
    sentence case.
17. **Curly quotes / misplaced emoji** — inconsistent typography or emoji in
    formal copy.

### Vocabulary Clichés
18. **Overused AI buzzwords & metaphors** — *delve, testament, tapestry,
    landscape (abstract), multifaceted, nuanced, beacon, pivotal, showcase,
    fostering, underscore, intricate, rich tapestry, cultural landscape*.

### Communication, Markup & Citation Artifacts
19. **Collaborative chatbot boilerplate** — *"Certainly!"*, *"I hope this helps!"*,
    *"Let me know if you need anything else!"*.
20. **Knowledge-cutoff disclaimers** — *"As of my last knowledge update..."*.
21. **Sycophancy** — exaggerated praise of the prompt or user's idea.
22. **Markdown/wikitext artifacts** — stray code fences, broken table/tag markup.
23. **Citation anomalies** — clustered end-of-paragraph refs, duplicated un-reused
    refs, fabricated links/DOIs, or mismatched attributions.
24. **Generic positive conclusions** — *"In summary,"*, *"Overall,"*, *"In conclusion,"*
    padding with no new information.

*Rewrite rule:* A single item alone is fine; rewrite whenever several appear
together. Replace fluff with specific facts, short verbs, and natural sentence length.
