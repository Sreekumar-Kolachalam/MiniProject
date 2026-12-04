# StudyPilot — rules for Claude Code

StudyPilot (working name) is an AI-assisted study planner for engineering students.
First target: VTU, CSE, 5th semester, subject BCS501.
Read `docs/architecture.md` for the system design and `docs/PROGRESS.md` for where the build is.
Sources of truth: `docs/StudyPilot_Architecture.pdf`, `docs/StudyPilot_Build_Guide.pdf`.

## Stack
- **Web app:** Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui. Installable PWA.
- **AI / data service:** FastAPI on Python 3.11+, pytest, ruff.
- **Database, auth, files:** Supabase (Postgres + pgvector + Auth + Storage + row-level security).
- **Hosting / CI:** Vercel (web), Render (AI service), GitHub Actions.

## Folder structure
```
apps/web/            Next.js app (App Router, TypeScript), Tailwind CSS, shadcn/ui
services/ai/         FastAPI service (app/), pytest tests (tests/), ruff
supabase/            Supabase CLI project: migrations/, seed.sql, tests/
docs/                architecture.md, PROGRESS.md, decisions/ (one short file per decision)
.github/workflows/   CI: lint + tests for web and ai on every push
```

## Coding rules
- TypeScript in strict mode. No `any` unless commented why.
- Python: type hints on every function (ruff `ANN` rules enforce this outside tests).
- Small functions with one job. Prefer plain, readable code over clever code.
- Every module gets tests. New behaviour = new test.
- Deterministic core: parsing, tagging, analysis and planning use regex, TF-IDF, embeddings,
  pandas and formulas. An LLM is only an optional fallback / opt-in layer (Phase 4), never in
  the core pipeline, and the app must work fully with it switched off.
- Analysis and planning work at TOPIC level (VTU units are evenly weighted).
- Count only one side of each OR choice in marks totals.

## Security rules
- Never commit `.env` files or real keys. Only `.env.example` files with placeholders.
- Never expose the Supabase service-role key to the browser. It lives only in `services/ai`
  server environment variables. Nothing with `NEXT_PUBLIC_` may hold a secret.
- Every table with personal data has row-level security, covered by the two-user test in
  `supabase/tests/`.
- Never send names, emails or roll numbers to an LLM.

## Workflow rules
- One build-guide step at a time. Write a 5-10 line plan in `docs/PROGRESS.md` before coding it.
- Small commits with clear messages (e.g. "Step 1.2: parser with OR handling"). Don't push unless asked.
- Run lint and tests before saying a step is done. Never weaken or delete tests to make them pass.
- Ask before installing anything not on the list below, or before running anything that deletes
  data, resets a database with real data, or touches production.

## Commands
- Web: `cd apps/web && npm run dev | lint | typecheck | test | build`
- AI: `cd services/ai && .venv/bin/uvicorn app.main:app --reload`, worker `.venv/bin/python -m app.worker`, `.venv/bin/ruff check .`,
  `.venv/bin/ruff format --check .`, `.venv/bin/pytest`
- DB: `supabase start`, `supabase db reset`, then
  `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/rls_isolation.sql`
  (also `job_queue.sql`, `review_queue.sql`, `notes_sharing.sql`, `announcements.sql`, `notifications.sql`, `search.sql`, `security.sql`, `assistant.sql`, `own_keys.sql`, `adaptive.sql`, `teachers.sql`, `plan_notes.sql`, `student_details.sql` and `job_lock_concurrency.sh` in `supabase/tests/`)

## Allowed dependencies (install without asking)
- **Web runtime:** next, react, react-dom, tailwindcss, shadcn/ui (and the packages its CLI adds:
  shadcn, cn, @base-ui/react, class-variance-authority, lucide-react, tw-animate-css),
  @supabase/supabase-js, @supabase/ssr, zod
- **Web dev tools** (approved 2026-11-29): typescript, @types/node, @types/react, @types/react-dom,
  eslint, eslint-config-next, @tailwindcss/postcss, @tailwindcss/turbopack, vitest, jsdom,
  @testing-library/react
- **Python:** fastapi, uvicorn, pydantic, pymupdf, pandas, scikit-learn, rapidfuzz, dateparser,
  sentence-transformers, pytest, httpx, supabase, ruff

- **Approved 2026-11-29 for OCR (Step 1.4):** pytesseract (Python) and the Tesseract engine (Homebrew).
- **Approved 2026-11-30 for change request #11 (bring your own AI key):** anthropic (Python SDK, for the Claude option).

Anything else: ask first. See `docs/decisions/0006-autonomous-build-defaults.md` for the autonomous-build rules.
