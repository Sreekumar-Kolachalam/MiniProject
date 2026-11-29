# 0001: Monorepo with a web app and a separate AI service

**Date:** 2026-11-29 · **Status:** accepted

**Decision:** One Git repo with `apps/web` (Next.js) and `services/ai` (FastAPI), sharing one Supabase project.

**Why:** The web app stays fast while slow work (parsing, OCR, analysis) runs in Python, which has the best PDF and NLP libraries. One repo keeps schema, code and docs changing together.

**Trade-off:** Two deployments and two toolchains to maintain.
