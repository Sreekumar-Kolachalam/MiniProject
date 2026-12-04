# StudyPilot build progress

Tracks every step of `docs/StudyPilot_Build_Guide.pdf`. Status: **todo**, **in progress**, **done**, **done (manual)**, **blocked**.
Last updated: 2026-11-29.

| Step | Title | Status | Note |
|---|---|---|---|
| 0.1 | Accounts and team setup (no code) | done (manual) | Docker Desktop 29.9 and Supabase CLI 3.4 installed on the lead's Mac (2026-11-29). |
| 0.2 | Repository skeleton and CLAUDE.md | done | Both apps start; CI green on GitHub (run 46244616234, 2026-11-29). |
| 0.3 | Database schema and security rules | done | `supabase db reset` works; 27/27 RLS checks pass on local Supabase. You verify: seed in Studio (needs Docker file sharing, see notes). |
| 0.4 | Login and onboarding | done | Magic link → onboarding → BCS501 on dashboard works locally; refresh keeps login. Google button built; needs your Google OAuth setup to work. |
| 0.5 | Connect the AI service and deploy both | blocked | Code done and verified locally (web → AI → Supabase works, no token = 401). Waiting for your Supabase dev project, Render and Vercel setup to go live. |
| 1.1 | Upload, storage and job queue | done | Same PDF twice = one paper; queued → processing → done (stub) shown live. Checked in the browser on local Supabase. |
| 1.2 | Text extraction and question splitting | done | Gold set 109/109 (100%) on the 5 VTU papers; OR groups stored; scanned PDF → review "needs OCR". |
| 1.3 | Topic tagging and review queue | done (needs you for unseen accuracy) | Built and working; admin fix verified in the browser. Unseen-paper accuracy can't be measured until you add 2 unseen papers. |
| 1.4 | OCR for scanned papers | done (needs you for real scans) | Simulated: 3/5 clear scans parsed perfectly (103/109 questions right), 5/5 blurry photos rejected with a helpful message. Real scans not tested yet. |
| 2.1 | Topic-level analysis | done | BCS501 (5 papers): every paper totals 100; top topics and 17 repeated questions found. |
| 2.2 | Shared-pool fallback | done | A brand-new student sees the BCS501 analysis with "Based on 5 papers from VTU (2024–2026)"; private papers are never used. |
| 2.3 | Study-plan generator | done | Plans respect the hours budget; replanning after a missed day works (local Supabase). Minutes per topic: decision 0009. |
| 2.4 | Dashboard, heatmap and plan UI | done (needs you for the classmate test) | Login → plan took 93 s in Claude Code's own browser run. A real classmate test (< 3 min, no help) needs a person. |
| 2.5 | MVP launch to one class | done (needs you for the launch) | App side ready: analytics (off until a key is set), privacy draft, account deletion, feedback, launch checklist. Real launch = your steps in docs/launch.md. |
| 3.1 | Notes sharing | done | Notes appear under topics and can be voted on (checked in the browser with two students). |
| 3.2 | Announcements and verification | done | A deadline confirmed by 3 students shows on everyone's plan (checked live). Reps are made by an admin (decision 0011). |
| 3.3 | Notifications | done (needs you: keys; web push needs approval) | Email + Telegram + schedules + idempotency built and tested; "plan on Telegram at 7 AM" needs your bot token. |
| 3.4 | Answer-format guides and search | done | Searching 'cocomo' returns the COCOMO questions, the topic and the COCOMO notes (checked live). Fixed a Step 2.1 repeats bug on the way. |
| 4.1 | Security and privacy hardening | done | RLS on every table, two-user test on all private tables, rate limits (429), metadata stripping and redaction, dependency audit clean. Prod Supabase settings check needs you. |
| 4.2 | Optional AI layer | done (needs you) | Opt-in features, cache, 20/day, kill switch, parse fallback; AI off changes nothing. Needs your model: Ollama install or API key + approval for the `anthropic` package. |
| 5.1 | College knowledge base and assistant | done (needs you) | After a tuning pass: held-out set 18/20 (90%, was 15/20), 1 guess in 5 unknowns. Needs your college documents and questions written by someone else. |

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
- ✅ CI green on GitHub: first push 2026-11-29, both jobs (Web, AI service) passed in 37 s.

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

### 0.5 Connect the AI service and deploy both
**Plan**
1. `app/config.py`: settings from environment (+ a tiny `.env` reader, no new dependency); service-role key loaded here only.
2. `app/auth.py`: every protected route needs `Authorization: Bearer <access token>`; the token is checked with Supabase Auth (`/auth/v1/user`) over httpx; missing/invalid -> 401.
3. `GET /me`: returns the caller's profile, read with the caller's own token so RLS still applies (least privilege; service role not needed here).
4. CORS: only origins listed in `ALLOWED_ORIGINS`.
5. Tests with a fake Supabase (httpx MockTransport): no token / bad token -> 401, good token -> profile, CORS allow/deny, `.env` parsing.
6. `apps/web/lib/ai.ts`: typed client (zod-checked responses) that sends the user's access token; a "Connection check" card on the dashboard calls `/me` from the browser.
7. `services/ai/Dockerfile` + `.dockerignore`, root `render.yaml`, README deployment section (Render + Vercel + env vars). Build the image locally.

**Built**
- `services/ai/app/config.py` (env + local `.env`, service-role key only here), `app/supabase.py` (Auth + PostgREST over httpx), `app/auth.py` (`current_user` dependency: Bearer token checked with Supabase Auth, else 401), `GET /me` (profile read with the caller's token so RLS applies), CORS limited to `ALLOWED_ORIGINS`.
- `apps/web/lib/ai.ts`: typed client (zod-validated) that sends the user's access token; dashboard card "AI service connection" calls `/me` from the browser.
- `services/ai/Dockerfile` (Python 3.11 slim, non-root user, `$PORT`), `.dockerignore`, root `render.yaml` (Docker, Singapore, `/health` check, secrets `sync: false`), README "Deployment" section.
- Tests: AI 19 (401 without/with bad token, profile returned, profile read with the user's token not service role, 404 without profile, CORS allow/deny, env parsing); web 32 (incl. 3 for the AI client).

**Checks**
- ✅ Locally: logged in → dashboard shows "Connected. The AI service sees you as … (student, Demo Institute of Technology)" (browser → CORS → AI → Supabase).
- ✅ Calling the AI service without a token returns 401 (dev server and the Docker image). Image runs as non-root.
- ✅ ruff, pytest, eslint, tsc, vitest, next build.
- ⏳ "The live web app shows data returned by the live AI service": needs the hosted Supabase project + Render + Vercel (steps in README > Deployment).

**Weak**
- Each request asks Supabase Auth to check the token (one extra network call). Fine now; later we can verify the JWT locally with Supabase's public keys.
- Render's free plan sleeps when idle, so the first call after a break is slow (~1 min).
- The service-role key is loaded but not used yet (first use: background jobs in 1.1).

**In simple words:** The web app and the AI service can now talk to each other safely. When the dashboard calls the AI service, it sends the student's login token; the AI service checks that token with Supabase and refuses anyone without a valid one (401). It then reads the student's profile using their own token, so the database's security rules still apply. We also packaged the AI service as a Docker image and wrote the settings for Render and Vercel so it can go live.

### 1.1 Upload, storage and job queue
**Plan**
1. Migration: private `papers` storage bucket (15 MB, PDF/JPG/PNG) with upload rules; `papers.status_reason`; `exam_type` limited to regular/makeup/model; `paper_uploads` (who uploaded which paper, so a duplicate upload links the user to the existing paper); job columns `run_after`, `locked_at`, `locked_by`, `max_attempts`.
2. SQL functions for the service role only: `register_paper` (one atomic step: dedupe by hash, else insert paper `queued` + `ingest_paper` job), `claim_job` (`SELECT … FOR UPDATE SKIP LOCKED`, also re-queues stale locks), `finish_job` / `fail_job` (retry up to 3 times with back-off, then `failed`). The worker reaches them through Supabase's REST API with the service-role key (no new Python dependency).
3. AI service: `POST /papers` downloads the uploaded file with the service role, checks size and real file type (magic bytes), recomputes SHA-256 and checks it matches the path, then calls `register_paper`. `GET /papers/{id}/status` returns status, reason and job errors (only if the caller can see the paper under RLS).
4. Worker `python -m app.worker`: polls every few seconds, claims one job, runs its handler (`ingest_paper` is a stub: processing -> done), records errors.
5. Web: `/subjects/[id]/upload` (file, year, exam type, share toggle on by default); the browser hashes the file, uploads to `papers/<subject_id>/<sha256>.<ext>`, calls `POST /papers`, then shows a live status badge.
6. Tests: hashing + file-type sniffing (Python), dedupe + job lock + retries (SQL, incl. a two-session SKIP LOCKED test), worker loop, upload form validation (web).

**Built**
- Migration `20261129000003_uploads_and_jobs.sql`: private `papers` bucket (15 MB, PDF/JPG/PNG) + upload policy (only into `papers/<real subject id>/…`; students can't list or read files); `papers.status_reason`; `exam_type` ∈ regular/makeup/model; `paper_uploads` (duplicate uploaders are linked and can read the paper); job columns `run_after`, `locked_at`, `locked_by`, `max_attempts`; service-role-only functions `register_paper`, `claim_job` (SKIP LOCKED + stale-lock recovery), `finish_job`, `fail_job` (retry after 10 s × attempts, give up after 3).
- AI service: `app/files.py` (magic-byte type check, SHA-256, path format), `POST /papers` (downloads the upload with the service role, checks size/type/hash, deletes bad files, registers), `GET /papers/{id}/status` (RLS-checked, includes last job error), `app/worker.py` (`python -m app.worker`, polls every 3 s, handler registry, `ingest_paper` stub, marks the paper failed after the last attempt).
- Web: `/subjects/[id]/upload` (file, year, exam type, "share with my course" on by default, copyright note), browser hashes the file and uploads to `<subject>/<sha256>.<ext>`, "already exists" from storage is treated as a duplicate; `PaperStatusBadge` polls every 2 s until done/failed/review; "Upload a paper" button on each subject card.
- Tests: SQL `job_queue.sql` (31 checks: dedupe, links, claim order, retries, give-up, stale lock, storage policy, permissions), `job_lock_concurrency.sh` (two real sessions: different jobs, no waiting); AI 52 tests (+33: file checks, POST /papers incl. dedupe/type/hash/size/path/401, status, worker); web 50 tests (+18: upload helpers, form, status badge).

**Checks**
- ✅ Uploading the same PDF twice (second time under a different file name) creates one paper, one job, one stored file; the second upload says "We already had this paper…".
- ✅ Upload shows Queued → Processing → Done (stub) live in the browser.
- ✅ No token → 401 on `POST /papers` and `GET /papers/{id}/status`.
- ✅ All lint/tests/build for web and AI; RLS + job-queue SQL tests on local Supabase.

**Weak**
- The worker needs a host: Render background workers are paid (see README); for now run it locally.
- SQL tests run locally only; CI doesn't start Supabase yet.
- A duplicate of someone else's *private* paper links you to it (you have the same file anyway) but doesn't make it shared. Changing that is a product decision.
- The web app checks size/type before upload, but Storage accepts the bytes first; the AI service then deletes bad files. A user could still fill storage with junk until rate limits arrive (Step 4.1).
- Bugs found and fixed while testing: the storage policy compared against the *subject's* name instead of the file name (uploads were blocked).

**In simple words:** Students can now upload a past paper for a subject. The browser works out a fingerprint (SHA-256) of the file, so the same paper is only ever stored once, even with a different file name. The AI service double-checks the file is really a PDF or image, then puts a job in a queue. A separate worker program picks jobs from the queue one at a time (several workers can run safely), and the page shows the status changing live. Right now the job just marks the paper "done". Reading the questions out of it is Step 1.2.

### 1.2 Text extraction and question splitting
- Gold set: the 5 files were marked verified by the project lead on 2026-11-29 with no corrections.
- ~~Blocked on you:~~ the gold set. Drafts for all 5 BCS501 papers are in `services/ai/tests/gold/` (109 sub-questions, made by the prototype parser, every main question = 20 marks). Each is `"verified": false` until a person checks it against the PDF (`services/ai/tests/gold/README.md` says how). The gold-set test will skip unverified files, so 1.2 can't be marked done on unchecked drafts.

**Plan**
1. `app/ingest/extract.py`: PyMuPDF text per page; a PDF with very little text per page counts as scanned → paper goes to `review` with reason "needs OCR". JPG/PNG uploads also go to review (OCR is Step 1.4).
2. `app/ingest/formats/vtu.py`: port the prototype splitter (`Module – N`, `Q.1`…`Q.10`, sub-parts a/b/c, marks on their own line) with all regexes in one `PATTERNS` dict; `formats/__init__.py` picks the rules by university, so other universities are new files.
3. OR handling: VTU pairs Q1/Q2, Q3/Q4, … per module: both sides stored with `is_or_alternative = true` and a shared `or_group` ("Q1/Q2").
4. `app/ingest/validate.py`: every main question's parts must add up to 20, every part needs marks and text, each OR pair must be complete. Any problem → status `review` with the reasons.
5. `app/ingest/pipeline.py`: the real `ingest_paper` job (download, extract, split, validate, replace the paper's questions, set status). No tagging yet.
6. `tests/test_gold.py`: run the parser on the 5 real PDFs and compare with the verified gold files (100% required); `scripts/eval_parser.py` prints accuracy per paper.
7. Unit tests for extract (scanned detection), the VTU rules (ported prototype tests), validation and the pipeline.

**Built**
- `app/ingest/extract.py`: PyMuPDF text per page; under 100 characters per page on average = "looks scanned".
- `app/ingest/formats/vtu.py`: the prototype splitter, ported with type hints and all regexes in `PATTERNS`; `or_group()` pairs Q1/Q2, Q3/Q4, … and both sides get `is_or_alternative = true`. `formats/__init__.py` picks the rules by university (add a file per university).
- `app/ingest/validate.py`: parts must add up to 20 per main question, every part needs marks and text, no duplicate parts, both sides of each OR choice present.
- `app/ingest/pipeline.py`: the real `ingest_paper` job (replaces the 1.1 stub). PDF → text → questions → checks. Photos and scans → `review` "needs OCR"; unknown university → `review`; failed checks → `review` with the reasons (questions still saved for the reviewer); otherwise `done`. Re-processing replaces a paper's questions.
- Migration `20261129000004_question_module.sql`: `questions.module_no` (the module printed in the paper, a hint for Step 1.3) and one row per (paper, question, part).
- `app/ingest/gold.py` + `tests/test_gold.py` + `scripts/eval_parser.py` (accuracy per paper).
- Tests: AI 86 (+34: VTU rules ported from the prototype, OR groups, validation, scanned detection, pipeline incl. a real paper, scans, photos, bad marks, broken PDF, missing file, re-processing; gold test).

**Checks**
- ✅ Gold-set test passes: 109/109 sub-questions (100%) on the 5 VTU papers (`eval_parser`: every paper 100%).
- ✅ OR groups are stored: on local Supabase a real paper was saved with 22 questions, `or_group` Q1/Q2 … Q9/Q10, every main question = 20 marks, status `done`.
- ✅ A scanned PDF goes to `review` with reason "needs OCR" (local Supabase and unit tests).
- ✅ ruff, pytest; SQL tests (RLS, job queue, lock) after `supabase db reset`.

**Weak**
- The gold files were made from the prototype's own output and checked by hand, so 100% mainly proves the port is faithful. The real test is new papers in Step 1.3 (`tests/gold/unseen/`).
- Only VTU's layout is supported; another university's paper goes to review.
- The "looks scanned" rule is a simple character count. A scan with a typed header page could slip through, though its marks check would then fail and send it to review.
- Lesson learned: a leftover worker from Step 1.1 kept running old code and took test jobs. The lock test now refuses to run while a worker is running.

**In simple words:** The worker can now actually read a question paper. It pulls the text out of the PDF and uses the VTU rules to find each module, question and sub-part with its marks. It also notes that Q1 and Q2 are an either/or choice, so later we only count one side. Then it checks every main question adds up to 20 marks. If anything looks off, or the PDF is a scan we can't read yet, the paper goes to "review" with the reason instead of being trusted. On the 5 checked papers it gets all 109 sub-questions exactly right.

### 1.3 Topic tagging and review queue
**Plan**
1. Migration: fill `syllabus_topics.keywords` for BCS501 (the prototype's extra keywords, moved from unit level to the right topic); `questions.needs_review`; admin-only functions `review_queue()` and `fix_question_tag()` (save a fix, optionally add a keyword to the topic).
2. `app/tagging/`: a `Tagger` built from a subject's units/topics. Order: (1) keyword match on topic names + keywords, (2) TF-IDF similarity against topic name + keywords + unit title, (3) embedding similarity with all-MiniLM-L6-v2. Record `tag_method` and `tag_confidence`; store the 384-d embedding on every question.
3. The printed module is a strong hint: topics in that unit get a score boost, but a clearly better match elsewhere still wins.
4. Below the confidence threshold: `topic_id` stays null, `unit_id` comes from the printed module, `needs_review = true`.
5. Pipeline: tag after splitting; the embedder is optional (env `EMBEDDINGS=off` or missing package → keyword + TF-IDF only), so CI stays light.
6. Web `/admin/review` (admins only): untagged/low-confidence questions, topic dropdown grouped by unit, optional "add keyword", saves through `fix_question_tag`.
7. `scripts/eval_tagger.py`: accuracy for the original 5 papers and for `tests/gold/unseen/` separately (unit agreement with the printed module as a proxy where topic labels don't exist yet).

**Built**
- Migration `20261129000005_tag_review.sql`: `questions.needs_review`; admin-only `review_queue()` and `fix_question_tag()` (topic must belong to the question's subject; optional keyword is added once, trimmed and lower case).
- `seed.sql`: 71 keywords on 39 BCS501 topics (decision 0007).
- `app/tagging/`: `text.py` (normalisation from the prototype), `embedder.py` (all-MiniLM-L6-v2, optional), `tagger.py` (keyword → TF-IDF → embedding, module hint, review threshold 0.5).
- Pipeline: questions are tagged after splitting; saves `unit_id`, `topic_id`, `tag_method`, `tag_confidence`, `needs_review` and the 384-d embedding.
- Web `/admin/review` (admins only): queue, topic dropdown grouped by unit with the printed module marked, optional keyword, save. `/subjects/*` and `/admin/*` now need login (the upload page wasn't protected before; the database already hid its data).
- `scripts/eval_tagger.py` (original vs unseen papers, separately); draft topic labels for the 109 original questions in `tests/gold/topics/` (unverified).
- `requirements-ml.txt` (optional PyTorch/sentence-transformers); Dockerfile `WITH_EMBEDDINGS` build flag (off by default for small hosts).
- Tests: AI 104 (+18: tagger incl. real BCS501 examples, pipeline tagging/embeddings/no-syllabus), web 57 (+7: review helpers, review row), SQL `review_queue.sql` (8 checks).

**Checks**
- ✅ Admin can fix a tag in the review queue: in the browser, an admin set Q10b to "Empirical Estimation Models" with keyword "putnam"; the question became `manual`, 100% confident, left the queue, and the topic now has the keyword. Students get "admins only".
- ⏳ Accuracy on unseen papers: **needs you** (no unseen papers yet). What we have:
  - Original 5 papers (keywords tuned on them): unit 98.2% (107/109, vs the printed module), 0 sent to review.
  - Same papers with only the official topic names (no tuned keywords): unit 89.9%, 2 to review. This is the fairer guess for new papers.
  - Topic accuracy: not measurable until a person labels topics (drafts in `tests/gold/topics/`).
- ✅ Local Supabase: a real paper → 22/22 questions tagged, 22 embeddings stored.

**Weak**
- On these papers the embedding stage never decides (keywords/TF-IDF always answer first), so its value is unproven.
- Topic accuracy is unknown; unit accuracy uses the printed module as truth, which is itself sometimes wrong (the prototype's 2 "misses").
- Keywords were moved from units to topics by Claude Code, not a teacher: worth a quick look.
- The tagger reloads a subject's topics for every paper (fine at this size).

**How you can verify unseen accuracy (when you have papers):**
1. Put 2 new BCS501 PDFs in `services/ai/tests/fixtures/papers/` (or anywhere) and run the parser to make draft gold files, as for the original 5. Save them in `services/ai/tests/gold/unseen/`, add a `"topic"` field (topic name) to every question, check by hand, and set `verified: true`.
2. Run `.venv/bin/python -m scripts.eval_tagger`. Target: 85%+ topic, 95%+ unit.

**In simple words:** Every question now gets matched to a syllabus topic, not just a unit. First we look for topic words and known keywords (like "COCOMO"), then for similar wording, then for similar meaning using a small AI model that runs on our own server. The module printed in the paper is used as a strong hint. If we're not confident, we don't guess: the question goes to an admin page where a person picks the topic, and can teach the system a new keyword at the same time.

### 1.4 OCR for scanned papers
**Plan**
1. Tesseract 5.5 (Homebrew) + `pytesseract` (approved in decision 0006). Pillow/numpy come with them.
2. `app/ingest/ocr.py`: render scanned PDF pages at 300 dpi (PyMuPDF) or open the JPG/PNG; preprocess (grayscale, auto-contrast, deskew by testing small angles, upscale small photos); OCR with word confidences.
3. Quality score = average word confidence + amount of text. Low quality → `review` with "unreadable - ask uploader for a clearer copy", shown on the upload status badge.
4. OCR text comes out as table rows (`Q.2 | a. | text | 10 | L2 | CO1`); `vtu.normalize_ocr_text()` turns them into the same line shape as typed PDFs, then the same VTU rules + validation run.
5. `scripts/eval_ocr.py`: there are no real scans yet, so it makes **simulated** scans of the 5 gold papers (slight tilt, noise, JPEG) and **simulated** blurry phone photos, and reports structure accuracy (question/part/marks vs gold) and text similarity (rapidfuzz). Clearly labelled simulated; real scans from you go in `tests/scans/`.
6. Docker image and CI get the `tesseract-ocr` package; tests that need Tesseract skip when it isn't installed.

**Built**
- Tesseract 5.5 (Homebrew locally; `tesseract-ocr` in the Docker image and CI) + `pytesseract`, `rapidfuzz` (decision 0008).
- `app/ingest/ocr.py`: render scanned PDF pages (300 dpi) or open photos (honours phone rotation), preprocess (grayscale, auto-contrast, deskew, upscale), OCR with word confidences, quality score, `UNREADABLE` message.
- `vtu.normalize_ocr_text()`: turns OCR table rows into parser lines. It handles `|` borders read as `} { ] [`, "Module = 1"/"Medule-3", `Q.01 a`/`Q.02 Ja`, marks/level/CO in any order at the end of a line, and misread labels (`COS`, `col`, `Cco4`, `£2`, `Ll`, `v)`). Numbers inside sentences (e.g. "ISO 9001") are left alone.
- Pipeline: photos and scanned PDFs → OCR → same VTU rules + 20-mark check. No Tesseract → "needs OCR"; low quality → "unreadable - ask uploader for a clearer copy".
- Web: the status badge turns those reasons into plain advice for the student ("Please upload a sharper photo or PDF…").
- `scripts/eval_ocr.py`: OCR report on SIMULATED clear scans and blurry photos of the 5 gold papers. `tests/scans/` is waiting for real scans.
- Tests: AI 110 (+6: OCR normaliser cases, pipeline with a real scanned copy → done, blurry photo → unreadable, blank scan → unreadable, no engine → needs OCR), web 59 (+2).

**Checks**
- ✅ (Simulated) clear scans parse: `eval_ocr` gives 3/5 papers fully correct and 103/109 questions with the right number/part/marks, text similarity 84-99%. The other 2 go to `review` with exact reasons, never into the analysis. A clean scanned copy of the Dec-2024 paper → `done` with all 20 questions (pipeline test).
- ✅ Blurry photos are rejected with a helpful message: 5/5 simulated blurry photos rejected; on local Supabase a blurry JPG and a blank scan → `review` "unreadable - ask uploader for a clearer copy", shown to the student as a request for a sharper copy.
- 👤 **Needs you:** 3-5 real scans/photos in `services/ai/tests/scans/` to measure real OCR accuracy.

**Weak**
- Only simulated scans tested. Real phone photos (shadows, curved pages, handwriting) will be harder.
- When OCR drops a sub-part letter ("b." unread), that question can't be recovered and the paper goes to review. A reviewer would need to fix it by hand (no editor for that yet).
- OCR adds ~1-2 s per page on the worker.
- After three tuning rounds I stopped adjusting the OCR clean-up rules; more tuning should use real scans, not simulated ones.

**In simple words:** Students can now upload a scanned PDF or a phone photo of a paper. We straighten and clean the image, read the text with Tesseract (a free OCR engine), and score how sure it is. If the photo is too blurry, we don't guess: the student is asked for a clearer copy. If it's readable, the text goes through exactly the same VTU rules and 20-mark checks as typed PDFs, so mistakes end up with a reviewer, not in the analysis.

---

## Phase 1 summary (Papers in, questions out)

**What works:** upload a paper (PDF/JPG/PNG) → duplicate check → background job → text from typed PDFs or OCR for scans → questions split with VTU rules and OR pairs → 20-mark check → every question tagged to a syllabus topic (keywords, TF-IDF, optional embeddings) → anything uncertain goes to a review status or the admin review queue.

**How to try it:** `supabase start -x studio,edge-runtime`, start the web app, the AI service and `python -m app.worker`, log in at http://localhost:3000, open BCS501 → "Upload a paper". Make yourself admin (`update profiles set role='admin' …`) to see `/admin/review`.

**What's weak:** no real unseen papers or real scans tested yet (accuracy numbers are on the papers we built from); OCR tuned on simulated scans; worker not hosted online.

### 2.1 Topic-level analysis
**Plan**
1. Migration: `subject_analysis` (one cached JSON result per subject, readable by students of that university, written by the service role); `papers.scheme_year` (optional, for down-weighting old-scheme papers); `enqueue_job()` that skips a duplicate queued job.
2. `app/analysis/compute.py`: pure pandas functions on a questions table: topic frequency (papers it appeared in, and in the last N papers), marks per topic and unit counting ONE side of each OR group (average of the two sides), so each paper totals 100, not 200; older-scheme papers weigh 0.5.
3. `app/analysis/repeats.py`: cluster questions from different papers by embedding cosine (≥ 0.85) or rapidfuzz token-set similarity (≥ 85), union-find; return clusters with the years asked.
4. `app/analysis/trends.py`: per topic, compare the recent half of papers with the older half → rising / falling / steady (needs ≥ 4 papers).
5. `analyse_subject` job: load shared, processed papers + questions, compute, upsert `subject_analysis`. Enqueued when a paper finishes processing.
6. `GET /subjects/{id}/analysis`: topics, units, repeats, trends and a basis summary (papers, years, sources); computes on demand if nothing is cached.
7. Unit tests on small fixtures (incl. OR counting) and a run on the 5 real BCS501 papers.

**Built**
- Migration `20261129000006_subject_analysis.sql`: `subject_analysis` (cached JSON per subject; readable within the subject's university; written by the service only), `papers.scheme_year`, `enqueue_job()` (no duplicate queued jobs).
- `app/analysis/compute.py` (pandas): OR rule (average the two sides, so a paper = 100), topic table (papers asked in, share, in last 5, marks per paper; never-asked topics listed with 0), unit table, basis summary, older-scheme papers count 0.5.
- `app/analysis/repeats.py`: union-find over questions from different papers; similar if embedding cosine ≥ 0.85 or rapidfuzz token-set ≥ 85.
- `app/analysis/trends.py`: recent half vs older half of papers → rising / falling / steady (≥ 4 papers).
- `app/analysis/service.py` + `analyse_subject` job (queued automatically when a paper becomes `done`) + `GET /subjects/{id}/analysis` (cached; computed on demand if missing; RLS decides who may read).
- `scripts/load_sample_papers.py` (`.venv/bin/python -m scripts.load_sample_papers`): local-only helper that loads the 5 sample papers and prints the analysis.
- Tests: AI 126 (+16: OR counting = 100 not 200, averaged OR sides, frequency/last-N, ordering, scheme weighting, units, basis, repeats via text and via embeddings, trends, endpoint 401/cached/404/compute, re-analysis queued only for `done` papers).

**Checks**
- ✅ Analysis for BCS501 shows top topics and repeated questions (local Supabase, 5 real papers, real worker):
  - Top topics: Extreme Programming (XP) 5.0 marks/paper (5/5 papers), Other Agile Process Models 4.8 (5/5), Product vs process quality management 4.6 (4/5), Developing use cases 4.0 (4/5)…
  - Repeats: "Explain COCOMO II model." asked in 5 papers; "Explain software process and software engineering practices." 5; "Explain SCRUM process…" 4; "Explain the Extreme Programming Process." 4 (17 clusters).
- ✅ Totals per paper equal 100 marks, not 200: all 5 papers = 100.0. Units ≈ 20 each (21/20/19/20/20), confirming VTU's even unit weighting.

**Weak**
- 5 papers is a small base: "rising/falling" compares 2 papers with 2 papers, so treat trends as hints.
- Repeat detection is pairwise (fine for hundreds of questions; would need an index for thousands).
- Paper dates are year + exam type only, so two papers from the same year have no clear order.
- Old-scheme weighting needs `papers.scheme_year`, which nothing sets yet (the upload form could ask later).

> **Correction (found in Step 3.4):** the repeated-question numbers above were wrong. Repeat detection chained unrelated questions into big clusters (COCOMO, agile and quality-model questions in one "asked 5 times" group). Fixed in 3.4: on the same 5 papers, "Explain COCOMO II model." is asked **2** times (2025, 2026), and there are 21 real repeat clusters (top: generic process framework ×3, quality management systems ×3, requirement engineering tasks ×3).

**In simple words:** For each subject we now count which topics come up, how many marks they carry per paper, which exact questions keep repeating across years, and whether a topic is asked more or less lately. Because VTU lets you answer only one side of each OR choice, we count each OR pair once, so a paper is worth 100 marks, not 200. The result is saved, and it is recalculated automatically whenever a new paper finishes processing.

### 2.2 Shared-pool fallback
**Plan**
1. `app/analysis/pool.py` (pure, easy to test): walk the levels (1) your own papers, (2) shared papers from your college, same subject (same code + scheme), (3) same university, (4) other universities' subjects whose syllabus topics overlap ≥ 50% (TF-IDF cosine), marked "approximate", (5) none → syllabus-only. Add levels until there are at least 3 papers.
2. Privacy rule in one place: another user's paper is only ever used if it is `shared`; your own (uploaded or linked by duplicate upload) can be private. Only `done` papers count.
3. Load candidates with the service role (uploader's college comes from their profile), then filter with the pure function.
4. Level 4: other universities' questions are re-tagged against *this* subject's syllabus (keywords + TF-IDF) so the analysis uses your topics.
5. `GET /subjects/{id}/analysis` becomes per student: returns the analysis plus `pool` (level, paper count, years, approximate flag) and a human basis message, e.g. "Based on 5 papers from VTU (2024–2026)". Uses the cached university-level analysis when that is exactly the student's pool.
6. Tests for every level, the privacy rule, the message, and the endpoint; then check with a brand-new student on local Supabase.

**Built**
- `app/analysis/pool.py` (pure): levels own → college → university → approximate (other university, syllabus overlap ≥ 50%) → syllabus-only, widened until 3 papers; one privacy rule (`usable_by`: your own, or shared); human messages.
- `app/analysis/student.py`: loads candidates with the service role (uploader's college, duplicate-upload links), similar subjects at other universities (TF-IDF overlap of topic names), re-tags borrowed questions against this subject's topics, computes the analysis for the chosen papers; reuses the cached university analysis when the pool is exactly that.
- `GET /subjects/{id}/analysis` now returns the student's analysis plus `pool` {level, papers, years, approximate, similar_subject, overlap, message}.
- Tests: AI 139 (+13: every level, duplicate-upload counts as own, privacy for this and other subjects, too-few papers, low overlap ignored, syllabus-only, overlap measure, endpoint wiring/401/404, candidate parsing, re-tagging).

**Checks**
- ✅ A brand-new student with no uploads sees analysis and a basis message (local Supabase, real AI service, new test account): `pool=university papers=5`, "Based on 5 papers from VTU (2024–2026)", top topics and 15 repeats.
- ✅ Privacy: after the owner made the 2026 paper private, the same student got "Based on 4 papers from VTU (2024–2025)". No token → 401.

**Weak**
- "Same college" relies on the uploader's self-declared college (decision 0004).
- Level 4 (other universities) is tested with unit tests only: there is no second university's data yet.
- Per-student analyses (own/college/approximate pools) are computed on every request; only the university-wide one is cached.
- The minimum of 3 papers before widening is a guess (decision 0006 defaults).

**In simple words:** A student who has uploaded nothing still gets an analysis. We first use their own papers, then papers shared by classmates, then by anyone at their university, and as a last resort papers from a similar subject at another university, clearly marked "approximate". Other students' private papers are never used. The page always says what the analysis is based on, like "Based on 5 papers from VTU (2024–2026)".

### 2.3 Study-plan generator
**Plan**
1. `app/planner/core.py` (pure, no database): inputs are exams, hours per day (optional per weekday), start date, and for each subject its topic analysis, the student's confidence per topic and the repeated questions. Output: dated tasks (study / revision / pyq) with minutes and a reason, plus notes for anything that didn't fit.
2. Rules from decision 0009: priority formula, 45–90 min per topic by marks, spaced revision +1/+3/+7/+14, PYQ day(s) before each exam, interleave subjects by priority (urgency favours the nearest exam).
3. Replanning: keep done tasks, subtract the minutes already studied, plan the rest from today.
4. `POST /plans`: reads the student's exams and confidence, gets each subject's analysis (shared pool), saves one `study_plans` row per subject + its `plan_tasks` as the student (RLS). `POST /plans/{id}/replan`: deletes the student's future unfinished tasks and plans again from today, keeping completed ones.
5. Tests: budget never exceeded, revisions only after first study, nothing on or after the exam, exam tomorrow, 0 hours, 5 subjects, replan after a missed day.

**Built**
- `app/planner/core.py` (pure): priority formula, 45–90 min per topic by marks (60 in syllabus-only mode), confidence 5 = skip, revisions +1/+3/+7/+14 (never on/after the exam or on PYQ days), 1–2 PYQ days before each exam with the most repeated questions, subjects interleaved by priority × urgency, per-weekday hours, minutes already used today, minutes already studied (replan). Every task has a reason; anything that doesn't fit is listed in `notes`.
- `app/planner/service.py`: reads the student's exams and confidence (as the student), each subject's analysis from its shared pool (or every syllabus topic if there are no papers), saves `study_plans` + `plan_tasks` as the student (RLS). Replan keeps done tasks and past days, deletes future unfinished tasks, plans again from today.
- `POST /plans` {hours_per_day, hours_by_weekday?, start_date?} → plans, tasks, notes; `POST /plans/{id}/replan`.
- Tests: AI 165 (+26: budget never exceeded for 4 budgets, per-weekday hours, revisions only after first study at the right offsets, nothing on/after the exam, PYQ days with repeats, exam tomorrow, 0 hours, past exams, 5 subjects interleaved nearest-exam-first, confidence skip, 45–90 minutes, reasons, syllabus-only, replan subtracts studied minutes, used-today budget, endpoint validation/400/404).

**Checks**
- ✅ Plans respect the hours budget: local Supabase, BCS501 exam in 14 days, 2 h/day → 55 tasks (21 study, 32 revision, 2 PYQ), max 120 min on any day, nothing on/after the exam, PYQ on the 2 days before ("Most repeated: Explain COCOMO II model. (asked 5x)"), the topic rated 5/5 not studied.
- ✅ Replanning after a missed day works: with yesterday missed and one of today's tasks done, replan kept the done task and the missed ones (shown as not done), rescheduled the missed topics from today, and today stayed within 120 min. Replanning another student's plan → 404.

**Weak**
- With 62 BCS501 topics, 2 h/day for 2 weeks can't cover everything: low-priority topics end up in `notes` (the UI should show this clearly).
- No "teaching hours per topic" from the syllabus yet; minutes come from marks only.
- Replan regenerates all of the student's latest plans together (needed to share the daily hours across subjects).
- Dates use India time (IST) for "today".

**In simple words:** Given the exam date, how many hours a student has each day and how confident they feel about each topic, the planner fills each day with the most important topics first. Important means asked often, worth many marks, the student feels weak on it, and the exam is close. It adds short revisions 1, 3, 7 and 14 days after first study, and keeps the last day or two before the exam for solving past papers, especially the most repeated questions. Every task says why it's there. If a day is missed, "replan" keeps what's done and spreads the rest from today.

### 2.4 Dashboard, heatmap and plan UI
**Plan** (no sketches from the team, so a simple default layout)
1. Analysis gains a topic × paper marks matrix; plans store their "didn't fit" notes.
2. `/subjects/[id]`: basis message (+ "approximate" badge), heatmap of topics × papers (single-hue blue ramp from the dataviz guide, darker = more marks, hover tooltip on every cell, a plain table underneath for screen readers), most repeated questions with years, rising/falling topics, empty state for syllabus-only mode with an upload prompt.
3. `/subjects/[id]/setup`: exam date, hours per day, confidence slider (1–5) per topic grouped by unit; saves `exams` + `topic_confidence` directly under RLS, then calls `POST /plans`.
4. `/plan`: today's checklist (tick to mark done, with the reason), a week view, missed tasks with a "Replan" button, and plan notes.
5. Mobile-first, loading and error states, no new chart library (a heatmap is a coloured table).
6. Tests for the helpers and components; then a timed walkthrough from login to plan in the browser.

**Built**
- Analysis: topic × paper marks matrix (+ paper columns) for the heatmap; results carry a `version`, and older cached results are recomputed (bug found in the walkthrough: the cache from before the matrix showed an empty heatmap).
- Plans save their notes (skipped topics, what didn't fit) in `study_plans.basis.notes` (bug found in the walkthrough: create didn't save them).
- `/subjects/[id]`: basis message + "approximate" badge, heatmap (topics × papers, blue 100→600 ramp, every cell has a tooltip/aria-label, top 15 asked topics or "show all"), most repeated questions with years, rising/falling topics, syllabus-only empty state with an upload prompt, error state.
- `/subjects/[id]/setup`: exam date, hours per day, a 1–5 slider per topic grouped by unit (labels "New to me"…"I know this"); saves `exams` + `topic_confidence` under RLS, calls `POST /plans`, opens `/plan`.
- `/plan`: Today checklist (tick to mark done, optimistic with rollback, reason under each task), "Next 7 days" view, missed-tasks banner with Replan, plan notes; stable task order (revision, past papers, study).
- Dashboard: "Topics & plan" and "Upload a paper" per subject, "My plan" button. `/plan` needs login.
- Tests: web 85 (+26: heatmap colours/scale, trends, plan dates/missed/next 7 days/order, setup validation, setup form, plan view toggle/rollback/replan/week/notes, heatmap component); AI 168 (+3).

**Checks**
- 👤 "A classmate can go from login to a usable plan in under 3 minutes without help": **needs a real person.** Claude Code's own run in the browser as a brand-new student (home → email link → onboarding → BCS501 → heatmap → setup → plan) took **93 s**, including tool delays. To verify: give a classmate the link and a stopwatch, say nothing, and note where they hesitate.
- ✅ Heatmap, repeats, trends and basis message render for BCS501; the plan shows 2 h today with reasons; ticking a task survives a reload; mobile (375 px) layout checked.

**Weak**
- 62 topics don't fit in 2 h/day for 3 weeks: the plan shows "Plan notes (43)", which is honest but long. It may need a clearer "what you'll skip" summary.
- Range sliders: 62 of them is a lot on a phone; units are collapsible, but a "quick set" per unit would help.
- Heatmap is light-mode only (no separate dark palette yet).
- No real screen sketches from the team were used.

**In simple words:** Students now have three main screens. The subject page shows a heatmap of which topics carried marks in each past paper (darker = more marks), the questions that keep repeating, and trends. The setup page asks for the exam date, daily hours and how confident they feel about each topic. The plan page shows today's checklist with a reason for each task and the next 7 days. If they miss tasks, one "Replan" button spreads them over the coming days.

### 2.5 MVP launch to one class
**Plan**
1. Analytics: tiny PostHog sender in the web app (HTTP capture API, no new package, off unless a key is set) for signup, onboarding_done, paper_uploaded, plan_created, task_done, replan (decision 0010).
2. `/privacy`: plain-language draft privacy notice for the team to review.
3. Account deletion: `DELETE /me` in the AI service (service role): deletes private uploads (rows + files), anonymises shared uploads and announcements, then deletes the login (cascades to all personal tables). Settings page with a typed confirmation.
4. Feedback: `feedback` table (RLS: students insert their own, only admins read) + a feedback button on every page after login.
5. `docs/launch.md`: production checklist (env vars, migrations, backups, RLS tests, error monitoring, rate limits, privacy review).
6. Run every test suite.

**Built**
- Analytics (decision 0010): `lib/analytics.ts` sends signup, onboarding_done, paper_uploaded, plan_created, task_done, replan to PostHog's HTTP API, with only a random user id and small counts; off unless `NEXT_PUBLIC_POSTHOG_KEY` is set; never throws.
- `/privacy`: draft notice (what we store, who sees what, AI, deletion, where data lives, DPDP Act), marked as a draft for the team.
- Account deletion: `DELETE /me` (AI service, typed `{"confirm": "DELETE"}`) deletes private uploads (rows + files, or hands them to a classmate who uploaded the same file), then the login; the database cascades/anonymises the rest. `/settings` with a typed-DELETE confirmation; the login page then says "Your account has been deleted".
- Feedback: migration `…000007_feedback.sql` (students insert their own, can't read; admins read) + Feedback button on the dashboard and plan page.
- `docs/launch.md`: production checklist (env vars, migrations, backups, private bucket, worker, RLS tests, privacy review, monitoring, analytics, content, tests, launch-week goal).
- Tests: AI 172 (+4 deletion), web 93 (+8: analytics on/off/failure, feedback, delete confirmation/success/failure), SQL RLS +2 (feedback).

**Checks**
- 👤 "10+ real students used it" and "You have usage numbers and feedback": **need a real launch**; follow `docs/launch.md`.
- ✅ Account deletion on local Supabase: profile, exams, private paper and its file gone; shared paper kept with uploader removed; the login no longer works.
- ✅ Feedback RLS: students can send but not read feedback, and can't send it as someone else.
- ✅ All tests, lint and build.

**Weak**
- No rate limits yet (Step 4.1). No hosted error tracker (not on the allowed list); use Render/Vercel logs.
- The privacy text is a draft by Claude Code, not legal advice: the team must review it.
- Signup is detected as "account created in the last 10 minutes" at first login.

**In simple words:** The app is ready for a small trial. It can count (anonymously) how students use it once you add a PostHog key, has a plain privacy notice, lets anyone delete their account and private data with one confirmed button, and has a feedback button. `docs/launch.md` is the checklist of everything to switch on before sharing the link with your class.

---

## Phase 2 summary (Analysis and the study plan, the MVP)

**What works:** every student gets a topic-level analysis of BCS501 (heatmap, repeated questions, trends) from the best available pool of papers, and a day-by-day plan that respects their hours, skips what they know, spaces revisions and ends with past-paper practice. They can tick tasks, see the next 7 days and replan after missing a day. Analytics, privacy notice, feedback and account deletion are ready for a launch.

**How to try it locally:** start Supabase, the AI service, the worker and the web app (README), load the sample papers (`.venv/bin/python -m scripts.load_sample_papers` in `services/ai`), log in at http://localhost:3000 with any email (link in Mailpit at http://127.0.0.1:54324), pick VTU / Demo Institute / CSE / Sem 5, open BCS501 → "Make my study plan".

**What's weak:** nothing is deployed yet; no real students yet; 62 topics overflow short plans (long "notes" list); no rate limits; trends come from only 5 papers.

### 3.1 Notes sharing
**Plan**
1. Migration: `notes` gets `topic_id`, `file_hash` (unique, dedupe), `content_text`, `status`; private `notes` storage bucket (PDF/JPG/PNG, 15 MB). Students read a note's file only if they can read the note (storage policy follows notes RLS). Notes are registered by the AI service (like papers), so students can't insert rows directly.
2. Votes: one per user per note (existing unique key), +1/−1, no voting on your own note. A trigger keeps `notes.upvotes` = net score and gives the uploader +2 reputation per upvote (taken back if the vote is removed or flipped).
3. Reports use `flags` (+ `status` open/valid/rejected). Admin-only `resolve_flag()`: a valid report costs the uploader 1 reputation point and makes the note private (taken down).
4. `list_topic_notes(topic)`: notes for a topic sorted by score, with the contributor's name and reputation, applying the same visibility rule (own, or shared in your university).
5. AI service: `POST /notes` (type/size/hash check, dedupe, register, enqueue `ingest_note`); job extracts text (typed PDF or OCR) and stores an embedding for search.
6. Web: `/subjects/[id]/notes`: pick a topic, list notes by votes with contributor + reputation, up/down vote, report, open file; upload with title, unit, topic, visibility and a copyright notice to tick.

**Built**
- Migration `…000008_notes_sharing.sql`: notes get topic, file hash (dedupe), extracted text, status; private `notes` bucket (file readable only if the note is); students can't insert notes directly (only via the upload service); `register_note()` (dedupe + `ingest_note` job); vote trigger keeps the note's net score and gives the uploader +2 reputation per upvote (undone on removal/flip), no voting on your own note, votes only on notes you can see; `flags.status` + admin-only `resolve_flag()` (valid report → note taken down to private, uploader −1 reputation); `list_topic_notes()` (best first, contributor name + reputation, visibility rule applied).
- AI service: `POST /notes` (topic must belong to the subject, unit filled from the topic, type/size/hash checks, dedupe) and the `ingest_note` job (typed-PDF text or OCR, optional embedding for search).
- Web `/subjects/[id]/notes`: topic picker, notes by votes with contributor + reputation, ▲/▼ votes (click again to remove, rollback on failure), report with reasons, open file via a 5-minute signed link, upload form with a required copyright confirmation; "Notes" button on the subject page.
- Tests: SQL `notes_sharing.sql` (19 checks), AI 182 (+10), web 107 (+14).

**Checks**
- ✅ Notes appear under topics and can be voted on: student A (script, real upload + worker) shared "COCOMO II cheat sheet" on Empirical Estimation Models (text extracted: 3,380 chars); student B (browser) saw it with "Asha · reputation 0", upvoted; after reload: score 1, Asha's reputation 2 (database agrees).

**Weak**
- No admin page for reports yet: admins resolve with `select resolve_flag(...)` in SQL (the moderation page comes with announcements in 3.2).
- Reputation can't drop below what downvotes imply (only upvotes and valid reports change it, as the guide says).
- Topic list in the notes page is long (62 topics); a search box would help.

**In simple words:** Students can now share their own notes for a topic. Others see them under that topic, best-voted first, with the contributor's name and reputation, and can vote each note up or down once. A contributor gains 2 reputation points per upvote. Anyone can report a note (for example a textbook scan); if an admin agrees, it is taken down and the uploader loses a point. The same file is only ever stored once, and the text is pulled out so search can use it later.

### 3.2 Announcements and verification
**Plan**
1. Migration: `announcements.source` limited to class / notice_board / group_message / other; a post by a rep or faculty of that college is `official` straight away (trigger); bans (`profiles.banned_at`, admin `set_ban()`), banned users can't post, confirm, vote or report; admins can delete announcements; admin-only `moderation_queue()` (open reports with what was reported and how many times).
2. Keep the existing state machine: unverified → confirmed after 3 distinct students (not the author) → official via `mark_announcement_official()` (rep/faculty of the college or admin). No direct state updates.
3. AI service `POST /announcements/prepare`: reads the deadline from the title + body with dateparser (day-month-year order, future dates, India time) and lists similar recent posts in the same college (rapidfuzz) so students don't post duplicates.
4. Web: `/announcements` feed for the student's college (filter by subject, state badges, confirm button), a post form (find the deadline, edit it, see possible duplicates), "Deadlines" on the plan page (confirmed/official ones for your subjects; unverified ones shown as "unconfirmed"), `/admin/moderation` (reports: take down / reject, remove announcement, ban user).
5. Tests: SQL state machine + rep auto-official + bans + moderation; AI date parsing (DMY, words like "tomorrow", none) and duplicates; web components.

**Built**
- Migration `…000009_announcements.sql`: sources (class / notice board / group message / other); reps/faculty posts are official at once (trigger, allowed by the insert rule); bans (`banned_at`, admin `set_ban()`; banned users can read but not post, confirm, vote or report); admins can delete announcements; admin `moderation_queue()` groups open reports per item; `resolve_flag()` now resolves all reports about an item together and removes a reported announcement (author −1).
- AI service `POST /announcements/prepare`: deadline from title + body in day-month-year order (numeric dates like 12/12 first, then words like "tomorrow 5 pm" or "3rd December"; no time = 11:59 pm; never in the past; "May I…" isn't a date), and likely duplicates in the student's college (rapidfuzz ≥ 80, or ≥ 50 when the deadline day matches).
- Web: `/announcements` (post form: check → see the parsed deadline, edit it, see possible duplicates → post; feed with Unconfirmed / Confirmed / Official badges, "I can confirm this" with x/3, report; filter by subject), "Deadlines" box on the plan page (confirmed/official count; unverified shown as unconfirmed; shown even before a plan exists), `/admin/moderation` (take down / reject / ban / unban), "Announcements" on the dashboard.
- Tests: SQL `announcements.sql` (16 checks), AI 197 (+15: date parsing cases, no-date cases, duplicates incl. same-day rewording, endpoint), web 122 (+15).

**Checks**
- ✅ A deadline confirmed by 3 students shows on everyone's plan: on local Supabase, Anil posted "IA-2 for BCS501 on 12/12" (deadline read as 12 Dec 11:59 pm); after Bhavya and Chetan it was still unverified, Anil couldn't confirm his own post (403) or set the state himself (403), Divya's confirmation made it confirmed; then Esha, who never touched it, saw it under "Deadlines" on her plan.
- ✅ A reworded repost ("BCS501 IA 2 on 12th Dec") is flagged as a likely duplicate of the confirmed post.

**Weak**
- "Only confirmed/official deadlines update exams or plans": they appear on the plan page, but they don't change `exams` or move tasks automatically (a student still sets the exam date in setup). A next step could offer "Use this as my exam date?".
- 3 confirmations is easy to game with friends; reputation-weighted confirmation would be stronger.
- No in-app way to request rep status yet (an admin sets the role).

**In simple words:** Students can share deadlines like "IA-2 on 12/12". The app reads the date (in Indian day/month order) and asks the poster to check it, and warns if the same thing was already posted. A post starts as "unconfirmed"; when 3 different classmates confirm it, or a class rep posts or approves it, it becomes trusted and shows on everyone's plan. Fake or wrong posts can be reported; admins can remove them and ban repeat offenders.

### 3.3 Notifications
**Plan**
1. Migration: Telegram link fields on `notification_prefs` (chat id never writable by students; one-time link codes via `create_telegram_link_code()`, linked by the bot through `link_telegram()`); `notifications` get a unique `idempotency_key`, `status`, `channel`, `error`, `attempts`; students can only read their notifications; `claim_notifications()` (SKIP LOCKED) for the sender.
2. `app/notify/rules.py` (pure): which notifications to create at a given moment (daily plan 07:00 IST, deadline alerts −3d/−1d/day-of, newly trusted announcements), quiet-hours shifting, message text.
3. `app/notify/senders.py`: Resend email and Telegram sendMessage over httpx; switched off without keys.
4. `app/notify/service.py`: `tick()` creates due notifications (idempotent) and sends claimed ones; failures retry up to 3 times. The worker runs `tick()` every few minutes.
5. `POST /telegram/webhook` (secret header) links accounts from "/start CODE".
6. Settings: channel toggles, reminder toggles, quiet hours, Telegram link code.
7. Tests for rules, idempotency, senders, webhook; SQL tests for the new rules.

**Built**
- Migration `…000010_notifications.sql`: Telegram link (students can't set a chat id; `create_telegram_link_code()`, bot-only `link_telegram()`); notifications get a unique `idempotency_key`, `status`, `channels`, `error`, `attempts`; students can only read their own; `claim_notifications()` (SKIP LOCKED).
- `app/notify/rules.py` (pure): daily plan at 07:00 IST, deadline alerts at 07:00 on −3d/−1d/day-of, newly confirmed/official announcements (not to the author), recipients = the subject's branch+semester in that college, quiet hours, message text.
- `app/notify/senders.py`: Resend email and Telegram sendMessage over httpx (no new packages).
- `app/notify/service.py`: `tick()` = create due notifications (duplicates ignored by key) + send claimed ones over enabled channels; retry 3× every 10 min; "skipped" if no channel. The worker runs it every 5 minutes.
- `POST /telegram/webhook` (secret header): "/start CODE" links the chat and replies.
- Web Settings → Reminders: plan/deadline toggles, email/Telegram toggles, quiet hours, Telegram link code.
- README: Resend + BotFather + setWebhook steps; `render.yaml` env vars.
- Tests: SQL `notifications.sql` (17 checks), AI 214 (+17: schedule times, late/never-twice windows, recipients, quiet hours incl. overnight, text, sending/skipping/retry/give-up, webhook secret/link/bad code), web 125 (+3).

**Checks**
- 👤 "You receive tomorrow's plan on Telegram at 7 AM": **needs you** to create the bot and set `TELEGRAM_BOT_TOKEN` / `TELEGRAM_WEBHOOK_SECRET` (README → Notifications). What was checked instead: on local Supabase a real `tick()` created the daily plan, the 3-days-before deadline alert and the new-announcement message; a second tick created no duplicates; without keys all three were marked "skipped". Telegram/Resend calls were tested against mock servers.
- Bug found and fixed: saving settings used insert-or-update, which needed update permission on `user_id` (now granted; RLS still pins it to you, with a test).

**Weak**
- Web push isn't built (needs `pywebpush` approval + VAPID keys).
- Email needs the recipient's address from the Auth admin API for each message (fine at class size).
- The worker must be running for any notification to go out.
- Telegram linking works through a webhook, so local testing needs a tunnel (or a polling mode, not built).

**In simple words:** StudyPilot can now remind students. At 7 AM it sends today's plan; it warns 3 days before, 1 day before and on the morning of a trusted deadline; and it tells the class when an announcement becomes confirmed. Messages go by email and/or Telegram (students link Telegram with a short code), never during their quiet hours, and never twice. It switches on as soon as you add the Resend and Telegram keys.

### 3.4 Answer-format guides and search
**Plan**
1. Migration: full-text search columns (generated `tsvector` + GIN index) on questions, notes and syllabus topics; `example_answers` (for a question or a topic; only reps/faculty/admins add them; readable like the question; votes keep a score); `search_content()` runs **as the student** so RLS hides private papers/notes, combining full-text rank with embedding similarity when a query embedding is given; filters by subject, unit and type.
2. AI service `GET /search?q=&subject_id=&unit_no=&type=`: embeds the query (if the model is on) and calls `search_content` with the student's token.
3. Web: rule-based answer guides (command word + marks → structure; from the architecture's table), shown next to questions; `/search` page with filters and sources (paper year, uploader, votes); `/questions/[id]` with the guide and example answers (votes; reps/faculty can add).
4. Tests: template selection, search ranking basics ("cocomo" → COCOMO questions and notes first, private notes hidden, filters), example-answer rules.

**Built**
- Migration `…000011_search_answers.sql`: generated full-text columns + GIN indexes on questions, notes (title weighted above text) and topics (name + keywords); `example_answers` (question or topic; only reps/faculty/admins add; readable like the question; author edits/deletes; votes keep a score); `search_content()` runs as the student (RLS hides private papers/notes), ranks full-text (shorter, focused text higher; well-voted notes higher) plus embedding similarity when given, filters by subject/unit/type.
- AI service `GET /search?q=&subject_id=&unit_no=&type=`: adds the query embedding when the model is on; calls the search with the student's token.
- Web: `lib/answer-guide.ts` (command word + marks → structure, per the architecture table: define, differentiate, illustrate, numerical, short note, list, explain), shown on search results, repeated questions and question pages; `/search` (filters, one ranked list, source: paper year / uploader / votes / syllabus); `/questions/[id]` (guide + example answers with votes; reps/faculty can add); "Search" on the dashboard.
- **Bug fix (Step 2.1):** repeat clusters no longer chain (each question must match the cluster's first question), questions on different topics are never repeats, and similarity needs the same key words *and* a similar overall question (analysis version 3, so cached results are recomputed).
- Tests: SQL `search.sql` (13 checks), AI 222 (+8 incl. two repeat regressions), web 143 (+18).

**Checks**
- ✅ Searching 'cocomo' returns the right questions and notes (local Supabase, 5 real papers + a shared note, embeddings on): Explain COCOMO II model. (2025), Explain the COCOMO II model. (2026), the topic "Empirical Estimation Models", and "COCOMO II cheat sheet" (notes by Asha). A private note with "COCOMO" in it never appears for another student (SQL test). "how to estimate software cost" (no shared keyword) still finds estimation questions through embeddings.
- ✅ Answer guide shown on the question page ("Explain (10 marks)" → 5 steps).

**Weak**
- No real senior/topper example answers yet (the build guide's "you do first"); the feature waits for reps/faculty to add them. Images in example answers are not supported yet (text only).
- Search has no rate limit yet (Step 4.1) and no typo tolerance ("cocmo" finds nothing).
- Guides are rules, not personalised; numerical detection only knows a few patterns.

**In simple words:** Next to every question students now see how to structure the answer, based on its command word and marks: for example, a 10-mark "explain" gets introduction, 6–8 points, a diagram, an example and a conclusion. Class reps and faculty can add model answers that others vote on. A search page finds questions, notes and syllabus topics in one list, showing where each came from, and it understands meaning as well as exact words. While testing search we also found and fixed a bug that had grouped unrelated questions as "repeats".

---

## Phase 3 summary (Community and reminders)

**What works:** students share notes per topic with votes, reputation and reporting; post deadlines that become trusted after 3 confirmations (or a rep) and then show on everyone's plan; get a 7 AM plan and deadline reminders by email/Telegram (once keys are added); and search questions, notes and topics with answer-format guides next to every question. Admins moderate reports and can ban abusers.

**How to try it:** as in Phase 2, plus open BCS501 → Notes, the dashboard's Announcements and Search, Settings → Reminders, `/admin/moderation` (admin role).

**What's weak / needs you:** Telegram + Resend keys (and a public URL for the bot webhook), web-push approval (`pywebpush`), senior example answers, rep role assignment, real usage by a class; no rate limits yet (Step 4.1).

### 4.1 Security and privacy hardening
**Plan**
1. Catalog check: every table in `public` must have RLS on (fails the test if someone adds a table without it).
2. Extend the two-user test to every private table (exams, topic_confidence, study_plans, plan_tasks, notifications, notification_prefs, votes, flags, feedback, paper_uploads, confirmations): read, insert-as-other, update and delete of the other student's rows.
3. Rate limits (decision 0013): `rate_events` + `hit_rate_limit()` for AI-service endpoints (429 + Retry-After) and triggers for direct inserts (PostgREST turns `PT429` into HTTP 429).
4. Uploads: strip PDF metadata and photo EXIF before processing (stored file replaced); redact USNs, phone numbers, emails and "Name:" fields from shared question/note text.
5. Signed URLs: note files already use 5-minute links; papers are never served to students.
6. Dependency audit: `npm audit` and an OSV query for the Python packages; fix what's found.
7. `docs/security.md`: what is protected and how.

**Built**
- Migration `…000012_rate_limits.sql`: `rate_events` (no student access), `hit_rate_limit()` (service role only, per student and action, advisory lock so parallel calls can't slip past), and insert triggers that refuse with HTTP 429 past the daily limit: announcements 10, reports 30, confirmations 60, feedback 10, example answers 30.
- AI service `app/ratelimit.py`: papers and notes 20/day, plans 30/day, search and analysis 120/hour, announcement checks 60/hour; past the limit -> 429 with `Retry-After` (the web app shows the message).
- `app/privacy.py`: PDF author/creator/XMP and photo EXIF removed (rotation applied first, PNG text chunks too) and the stored copy overwritten, before a paper or note is processed; USNs, Indian mobile numbers, emails and labelled fields (Name:, USN:, Roll No: ...) become `[removed]` in saved question and note text.
- Note files are only reachable through 5-minute signed links; paper files are never served to students.
- `supabase/tests/security.sql` (11 checks); `docs/security.md`.
- Tests: SQL `security.sql`; AI 248 (+26: rate limits, redaction, metadata, a pipeline test with a planted name and author); web 143.

**Checks**
- ✅ Every table in `public` has RLS on (25 tables; the test fails for any new table without it).
- ✅ Two-user test on all 10 private tables: A cannot read, change or delete B's rows, or create rows in B's name (also confirmations); logged-out visitors get nothing.
- ✅ Rate limits: the 11th announcement in a day is refused with 429; `hit_rate_limit` through the real local API answers true, true, false; the anon key is refused.
- ✅ Redaction changes none of the 109 real BCS501 questions; parser still 109/109.
- ✅ Dependencies: `npm audit` 0 vulnerabilities; 66 Python packages vs OSV: 0 known advisories. No keys in git (only `.env.example` files).
- All 8 SQL suites, ruff, pytest, web lint/typecheck/tests/build pass after a fresh `supabase db reset`.

**Weak**
- Handwritten names in photos stay in the image (only text and metadata are cleaned); names without a label are not detected.
- Limits are fixed numbers in code (decision 0013); no admin screen to change them.
- A request that fails validation still counts against the limit.
- No external penetration test; the production Supabase project's settings (Auth rate limits, email confirmation) must be checked when it is created (needs you).

**In simple words:** We checked that every table is locked down and that one student can never see or change another student's private data, across every private table. Students now hit polite limits (for example 20 uploads a day) so nobody can flood the system. Before a shared paper or note is used, the system wipes hidden file details such as the author's name or a photo's GPS location, and blanks out USNs, phone numbers and emails in the text. Package checks found no known security holes.

### 4.2 Optional AI layer
**Plan**
1. Decision 0014: three switches (server provider, admin kill switch, student setting), providers `ollama` + Claude API (SDK needs approval), cache, 20/day, redaction.
2. Migration: `ai_prefs` (owner RLS: ai_features, never_send_content, both default off), `app_flags` (kill switch; read by all, admins change), `llm_cache` (service role only).
3. `services/ai/app/llm/`: `complete()` wrapper (switch checks, redaction, cache, limit, provider errors → None), providers, prompt builders and pydantic-checked parse fallback.
4. `POST /ai/{feature}` for plan explanation, topic explanation, search answer with citations, example answer; each returns `{available: false, reason}` when AI is off so the UI keeps the deterministic content.
5. Pipeline: when validation fails, try the LLM once (unless the uploader opted out); keep 'review' if still invalid.
6. Web: Settings → AI features (two toggles), "Ask AI" buttons only when on, admin kill switch.
7. Tests: AI off changes nothing; limits; kill switch; cache; redaction in prompts; invalid JSON keeps review; RLS on the new tables.

**Built**
- Migration `…000013_ai_layer.sql`: `ai_prefs` (owner-only RLS; AI features and "never send my content", both off by default), `app_flags` (the `ai` kill switch: everyone reads, only admins change), `llm_cache` (service role only).
- `services/ai/app/llm/`: `complete()` checks, in order, the server provider, the kill switch, redaction (`redact()` from 4.1), the cache (SHA-256 of provider + model + prompt), and the 20/day student limit, then calls the provider. Every "no" becomes a readable reason; a failing model never breaks a request. Providers: Ollama (REST) and the Claude API through the official `anthropic` SDK (lazy import; **not installed — needs your approval**, until then it counts as AI off).
- `POST /ai/plan-explanation | topic | search-answer | example-answer` and `GET /ai/status`. The search answer is built only from the sources found for the student (RLS applies) and cites them as [n]; with no sources it says "I don't know from the available sources." without calling the model.
- Parsing fallback: when the regex result fails validation, one JSON attempt (pydantic + the same `validate()`); still invalid → 'review'. Skipped for uploaders who chose "never send my content".
- Web: Settings → AI features; "Ask AI" buttons on the plan, question and search pages, shown only to students who turned AI on; admin kill switch on `/admin/moderation`.
- Tests: SQL `security.sql` (+5: ai_prefs two-user, kill switch admin-only, cache hidden); AI 283 (+35); web 152 (+9).

**Checks**
- ✅ Turning AI off changes nothing except the optional features: with the provider off, all 248 earlier AI tests pass unchanged, the parser is still 109/109, and every AI endpoint answers `available: false` with a reason while the page keeps its deterministic content.
- ✅ Limits and kill switch work (live on local Supabase with a stand-in model): not opted in → refused; opted in → answer; same request → served from the cache without calling the model; admin switch off → refused; 21st request of the day → refused; provider off → refused.
- Real model output was not tested: no Ollama install or API key here (needs you).

**Weak**
- Answer quality is unmeasured until a real model is connected; prompts may need tuning.
- The `anthropic` package needs approval before the hosted provider can run; Ollama needs installing for local use.
- Cached answers are shared between students for identical prompts (fine for syllabus/question prompts; plan prompts differ per student).
- No streaming: long answers arrive in one piece after a few seconds.

**In simple words:** We added optional AI helpers: a plain-words explanation of your week, "explain this topic simply", a written search answer that cites where each fact came from, and an example answer for a question. They are off unless the server has a model, the admins haven't pulled the kill switch, and the student turned them on. Each student gets 20 a day, repeated questions are answered from a cache, and names, emails and USNs are stripped before anything is sent. With AI off, the app works exactly as before.

---

## Phase 4 summary (Security and the optional AI layer)

**What works:** every table has RLS and a two-user test covers every private table; rate limits answer 429; shared files lose their metadata and shared text loses USNs, phones and emails; optional AI helpers (off by default, 20/day, cached, with a kill switch) that never replace the deterministic features.

**What's weak / needs you:** a real model (Ollama install, or an API key plus approval for the `anthropic` package), checking the production Supabase settings, an outside security review before a wide launch.

### 5.1 College knowledge base and assistant
**Plan**
1. Decision 0015 (admins keep documents, "I don't know" rule, demo data for the fictional seed college).
2. Migration: `kb_documents` (college, title, source URL, text, last updated, verified by; admins write, own college reads), `kb_chunks` (text, full-text, embedding); a trigger queues re-indexing on every change; `kb_search()` (hybrid, runs as the student, includes confirmed/official announcements).
3. Worker job `ingest_kb_document`: redact, chunk, embed, replace chunks.
4. `POST /assistant/ask`: retrieve, keep only relevant hits, answer from them with citations (title + last updated); none → "I don't know" + who to ask; AI on → written answer from the same sources.
5. Web: `/admin/knowledge` to add/update documents; `/assistant` chat page linked from the dashboard.
6. Eval: 30 questions (24 answerable, 6 not) on the demo documents; script reports accuracy and the "I don't know" rate (dev/test split).
7. Tests: chunking, relevance rule, answer extraction, endpoint (known / unknown / AI), RLS (other college can't read).

**Built**
- Migration `…000014_college_assistant.sql`: `kb_documents` (admins write, students read their own college's), `kb_chunks` (full-text + embedding, readable only through a readable document); triggers record the admin as `verified_by` and queue re-indexing on every change; `kb_search()` runs as the student (any query word, ranked, plus embeddings) and includes confirmed/official announcements only.
- `app/assistant/`: chunking (~700 chars, paragraph/sentence aware, "Dr." doesn't end a sentence), the relevance rule and "who to ask", the `ingest_kb_document` worker job (redacts phones/emails first), `ask()` shared by the API and the eval.
- `POST /assistant/ask` (60/hour): answers from the best source sentences with citations (title + last-updated date + link); nothing relevant → "I don't know" + who to ask; students with AI on get a written answer from the same sources, and the model's own "I don't know" is passed through.
- Web: `/assistant` ("Ask the college" on the dashboard), `/admin/knowledge` (add/edit documents, indexing status).
- Eval: `scripts/eval_assistant.py` + 30 questions (24 answerable, 6 not) on DEMO documents for the fictional seed college (`tests/fixtures/kb_demo/`).
- Tests: SQL `assistant.sql` (10 checks); AI 299 (+16); web 162 (+10).

**Checks**
- ✅ Eval accuracy is reported (search mode, no model, after a fresh reset): **25/30 (83%)**. Dev half (used to fix one bug) 15/15; **held-out test half 10/15 (67%)**. Answerable 20/24; "I don't know" 5/6.
- ⚠️ Unknown questions get "I don't know", not a guess: 5 of 6. The miss: "Who is the head of the mechanical department?" answered with the CSE head (most words matched). Not tuned away, because that question is in the test half.
- ✅ In the browser (local stack): "When do the semester end exams start?" → "…start on 14 December 2026" with two dated sources; "What is the Wi-Fi password?" → "I don't know… Please ask the college office or your class rep."
- ✅ A student of another college cannot read or search the documents (SQL test).

**Weak**
- Test misses: paraphrases ("apply" vs "Applications", "how long" vs "within 7 days"), a shared generic word pulling in the wrong document ("fee" → hostel fee for a revaluation-fee question), and the topic swap above. Ideas: stemming, ranking relevant hits by key-word coverage, an "unseen distinctive word" check; measure on new questions.
- Only demo documents; real accuracy needs your college's documents and new questions written by someone else.
- No PDF upload for documents yet (paste text). With AI on, answer quality is unmeasured.

**In simple words:** Students can now ask college questions ("When do exams start?") and get an answer taken only from documents an admin has added, with the document name and date shown. If the answer isn't in them, the assistant says "I don't know" and suggests who to ask instead of guessing. On a 30-question test with sample documents it got 25 right; on the 15 questions we didn't tune on it got 10, and it guessed once when it should have said "I don't know".

---

## Phase 5 summary and the whole build

All 21 build-guide steps are built and tested. Everything runs locally (database, AI service, worker, web app) with AI off by default.

**Everything that needs you (one list):**
1. **Accounts and keys:** Supabase dev + prod projects (then `supabase db push`, run `seed.sql`, check Auth settings), Render (AI service + a background worker), Vercel; optionally Google login, PostHog, Resend (email), Telegram bot.
2. **Optional AI:** install Ollama for local use, and/or create an API key with a monthly spend limit and approve the `anthropic` Python package (not on the allowed list).
3. **Approvals:** `pywebpush` if you want browser push notifications.
4. **Real data:** 2 unseen BCS501 papers with topic labels (honest accuracy), 3-5 real scans/photos, senior example answers, your college's public documents for the assistant (and who keeps them updated), plus 30 new assistant questions written by someone who hasn't seen the docs.
5. **People:** assign class reps/admins, a classmate timing test, launch to one class (`docs/launch.md`).
6. **Reviews:** privacy page text, `docs/decisions/0006`-`0015`, `docs/security.md`.

### 5.1 follow-up: assistant tuning pass
**Plan**
1. Freeze a new 20-question held-out set (15 answerable, 5 unknown) and commit it before any code change (commit 13dc109), with its baseline; the eval prints only totals for it so its misses can't steer tuning.
2. Fix the causes of the 5 misses on the original 30 (which are now all tuning data): word forms, synonyms, branch names, ranking, answer-sentence choice.
3. Unit-test each rule, then score the held-out set once.

**Built**
- `app/assistant/answer.py`: a light stemmer ("examinations" = "exams", "applications" ~ "apply"; prefix matches only for 5+ letters, so "exam" ≠ "example"); a small synonym map ("timings" ~ open/hours, "needed" ~ required, "start" ~ begin); a branch rule (a question naming mechanical/CSE/ECE/... is never answered from text about a different branch); relevant hits ranked by key-word coverage, then the best single sentence, then search score; the answer sentence weights rarer words higher.
- Tests: AI +6 (305 total).

**Checks**
- ✅ Held-out set (never tuned on): **15/20 (75%) before → 18/20 (90%) after**; answerable 12/15 → 14/15; "I don't know" 3/5 → 4/5 (guesses 2 → 1).
- Original 30 (now tuning data, so optimistic): 25/30 → 30/30.

**Weak**
- Still 1 guess in 5 unknowns on the held-out set; the synonym map and branch list are hand-made; all questions were written by the same person who built the system. Real numbers need your college's documents and questions written by someone else.

**In simple words:** We made the assistant better at matching different forms of a word ("exams" and "examinations"), common student phrasing ("timings" for opening hours), and branch names, so it no longer answers a mechanical question with a CSE fact. To keep the score honest we wrote 20 new questions first and never tuned on them: it went from 15 to 18 right out of 20, and guessed on an unknown question once instead of twice.

### Final re-check (29 Nov 2026)
- ✅ Git clean and pushed; CI green on every recent commit; no keys in the repo; the web app only has public `NEXT_PUBLIC_` values.
- ✅ Fresh `supabase db reset`: 14 migrations, 9 SQL suites (161 checks) and the two-worker test pass; 31/31 tables have RLS.
- ✅ AI service: ruff, 306 tests; parser 109/109; unit tagging 98.2%; assistant 30/30 tuning set, 18/20 held-out — **the same with embeddings off** (how the free Render image runs).
- ✅ Production Docker image (Python 3.11) builds, `/health` OK, 401 without login, runs as non-root, Tesseract inside.
- ✅ Web: lint, types, 164 tests, production build; `npm audit` and the 66 Python packages: 0 known vulnerabilities.
- ✅ Live in the browser as a new student: login → onboarding → dashboard (AI service connected) → BCS501 analysis from 5 real papers through the real worker → plan → search → settings (AI on; with no model it says "AI is not set up" and keeps the normal content) → assistant.
- Fixed during the re-check: (1) a deleted college document left a re-index job that failed and retried; now skipped quietly (test added). (2) On the assistant page, a question typed before the page finished loading was lost; the form now also works as a plain form (`/assistant?q=…`) (tests added). (3) `render.yaml` lacked `EMBEDDINGS=off` and the optional AI variables.
- Your step-by-step list: `docs/YOUR-CHECKLIST.md`.

### Visual pass (user's change requests #1–#7, `docs/CHANGE-REQUESTS.md`)
**Plan**
1. Logo (#6): the chosen "book and path" mark as an SVG component, plus regenerated favicon, apple icon and PWA icons (normal + maskable); black and white only.
2. Theme (#7): our own small light/dark switch (no new package): a pre-paint script reads the saved choice or the device setting, a sun/moon button flips it and saves it.
3. Top bar (#1, #4): one shared header on every signed-in page (logo, My plan, Announcements, Search, Ask the college with icons, theme button, log out; icons-only on phones). Dashboard: heading on its own row, the four destinations as large icon tiles with a one-line description.
4. Notes (#2): "Browse notes" and "Share your notes" tabs; browsing first.
5. Repeated questions (#3): cards with an "Asked N×" badge, year chips, unit/topic tag, numbered answer steps, link to the question.
6. Announcements (#5): list first with tabs and status badges; the form opens from "+ Post a deadline".
7. Tests for each, every page checked in the browser in both themes, then commit and push.

**Built**
- Logo (#6): `components/brand/logo.tsx` (book + rising dotted path, white on black; thin light outline in the dark theme) and `scripts/make_icons.py`, which draws `app/icon.svg`, `favicon.ico`, `apple-icon.png` and the PWA icons (192, 512, maskable 512) from the same shapes. Manifest theme colour is now black.
- Theme (#7): `lib/theme.ts` (saved choice → device setting), a pre-paint script via `next/script` (no flash), `components/theme/theme-toggle.tsx` (sun/moon, remembered per device). No new package.
- Top bar (#1): `components/nav/site-header.tsx` on every page: logo, My plan / Announcements / Search / Ask the college with icons (labels from laptop width up, icons only on phones), theme switch, log out; signed-out pages get just the logo and the switch.
- Dashboard (#4): heading on its own row, the four places as big icon tiles with a one-line hint (2×2 on phones, 4 across on laptops), a "Subjects" heading.
- Notes (#2): "Browse notes" and "Share your notes" tabs (plain links, so they work before the page script loads); browsing first; "Share notes for this topic" shortcut.
- Repeated questions (#3): `components/analysis/repeated-questions.tsx`: "3× asked" badge (solid for 3+, outlined for 2), unit-coloured topic tag, year chips, numbered answer steps, title links to the newest copy of the question. Uses `topic_id` and question ids the analysis already returned.
- Announcements (#5): "Announcements from your class" list first; All / subject tabs; "+ Post a deadline" opens the form; cards with a calendar-style date block (dashed while unconfirmed), coloured status badges for both themes, friendlier empty state.
- Fixed while checking: deadline times differed between server ("am") and browser ("AM"), a React hydration error; dates are now formatted by hand in India time with fixed English names.
- Tests: web 180 (+16: theme logic and pre-paint script, toggle, header, tiles, cards, tabs, date formatting).

**Checks**
- ✅ Every changed page looked at in the browser in the black and the white theme, and at phone size (375 px); the theme choice survives page changes; no console errors from the app.
- ✅ Lint, types, 180 tests, production build.

**In simple words:** The app now has a real logo (an open book with a rising path, black and white, no letters), a top bar with icons on every page, a white/black theme switch that remembers your choice, big tiles on the dashboard, clearer Notes and Announcements pages (look first, post/share in their own place), and much more eye-catching repeated-question cards.

### Major changes #8–#10 (user's change requests, `docs/CHANGE-REQUESTS.md`)
**Plan**
1. #10 Subject catalogue: CN (BCS502), TOC (BCS503), UNIX (BCS515C, elective) and RMIPR (BRMK557) with their 5 units and topics taken from the syllabus PDFs in `docs/sources/` (`supabase/catalogue/cse-5th-sem.sql`, idempotent, also run once on the live project after the user checks the topic list). Subjects get `kind` (core / elective) and `elective_group`.
2. #10 Student subjects: `student_subjects` (owner-only RLS); a new onboarding step "These are your subjects" (core ticked, electives to choose); the dashboard, plans and announcements use the student's own subjects.
3. #8 Announcements: a `kind` (deadline, test, class cancelled / holiday, event, notice; date optional except for deadlines and tests); up/down votes (`announcement_votes`, one per student, changeable) replace confirmations; 5 upvotes → confirmed, ≥3 downvotes and more down than up → disputed (off plans); rep/official posts trusted at once. Decision 0011 updated.
4. #9 Study for exam: `/study` replaces plan setup and My plan (old URLs redirect): pick subject → exam date and hours → confidence → plan with today first; a topic page per topic (why it matters, past questions from that topic most-repeated first with years and answer steps, when it's planned, notes, AI explain if on).
5. Tests for every part (SQL two-user tests for the new tables, AI service, web), browser check in both themes, commit and push.

**Built**
- #10 Subjects: migration `…000016` adds `subjects.kind` / `elective_group` and `student_subjects` (owner-only RLS, only your university's subjects). `supabase/catalogue/cse-5th-sem.sql` loads CN (BCS502, 47 topics), TOC (BCS503, 29), UNIX (BCS515C, elective PE-1, 72) and RMIPR (BRMK557, 56) from the syllabus PDFs; the topic list for checking is `docs/sources/topics-to-check.txt`. Setup is now two steps; step 2 "These are your subjects" ticks the core subjects and asks for the elective; the dashboard, Study for exam and Announcements use each student's own list ("Change my subjects" on the dashboard).
- #8 Announcements: `…000015` adds the `disputed` state; `…000016` adds `announcements.kind` and turns confirmations into ↑/↓ votes (`value` ±1, change or remove your own); a trigger recounts after every vote: 5 up → confirmed, ≥3 down and more down than up → disputed. "Post an update" with a type (deadline, test/exam, class cancelled/holiday, event, notice); date needed only for deadlines and tests; cards show the type and ↑/↓ counts. Decision 0011 updated.
- #9 Study for exam: `/study` (pick a subject with countdown and progress; today's tasks across subjects), `/study/[subject]/setup` (exam date, hours, confidence), `/study/[subject]` (when to study + every topic with dates, time, sessions and revisions), `/study/[subject]/topics/[topic]` (marks per paper, papers asked, trend; past questions most-repeated first with years, marks and answer steps; planned sessions; notes; AI explain if on). "My plan" became "Study for exam"; `/plan` and `/subjects/[id]/setup` forward there.
- Tests: web 199 (+19: subject choice, study helpers, votes and trust rule, kinds, renamed nav); SQL announcements 33 checks (5-upvote rule, switching/removing votes, disputed, kinds), security covers `student_subjects`; AI 306 unchanged.

**Checks**
- ✅ In the browser as a new student: setup step 1 → step 2 (4 core subjects ticked, UNIX as elective) → dashboard with the 5 subjects → Study for exam → SE exam on 21 Dec → plan (exam in 21 days, today's tasks, 88 sessions, topics with dates) → topic page (4.6 marks/paper, asked in 4/5, falling; "Asked 3×" question first; planned sessions) → announcement upvote saved (↑1, 1/5) → posted a "Class cancelled" update.
- ✅ Lint, types, 199 web tests, production build; 306 AI tests, parser 109/109; all 9 SQL suites + concurrency.
- Needs you: check the new topic list, then update the live database (`docs/YOUR-CHECKLIST.md`). New subjects have no past papers yet, so their plans use the syllabus only until papers are uploaded.

**In simple words:** Students now pick their own subjects when they sign up (the semester's subjects are preloaded, they just choose their elective). Announcements can be any class update, and classmates press ↑ or ↓ to say whether it's true; 5 ups make it trusted, a clear majority of downs marks it disputed. "Study for exam" is the one place to plan: pick a subject, enter the exam date, and get what to study and when, with the past-paper questions for every topic.

### Change requests #11–#12: choose your AI; announcements in Ask the college
**Plan**
1. #11 Decision 0016: "Standard (no AI)" or "AI with my own key". The AI only writes and explains (Ask the college, search answers, explain simply, example answers, plan text); marks, repeats and plans stay calculated.
2. Keys: `llm_settings` (owner can read the safe columns and switch back to standard) + the key itself in **Supabase Vault** (encrypted). Save/read/delete only through service-role functions; never sent back to the browser; deleted with the account.
3. Providers: a fixed list (OpenAI, Google Gemini, Groq, OpenRouter, DeepSeek, Mistral through the OpenAI-compatible API; Claude through the `anthropic` SDK). No custom URLs (so the server can't be pointed at internal addresses). "Test key" makes one tiny call before saving; limited to 5 tests an hour per student.
4. Per-student AI: own key → their provider (still redacted, still behind the admin kill switch, sanity limit 200/day); otherwise the server provider (if any) as before.
5. #12 Ask the college also uses unconfirmed announcements, tagged "Unconfirmed: check before relying on it", ranked after documents and trusted posts; disputed ones never.
6. Tests (SQL: Vault key unreadable by students, functions service-only; AI service; web), browser check, push, then the live database.

**Built**
- Migration `…000017_own_ai_keys.sql`: `llm_settings` (students read provider/model/last 4 and can switch mode; no key, no secret id) + Vault storage through `save_llm_key` / `get_llm_key` / `delete_llm_key` (service role only); the Vault secret is deleted with the key or the account. `kb_search` returns each announcement's trust level and includes unconfirmed (not disputed) posts.
- AI service: `app/llm/providers.py` (fixed provider list; OpenAI-compatible adapter; Claude via the SDK with clear errors; keys never in messages); `app/llm/router.py` (`GET /llm/providers`, `POST /llm/key` test-then-save, `DELETE /llm/key`; 5 tests/hour); `choose_provider` picks the student's key or the server's AI; own-key cap 200/day. Assistant ranks verified sources first and labels unconfirmed ones (also for the AI).
- Web: Settings → "Which AI should StudyPilot use?" (standard / own key; provider, model, key, Test & save; shows only "key ending 1234"; switch back keeps the key; Remove deletes it); "Ask AI" buttons also appear with an own key; Ask the college tags unconfirmed sources.
- Decision 0016; `anthropic` added to the approved list and `requirements.txt`.
- Tests: SQL `own_keys.sql` (17 checks), `assistant.sql` updated to the new rule; AI 330 (+24); web 207 (+8).

**Checks**
- ✅ Real round trip with a deliberately fake key: Groq refused it, the student saw "The provider rejected this key. Check it was copied fully.", nothing was stored (0 settings rows, 0 Vault secrets) and the key appears in no server log.
- ✅ Ask the college answered "Is the library open till 10 pm during exams?" from an unconfirmed post, marked, with the verified library document as the second source; assistant evals unchanged (30/30, held-out 18/20).
- Not testable here: a real working key (needs your own account with a provider).

### Account menu in the top bar (user request, 30 Nov)
- The dashboard's bottom links (Settings, Change college/branch/semester, Privacy, Feedback) plus "My subjects" and Log out moved into one **account menu** (person icon, top right, every signed-in page). It closes on choosing an item, Escape or clicking elsewhere; "Send feedback" opens the form inside the menu. Tests: web 211 (+4). Checked in the browser.

### Change requests #13–#15: adaptive plans, AI tutor, built-in AI (teacher's feedback, 1 Dec)
**Plan**
1. #15 Built-in AI: a third choice in Settings ("StudyPilot AI"): the server's own key for a free-tier provider (Groq / Gemini / any listed provider, set on Render as `LLM_PROVIDER` + `LLM_API_KEY`). `llm_settings.mode` gains `builtin`; students can pick it themselves; 20 uses/day; the admin kill switch still applies. Without a server key the option says "not set up yet".
2. #13 Check-ins: ticking a study/revision task asks "How long did it take?" and "How well do you understand it now? (1–5)" (skippable). New owner-only tables `task_checkins` and `topic_checks` (quick-check scores).
3. #13 Learner model (`app/learner/model.py`, formulas only): pace = weighted average of actual ÷ planned minutes (0.5×–2×); topic difficulty = median of all students' ratios, only from 3+ students (aggregate function, no one's rows exposed); mastery per topic from confidence, latest understanding rating and latest quick-check score; level = starting / getting there / exam-ready.
4. #13 Planner: minutes × pace × difficulty; priority uses mastery; revision gaps by mastery (low: +1/+2/+5/+10, mid: +1/+3/+7/+14, high: +2/+7/+14); low understanding after studying adds one more session; revisions of topics already studied are kept on replan (fixes their loss). Each check-in replans automatically; reasons say why ("you usually need 1.5× longer").
5. #13 Topic page: "Your progress" (mastery, level, pace) and "Check yourself" (3 past questions, self-marked → `topic_checks`).
6. #14 AI Tutor: `/tutor` chat per subject/topic (`tutor_chats`, `tutor_messages`, owner-only RLS, deletable) that explains at the student's level, asks a check question and re-explains differently when the answer is wrong (results feed mastery). One-click "Answer & explain with AI" on topic-page questions and question pages → exam answer sized to the marks + explanation at your level + a check question, with "Continue in chat". Without AI: the answer steps, example answers and notes, plus how to turn AI on. Only question/topic text and level numbers go to the AI.
7. Tests for every part (SQL two-user tests for the 4 new tables, AI service, web), browser check, push, then the live database (with your OK).

**Built**
- Migration `…000018_adaptive_learning.sql`: `llm_settings.mode` gains `builtin` (students can create their own row for standard/built-in; "own key" still needs a key saved by the AI service); owner-only `task_checkins` (a check-in can only point at your own task), `topic_checks`, `tutor_chats`, `tutor_messages`; `topic_difficulty()` returns only the median time ratio per topic from 3+ students; insert limits. Students who had "AI features" on were moved to built-in AI.
- AI service: `app/learner/` (model formulas, loading, `GET /learner/profile`, `POST /learner/checkin` saves + ticks done + replans, `POST /learner/check`); planner uses pace × difficulty for minutes, mastery for priority, level-based revision gaps, one extra session after a 1–2 rating, and now keeps revisions of studied topics on replan; `app/tutor/` (`POST /tutor/explain`, `POST /tutor/message`, level-styled prompts, [CORRECT]/[PARTLY]/[WRONG] verdicts saved as quick checks); built-in AI = any listed provider with the server's `LLM_API_KEY`.
- Web: Settings has three choices (Standard / StudyPilot AI (built-in) / own key; says when the built-in AI isn't switched on yet); ticking a plan task opens "How long did it take? / How well do you understand it now?" (or "Just tick it"); topic page shows "Your progress" (mastery, level, pace and difficulty notes), "Answer & explain with AI" on every question, "Check yourself" and a tutor link; question page has the one-click explain; new `/tutor` page (chats list, subject/topic picker, starters, verdict labels, delete chat) and "AI Tutor" in the top bar and dashboard tiles.
- Decision 0017; security notes section 9; README, `.env.example` and `render.yaml` list `LLM_API_KEY`.
- Tests: AI 380 (+50), web 232 (+15), SQL `adaptive.sql` (19 checks) plus `own_keys.sql` updated to the new insert rule; all 11 SQL suites and the concurrency check pass on a clean database.

**Checks**
- ✅ In the browser as a new student: plan for BCS501 → ticked "Extreme Programming" → said "Much longer" (180 of 90 min) and "2 · Shaky" → message "It took longer than planned… one more session and earlier revisions"; the replanned topic got an extra 45 min (30 + 15) and revisions at +1/+2/+5/+10 days ("just starting") instead of +1/+3/+7/+14. Topic page: 17% "Just starting" → "Check yourself" (2 answered, 1 partly) → 50% "Getting there". Settings: chose built-in AI. Tutor and one-click explain: with no AI model on this Mac, both show "StudyPilot's built-in AI is not set up on this server yet…" and keep the message.
- Found and fixed in the browser: the tutor's auto-scroll returned a Promise in new browsers (React error).
- Not tested here: a real AI answer (needs a provider key: your Render step). The tutor's prompts and its check-question loop are covered by tests with a fake model.

**In simple words:** The plan now learns from each student. After each session they say how long it took and how well they understood it; a slow student's topics get more time, a fast student's less, weak topics come back sooner, and a topic they're still shaky on gets one more session, all by formulas, with the reason shown. Each topic page shows how well they know it and has a quick self-check. The new AI Tutor explains at the student's level (simple with examples for beginners, short and exam-focused for strong students), asks a question to check, and explains differently if the answer is wrong; one click on any important question gives an exam answer plus an explanation. Students choose: no AI, StudyPilot's free built-in AI, or their own key.

### Load the new 5th-sem papers (user request, 3 Dec)
**Plan**
1. Source files: the 33 checked PDFs in the git-ignored `dataset/vtu/` (`docs/datasets.md`); one copy per subject per exam session (typed copy preferred), so no exam is counted twice.
2. A dry run first (`scripts/dry_run_papers.py`, no database writes): for every paper, text or OCR → VTU splitter → 20-mark checks → topic tags; report per paper how many questions parse, pass the checks and get a confident topic.
3. Fix what the new papers break in the splitter / OCR clean-up (with regression tests), never by loosening the 20-mark checks. Add topic keywords for the new subjects where tagging is weak, taken from the syllabus wording.
4. OCR accuracy on a real scan: the Acharya scan of BCS501 Dec 2025/Jan 2026 vs the typed gold for the same exam.
5. Generalise `scripts/load_sample_papers.py` to every subject and load all papers into the local database; check the analysis per subject in the browser.
6. Live project only with your OK (papers go through the normal upload + worker path).

**Built**
- `scripts/paper_manifest.py` (one chosen copy per subject per session), `scripts/dry_run_papers.py` (whole pipeline, nothing saved), `scripts/load_sample_papers.py` now loads every subject from the manifest.
- Splitter (`formats/vtu.py`) learned the layouts of the new papers, each with a regression test: letters misread as digits in question/module numbers ("Q.l", "Q.I0", "Module-l"); "06 Ll" (marks + misread level); papers whose columns are "Level | COs | Marks" with a bare CO number; a level printed at the end of a text line; bare numbers count as marks only next to a level/CO label or right before the next part/question (so the 0s and 1s of transition tables stay in the question). The pipeline now also tries the OCR clean-up on "typed" PDFs that carry a scanner's text layer and keeps whichever split passes the checks (`best_split`).
- Data prep (local files): the BGSCET and BLDEACET bundles were split per subject and the two-set model papers per set, so typed copies replace scans where they exist.

**Checks**
- ✅ BCS501 gold set still 109/109; ruff clean; 390 AI tests pass (+7).
- ✅ Dry run: 18 of 31 papers pass every check (all clean typed copies); 464/492 questions tagged confidently. Loaded locally: BCS501 6 papers, BCS502 4, BCS503 3, BCS515C 2 (model papers only), BRMK557 3; every paper totals 100 marks.
- ⚠️ 13 papers go to the review queue: 10 real scans (Tesseract loses the narrow Q-number, part and marks columns of the bordered table; erasing the ruling lines helps only partly) and 3 PDFs whose scanner text layer is garbled. No checks were loosened.

**In simple words:** The papers for the four new subjects are loaded wherever a clean copy exists, and every subject now has its own "most asked topics" and "repeated questions". Scanned papers still need better OCR for the table columns before they count.

### Table-aware OCR for scanned papers (user request, 3 Dec)
**Plan**
1. Why: on real scans Tesseract reads the question text but drops the narrow "Q.1 / a. / marks" columns of the bordered table, so 10 of 13 scans find no questions.
2. New `app/ingest/ocr_table.py`: find the table's ruling lines on each page (numpy line detection: long vertical/horizontal runs of dark pixels), erase them, cut the page into the column bands between the vertical lines, and OCR each band on its own (text band as a block; the narrow Q / part / marks bands as sparse text).
3. Rebuild the paper top to bottom by each word's height on the page: question number and part letter from the left bands, the text lines, the marks from the first band right of the text; written in the splitter's usual one-item-per-line shape. No table found → the current OCR path, unchanged.
4. Pipeline: for a scan, try both readings (table-aware and the current one) and keep whichever passes the checks (`best_split`). The confidence gate counts only the words inside the table, so stamps and margins don't sink it. No check is loosened.
5. Tests: synthetic table images drawn in the test (lines, Q labels, parts, marks) → the right questions and marks; a page without a table falls back.
6. Measure: the 13 scans (dry run), plus question-text accuracy on 3 real scan/typed pairs of the same exam (BCS501, BCS502 and BCS503 Dec 25/Jan 26).

**Built**
- `app/ingest/ocr_table.py`: finds the table's column lines (Otsu ink threshold, long vertical ink runs, weak figure lines ignored), erases the ruling lines (long straight horizontal runs summed over a few rows, so a tilted line counts and a diagonal watermark doesn't), cuts the text column into single lines and reads each one (`--psm 7`), plus the marks cell (digits only) and the question-number cell at the same height. Marks figures and numbers are placed at the top of their cell (they may sit in its middle); every marks figure starts a part; questions start at Module / OR rows and read numbers. Part letters are not read (too unreliable in narrow cells).
- `pipeline.read_paper()`: one place that reads a file. Scans are read as plain OCR and table-aware; a typed PDF whose text fails the checks (a garbled scanner layer) also gets the table-aware reading; `best_split` keeps the reading that passes the checks. A scan is trusted if either reading is confident. Used by the worker, the dry run and the new `scripts/eval_scan_pairs.py`.
- Tests: `tests/test_ocr_table.py` (rebuilding rows into questions, finding/erasing a drawn table, a drawn question table read end to end with Tesseract).

**Checks**
- ✅ BCS501 gold 109/109; ruff clean; 398 AI tests pass (+8).
- ✅ Dry run: 20 of 31 papers pass every check (was 18). New: BCS515C June/July 2025 (the first real UNIX exam) and BRMK557 June/July 2026, both read table-aware; spot-checked: all 20 questions with the right numbers and marks and readable text.
- ✅ Loaded locally: BCS501 6 papers, BCS502 4, BCS503 3, BCS515C 3, BRMK557 4.
- ⚠️ Scan accuracy on the 3 real scan/typed pairs (`eval_scan_pairs`): 6/79 questions right. The two Acharya Dec 2025/Jan 2026 scans are photographed at an angle with curved pages: no table is found and plain OCR is under the confidence bar; the BCS501 scan of the same exam reads only partly.
- ⚠️ 11 papers stay in review (9 scans + 2 garbled text layers): missed marks figures, a question number misread, or no table found on curved pages. Next ideas: straighten curved pages (per-strip deskew), read marks with a second crop size, use the CO column (CO1..CO5 = module) to check question numbers.

**In simple words:** Scanned papers are now read the way a person reads the table, column by column and line by line, so the question numbers and marks are no longer lost. Two more real exam papers now count, including the first real UNIX paper. Badly photographed or curved scans still go to the review queue instead of being guessed.

### Live database: the 20 checked papers (3 Dec, with your OK)
- Loaded into the live project (`gokggmugrboqsofvxhan`) with one SQL transaction generated from the local database: 20 papers (status done, shared, no uploader) and their 456 questions with topic tags and embeddings; topics matched by subject + unit + name. Rehearsed first on the local database (delete, load, compare, roll back).
- Live counts after the load: BCS501 6 papers / 139 questions, BCS502 4 / 104, BCS503 3 / 70, BCS515C 3 / 63, BRMK557 4 / 80. The subject analysis is computed by the AI service the first time a student opens a subject (no background worker needed).
- The PDF files themselves were **not** uploaded to live Storage (college papers are "all rights reserved"; students never see paper files). So these 20 papers can't be re-processed on live; to change them, fix locally and reload the same way.
- The 11 papers still in review were not loaded.

### Change requests #16–#18: progress graphs, teacher accounts and RYMEC, SGPA calculator (3 Dec)
**Plan**
1. #17 Migration `…000019_teachers_progress_grades.sql`: college `…0002` renamed to Rao Bahadur Y Mahabaleswarappa Engineering College (RYMEC), so existing accounts and posts move with it; its made-up Ask-the-college documents deleted on live (kept in test fixtures). `teacher_requests` (own insert/read; admins decide through `decide_teacher_request()`, which sets `profiles.role = 'faculty'`). `by_teacher` on announcements, notes, papers and example answers, set only by a trigger from the uploader's role; `list_topic_notes` returns it and lists teacher notes first. Decision 0011 updated.
2. #17 Web: sign-up step 1 asks "I am a student / teacher"; "Teacher request pending" notice; "By teacher" badges on announcements, notes, question pages (example answers) and search results from papers; `/admin/teachers` to approve or decline.
3. #16 Migration: `profiles.share_progress` (off by default, own column); teachers (faculty of the same college) can read check-ins and quick checks of students who share, through `class_progress()` and RLS. Web: `/progress` with SVG charts (minutes per session per topic with "60 → 30 min, 50% faster", pace over time, understanding, quick-check scores) from `lib/progress.ts` formulas; `/teacher` class view (improving / steady / needs help) linking to each sharing student's charts; Settings switch.
4. #18 Migration: `subjects.credits` (from the 2022 scheme PDF: BCS501–503 4, BCS515x 3, BRMK557 3); `grade_entries` (owner-only: subject or other course, credits, CIE, expected SEE, target grade). Rules from regulations 22OB 4.4/6.1/6.3: CIE /50 (≥ 20 to sit SEE), SEE /100 scaled to /50 (≥ 35% to pass), total ≥ 40, grade by total %. `lib/grades.ts` formulas; `/grades` page: SGPA/CGPA, "what do I need in the exam?" per subject and for a target SGPA. Planner: a subject whose target needs a high exam score gets more minutes per topic (≤ ×1.25) with the reason shown.
5. Tests: SQL two-user tests (a student can't become a teacher, approve requests or fake "By teacher"; a teacher sees only sharing students of their own college; grades are private), AI service tests, web tests; browser check; push; live database with your OK.

**Built**
- Migration `…000019_teachers_progress_grades.sql`: RYMEC (the demo college renamed); `teacher_requests` + `teacher_request_queue()` / `decide_teacher_request()` (admins only); `by_teacher` on announcements, notes, papers and example answers (trigger from the author's role; `list_topic_notes` puts teacher notes first); `profiles.share_progress` + teacher read policies on check-ins and quick checks; `subjects.credits`; `grade_entries`, `past_semesters` (owner-only, rate-limited). Seed and catalogue set the credits locally.
- Web #17: "I am a student / teacher" in sign-up step 1 (teacher → request, student → withdraws a waiting one); dashboard status ("request sent" / "Teacher · See your class's progress"); "By teacher" badge on announcements (no voting), notes (first, no voting), example answers (first) and questions from a teacher's paper; `/admin/teachers` (approve / decline).
- Web #16: `/progress` (summary tiles, minutes per session per topic with "60 → 30 min, 50% faster", pace with the "as planned" line, understanding, quick-check scores; SVG charts drawn at their real width with hover/focus tooltips and a table view); `/teacher` (sharing students of the teacher's college with improving / steady / needs help); "Share my progress" on the progress page and in Settings; "Progress" in the top bar.
- Web #18: `/grades` (all the semester's courses incl. lab, mini project (CIE only) and EVS from the scheme; result per course; "For grade A: 64/100 in the exam"; SGPA, CGPA with earlier semesters; "I want an SGPA of …" → grade and exam mark per course); "Grades & SGPA" in the account menu. AI service: `planner/exam_need.py`; a demanding target adds up to 25% time per topic, with the reason in the task.
- Decision 0018; 0011 updated; security notes section 10; CLAUDE.md lists `teachers.sql`.

**Checks**
- ✅ SQL: new `teachers.sql` 33 checks; all 12 suites + concurrency pass on a fresh database.
- ✅ AI: 402 tests (+5), ruff clean, BCS501 gold 109/109. Web: 271 tests (+35), lint, types, production build.
- ✅ In the browser (local): teacher signs up → "Teacher request sent"; college list shows only RYMEC; admin approves on `/admin/teachers` → role faculty; student with check-ins sees "Improving", "105 → 30 min, 71% faster" and the four charts; switches sharing on; Grades: CIE 38 + target A → "64/100 in the exam", CN 42 + 80 → A+ total 82, SGPA 8.50, saved; teacher's "Your class" lists the student (Improving, 2 of 2 topics faster) and opens her graphs; teacher's notice shows "By teacher" and is official at once.
- Found and fixed in the browser: chart text scaled with the chart width (now drawn at the real width).

**In simple words:** Teachers sign up as teachers and an admin approves them; what they post is marked "By teacher" and trusted straight away. Students see graphs of how they improve (a topic that took 60 minutes and then 30 shows as 50% faster) and can choose to share them with their teachers, who get a class view of who is improving and who needs help. A grades page works out SGPA and CGPA and tells each student what they need in each exam; a hard target gives that subject more study time. The college is now RYMEC.

### Fix 2026-12-03: "Make plan" failed live
The planner read grade_entries (#18), which isn't in the live database until migration
20261203000019 is applied, so every plan failed. Grade targets are optional, so the planner now
makes the plan without them when they can't be read. New test in test_exam_need.py.
Migration 20261203000019 applied live on 2026-12-03 (user approved): grade_entries, teacher_requests
(with RLS), credits on all 5 live subjects, the college renamed to RYMEC.

### Upload from Search (3 Dec, user request)
Plan:
1. Search page gets an "Upload" box above the search form: choose Notes or Question paper,
   choose a subject, Continue.
2. Continue opens the existing forms: notes → /subjects/<id>/notes?tab=share, question paper →
   /subjects/<id>/upload. No new upload code, so the file checks, RLS, copyright tick and
   "By teacher" labels stay exactly as they are.
3. A small helper `uploadHref(kind, subjectId)` in lib/upload.ts builds the link (unit-tested).
4. Client component components/search/upload-picker.tsx (tested: both kinds, needs a subject).
5. The Search nav hint mentions uploading.

### Change request #22: use a notes PDF in the study plan (3 Dec, user said "build")
Plan:
1. Migration 20: `note_pages` (one row per PDF page: text, topic, full-text index; readable by
   whoever can read the note, written only by the worker), `notes.pages_status/page_count`,
   `plan_notes` (a student's chosen PDF per subject, owner RLS, queues indexing),
   `plan_note_fixes` (a student's own page corrections), and `note_pages_for_questions()`
   (best pages per past question by full-text rank, runs as the student).
2. Worker job `index_note_pages`: page text (PDF text, OCR for picture pages), privacy redact,
   each page tagged to a topic with the existing tagger; untagged pages between two pages of
   the same topic join it; a note uploaded for one topic fills its untagged pages with it.
3. Web: "Your notes for this plan" picker on the study page; "Read: pages 12–15" on each topic
   in the plan; the topic page shows "In your notes", "Not in your notes", "Answer likely on
   page 13" per past question, a "Wrong pages? Fix" form and, with AI on, "Write the answer
   from my notes" (pages only, grounded).
4. Tests: pytest (paging, smoothing, job), Vitest (page ranges, fixes, picker), SQL
   `plan_notes.sql` two-user test (can't pick or read pages of another student's private note).
Done (3 Dec):
- Migration 20 + `supabase/tests/plan_notes.sql` (22 checks); all 14 SQL suites and the two-worker
  test pass on a fresh reset; 43/43 tables have RLS.
- AI service: `app/note_pages.py` (page text, tagging, gap filling, job + `POST /notes/{id}/pages`
  so it works without a worker), `/ai/notes-answer`; 423 tests.
- Web: picker on the study page, "Read: pages …" per topic, "In your notes", "Answer likely on
  page …", page fixes, "Write the answer from my notes" (AI on); 293 tests, build passes.
- Checked in the browser on a local stack with a 6-page test PDF (own text): pages 1–3 Waterfall
  (page 2 by gap filling), 4 Incremental, 5 XP, 6 Risk evaluation; XP questions point to page 5;
  a fix to 4–5 shows; the signed link opens the PDF at #page=5; with no worker running, choosing
  an unprocessed note got it processed and indexed by the AI service.
- Live: migration 20 applied on 2026-12-04 (user approved): note_pages, plan_notes and
  plan_note_fixes exist with RLS; 0 public tables without RLS.

### Fix: notes for a whole module (4 Dec, user: "if someone is uploading full module notes asking the topic doesn't make sense")
Plan:
1. Upload form asks "What do these notes cover?": a module (or the whole subject), then
   optionally one topic ("Whole module" is the default). No topic is needed any more.
2. AI service `POST /notes` takes `unit_id` as well as `topic_id`; checks the module belongs to
   the subject (and matches the topic's module if both are sent).
3. Migration 21: `list_topic_notes` also returns notes covering the topic's whole module or the
   whole subject, with a `covers` column (topic / module / subject); topic notes come first.
4. Browse list shows a "Whole module" / "Whole subject" badge on those notes.
5. Tests: pytest (unit checks), Vitest (form, badge), SQL `notes_sharing.sql` (module and
   subject notes are listed under a topic; another module's notes are not).
Done (4 Dec):
- Upload form: "What do these notes cover?" Module (or "All modules"), then an optional topic
  ("The whole module" by default). Service `POST /notes` takes `unit_id`; checks the module is
  in the subject and matches the topic's module.
- Migration 21: `list_topic_notes` adds notes on the topic's whole module and the whole subject
  (`covers` column), after the topic's own notes. Browse shows a "Whole module" / "Whole subject" badge.
- Tests: SQL all 14 suites + job lock pass (43/43 tables RLS); AI 427; web 298, lint, typecheck,
  build. Checked in the browser: a Module 3 upload with no topic lists under a Module 3 topic
  with the badge and not under a Module 1 topic.
- Live: migration 21 applied on 2026-12-04 (user approved): `list_topic_notes` returns `covers`;
  signed-in students can run it, anon cannot.

### Fix: uploaded notes stuck as "queued" on live (4 Dec)
Cause: live has no background worker, so the `ingest_note` job never ran and only `done` notes
are listed. Fix: `POST /notes` now reads the note right after answering (FastAPI background
task, same pattern as #22); uploading a stuck note again (duplicate) reads it too; a note being
read or already done is left alone; a failure marks the note failed. AI tests 431, ruff clean.

### Browse notes by module (4 Dec, user: "include Modules in topic box")
Plan:
1. Migration 22: `list_module_notes(unit)`: the module's whole-module notes, every topic note in
   it (with the topic's name) and whole-subject notes; same visibility rules as `list_topic_notes`.
2. Browse topic box: each module group starts with "Module N: all notes" (value `module:<id>`).
3. Notes list shows the topic name on topic notes in the module view.
4. Tests: SQL `notes_sharing.sql` (module list: own module only, private/other-university hidden),
   Vitest (choice parsing, topic label).
Done (4 Dec):
- Migration 22 `list_module_notes`; Browse topic box has "Module N: all notes" per module; topic
  notes in that view say "Topic: …". All 14 SQL suites + job lock pass; web 301, lint, typecheck,
  build. Checked in the browser: Module 3 view lists the whole-module note, then a topic note.
- Live: needs migration 22 applied (pending the user's OK).

### Open a PDF at the chosen topic's page (4 Dec, user: "if the student selects a specific topic … in the pdf it should open that topics page")
Plan:
1. AI service: after an upload is read, a PDF also gets its page index (same `index_note_pages`
   as #22), so every PDF knows which pages cover which topic. A note read before but never
   indexed is indexed when uploaded again.
2. Migration 22 (not live yet, so folded in): `list_topic_notes` also returns `topic_page`: the
   first page of that topic in a module/subject PDF (the student's own page fix wins).
3. Browse: opening such a note goes to `#page=N` and the card says "Opens at page N".
4. Tests: pytest (index after upload; images not; failure recorded), SQL (topic_page, fix wins,
   other students' fixes don't count), Vitest (link and label).
Done (4 Dec):
- Uploads of PDFs are indexed by page right after reading (no worker); migration 22 now also
  gives `list_topic_notes.topic_page`; Browse says "Opens at page N, where this topic starts" and
  opens `#page=N`. AI 435, all 14 SQL suites + job lock, web 303, lint, typecheck, build.
- Checked in the browser with a 4-page Module 3 PDF (own text), no worker: pages tagged What is
  Agility / cost of change / XP / XP; under "Extreme Programming (XP)" it opens at page 3.
- Live: migration 22 applied on 2026-12-04 (user approved): `list_module_notes` and
  `list_topic_notes.topic_page` exist; students can run them, anon cannot. The
  "BCS501 MOD-1" note on live was read before indexing existed: uploading it once more indexes it.

### The answer from your notes on a question page (4 Dec, user: "in study for exam it should display the answers from this selected pdf in this section")
Plan:
1. Question page: if the student picked a notes PDF for this subject's plan (#22) and it is read,
   find the pages that answer this question (existing `note_pages_for_questions`, no AI).
2. Show a "From your notes" section: the passage of that page that best matches the question's
   key words (stored page text, key words highlighted), the whole page on request, and
   "Open page N" in the PDF.
3. No close match: point to the pages that cover the question's topic instead. No PDF chosen
   yet, or still reading: say so and link to the plan.
4. AI on: "Write the answer from my notes" (existing opt-in endpoint) under the passage.
5. No migration. Tests: Vitest (passage picking, highlighting, the section's states).
Done (4 Dec):
- Question page has "From your notes": the best-matching page's passage from the plan's notes PDF
  (key words highlighted, whole page on request), "Open page N", "Also see" for a second page;
  falls back to the topic's pages, or says the notes don't cover it. AI on: "Write the answer from
  my notes". No migration, nothing to apply live. Web 313, lint, typecheck, build.
- Checked in the browser: a 3-page CN PDF chosen for BCS502; Q2a "Explain the layers of TCP/IP
  protocol suite" shows page 3's layer list. (The pane blocks pop-ups, so the PDF tab itself was
  not opened there; the button is the same one the topic page uses.)

### Change request #19: subject pack (4 Dec, user said "build 19 20 21")
Plan:
1. Migration 23 `list_subject_notes(subject)`: every note of the subject the student may read
   (own, or shared in their university; done), with its module number, what it covers and the
   topic name. Same visibility rules as `list_topic_notes`.
2. New page `/subjects/<id>/pack` ("Subject pack" button on the subject page): notes grouped
   Module 1–5 (whole-module notes, then topic notes), then whole-subject notes; each file opens
   only when tapped (a 5-minute signed link), so nothing big downloads up front.
3. Past papers: every paper of the subject in the shared pool, newest first, each opening
   `/papers/<id>`, the paper rebuilt from its stored questions (module by module, "OR" between
   the choices, marks per part) with "Print or save as PDF". No paper files are uploaded or
   served (live has none: college papers stay unpublished), so this works on live as it is.
4. Tests: SQL (`notes_sharing.sql`: own/shared/other university/not done), Vitest (grouping
   notes by module, rebuilding a paper, the pack and paper pages' parts).
Done (4 Dec):
- Migration 23 `list_subject_notes`; `/subjects/<id>/pack` ("Subject pack" button on the subject
  page): notes for Module 1–5 (whole-module first, then topic notes), "Share yours" where a
  module has none, then whole-subject notes; files open only when tapped. Previous papers newest
  first (same-session papers numbered "paper 1/2", since only year + exam type are stored), each
  opening `/papers/<id>`: the paper rebuilt module by module with OR, marks and per-question
  links, "Print or save as PDF". `/papers` added to the signed-in pages.
- SQL: notes_sharing.sql +6 pack checks; all 13 suites pass on a fresh database. Web 325 (+12),
  lint, typecheck, build. Checked in the browser with local BCS501 data (6 papers, 3 notes).
- #20 and #21 not built (user: "build 19 for now").
- Live: migration 23 applied on 2026-12-04 (user approved): `list_subject_notes` exists; students
  can run it, anon cannot. The pack now shows notes and papers on live.

### Change request #20: USN and previous SGPA at sign-up (4 Dec, user said "20 now")
Plan:
1. Migration 24: `student_usns` (one USN per account, VTU format e.g. 1RY22CS045, stored in
   capitals). Not on `profiles`, because classmates at the same college can read that table:
   owner-only RLS, rate-limited. `past_semesters.credits` may be empty, because the SGPA
   typed at sign-up has no credits yet (the Grades page asks for them; CGPA counts a semester
   only once it has credits).
2. Sign-up step 1 (students only): "USN (optional)" and "Last semester's SGPA (optional)", from
   semester 2. Saved to `student_usns` and to `past_semesters` (semester − 1, keeping any credits
   already there). Clearing the USN removes it.
3. Grades page keeps a sign-up SGPA without credits instead of dropping it, and asks for the credits.
4. Planner (formula, no AI): the latest earlier SGPA sets time per topic between ×0.9
   (SGPA ≥ 9.5) and ×1.2 (SGPA ≤ 3.5), 1.0 at 7.5. Below 6, revisions come back sooner (the
   "starting" spacing). The reason is shown in the task.
5. USN is never sent to the AI service or an LLM. Tests: SQL `student_details.sql` (two-user:
   own only, wrong format refused, can't write for someone else), pytest (factor, revisions,
   loading), Vitest (validation, form, save).
Done (4 Dec):
- Migration 24: `student_usns` (owner-only, VTU format, rate-limited); `past_semesters.credits`
  may be empty. Sign-up step 1 asks students for an optional USN ("1ry22 cs045" is saved as
  1RY22CS045) and, from semester 2, the previous semester's SGPA. Revisiting the form shows
  both. Grades page keeps an SGPA without credits and asks for them. Planner: ×0.9–×1.2 time,
  earlier revisions below SGPA 6, with the reason shown. Decision 0020.
- SQL: new `student_details.sql` (11 checks: a classmate sees the profile but not the USN or
  SGPA, can't change or delete it; wrong format refused; anon blocked); all 14 suites + job lock
  pass. AI 440 (+5), ruff clean. Web 335 (+10), lint, typecheck, build.
- Checked in the browser: new student signs up with USN + SGPA 5.5 → both saved; Grades shows
  5.5 and asks for credits; saving Grades keeps it; the form shows both again. (The plan change
  is covered by tests; the AI service wasn't run locally.)
- Live: migration 24 applied on 2026-12-04 together with 25 (user approved); see #21.

### Change request #21: teacher finds a student by USN (4 Dec, user said "build 21")
Plan:
1. Migration 25: one read policy on `student_usns` (#20): a teacher (faculty) may read the USN
   of a student at their own college who switched on "Share my progress" (#16), the same rule
   as check-ins. That is the safeguard: guessing a USN of anyone else finds nothing, because
   the row isn't readable. Teachers can't change USNs.
2. Teacher page ("Your class"): each sharing student's card shows their USN (if they gave one);
   a "Find a student by USN" box (full or part, e.g. 1RY22CS045 or CS045) filters the list. No
   match says that only students who share their progress can be found.
3. Tests: SQL in `teachers.sql` (teacher sees a sharing student's USN; not a non-sharing one's
   or after sharing is switched off; a teacher of another college and classmates see none;
   teachers can't edit it), Vitest (USN matching, search results, empty states).
Done (4 Dec):
- Migration 25: teachers read `student_usns` only of students at their college who share their
  progress (same rule as check-ins). "Your class" shows each student's USN ("No USN given"
  otherwise) and has "Find a student by USN" (whole or part, any case; `?usn=` in the address);
  no match says only sharing students can be found; "Show everyone" clears it. Decision 0020 updated.
- SQL: teachers.sql +7 USN checks; all 14 suites + job lock pass. Web 341 (+6), lint, typecheck, build.
- Checked in the browser as a local teacher: Asha (shares, 1RY22CS045) listed with her USN; Ravi
  (doesn't share) not listed; searching Ravi's exact USN finds nothing; "cs045" finds Asha.
- Live: migrations 24 and 25 applied on 2026-12-04 (user approved): `student_usns` has RLS on,
  anon can't read it, policies "own" and "teachers read students who share progress";
  `past_semesters.credits` is optional. No USNs saved yet.

### Remove the Grades page (4 Dec, user: "remove SGPA calculator and just ask SGPA during login for making plans")
- Removed `/grades` (SGPA/CGPA calculator, exam targets), its menu link, `lib/grades.ts` and their
  tests (the feature is gone, so its tests went with it: web 341 → 326). The sign-up SGPA (#20)
  stays and still shapes the plan. Database tables are kept as they are (no migration, no data
  deleted); with no page to enter targets, `grade_entries` gets no new rows and the planner's
  exam-target factor simply stays at ×1.0. Lint, typecheck, tests, build pass.

### Fix: Ask the college documents never became searchable on live (4 Dec)
- Live had 1 document and 0 chunks: saving a document only queues `ingest_kb_document`, and the
  live site has no background worker. New `POST /assistant/documents/index` (admins only) indexes
  the admin's college documents that are queued or failed, straight away. `/admin/knowledge`
  calls it after every save ("Saved and searchable.") and once on opening if a document is still
  waiting, so the document already saved gets indexed the next time an admin opens the page.
- Tests: AI 443 (+3: indexes now, failure marked, admins only), web 328 (+2). Not checked in a browser.

### Uploads page for everyone (4 Dec, user: "another section, it just shows whatever people upload according to time")
- `/uploads` ("Uploads" in the top menu and as a dashboard tile): shared question papers and notes,
  newest first, filter All / Notes / Question papers; each with subject, what it covers, who shared
  it and the date; "View paper" (the rebuilt paper) or "Open" (note file on tap). Read under the
  existing RLS (shared in the student's university, plus their own; only finished items), so no
  migration. Web 334 (+8), lint, typecheck, build. Not checked in a browser.

### Fix: uploaded question papers stayed "queued" on live (4 Dec)
- A JPG paper uploaded on live stayed `queued`: paper reading was still a worker-only job. `POST
  /papers` now reads the paper right after answering (same `ingest_paper` as the worker; OCR for
  photos), then refreshes the subject's analysis. A paper already read or in review is left alone;
  a crash marks it `failed` with the reason. Uploading the same file again reads a stuck one.
- Tests: AI 446 (+3). Not checked on live yet.

### Fix: Uploads showed no notes (4 Dec)
- `plan_note_fixes` (#22) has user, note and topic in its primary key, so the API sees a second
  route from notes to profiles and to topics; `notes?select=…,uploader:profiles(name)` failed with
  PGRST201 and the Uploads page got no notes. Every link now names its column
  (`profiles!uploader_id`, `syllabus_topics!topic_id`, …) in Uploads and the browse search.
  Checked against the local API: old query PGRST201, new ones resolve. Web 336, lint, build.
