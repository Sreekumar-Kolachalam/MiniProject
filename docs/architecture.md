# StudyPilot architecture (summary)

Full design: [StudyPilot_Architecture.pdf](StudyPilot_Architecture.pdf). Build order: [StudyPilot_Build_Guide.pdf](StudyPilot_Build_Guide.pdf).

## What it does
Students pick a subject. The system reads the syllabus and past question papers, finds which
topics carry the most marks, and builds a day-by-day study plan from the exam date, the hours
available and the student's confidence per topic. Students can share papers, notes and
announcements (deadlines).

## Components
| Part | Tech | Job |
|---|---|---|
| Web app | Next.js (App Router, TS), Tailwind, shadcn/ui, PWA | Login, onboarding, uploads, heatmaps, plan calendar, feeds, voting. Simple reads/writes go straight to Supabase under RLS. |
| AI / data service | FastAPI (Python) | Heavy work: parse files, split questions, tag topics, analysis, plans, search. Verifies the user's Supabase JWT; only place that holds the service-role key. |
| Database | Supabase Postgres + pgvector | All data, embeddings (384-dim), accounts, row-level security. |
| Auth | Supabase Auth | Google + email magic link. |
| Storage | Supabase Storage | Original PDFs / photos in private buckets, served by signed links. |
| Background jobs | `jobs` table + Python worker | Ingestion, OCR, re-analysis, scheduled reminders. Slow work never blocks a request. |
| Notifications | Email (Resend), web push, Telegram | Daily plan, deadline alerts, new verified announcements. |
| LLM (optional) | One wrapper, hosted API or Ollama | Fallback / opt-in only. App works fully with it off. |

```
Browser/PWA -> Web app --(RLS)--> Supabase (Postgres, pgvector, Auth, Storage)
                  |                        ^
                  +--HTTPS + JWT--> AI service --enqueue--> jobs --> worker --> notifications
                                                                  \-> LLM (optional fallback)
```

## Deterministic core, LLM optional
Parsing (regex rules per university format), tagging (keywords -> TF-IDF -> embeddings),
analysis (pandas counting), planning (priority formula + spaced revision) and search
(full-text + pgvector) are all normal code. An LLM is only used where rules fail (e.g. a paper
the splitter cannot validate) or for opt-in explanations.

## Ingestion pipeline
Upload -> dedupe by SHA-256 -> extract text (PyMuPDF, or OCR for scans) -> split with regex
(`formats/<university>.py`) -> validate marks (20 per VTU main question) -> tag unit + topic
-> save. Failures and low-confidence tags go to a review queue instead of being guessed.

## Analysis rules (lessons from the prototype)
- **Topic level.** VTU papers have 2 questions x 20 marks per module, so units are evenly
  weighted; the useful signal is which *topics* come up.
- **OR choices counted once.** Each VTU module offers Q(n) OR Q(n+1). Both are stored with
  `is_or_alternative` and a shared `or_group`; totals count one side (average of the two), so a
  paper totals 100 marks, not 200.
- **Honest accuracy.** Tagging accuracy is measured on unseen papers, not only on the papers
  the keywords were tuned on.
- Older papers are down-weighted when the syllabus scheme changed.

## Study plan
`priority(topic) = frequency x marks_weight x (1 - confidence) x urgency(days_to_exam)`.
Fill each day up to the hours budget, add spaced revision (+1, +3, +7, +14 days), keep the last
day(s) for past-paper practice, attach a reason to every task, replan after missed days.

## Shared-pool fallback
A student who uploads nothing still gets an analysis. Papers are taken from, in order:
(1) their own uploads, (2) same college + subject code + scheme, (3) same university,
(4) other universities with high syllabus-topic overlap (labelled "approximate"),
(5) none -> syllabus-only plan. Private files are never used for anyone but their owner.
The UI always shows the basis ("Based on 9 papers from VTU, 2021-2025").

## Trust and community
Announcements go unverified -> confirmed (3 distinct students) -> official (rep/faculty).
State changes only in server-side functions. Only confirmed/official deadlines affect plans.
Notes and papers carry votes, flags and the uploader's reputation.

## Security
- RLS on every table with personal data; private per-user tables are owner-only; shared
  papers/notes are visible within the same university; announcements within the same college.
  Tested by logging in as two users (`supabase/tests/rls_isolation.sql`).
- Service-role key only in the AI service's server environment, never in the browser or Git.
- Uploads: PDF/JPG/PNG only, size-limited, type checked by content, private bucket.
- Rate limits per user on uploads, search and AI features. Never send personal data to an LLM.

## Data model (see `supabase/migrations/`)
Reference: universities, colleges, programs, subjects, syllabus_units, syllabus_topics (with
`keywords`). Content: papers, questions (OR fields, topic tag, embedding), notes,
announcements, confirmations, votes, flags. Private: profiles, exams, topic_confidence,
study_plans, plan_tasks, notification_prefs, notifications. Internal: jobs.
