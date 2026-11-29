# StudyPilot (working name)

AI-assisted study planner for engineering students. First target: VTU, CSE, 5th sem, BCS501.
Students see which topics their past papers ask most and get a day-by-day study plan.

- Design summary: [docs/architecture.md](docs/architecture.md)
- Build progress: [docs/PROGRESS.md](docs/PROGRESS.md)
- Project rules (for people and Claude Code): [CLAUDE.md](CLAUDE.md)
- Original prototype: [prototype/](prototype/README.md)

## Repo layout
```
apps/web/        Next.js web app
services/ai/     FastAPI AI / data service
supabase/        database migrations, seed data, security tests
docs/            architecture, progress, decisions
prototype/       Streamlit prototype (reference only)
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
```
Checks: `.venv/bin/ruff check .`, `.venv/bin/ruff format --check .`, `.venv/bin/pytest`.

## CI
`.github/workflows/ci.yml` runs lint and tests for the web app and the AI service on every push.

## Secrets
Never commit `.env` / `.env.local`. The Supabase service-role key goes only in the AI
service's environment, never in the web app.
