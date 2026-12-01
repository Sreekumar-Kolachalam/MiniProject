# Your checklist (in order)

Everything is built and re-checked (29 Nov 2026). These are the steps only you can do.
Tick them off top to bottom: each step needs the ones above it. Full details: `README.md` → Deployment.

## Part 1 — Go live (about 1–2 hours)

### 1. Supabase (database, login, file storage)
- [ ] Create a project at supabase.com, name `studypilot-dev`, region **Mumbai (ap-south-1)**. Save the database password somewhere safe.
- [ ] On your Mac, in the repo folder:
  ```bash
  supabase login
  supabase link --project-ref <your-project-ref>
  supabase db push
  ```
  This creates all 14 migrations (tables, security rules, search).
- [ ] Dashboard → SQL Editor → paste and run `supabase/seed.sql` once (VTU, the college, BCS501, its 62 topics).
- [ ] Authentication → URL Configuration: Site URL = your Vercel URL (step 3; come back to this). Redirect URLs: `https://<your-app>.vercel.app/**` and `http://localhost:3000/**`.
- [ ] Authentication → Emails: Supabase's built-in email sends only a few login emails per hour. That's fine for testing; before a class uses it, set up custom SMTP (Resend works, step 6).
- [ ] Project Settings → API: copy the **URL**, the **anon key** and the **service-role key**. The service-role key is secret: it goes only into Render (step 2), never into Vercel.

### 1b. Update the live database with the new subjects, votes and types (after #8–#10)
- [ ] Check the new topic list in `docs/sources/topics-to-check.txt` against the syllabus (CN, TOC, UNIX, RMIPR). Tell Claude what to fix (already loaded live, so fixes become a small update).
- [x] Then, in the repo folder: `supabase db push --remote` (adds 2 migrations: the "disputed" state, and subjects/votes/types). Done by Claude on 30 Nov at your request.
- [x] Then Supabase → SQL Editor → paste and run `supabase/catalogue/cse-5th-sem.sql` once (adds the 4 new subjects with their units and topics; safe to run again). Done by Claude on 30 Nov (via `supabase db query --remote`); verified 5 subjects, 0 tables without RLS.

### 1c. Adaptive plans, AI tutor, built-in AI (after #13–#15, 1 Dec)
- [ ] Update the live database: `supabase db push --remote` (adds migration 18: check-ins, quick checks, tutor chats, the built-in AI choice). Claude can do this when you say so.
- [ ] Switch on StudyPilot's built-in AI: get a free API key (Groq: console.groq.com → API Keys, or Google AI Studio → Get API key), then Render → studypilot-ai → Environment: `LLM_PROVIDER=groq` (or `gemini`) and `LLM_API_KEY=<the key>`. Set a spending limit if the provider offers one. Never paste the key in chat or in Vercel.
- [ ] Try it: Settings → "StudyPilot AI (built-in)" → a topic page → "Answer & explain with AI", then AI Tutor.

### 2. Render (the AI service)
- [ ] render.com → New → Blueprint → pick this GitHub repo. It reads `render.yaml`.
- [ ] Paste the variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS` (your Vercel URL from step 3, e.g. `https://studypilot.vercel.app`). Leave the optional ones empty.
- [ ] Check: open `https://<render-app>.onrender.com/health`. It should show `"status":"ok"`. The free plan sleeps; the first visit after a while takes about a minute.
- [ ] **Decide where the background worker runs.** It processes uploads, builds the analysis, indexes college documents and sends reminders. Without it, uploads stay "queued".
  - Option A: Render → New → Background Worker, same repo and image, start command `python -m app.worker`, same variables (paid, about $7/month).
  - Option B (free, for testing): run it on your Mac against the live project. Put the live values in `services/ai/.env`, then run `services/ai/.venv/bin/python -m app.worker`. It only works while your Mac is on.

### 3. Vercel (the website)
- [ ] vercel.com → Add New → Project → this repo, **Root Directory = `apps/web`**.
- [ ] Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_AI_SERVICE_URL` (the Render URL). **Never** the service-role key.
- [ ] After the first deploy: put the Vercel URL into Render's `ALLOWED_ORIGINS` and Supabase's Site URL and Redirect URLs (step 1).

### 4. Make yourself the admin
- [ ] Log in once on the live site, then in Supabase → SQL Editor:
  ```sql
  update public.profiles set role = 'admin'
  where id = (select id from auth.users where email = 'YOUR-EMAIL');
  ```
  This unlocks `/admin/review`, `/admin/moderation` (with the AI switch) and `/admin/knowledge`.

### 5. Check the live site works (10 minutes)
- [ ] Log in → choose VTU / your college / CSE / Sem 5 → the dashboard says "AI service connection: Connected".
- [ ] Upload the 5 BCS501 papers from `services/ai/tests/fixtures/papers/` (BCS501 → Upload a paper), with sharing on. The live database starts empty, and these seed the shared pool for everyone.
- [ ] Once the worker has processed them, BCS501 shows the heatmap; "Make my study plan" creates a plan.
- [ ] Search "cocomo" finds the COCOMO questions.

## Part 2 — Optional extras (any order, skip what you don't need)

### 6. Email and Telegram reminders
- [ ] Resend: create an account and verify a domain, then set `RESEND_API_KEY` and `RESEND_FROM` on Render (and the worker).
- [ ] Telegram: @BotFather → `/newbot` → set `TELEGRAM_BOT_TOKEN` and a long random `TELEGRAM_WEBHOOK_SECRET` on Render, and `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` on Vercel. Then run the `setWebhook` command from `README.md` once.
- [ ] Browser push notifications: tell me to approve the `pywebpush` package (not built yet).

### 7. Google login and analytics
- [ ] Google login: create an OAuth client in Google Cloud, then add it under Supabase → Authentication → Providers → Google.
- [ ] PostHog analytics: set `NEXT_PUBLIC_POSTHOG_KEY` on Vercel. It stays off until a key is set, and students must also opt in.

### 8. AI helpers (off by default; the app works fully without them)
- [ ] Free, on your Mac: install Ollama, run `ollama pull llama3.2`, and set `LLM_PROVIDER=ollama` in `services/ai/.env`.
- [ ] Hosted: create an Anthropic API key and **set a monthly spending limit** in its console. Then tell me to install the `anthropic` package (it isn't on the approved list), and set `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` on Render.
- [ ] Students switch it on under Settings → AI features. You can switch it off for everyone on `/admin/moderation`.

## Part 3 — Real data (send these to me and I'll run the accuracy checks)
- [ ] **2 BCS501 papers the system has never seen**, plus which syllabus topic each question belongs to. This gives an honest parser and tagger score.
- [ ] Mark the topic labels in `services/ai/tests/gold/topics/` as checked (`"verified": true`) once you've reviewed them. "Topic accuracy" shows "nan" until then.
- [ ] **3–5 real scanned or phone-photo papers** (the OCR was only tested on simulated scans).
- [ ] **Your college's public documents** for the assistant: website pages, academic calendar, handbook, exam rules. Paste them on `/admin/knowledge`. Decide who keeps them up to date.
- [ ] **About 30 college questions with answers, written by someone who hasn't read those documents.** This gives the assistant's real score.
- [ ] Senior or topper example answers (class reps add them on question pages).

## Part 4 — People and launch
- [ ] Appoint class reps: `update public.profiles set role = 'rep' where id = (select id from auth.users where email = '...');`
- [ ] Timing test: a classmate goes from login to a study plan while you time it (target: under 3 minutes).
- [ ] Launch to one class using `docs/launch.md`.

## Part 5 — Read and approve
- [ ] The privacy page (`/privacy`): it's a draft, so have someone responsible read it.
- [ ] The decisions made for you while you were away: `docs/decisions/0006` to `0015` (each is short and easy to change).
- [ ] `docs/security.md`. Before a wide launch, ask someone outside the team to try to break it.
- [ ] Later: a separate `studypilot-prod` Supabase project for real users, keeping `studypilot-dev` for testing.
