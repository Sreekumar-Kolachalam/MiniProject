# 0011: Announcement trust and moderation

**Date:** 2026-11-29 · **Status:** accepted (default chosen in autonomous mode)

- **Class reps are verified by an admin**, who sets `profiles.role = 'rep'` (or `faculty`). There is no self-service rep request yet.
- A post by a rep/faculty of that college is **official** immediately. Otherwise: unverified → **confirmed** after 3 distinct students of the college confirm (authors can't confirm their own) → **official** when a rep/faculty/admin approves.
- Only confirmed/official deadlines appear on students' plans as deadlines; unverified ones are shown as "unconfirmed" and never change a plan.
- Deadlines are read in Indian day-month-year order (`05/12` = 5 December) and always shown for the poster to confirm or edit.
- **Moderation**: admins see open reports, can take a note down (private + uploader −1 reputation), remove an announcement, or **ban** a user. Banned users can still read and study but can't post, confirm, vote or report.

## Update, 30 Nov 2026 (change request #8, decided by the project lead)
- Posts can be any class update: deadline, test/exam, class cancelled/holiday, event, general notice (`announcements.kind`). A date is required only for deadlines and tests; only dated, trusted posts reach plans and reminders.
- "Confirm" became **voting**: ↑ "this is true" (+1) and ↓ "this is false" (−1), one vote per student, changeable or removable (`confirmations.value`).
- **5 upvotes → confirmed** (was 3 confirmations). **At least 3 downvotes and more down than up → disputed**: shown faded with a warning and kept off plans and reminders. Otherwise unverified. Recounted on every vote change.
- Unchanged: rep/faculty posts are official at once, authors can't vote on their own posts, banned users can't vote, Report stays for spam.

## Update, 3 Dec 2026 (change request #17, decision 0018)
- Teachers become `faculty` only through an admin's approval of a teacher request. Their announcements, notes, papers and example answers carry "By teacher" (`by_teacher`, set by the server) and are trusted at once; teacher notes and answers are listed first and have no voting.
