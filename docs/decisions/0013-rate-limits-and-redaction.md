# 0013: Rate limits and redaction of personal details

**Date:** 2026-11-29 · **Status:** accepted (defaults chosen in autonomous mode)

**Rate limits (per student)**

| Action | Limit | Where enforced |
|---|---|---|
| Paper upload (`POST /papers`) | 20 per day | AI service |
| Note upload (`POST /notes`) | 20 per day | AI service |
| Search (`GET /search`) | 120 per hour | AI service |
| Subject analysis (`GET /subjects/{id}/analysis`) | 120 per hour | AI service |
| Plan create / replan | 30 per day | AI service |
| Deadline check (`POST /announcements/prepare`) | 60 per hour | AI service |
| Announcements posted | 10 per day | database trigger |
| Reports (flags) | 30 per day | database trigger |
| Confirmations | 60 per day | database trigger |
| Feedback | 10 per day | database trigger |
| Example answers | 30 per day | database trigger |

Over the limit → HTTP 429 with a plain message; nothing is saved. Counts live in `rate_events` (service role only), pruned after 7 days.

**Redaction:** text that other students can see (question text, note text) has these replaced by `[removed]` before it is saved: VTU USNs/roll numbers (e.g. `1AB22CS001`), Indian mobile numbers, email addresses, and anything after "Name:" / "USN:" / "Roll No:" labels. Uploaded files have their document metadata (author, creator, title) removed and photos are re-encoded without EXIF (which can hold GPS location).
