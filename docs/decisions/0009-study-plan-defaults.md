# 0009: Study-plan defaults

**Date:** 2026-11-29 · **Status:** accepted (default from the build guide; the team can change it)

**Decision:**
- Study time per topic: **45 minutes, plus up to 45 more by marks**: `45 + 45 × topic marks ÷ highest topic marks`, rounded to 15 minutes (so 45–90 min). In syllabus-only mode every topic gets 60 minutes.
- Confidence (1–5, default 1) scales the time: 5 = "I know this" → the topic is skipped (but still noted).
- `priority = frequency × marks × (1 − confidence) × urgency`, where frequency = 0.2 + share of papers asking it, marks = 0.5 + marks ÷ max marks, urgency = 1 + 7 ÷ (days to exam + 1).
- Revision: 15 minutes at +1, +3, +7 and +14 days after a topic is first studied, never on or after its exam day and never on PYQ days.
- Past-paper (PYQ) practice: the last day before an exam (the last 2 days if the exam is 10+ days away), linked to that subject's most repeated questions.
- Several subjects: every day the highest-priority topic across subjects is planned next; urgency makes the subject with the nearest exam come first.

**Why:** Matches the architecture's formula and the guide's suggestion (45–90 min by marks) with simple, explainable rules.
