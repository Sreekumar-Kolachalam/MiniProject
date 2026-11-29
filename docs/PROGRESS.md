# StudyPilot build progress

Tracks every step of `docs/StudyPilot_Build_Guide.pdf`. Status: **todo**, **in progress**, **done**, **done (manual)**, **blocked**.
Last updated: 2026-11-29.

| Step | Title | Status | Note |
|---|---|---|---|
| 0.1 | Accounts and team setup (no code) | done (manual) | Docker Desktop 29.9 and Supabase CLI 3.4 installed on the lead's Mac (2026-11-29). |
| 0.2 | Repository skeleton and CLAUDE.md | blocked | Built; both apps start and all lint/tests pass locally. Waiting for a push to see CI green on GitHub. |
| 0.3 | Database schema and security rules | done | `supabase db reset` works; 27/27 RLS checks pass on local Supabase. You verify: seed in Studio (needs Docker file sharing, see notes). |
| 0.4 | Login and onboarding | done | Magic link → onboarding → BCS501 on dashboard works locally; refresh keeps login. Google button built; needs your Google OAuth setup to work. |
| 0.5 | Connect the AI service and deploy both | todo | |
| 1.1 | Upload, storage and job queue | todo | |
| 1.2 | Text extraction and question splitting | todo | |
| 1.3 | Topic tagging and review queue | todo | |
| 1.4 | OCR for scanned papers | todo | |
| 2.1 | Topic-level analysis | todo | |
| 2.2 | Shared-pool fallback | todo | |
| 2.3 | Study-plan generator | todo | |
| 2.4 | Dashboard, heatmap and plan UI | todo | |
| 2.5 | MVP launch to one class | todo | |
| 3.1 | Notes sharing | todo | |
| 3.2 | Announcements and verification | todo | |
| 3.3 | Notifications | todo | |
| 3.4 | Answer-format guides and search | todo | |
| 4.1 | Security and privacy hardening | todo | |
| 4.2 | Optional AI layer | todo | |
| 5.1 | College knowledge base and assistant | todo | |

---

## Step notes

### 0.1 Accounts and team setup
- Marked done (manual) as agreed. Seen on this Mac: Node 26, npm 11, Python 3.15, uv, Git, GitHub CLI (logged in).
- Missing on this Mac: **Docker Desktop** and the **Supabase CLI**. Both are needed to verify Step 0.3.

### 0.2 Repository skeleton and CLAUDE.md
**Plan**
1. Put both PDFs in `docs/`.
2. `apps/web`: create-next-app (App Router, TypeScript strict, Tailwind, ESLint), then `shadcn init`; one Vitest smoke test.
3. `services/ai`: FastAPI app in `app/main.py` with `GET /health`; pytest + httpx test; ruff config; `pyproject.toml` targeting Python 3.11.
4. `CLAUDE.md` (stack, folders, coding/security/workflow rules, allowed deps incl. the dev tools approved on 2026-11-29), `docs/architecture.md`, `docs/decisions/` (one file per decision so far).
5. `.gitignore`, `.env.example` for web and ai (placeholders only), root README with setup steps.
6. `.github/workflows/ci.yml`: web (lint, typecheck, test, build) and ai (ruff, pytest) on every push.
7. Run all of it locally and start both dev servers before marking done.

**Built**
- `apps/web`: Next.js 16 (App Router, TS strict), Tailwind 4, shadcn/ui (Button, Card), Vitest + Testing Library; scripts `dev`, `lint`, `typecheck`, `test`, `build`. Starter page only.
- `services/ai`: FastAPI `app/main.py` with `GET /health`, 2 pytest tests, ruff (with type-hint rules), `requirements*.txt`, `pyproject.toml` (Python >= 3.11).
- `CLAUDE.md`, `docs/architecture.md`, `docs/decisions/0001-0005`, root README with setup steps, `.gitignore`, two `.env.example` files, `.github/workflows/ci.yml`.

**Checks**
- ✅ `npm run lint / typecheck / test / build` pass; `npm run dev` serves the page on :3000.
- ✅ `ruff check`, `ruff format --check`, `pytest` (2 passed); `uvicorn app.main:app --reload` returns `{"status":"ok"}` on `/health`.
- ✅ CLAUDE.md and architecture.md written from both PDFs.
- ⏳ CI green on GitHub: needs a push (not done; waiting for your OK).

**Weak**
- Local Python is 3.15 (CI uses 3.11). Fine so far; if a library misbehaves, create the venv with Python 3.11.
- Starlette warns that its test client prefers `httpx2`; harmless, `httpx2` isn't on the allowed list.
- The page is a placeholder; real screens start in 0.4.

### 0.3 Database schema and security rules
- Built: `supabase/migrations/20261129000001_schema.sql` (all tables, pgvector, HNSW indexes), `…000002_rls.sql` (RLS + `mark_announcement_official`), `supabase/seed.sql` (VTU, one college, CSE, BCS501, 5 units, 62 topics), `supabase/tests/rls_isolation.sql` (27 checks, users A/B/C).
- Verified: on Postgres 18 + pgvector with a stand-in for Supabase's `auth` schema, all 27 checks pass; a deliberately leaky policy makes the test fail.
- Fixed in audit: added `papers (subject_id, year)` index (architecture doc asks for it).
- Real Supabase (CLI 3.4, Postgres 17): `supabase init` created `supabase/config.jsonc` (defaults). `supabase db reset` applies both migrations + seed cleanly; 21 public tables, 0 without RLS; seed = 1 university, BCS501, 5 units, 62 topics; `rls_isolation.sql` 27/27 pass.
- 👤 You verify — seed visible in Studio: Studio's container needs Docker file sharing for `/Library/Sreekumar` (Docker Desktop > Settings > Resources > File sharing). Until then run `supabase start -x studio,edge-runtime`. After sharing: `supabase stop && supabase start`, open http://127.0.0.1:54323 > Table Editor > `subjects` (BCS501) and `syllabus_topics` (62 rows).

**In simple words:** The database now builds itself from files in the repo, so every teammate gets an identical copy with one command (`supabase db reset`). Row-level security means the database itself checks who is asking, so one student can never read another's plans, exams or private papers, even if our app code has a bug. The test proves this by pretending to be different students. The seed fills in VTU, BCS501 and its syllabus so the app has real data to show.

### 0.4 Login and onboarding
**Plan**
1. Read the Next.js 16 auth/middleware docs in `node_modules/next/dist/docs` (v16 renamed some APIs).
2. Add `@supabase/supabase-js`, `@supabase/ssr`, `zod`; browser + server Supabase clients in `lib/supabase/` (anon key only).
3. Middleware/proxy that refreshes the session cookie and redirects logged-out users from `/dashboard`, `/onboarding` to `/login`.
4. `/login`: email magic link + "Continue with Google" button; `/auth/callback` exchanges the code for a session.
5. `/onboarding`: university -> college -> branch -> semester (zod-validated), saves to `profiles`, shows that semester's subjects.
6. `/dashboard`: subject cards for the student's branch/semester; sends un-onboarded users to `/onboarding`.
7. PWA: `app/manifest.ts` + placeholder icons. shadcn components, mobile-first.
8. Vitest tests for the onboarding schema and form validation; manual test with Mailpit magic link.

**Built**
- `proxy.ts` (Next 16's name for middleware) + `lib/supabase/session.ts`: refreshes the session cookie, verifies it with `getClaims()`, sends logged-out users from `/dashboard`, `/onboarding` to `/login?next=…`, and logged-in users from `/login` to `/dashboard`.
- `lib/supabase/{client,server,env}.ts`: browser/server clients with the anon key only.
- `/login`: "Continue with Google" + email magic link (zod-checked). `/auth/callback` exchanges the code; `next` is limited to same-site paths (`lib/routes.ts`). `/auth/signout` (POST).
- `/onboarding`: university → college → branch → semester (college/branch enabled only after university), live preview of that semester's subjects, server action re-validates and checks the college/branch belong to the university, then updates `profiles` under RLS.
- `/dashboard`: subject cards for the student's university/branch/semester, empty state, log out; sends un-onboarded users to `/onboarding`.
- PWA: `app/manifest.ts`, placeholder icons (`public/icons/icon-192.png`, `icon-512.png`, `app/apple-icon.png`), theme colour.
- `supabase/config.jsonc`: `site_url` = http://localhost:3000, redirect allow-list for localhost/127.0.0.1:3000.
- Tests (29 total): onboarding validation + consistency + subject filter, safe redirect paths, onboarding form (errors on empty submit, cascade, subject preview, submits FormData, shows server error).

**Checks**
- ✅ New user logs in (magic link via Mailpit), finishes onboarding, sees BCS501 on the dashboard (checked in the browser; `profiles` row saved with college, CSE, sem 5).
- ✅ Refreshing `/dashboard` keeps them logged in; `/login` while logged in goes to `/dashboard`; log out then `/dashboard` goes to `/login`.
- ✅ Mobile layout (375px), manifest + icons served. ✅ No service-role key in `apps/web`. ✅ lint, typecheck, 29 tests, build.
- 👤 You verify — Google login: in Google Cloud create an OAuth client (Web), add redirect URI `http://127.0.0.1:54321/auth/v1/callback` (local) and later your Supabase project's callback URL; then enable Google in the Supabase dashboard (or `auth.external.google` in config.jsonc with env vars) and click "Continue with Google".

**Weak**
- Google login untested (needs your OAuth credentials).
- Icons are placeholders; no service worker yet (not needed for install in Chrome, needed later for push in 3.3).
- College is self-declared (see decision 0004).
- Found a real bug while testing: zod's `z.uuid()` rejects our seed ids (`00000000-…-0001`), fixed with `z.guid()`.
- Dev-only gotcha: in a hidden browser tab, streamed pages stay on "Loading…" (React waits for an animation frame). Not an issue in a normal browser.

**In simple words:** Students can now log in with an email link (Google is wired up but needs a key from you). The first time, they pick university, college, branch and semester, and we save that to their profile. The dashboard then shows that semester's subjects, which is BCS501 for VTU CSE sem 5. A small "proxy" runs before every page: it keeps the login fresh and sends logged-out visitors to the login page. The app can also be installed on a phone's home screen.
- Weak: topic `keywords` seeded empty (prototype keywords are per unit; fill in Step 1.3). Papers have no `status_reason` column and jobs have no lock columns yet (Steps 1.1/1.2).
