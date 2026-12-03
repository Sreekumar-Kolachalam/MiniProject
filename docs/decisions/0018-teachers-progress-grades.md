# 0018: Teacher accounts, progress monitoring and the grade calculator

**Date:** 2026-12-03 · **Status:** accepted (decided by the project lead in change requests #16–#18)

**Decision:**
- **Teacher accounts need an admin.** "I am a teacher" at sign-up creates a `teacher_requests` row (always `pending`, college taken from the profile). Only `decide_teacher_request()` (admins) can approve; approval sets `profiles.role = 'faculty'`. Students can't set their own role (column grant unchanged).
- **"By teacher" comes only from the server.** `by_teacher` on announcements, notes, papers and example answers is set by a trigger from the author's role at insert and never changes after. Teacher announcements are official at once (as before for faculty); teacher notes and answers are listed first and have no voting; students' items keep votes and the trust rules of decision 0011.
- **The real college.** The seed's demo college (`…0002`) is now Rao Bahadur Y Mahabaleswarappa Engineering College (RYMEC). The made-up "Ask the college" documents stay test fixtures only (none were ever on the live site).
- **Progress is the student's choice to share.** `profiles.share_progress` (off by default). A teacher (faculty of the same college) may then read that student's check-ins and quick checks; never plans, chats or grades. Graphs and the improving / steady / needs-help label are formulas (`apps/web/lib/progress.ts`), same pace weights as the planner.
- **Grades follow the 2022 regulations.** CIE /50 (≥ 20 to sit the SEE), SEE paper /100 scaled to /50 (≥ 35/100 to pass), total ≥ 40, grade by total %, SGPA/CGPA weighted by credits (from the official scheme). Marks are owner-only. A target grade that needs more than half the exam paper adds up to 25% study time per topic in the plan, with the reason shown.

**Why:** the teacher asked how students are monitored; students should decide who sees their data; a self-chosen "teacher" label would let anyone fake trusted posts.

**Revisit when:** the college wants teachers to see whole classes without opt-in (needs consent from the college and students), or VTU changes the passing rules.
