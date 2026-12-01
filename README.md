# StudyPilot (working name)

AI-assisted study planner for engineering students. First target: VTU, CSE, 5th sem, BCS501.
Students see which topics their past papers ask most and get a day-by-day study plan.

- Design summary: [docs/architecture.md](docs/architecture.md)
- Build progress: [docs/PROGRESS.md](docs/PROGRESS.md)
- Project rules (for people and Claude Code): [CLAUDE.md](CLAUDE.md)

## Repo layout
```
apps/web/        Next.js web app
services/ai/     FastAPI AI / data service
supabase/        database migrations, seed data, security tests
docs/            architecture, progress, decisions
```

## Prerequisites
Node.js 20+ (LTS), Python 3.11+, Git, Docker Desktop, Supabase CLI
(`brew install supabase/tap/supabase`).

## Setup

### 1. Database (local Supabase)
```bash
supabase start          # needs Docker running; prints the local URL and keys
supabase db reset       # applies supabase/migrations and supabase/seed.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/rls_isolation.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/tests/job_queue.sql
supabase/tests/job_lock_concurrency.sh   # two workers, SKIP LOCKED
```
Studio (to browse data): http://127.0.0.1:54323

### 2. Web app
```bash
cd apps/web
cp .env.example .env.local      # fill in the anon key from `supabase status`
npm install
npm run dev                     # http://localhost:3000
```
Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

### 3. AI service
```bash
cd services/ai
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
cp .env.example .env            # server-only secrets live here
.venv/bin/uvicorn app.main:app --reload    # http://127.0.0.1:8000/health
.venv/bin/python -m app.worker             # background jobs (second terminal)
```
Checks: `.venv/bin/ruff check .`, `.venv/bin/ruff format --check .`, `.venv/bin/pytest`.
Parser accuracy per paper against the gold set: `.venv/bin/python -m scripts.eval_parser`.

## Deployment
Two services, one Supabase project. Do these in order.

### 1. Supabase (hosted dev project)
1. Create the project `studypilot-dev` (region: Mumbai if offered).
2. Push the schema from your machine:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
   Then run `supabase/seed.sql` once in the dashboard SQL editor.
3. Authentication > URL configuration: Site URL = your Vercel URL; add `https://<your-vercel-app>.vercel.app/**` and `http://localhost:3000/**` to Redirect URLs.
4. Project Settings > API: copy the project URL, the anon (public) key and the service-role key.

### 2. AI service on Render
1. Render > New > Blueprint > this repo (uses `render.yaml`, Docker, health check `/health`).
2. Set the environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS` (your Vercel URL, comma-separated if more than one).
3. Check: `https://<render-app>.onrender.com/health` returns `{"status":"ok",...}` and `/me` without a token returns 401.
   The free plan sleeps when idle; the first request after a while takes ~1 minute.
4. The worker (`python -m app.worker`) needs a second Render service of type "Background Worker" with the same image and env vars (start command `python -m app.worker`). Render's background workers are paid; until then you can run the worker on your own machine against the dev project.

### 3. Web app on Vercel
1. Vercel > Add New > Project > this repo, **Root Directory = `apps/web`** (framework: Next.js).
2. Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_AI_SERVICE_URL` (the Render URL). **Never** add the service-role key here.
3. After the first deploy, put the Vercel URL into Render's `ALLOWED_ORIGINS` and Supabase's redirect URLs.
4. Check: log in on the live URL; the dashboard's "AI service connection" card says "Connected".

### 4. Notifications (optional, decision 0012)
- **Email:** create a Resend account, verify a sending domain, then set `RESEND_API_KEY` and `RESEND_FROM` (e.g. `StudyPilot <plans@yourdomain>`) on the AI service and worker.
- **Telegram:** talk to @BotFather → `/newbot` → copy the token into `TELEGRAM_BOT_TOKEN`; pick any long random `TELEGRAM_WEBHOOK_SECRET`; set `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` on Vercel. Then point the bot at the AI service once:
  ```bash
  curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<render-app>.onrender.com/telegram/webhook&secret_token=<SECRET>"
  ```
  Students link their chat in Settings → Telegram (one-time code).
- The worker sends due notifications every 5 minutes (daily plan 07:00 IST, deadline alerts, newly confirmed announcements). Without keys it records them as "skipped".

### 5. Optional AI layer: StudyPilot's built-in AI (decisions 0014, 0017)
- Off by default; the app works fully without it. Set on the AI service (and worker):
  - Hosted (recommended): `LLM_PROVIDER=groq` (or `gemini`, `openai`, `openrouter`, `deepseek`, `mistral`, `anthropic`) and `LLM_API_KEY=<the server's key>`; optional `LLM_MODEL` (defaults: Groq `llama-3.3-70b-versatile`, Gemini `gemini-2.5-flash`). Set a spending limit with the provider.
  - `ollama` (local dev): install Ollama, `ollama pull llama3.2`, optionally `LLM_MODEL` / `OLLAMA_URL`.
- Students choose in Settings → "Which AI should StudyPilot use?": Standard, StudyPilot AI (built-in, 20/day) or their own key. Admins can switch AI off for everyone on `/admin/moderation`.

## CI
`.github/workflows/ci.yml` runs lint and tests for the web app and the AI service on every push.

## Secrets
Never commit `.env` / `.env.local`. The Supabase service-role key goes only in the AI
service's environment, never in the web app.
