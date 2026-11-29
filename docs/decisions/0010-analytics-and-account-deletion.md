# 0010: Analytics and account deletion

**Date:** 2026-11-29 · **Status:** accepted (defaults chosen in autonomous mode; review before launch)

**Analytics**
- PostHog events are sent with PostHog's plain HTTP capture API (no new package). Nothing is sent unless `NEXT_PUBLIC_POSTHOG_KEY` is set.
- Events: `signup`, `onboarding_done`, `paper_uploaded`, `plan_created`, `task_done`, `replan`. Each carries only the user's random id and small counts (no names, emails, paper text or college).

**Account deletion** (Settings → Delete my account, confirmed by typing DELETE)
- Deleted: profile, exams, confidence ratings, study plans and tasks, notifications and preferences, votes, flags, confirmations, duplicate-upload links, and every **private** paper you uploaded (database rows and stored files). If a classmate uploaded the identical file too, that private paper is handed to them instead of deleted.
- Kept but anonymised (the database removes your id automatically): papers you **shared** stay in the shared pool so classmates' analyses don't break; announcements you posted; feedback you sent.
- The login account itself is deleted last, through Supabase's admin API, from the AI service (service role, never the browser).

**Why:** Matches the privacy notice; keeps the shared pool useful. Revisit if the team prefers deleting shared uploads too.
