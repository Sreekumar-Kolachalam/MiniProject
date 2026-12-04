"""Change request #20: last semester's SGPA shapes the plan (formula, no AI)."""

import asyncio
from datetime import date, timedelta

from app.planner.core import SubjectInput, TopicStats, make_plan
from app.planner.past_sgpa import needs_more_revision, sgpa_factor, sgpa_note
from app.planner.service import load_past_sgpa
from app.supabase import SupabaseError

START = date(2027, 1, 4)


def test_lower_sgpa_more_time_higher_sgpa_less_within_limits() -> None:
    assert sgpa_factor(None) == 1.0
    assert sgpa_factor(7.5) == 1.0
    assert sgpa_factor(5.5) == 1.1
    assert sgpa_factor(9.5) == 0.9
    assert sgpa_factor(10) == 0.9  # never lighter than x0.9
    assert sgpa_factor(0) == 1.2  # never longer than x1.2


def test_the_reason_says_why() -> None:
    assert sgpa_note(None) is None
    assert sgpa_note(7.5) is None
    assert sgpa_note(9.5) == "your last SGPA was 9.5, so 10% less time"
    assert sgpa_note(6.5) == "your last SGPA was 6.5, so 5% more time"
    assert sgpa_note(5.5) == "your last SGPA was 5.5, so 10% more time and earlier revisions"
    assert needs_more_revision(5.99) and not needs_more_revision(6.0)


def subject(sgpa: float | None) -> SubjectInput:
    topics = [
        TopicStats(f"t{i}", f"Topic {i}", 4, 3, 5, 0.8, 8)  # same as test_exam_need
        for i in range(3)
    ]
    return SubjectInput("s1", "BCS501", START + timedelta(days=30), topics, past_sgpa=sgpa)


def study_minutes(plan) -> int:  # noqa: ANN001
    return sum(t.minutes for t in plan.tasks if t.kind == "study")


def test_a_low_sgpa_gets_a_longer_plan_with_more_revisions() -> None:
    usual = make_plan([subject(None)], START, hours_per_day=4)
    weak = make_plan([subject(4.5)], START, hours_per_day=4)
    strong = make_plan([subject(9.8)], START, hours_per_day=4)
    assert study_minutes(strong) < study_minutes(usual) < study_minutes(weak)
    revisions = [sum(t.kind == "revision" for t in p.tasks) for p in (usual, weak)]
    assert revisions[1] >= revisions[0]
    reasons = " ".join(t.reason for t in weak.tasks if t.kind == "study")
    assert "your last SGPA was 4.5, so 15% more time and earlier revisions" in reasons


def test_a_low_sgpa_brings_the_second_revision_sooner() -> None:
    usual = make_plan([subject(None)], START, hours_per_day=4)
    weak = make_plan([subject(4.5)], START, hours_per_day=4)

    def gaps(plan) -> list[int]:  # noqa: ANN001
        first = min(t.date for t in plan.tasks if t.kind == "study" and t.topic_id == "t0")
        days = sorted({t.date for t in plan.tasks if t.kind == "revision" and t.topic_id == "t0"})
        return [(d - first).days for d in days]

    assert gaps(weak)[:2] == [1, 2]  # the "starting" spacing
    assert gaps(usual)[:2] == [1, 3]


class Rows:
    def __init__(self, rows: list[dict] | None) -> None:
        self.rows = rows
        self.params: dict = {}

    async def select_as_user(self, _token: str, table: str, params: dict) -> list[dict]:
        if self.rows is None:
            raise SupabaseError(f"read {table} failed with status 404")
        self.params = params
        return self.rows


def test_loads_the_latest_semester_and_tolerates_a_missing_table() -> None:
    db = Rows([{"semester": 4, "sgpa": "7.85"}])
    assert asyncio.run(load_past_sgpa(db, "token")) == 7.85  # type: ignore[arg-type]
    assert db.params["order"] == "semester.desc"
    assert asyncio.run(load_past_sgpa(Rows([]), "token")) is None  # type: ignore[arg-type]
    assert asyncio.run(load_past_sgpa(Rows(None), "token")) is None  # type: ignore[arg-type]
