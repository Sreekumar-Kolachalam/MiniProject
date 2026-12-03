# StudyPilot security notes (Step 4.1)

What protects student data, and how each part is tested. Decisions: 0010 (deletion),
0011 (announcement trust), 0013 (rate limits and redaction).

## 1. Who can see what (row-level security)
- Every table in `public` has RLS on. `supabase/tests/security.sql` fails if a new table forgets it.
- Private tables (one owner each): `exams`, `topic_confidence`, `study_plans`, `plan_tasks`,
  `notifications`, `notification_prefs`, `votes`, `flags`, `feedback`, `paper_uploads`.
  The two-user test proves student A cannot read, change, delete or create rows in B's name in
  any of them. `rls_isolation.sql` covers papers, profiles and storage.
- Shared content (papers, questions, notes, announcements) is readable only as each policy allows:
  private papers stay with their uploader; announcements stay inside the college.
- Logged-out visitors (`anon`) have no access to private tables.
- Privileged work runs in `SECURITY DEFINER` functions in the `private` schema or behind
  service-role-only `execute` grants (`claim_job`, `hit_rate_limit`, ...).

## 2. Keys
- The Supabase service-role key lives only in the AI service and worker environment
  (`services/ai/.env`, Render). The web app only has `NEXT_PUBLIC_` values: the public URL and anon key.
- Only `.env.example` files with placeholders are committed. A scan for keys found none.

## 3. Rate limits (decision 0013)
| Where | Action | Limit |
|---|---|---|
| AI service | paper uploads / note uploads | 20 per day each |
| AI service | new plan / replan | 30 per day |
| AI service | search, analysis | 120 per hour each |
| AI service | announcement check (`/announcements/prepare`) | 60 per hour |
| Database trigger | announcements | 10 per day |
| Database trigger | reports (flags) | 30 per day |
| Database trigger | confirmations | 60 per day |
| Database trigger | feedback messages | 10 per day |
| Database trigger | example answers | 30 per day |

- Counts are kept in `rate_events` (no student access). The AI service answers `429` with
  `Retry-After`. Database triggers raise SQLSTATE `PT429`, which the Supabase API turns into HTTP 429.
- Tests: `services/ai/tests/test_ratelimit.py`, `supabase/tests/security.sql`.

## 4. Personal details in shared files
- **File metadata:** before a paper or note is processed, the worker removes PDF author/creator
  data and photo EXIF (GPS, camera, owner), applies the photo's rotation, and overwrites the
  stored copy (`app/privacy.py`).
- **Text:** question text and note text are redacted before they are saved: USNs (e.g.
  `1AB22CS001`), Indian mobile numbers, emails, and anything after `Name:`, `USN:`, `Roll No:`
  and similar labels become `[removed]`. On the 109 real BCS501 questions it changes nothing.
- Tests: `services/ai/tests/test_privacy.py`, plus a pipeline test with a planted name and author.
- Not covered: handwriting in photos (the image itself is kept), and names written without a label.

## 5. Uploads
- The file's type is checked from its bytes, not its name; size is capped; the storage path must
  be `<subject>/<sha256>.<ext>` and the hash must match (`app/files.py`, `app/papers.py`).
- Storage policies let a student upload only into their own folder.

## 6. Dependencies
- `npm audit` (web): 0 vulnerabilities (29 Nov 2026).
- Python: the 66 installed packages checked against the OSV database: 0 known advisories (29 Nov 2026).
- Re-run both before launch and after upgrades.

## 7. Never
- Never send names, emails or roll numbers to an LLM (Phase 4 layer is opt-in and off by default).
- Never put the service-role key in the web app or any `NEXT_PUBLIC_` variable.
- Never add a table with personal data without RLS and a two-user test.

## 9. Check-ins, quick checks and tutor chats (decision 0017)
- `task_checkins`, `topic_checks`, `tutor_chats`, `tutor_messages`: owner-only RLS; a check-in can
  only point at the student's own task (trigger). Two-user test: `supabase/tests/adaptive.sql`.
- Topic difficulty is shared only as the median time ratio from 3+ students (`topic_difficulty`).
- The tutor sends subject, topic, question and chat text (redacted) and a teaching style, never
  profile data or scores. Limits: 100 check-ins a day, 60 tutor messages an hour.
- The built-in AI's key (`LLM_API_KEY`) is a server secret on Render, like the service-role key.

## 8. Students' own AI keys (decision 0016)
- Sent once over HTTPS to the AI service, tested with one tiny request, then stored **encrypted in Supabase Vault**. Only service-role functions (`save_llm_key`, `get_llm_key`, `delete_llm_key`) touch them; students can't read keys (not even their own), the Vault, or where a key is stored. They see provider, model and the last 4 characters.
- Keys only ever go to a fixed list of HTTPS provider hosts (no custom URLs, so no server-side request forgery). Never logged, never returned in responses or errors.
- Key tests are limited to 5/hour per student. Own-key AI is capped at 200 requests/day.
- Removing the key, or deleting the account, deletes the Vault secret. Tests: `supabase/tests/own_keys.sql`, `services/ai/tests/test_own_keys.py`.

## 10. Teachers, shared progress and grades (decision 0018)
- Teacher status is only ever granted by an admin (`decide_teacher_request`), never by the sign-up form; a student cannot change their own `role`.
- "By teacher" (`by_teacher`) is set by a trigger from the author's role and ignored if sent by the browser; it can't be edited later.
- Teachers read a student's check-ins and quick checks only while that student has `share_progress` on, and only within their own college; read-only.
- Grades (`grade_entries`, `past_semesters`) are owner-only, refused for logged-out visitors, deleted with the account, never visible to teachers.
- Tested by `supabase/tests/teachers.sql` (33 checks).

## 11. Notes PDF in the study plan (decision 0019)
- `note_pages`: readable only by someone who can read the note (RLS through `notes`); written only
  by the service. Page text is privacy-redacted (emails, phone numbers, USNs) before storing.
- `plan_notes` / `plan_note_fixes`: owner-only; a choice must be a readable, non-failed PDF of the
  same subject; rate-limited (50 choices, 200 fixes a day). `POST /notes/{id}/pages` only reads a
  note the caller chose (30 a day).
- `note_pages_for_questions` runs as the student (security invoker). Covered by
  `supabase/tests/plan_notes.sql`.
