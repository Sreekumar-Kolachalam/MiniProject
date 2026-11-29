"""Day-by-day study planner (no database, no LLM). Rules: docs/decisions/0009.

priority(topic) = frequency x marks x (1 - confidence) x urgency(days to exam)
Each day: due revisions first, then PYQ practice on PYQ days, then study the
highest-priority topics until the day's minutes are used up.
"""

from dataclasses import dataclass, field
from datetime import date, timedelta

SLOT = 15  # minutes: smallest planned block
BASE_MINUTES, EXTRA_MINUTES = 45, 45
SYLLABUS_ONLY_MINUTES = 60
REVISION_MINUTES = 15
REVISION_OFFSETS = (1, 3, 7, 14)
LONG_RUN_DAYS = 10  # exams further away than this get 2 PYQ days instead of 1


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


def base_priority(
    topic: TopicStats, max_marks: float, confidence: int, syllabus_only: bool
) -> float:
    if syllabus_only or max_marks <= 0:
        frequency = marks = 1.0
    else:
        frequency = 0.2 + topic.paper_share
        marks = 0.5 + topic.marks_per_paper / max_marks
    return frequency * marks * (1 - confidence_norm(confidence))


def pyq_days(exam_date: date, start: date) -> set[date]:
    days_left = (exam_date - start).days
    count = 2 if days_left > LONG_RUN_DAYS else 1
    return {
        exam_date - timedelta(days=i)
        for i in range(1, count + 1)
        if exam_date - timedelta(days=i) >= start
    }


def study_reason(t: TopicStats, confidence: int, syllabus_only: bool) -> str:
    if syllabus_only:
        return f"{t.name}: in your syllabus (no past papers yet); your confidence {confidence}/5"
    asked = (
        f"asked in {t.in_last_n} of the last {t.last_n} papers"
        if t.last_n
        else f"asked in {t.papers} papers"
    )
    marks = f"about {t.marks_per_paper:.0f} marks per paper"
    return f"{t.name}: {asked}, {marks}; your confidence {confidence}/5"


# -- the planner ---------------------------------------------------------------------------
@dataclass
class _Work:
    subject: SubjectInput
    topic: TopicStats
    priority: float
    remaining: int
    confidence: int
    first_day: date | None = None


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

    work = _work_items(upcoming, notes)
    pyq = {s.subject_id: pyq_days(s.exam_date, start) for s in upcoming}
    revisions: dict[date, list[_Work]] = {}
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


def _work_items(subjects: list[SubjectInput], notes: list[str]) -> list[_Work]:
    work = []
    for s in subjects:
        max_marks = max((t.marks_per_paper for t in s.topics), default=0.0)
        for t in s.topics:
            c = s.confidence.get(t.topic_id, 1)
            p = base_priority(t, max_marks, c, s.syllabus_only)
            if p <= 0:
                notes.append(f"{s.code}: skipped {t.name} (your confidence is {c}/5).")
                continue
            minutes = topic_minutes(t, max_marks, s.syllabus_only) - s.studied_minutes.get(
                t.topic_id, 0
            )
            if minutes > 0:
                work.append(_Work(s, t, p, round_slot(minutes), c))
    return work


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
            for off in REVISION_OFFSETS:
                revisions.setdefault(day + timedelta(days=off), []).append(w)
        reason = study_reason(w.topic, w.confidence, w.subject.syllabus_only)
        tasks.append(Task(day, w.subject.subject_id, w.topic.topic_id, take, "study", reason))
        w.remaining -= take
        budget -= take
