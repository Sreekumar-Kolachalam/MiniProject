from collections import defaultdict
from datetime import date, timedelta

import pytest

from app.planner.core import (
    REVISION_MINUTES,
    SubjectInput,
    TopicStats,
    make_plan,
    pyq_days,
    topic_minutes,
)

START = date(2027, 1, 4)  # a Monday


def topics(n: int = 6, prefix: str = "t") -> list[TopicStats]:
    return [
        TopicStats(f"{prefix}{i}", f"Topic {prefix}{i}", papers=5 - i % 5, in_last_n=4, last_n=5,
                   paper_share=(5 - i % 5) / 5, marks_per_paper=10 - i)
        for i in range(n)
    ]  # fmt: skip


def subject(sid: str = "s1", days: int = 20, n: int = 6, **kw) -> SubjectInput:
    return SubjectInput(sid, sid.upper(), START + timedelta(days=days), topics(n, sid), **kw)


def per_day(plan) -> dict[date, int]:
    total: dict[date, int] = defaultdict(int)
    for t in plan.tasks:
        total[t.date] += t.minutes
    return total


@pytest.mark.parametrize("hours", [0.5, 1, 2.25, 4])
def test_budget_is_never_exceeded(hours: float):
    plan = make_plan([subject("s1", 15), subject("s2", 25)], START, hours)
    assert plan.tasks
    assert all(m <= hours * 60 for m in per_day(plan).values())


def test_per_weekday_hours_are_respected():
    plan = make_plan([subject(days=14)], START, 2, hours_by_weekday={5: 4, 6: 0})
    totals = per_day(plan)
    assert all(totals.get(d, 0) == 0 for d in totals if d.weekday() == 6)
    assert max(m for d, m in totals.items() if d.weekday() == 5) <= 240


def test_revisions_come_only_after_first_study():
    plan = make_plan([subject(days=30)], START, 2)
    first_study = {}
    for t in plan.tasks:
        if t.kind == "study":
            first_study.setdefault(t.topic_id, t.date)
    revisions = [t for t in plan.tasks if t.kind == "revision"]
    assert revisions
    for r in revisions:
        assert r.topic_id in first_study and r.date > first_study[r.topic_id]
        assert (r.date - first_study[r.topic_id]).days in (1, 3, 7, 14)
        assert r.minutes == REVISION_MINUTES


def test_nothing_on_or_after_the_exam():
    s = subject(days=12)
    plan = make_plan([s], START, 3)
    assert max(t.date for t in plan.tasks) < s.exam_date


def test_last_days_before_the_exam_are_pyq_practice():
    s = subject(days=12, repeats=["Explain COCOMO II model.", "Explain SCRUM."])
    plan = make_plan([s], START, 2)
    pyq = [t for t in plan.tasks if t.kind == "pyq"]
    assert (
        {t.date for t in pyq}
        == pyq_days(s.exam_date, START)
        == {s.exam_date - timedelta(days=d) for d in (1, 2)}
    )
    assert all(t.kind == "pyq" for t in plan.tasks if t.date in {p.date for p in pyq})
    assert "Explain COCOMO II model." in pyq[0].reason


def test_exam_tomorrow_means_pyq_today_only():
    plan = make_plan([subject(days=1)], START, 3)
    assert [(t.date, t.kind) for t in plan.tasks] == [(START, "pyq")]
    assert any("no time left" in n for n in plan.notes)


def test_zero_hours_plans_nothing_and_says_so():
    plan = make_plan([subject()], START, 0)
    assert plan.tasks == []
    assert any("0 study hours" in n for n in plan.notes)


def test_past_exam_is_skipped():
    plan = make_plan([subject(days=0), subject("s2", days=-3)], START, 2)
    assert plan.tasks == []
    assert len([n for n in plan.notes if "has passed" in n]) == 2


def test_five_subjects_are_interleaved_nearest_exam_first():
    subjects = [subject(f"s{i}", days=8 + 4 * i, n=5) for i in range(5)]
    plan = make_plan(subjects, START, 3)
    assert {t.subject_id for t in plan.tasks} == {s.subject_id for s in subjects}
    first_day = [t.subject_id for t in plan.tasks if t.date == START and t.kind == "study"]
    assert first_day[0] == "s0"
    assert all(m <= 180 for m in per_day(plan).values())
    for s in subjects:
        assert all(t.date < s.exam_date for t in plan.tasks if t.subject_id == s.subject_id)


def test_confident_topics_are_skipped_and_highest_priority_goes_first():
    s = subject(days=20, confidence={"s10": 5})
    plan = make_plan([s], START, 2)
    assert "s10" not in {t.topic_id for t in plan.tasks}
    assert any("skipped Topic s10" in n for n in plan.notes)
    assert plan.tasks[0].topic_id == "s11"  # next biggest marks once s10 is known


def test_minutes_per_topic_are_45_to_90_by_marks():
    t = topics(1)[0]
    assert topic_minutes(t, max_marks=10, syllabus_only=False) == 90
    assert topic_minutes(TopicStats("x", "x", marks_per_paper=0), 10, False) == 45
    assert topic_minutes(t, 10, syllabus_only=True) == 60


def test_every_task_has_a_reason():
    plan = make_plan([subject()], START, 2)
    study = next(t for t in plan.tasks if t.kind == "study")
    assert study.reason.startswith(
        "Topic s10: asked in 4 of the last 5 papers, about 10 marks per paper"
    )
    assert all(t.reason for t in plan.tasks)


def test_syllabus_only_mode_still_plans_every_topic():
    plan = make_plan([subject(syllabus_only=True)], START, 3)
    assert {t.topic_id for t in plan.tasks if t.kind == "study"} == {f"s1{i}" for i in range(6)}
    assert "no past papers yet" in plan.tasks[0].reason


def test_replanning_subtracts_minutes_already_studied():
    full = make_plan([subject()], START, 2)
    studied = sum(t.minutes for t in full.tasks if t.topic_id == "s10" and t.kind == "study")
    again = make_plan([subject(studied_minutes={"s10": studied})], START + timedelta(days=2), 2)
    assert "s10" not in {t.topic_id for t in again.tasks if t.kind == "study"}


def test_minutes_already_used_today_reduce_todays_budget():
    plan = make_plan([subject()], START, 2, used_minutes={START: 90})
    assert per_day(plan)[START] <= 30
