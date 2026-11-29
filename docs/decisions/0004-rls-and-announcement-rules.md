# 0004: Row-level security rules and announcement trust

**Date:** 2026-11-29 · **Status:** accepted

**Decision:**
- Private per-user tables are owner-only. Shared papers/notes are readable within the same university; private ones only by the uploader. Reference data is readable by any logged-in user and writable only by admins.
- Students can only post announcements to their own college. An announcement becomes `confirmed` after 3 distinct confirmations (trigger) and `official` via `mark_announcement_official()` (rep/faculty of that college, or admin). There is no direct UPDATE on announcements.
- Users can't change their own `role` or `reputation`, a paper's `status`, or a note's `upvotes` (column grants).
- Profiles are visible to classmates in the same college (for author names).
- `papers.file_hash` is globally unique, so the same file is stored once even if uploaded privately.

**Why:** "Trust before scale" from the architecture: the database enforces access even if app code has a bug.

**Weak:** College and university membership is self-declared during onboarding; someone could pick another college to read its shared papers. Revisit in Step 4.1.
