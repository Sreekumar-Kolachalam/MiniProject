# MVP launch checklist (one class)

Tick every box before sharing the link. ✅ = done in the repo, 👤 = a person must do it.

## Accounts and environment
- [ ] 👤 Production Supabase project `studypilot-prod` (Mumbai region if offered), **daily backups on** (Dashboard → Database → Backups; point-in-time recovery if the plan allows).
- [ ] 👤 Apply migrations to prod: `supabase link --project-ref <prod-ref>` then `supabase db push`. Load only reference data (`seed.sql`), never test users.
- [ ] 👤 Storage bucket `papers` exists and is **private** (created by migration `…000003`; check in Dashboard → Storage).
- [ ] 👤 Auth: Site URL = the Vercel URL; Redirect URLs = `https://<app>.vercel.app/**`; email templates mention StudyPilot; Google OAuth client added (optional).
- [ ] 👤 Render (AI service) env vars: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS=https://<app>.vercel.app`. Optional `EMBEDDINGS=off` on small machines.
- [ ] 👤 A worker is running (`python -m app.worker`) against prod: Render background worker (paid) or a team laptop during the trial week. Without it, uploads stay "queued".
- [ ] 👤 Vercel env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_AI_SERVICE_URL`, optional `NEXT_PUBLIC_POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_HOST`. **Never** the service-role key.
- [ ] 👤 Make at least one team member `admin` (`update profiles set role='admin' where id=…`) for the review queue.

## Security
- [x] ✅ RLS on every table; two-user tests pass (`supabase/tests/rls_isolation.sql`, `job_queue.sql`, `review_queue.sql`, `job_lock_concurrency.sh`).
- [ ] 👤 Run those tests against a fresh local reset of the exact migrations you pushed.
- [x] ✅ Service-role key only in the AI service; CORS limited to `ALLOWED_ORIGINS`; every AI endpoint except `/health` needs a valid login.
- [x] ✅ Uploads: PDF/JPG/PNG only, checked by content, 15 MB limit, private bucket.
- [ ] Rate limits per user (uploads, analysis, plans): **not built yet** (Step 4.1). For one class this is acceptable; watch the logs.

## Privacy
- [ ] 👤 Review and edit the draft at `/privacy` (`apps/web/app/privacy/page.tsx`); add a real contact.
- [x] ✅ Account deletion (Settings → type DELETE): private data and uploads deleted, shared uploads anonymised (decision 0010).
- [ ] 👤 Tell students what "Share with my course" means before they upload.

## Monitoring
- [ ] 👤 Error monitoring: at minimum, check Render and Vercel logs daily during the trial (a hosted error tracker would need approval: not on the allowed list).
- [ ] 👤 PostHog project created and key set if you want usage numbers (events: signup, onboarding_done, paper_uploaded, plan_created, task_done, replan).
- [x] ✅ In-app feedback button (dashboard and plan page) → `feedback` table (admins read it in Supabase).

## Content
- [ ] 👤 Upload the 5 BCS501 papers (shared) under a team account so new students see an analysis on day one.
- [ ] 👤 Check `/admin/review` after the first uploads.

## Tests (run before every deploy)
- [x] ✅ Web: `npm run lint && npm run typecheck && npm test && npm run build`
- [x] ✅ AI: `ruff check . && ruff format --check . && pytest`
- [x] ✅ CI runs both on every push.

## Launch-week goal (from the build guide)
- [ ] 👤 10+ real students used it.
- [ ] 👤 Usage numbers (PostHog) and feedback collected; decide what to fix before Phase 3.
