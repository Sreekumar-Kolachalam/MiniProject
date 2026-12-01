# 0017 Adaptive plans, AI tutor and built-in AI (change requests #13-#15)

**Status:** accepted (requested by the project lead on 1 Dec 2026, after the teacher's review).

## Why
The teacher asked: (1) one student learns a topic in 30 minutes, another in 2 hours: does the plan
adjust? (2) Can an AI help each student understand at their own level? Before this, plans used the
same minutes for everyone and the AI explained the same way to everyone.

## Decision
**#13 The plan adapts (formulas, no AI).**
- Ticking a task asks two optional questions: how long it really took, and "how well do you
  understand it now?" (1-5). Saved in `task_checkins` (owner-only).
- "Check yourself" on each topic page: the 3 most likely past questions, self-marked (could
  answer / partly / not yet), saved in `topic_checks`. The tutor's verdict on check questions is
  saved there too.
- Learner model (`services/ai/app/learner/model.py`):
  - **pace** = moving average of actual / planned minutes (recent sessions weigh 30%; each ratio
    capped at 0.25x-4x; result 0.5x-2x; needs 2 sessions).
  - **topic difficulty** = median of all students' ratios on that topic, only with 3+ students
    (an aggregate function; nobody's rows are shown), kept within 0.75x-1.5x.
  - **mastery** (0-1) = weighted average of confidence at setup (1), latest understanding (2) and
    latest quick check (3). **Level**: just starting (< 40%), getting there (< 75%), exam-ready.
- Planner: topic minutes x pace x difficulty (30-180 min); priority uses mastery once the student
  has checked in on a topic; revision gaps by level (starting +1/+2/+5/+10, getting there
  +1/+3/+7/+14, exam-ready +2/+7/+14); understanding 1-2 after the full time adds one more session
  (half the time). Every check-in replans the rest; every reason says why.
- Replanning now keeps the revisions of topics already studied (before, they were dropped).

**#14 AI tutor.** `/tutor` chats (owner-only `tutor_chats`, `tutor_messages`) and a one-click
"Answer & explain with AI" on topic-page and question-page questions: an exam answer sized to the
marks (about 40 words per mark), an explanation in the style of the student's level, and a check
question. The tutor tags the student's answer [CORRECT]/[PARTLY]/[WRONG]; after a wrong answer it
explains again another way. Only the subject, topic, question and chat text plus a teaching style
go to the AI: never names, emails, USNs, scores or the word "weak". The same question explained
again reopens the saved chat (no new AI call). Without AI: answer steps, example answers, notes and
the quick check still work, and the page says how to turn AI on. Limit: 60 tutor messages an hour.

**#15 Built-in AI.** Settings offers Standard, **StudyPilot AI (built-in)** and own key.
The built-in AI is the server's provider, which can now be any provider from the fixed list with
the server's own key (`LLM_PROVIDER`, `LLM_API_KEY`, set on Render): e.g. a free Groq or Gemini
key. 20 requests a day per student, admin kill switch, same redaction. Students who had "AI
features" switched on are moved to built-in AI; the old switch is gone from Settings.

## Consequences
- The core stays deterministic: the AI never changes marks, priorities or plans; only check
  results (numbers) feed the formulas.
- Free provider tiers limit requests per minute and day, and some may use what is sent to improve
  their models (check the provider's terms). Fine for a class; switch to a paid key for wider use.
