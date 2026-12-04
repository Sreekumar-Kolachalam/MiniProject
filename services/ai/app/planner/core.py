"""Day-by-day study planner (no database, no LLM). Rules: decisions 0009 and 0017.

priority(topic) = frequency x marks x (1 - knowledge) x urgency(days to exam)
  knowledge = mastery from the learner model when the student has checked in on the topic,
  else their confidence at setup.
minutes(topic) = minutes by marks x the student's pace x the topic's difficulty (#13)
  x the exam mark the target grade needs (#18) x last semester's SGPA (#20)
Revisions are spaced by mastery: weaker topics come back sooner and more often.
Each day: due revisions first, then PYQ practice on PYQ days, then study the
highest-priority topics until the day's minutes are used up.
"""

from dataclasses import dataclass, field
from datetime import date, timedelta

from ..learner.model import LEVEL_LABEL, REVISION_GAPS, level_of, pace_note, revision_gaps
from .exam_need import ExamNeed, exam_factor, exam_note
from .past_sgpa import needs_more_revision, sgpa_factor, sgpa_note

SLOT = 15  # minutes: smallest planned block
BASE_MINUTES, EXTRA_MINUTES = 45, 45
SYLLABUS_ONLY_MINUTES = 60
REVISION_MINUTES = 15
REVISION_OFFSETS = (1, 3, 7, 14)
LONG_RUN_DAYS = 10  # exams further away than this get 2 PYQ days instead of 1
MIN_TOPIC_MINUTES, MAX_TOPIC_MINUTES = 30, 180  # after pace and difficulty
EXTRA_SESSION_BELOW = 3  # understanding 1-2 after studying -> one more session
HARDER, EASIER = 1.15, 0.85  # topic difficulty worth mentioning


@dataclass(frozen=True)
class TopicStats:
    topic_id: str
    name: str
    papers: int = 0  # how many papers asked it
    in_last_n: int = 0
    last_n: int = 0  # size of the "last N papers" window
    paper_share: float = 0.0
    marks_per_paper: float = 0.0


@dataclass(frozen=True)
class SubjectInput:
    subject_id: str
    code: str
    exam_date: date
    topics: list[TopicStats]
    confidence: dict[str, int] = field(default_factory=dict)  # topic_id -> 1..5
    repeats: list[str] = field(default_factory=list)  # most repeated questions, for PYQ tasks
    syllabus_only: bool = False
    studied_minutes: dict[str, int] = field(default_factory=dict)  # for replanning
    # The learner model (#13). Defaults = no check-ins yet = the plan by marks alone.
    pace: float = 1.0
    difficulty: dict[str, float] = field(default_factory=dict)  # topic_id -> 0.75..1.5
    mastery: dict[str, float] = field(default_factory=dict)  # topic_id -> 0..1, from check-ins
    understanding: dict[str, int] = field(default_factory=dict)  # latest rating 1..5
    studied_on: dict[str, date] = field(default_factory=dict)  # first study day, for revisions
    revised: set[tuple[str, date]] = field(default_factory=set)  # revisions already done
    # #18: the exam mark the student's target grade needs (from the Grades page).
    exam_need: ExamNeed | None = None
    # #20: the SGPA of the student's latest earlier semester (sign-up or Grades page).
    past_sgpa: float | None = None


@dataclass
class Task:
    date: date
    subject_id: str
    topic_id: str | None
    minutes: int
    kind: str  # study | revision | pyq
    reason: str


@dataclass
class Plan:
    tasks: list[Task]
    notes: list[str]


# -- formula pieces ----------------------------------------------------------------------
def confidence_norm(c: int) -> float:
    return (min(max(c, 1), 5) - 1) / 4


def urgency(days_to_exam: int) -> float:
    return 1 + 7 / (max(days_to_exam, 0) + 1)


def round_slot(minutes: float) -> int:
    return max(SLOT, int(round(minutes / SLOT)) * SLOT)


def topic_minutes(topic: TopicStats, max_marks: float, syllabus_only: bool) -> int:
    if syllabus_only or max_marks <= 0:
        return SYLLABUS_ONLY_MINUTES
    return round_slot(BASE_MINUTES + EXTRA_MINUTES * topic.marks_per_paper / max_marks)


def adapted_minutes(base: int, pace: float, difficulty: float, exam: float = 1.0) -> int:
    """Time for this student on this topic: base x pace x difficulty x exam need (#18),
    in 15-minute slots."""
    minutes = base * pace * difficulty * exam
    return round_slot(min(max(minutes, MIN_TOPIC_MINUTES), MAX_TOPIC_MINUTES))


def knowledge_priority(
    topic: TopicStats, max_marks: float, knowledge: float, syllabus_only: bool
) -> float:
    if syllabus_only or max_marks <= 0:
        frequency = marks = 1.0
    else:
        frequency = 0.2 + topic.paper_share
        marks = 0.5 + topic.marks_per_paper / max_marks
    return frequency * marks * (1 - min(max(knowledge, 0.0), 1.0))


def base_priority(
    topic: TopicStats, max_marks: float, confidence: int, syllabus_only: bool
) -> float:
    return knowledge_priority(topic, max_marks, confidence_norm(confidence), syllabus_only)


def pyq_days(exam_date: date, start: date) -> set[date]:
    days_left = (exam_date - start).days
    count = 2 if days_left > LONG_RUN_DAYS else 1
    return {
        exam_date - timedelta(days=i)
        for i in range(1, count + 1)
        if exam_date - timedelta(days=i) >= start
    }


def study_reason(
    t: TopicStats, confidence: int, syllabus_only: bool, extras: list[str] | None = None
) -> str:
    if syllabus_only:
        base = f"{t.name}: in your syllabus (no past papers yet); your confidence {confidence}/5"
    else:
        asked = (
            f"asked in {t.in_last_n} of the last {t.last_n} papers"
            if t.last_n
            else f"asked in {t.papers} papers"
        )
        marks = f"about {t.marks_per_paper:.0f} marks per paper"
        base = f"{t.name}: {asked}, {marks}; your confidence {confidence}/5"
    return "; ".join([base, *(extras or [])])


def adaptive_notes(s: SubjectInput, topic_id: str) -> list[str]:
    """Why this student's plan differs from the plan by marks alone (#13)."""
    notes = []
    if topic_id in s.mastery:
        notes.append(f"from your check-ins you know about {s.mastery[topic_id]:.0%} of it")
    d = s.difficulty.get(topic_id, 1.0)
    if d >= HARDER:
        notes.append("classmates usually need longer on this topic")
    elif d <= EASIER:
        notes.append("classmates usually finish this topic quickly")
    note = pace_note(s.pace)
    if note:
        notes.append(note)
    exam = exam_note(s.exam_need)
    if exam:
        notes.append(exam)
    sgpa = sgpa_note(s.past_sgpa)
    if sgpa:
        notes.append(sgpa)
    return notes


# -- the planner ---------------------------------------------------------------------------
@dataclass
class _Work:
    subject: SubjectInput
    topic: TopicStats
    priority: float
    remaining: int
    confidence: int
    first_day: date | None = None
    gaps: tuple[int, ...] = REVISION_OFFSETS
    extras: list[str] = field(default_factory=list)


def make_plan(
    subjects: list[SubjectInput],
    start: date,
    hours_per_day: float,
    hours_by_weekday: dict[int, float] | None = None,
    used_minutes: dict[date, int] | None = None,
) -> Plan:
    """hours_by_weekday: 0=Monday..6=Sunday overrides hours_per_day.
    used_minutes: minutes already spent on a day (tasks done today when replanning)."""
    notes: list[str] = []
    upcoming = [s for s in subjects if s.exam_date > start]
    for s in subjects:
        if s.exam_date <= start:
            notes.append(f"{s.code}: the exam date has passed, so it is not planned.")
    if not upcoming:
        return Plan([], notes)

    revisions: dict[date, list[_Work]] = {}
    work = _work_items(upcoming, notes, start, revisions)
    pyq = {s.subject_id: pyq_days(s.exam_date, start) for s in upcoming}
    tasks: list[Task] = []
    last_day = max(s.exam_date for s in upcoming) - timedelta(days=1)
    day = start
    while day <= last_day:
        budget = _budget(day, hours_per_day, hours_by_weekday) - (used_minutes or {}).get(day, 0)
        budget = _plan_revisions(day, budget, revisions.pop(day, []), pyq, tasks)
        budget = _plan_pyq(day, budget, upcoming, pyq, tasks)
        _plan_study(day, budget, work, pyq, revisions, tasks)
        day += timedelta(days=1)

    for w in work:
        if w.remaining > 0:
            notes.append(f"{w.subject.code}: no time left for {w.topic.name} ({w.remaining} min).")
    if hours_per_day <= 0 and not hours_by_weekday:
        notes.append("You have 0 study hours per day, so nothing could be planned.")
    return Plan(sorted(tasks, key=lambda t: (t.date, t.kind != "revision", t.kind != "pyq")), notes)


def _work_items(
    subjects: list[SubjectInput],
    notes: list[str],
    start: date,
    revisions: dict[date, list[_Work]],
) -> list[_Work]:
    work = []
    for s in subjects:
        max_marks = max((t.marks_per_paper for t in s.topics), default=0.0)
        for t in s.topics:
            w = _work_item(s, t, max_marks, notes)
            if w is None:
                continue
            first = s.studied_on.get(t.topic_id)
            if first is not None:  # already studied: keep its revisions when replanning
                w.first_day = first
                _schedule_revisions(w, first, start, revisions)
            work.append(w)
    return work


def _work_item(s: SubjectInput, t: TopicStats, max_marks: float, notes: list[str]) -> _Work | None:
    c = s.confidence.get(t.topic_id, 1)
    mastery = s.mastery.get(t.topic_id)
    knowledge = mastery if mastery is not None else confidence_norm(c)
    p = knowledge_priority(t, max_marks, knowledge, s.syllabus_only)
    if p <= 0:
        why = "you know it well from your check-ins" if mastery is not None else ""
        notes.append(f"{s.code}: skipped {t.name} ({why or f'your confidence is {c}/5'}).")
        return None
    total = adapted_minutes(
        topic_minutes(t, max_marks, s.syllabus_only),
        s.pace,
        s.difficulty.get(t.topic_id, 1.0),
        exam_factor(s.exam_need) * sgpa_factor(s.past_sgpa),
    )
    studied = s.studied_minutes.get(t.topic_id, 0)
    remaining = total - studied
    extras = adaptive_notes(s, t.topic_id)
    rating = s.understanding.get(t.topic_id)
    if (
        remaining <= 0
        and rating is not None
        and rating < EXTRA_SESSION_BELOW
        and studied < 2 * total
    ):
        remaining = max(total // 2, MIN_TOPIC_MINUTES)
        extras = [f"you rated your understanding {rating}/5, so one more session", *extras]
    return _Work(
        s, t, p, round_slot(remaining) if remaining > 0 else 0, c,
        gaps=_gaps(s, mastery), extras=extras,
    )  # fmt: skip


def _gaps(s: SubjectInput, mastery: float | None) -> tuple[int, ...]:
    """Revision spacing: by mastery; with no check-ins yet and a low last SGPA, sooner (#20)."""
    if mastery is None and needs_more_revision(s.past_sgpa):
        return REVISION_GAPS["starting"]
    return revision_gaps(mastery)


def _schedule_revisions(
    w: _Work, first: date, start: date, revisions: dict[date, list[_Work]]
) -> None:
    for gap in w.gaps:
        day = first + timedelta(days=gap)
        if day >= start and (w.topic.topic_id, day) not in w.subject.revised:
            revisions.setdefault(day, []).append(w)


def _budget(day: date, hours: float, by_weekday: dict[int, float] | None) -> int:
    h = (by_weekday or {}).get(day.weekday(), hours)
    return int(max(h, 0) * 60) // SLOT * SLOT


def _plan_revisions(
    day: date, budget: int, due: list[_Work], pyq: dict[str, set[date]], tasks: list[Task]
) -> int:
    for w in due:
        if (
            day >= w.subject.exam_date
            or day in pyq[w.subject.subject_id]
            or budget < REVISION_MINUTES
        ):
            continue
        offset = (day - w.first_day).days if w.first_day else 0
        reason = f"{w.topic.name}: revision {offset} day(s) after you first studied it"
        mastery = w.subject.mastery.get(w.topic.topic_id)
        if mastery is not None:
            reason += f"; spaced for your level ({LEVEL_LABEL[level_of(mastery)].lower()})"
        tasks.append(
            Task(day, w.subject.subject_id, w.topic.topic_id, REVISION_MINUTES, "revision", reason)
        )
        budget -= REVISION_MINUTES
    return budget


def _plan_pyq(
    day: date,
    budget: int,
    subjects: list[SubjectInput],
    pyq: dict[str, set[date]],
    tasks: list[Task],
) -> int:
    today = [s for s in subjects if day in pyq[s.subject_id]]
    if not today or budget < SLOT:
        return budget
    share = budget // len(today) // SLOT * SLOT
    for s in today:
        if share < SLOT:
            break
        top = "; ".join(s.repeats[:3])
        reason = f"{s.code} exam on {s.exam_date:%d %b}: solve past papers under exam timing"
        if top:
            reason += f". Most repeated: {top}"
        tasks.append(Task(day, s.subject_id, None, share, "pyq", reason))
        budget -= share
    return budget


def _plan_study(
    day: date,
    budget: int,
    work: list[_Work],
    pyq: dict[str, set[date]],
    revisions: dict[date, list[_Work]],
    tasks: list[Task],
) -> None:
    while budget >= SLOT:
        open_work = [
            w
            for w in work
            if w.remaining > 0
            and day < w.subject.exam_date
            and day not in pyq[w.subject.subject_id]
        ]
        if not open_work:
            return
        w = max(open_work, key=lambda x: x.priority * urgency((x.subject.exam_date - day).days))
        take = min(w.remaining, budget)
        if w.first_day is None:
            w.first_day = day
            _schedule_revisions(w, day, day, revisions)
        reason = study_reason(w.topic, w.confidence, w.subject.syllabus_only, w.extras)
        tasks.append(Task(day, w.subject.subject_id, w.topic.topic_id, take, "study", reason))
        w.remaining -= take
        budget -= take
