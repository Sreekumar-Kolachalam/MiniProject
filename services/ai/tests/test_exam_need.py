"""Change request #18: a subject whose target grade needs a high exam mark gets more time."""

import asyncio
from datetime import date, timedelta

from app.planner.core import SubjectInput, TopicStats, make_plan
from app.planner.exam_need import ExamNeed, exam_factor, exam_need, exam_note, needed_paper
from app.planner.service import load_exam_needs
from app.supabase import SupabaseError

START = date(2027, 1, 4)


def test_needed_exam_marks_follow_the_vtu_rules() -> None:
    assert needed_paper(38, "A") == ExamNeed("A", 64, True)  # 70 - 38 = 32 of 50 -> 64/100
    assert needed_paper(38, "P") == ExamNeed("P", 35, True)  # the 35/100 pass mark, not 4/100
    assert needed_paper(25, "O") == ExamNeed("O", 130, False)  # more than the paper
    assert needed_paper(18, "P").possible is False  # under 20/50 CIE: can't sit the exam


def test_only_open_exams_with_a_target_count() -> None:
    assert exam_need({"cie": 38, "see": None, "cie_only": False, "target_grade": "A"}) == ExamNeed(
        "A", 64, True
    )
    assert exam_need({"cie": 38, "see": 70, "cie_only": False, "target_grade": "A"}) is None  # done
    assert exam_need({"cie": 38, "see": None, "cie_only": False, "target_grade": None}) is None
    assert exam_need({"cie": 88, "see": None, "cie_only": True, "target_grade": "O"}) is None


def test_more_time_the_more_of_the_paper_is_needed() -> None:
    assert exam_factor(None) == 1.0
    assert exam_factor(ExamNeed("P", 35, True)) == 1.0  # half the paper or less: nothing extra
    assert exam_factor(ExamNeed("A", 75, True)) == 1.125
    assert exam_factor(ExamNeed("O", 130, False)) == 1.25  # capped
    assert (
        exam_note(ExamNeed("A", 75, True))
        == "you need 75/100 in the exam for grade A, so 12% more time"
    )
    assert exam_note(ExamNeed("P", 35, True)) is None


def subject(need: ExamNeed | None) -> SubjectInput:
    topics = [
        TopicStats(
            f"t{i}",
            f"Topic {i}",
            papers=4,
            in_last_n=3,
            last_n=5,
            paper_share=0.8,
            marks_per_paper=8,
        )
        for i in range(3)
    ]
    return SubjectInput("s1", "BCS501", START + timedelta(days=30), topics, exam_need=need)


def study_minutes(plan) -> int:  # noqa: ANN001
    return sum(t.minutes for t in plan.tasks if t.kind == "study")


def test_a_demanding_target_lengthens_the_plan_and_says_why() -> None:
    easy = make_plan([subject(None)], START, hours_per_day=4)
    hard = make_plan([subject(ExamNeed("O", 100, True))], START, hours_per_day=4)
    assert study_minutes(hard) > study_minutes(easy)
    reasons = " ".join(t.reason for t in hard.tasks if t.kind == "study")
    assert "you need 100/100 in the exam for grade O" in reasons


class NoGradesTable:
    """A database where the grades table is missing (migration not applied yet)."""

    async def select_as_user(self, _token: str, table: str, _params: dict) -> list[dict]:
        raise SupabaseError(f"read {table} failed with status 404")


def test_a_missing_grades_table_does_not_stop_planning() -> None:
    assert asyncio.run(load_exam_needs(NoGradesTable(), "token")) == {}  # type: ignore[arg-type]
