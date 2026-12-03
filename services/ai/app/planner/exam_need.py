"""How much a subject's exam has to carry (change request #18). Formulas only.

The student enters their internal (CIE) marks and a target grade on the Grades page. From the
VTU 2022 regulations (22OB 4.4, 6.1, 6.3): CIE /50 (at least 20 to sit the exam), the exam
paper /100 counts as 50 (at least 35 to pass), grade by total %. Keep in step with
apps/web/lib/grades.ts.

A subject whose target needs a high exam score gets more time per topic: up to 25% more when
the whole paper is needed, nothing extra when half the paper is enough.
"""

import math
from dataclasses import dataclass

GRADE_MIN = {"O": 90, "A+": 80, "A": 70, "B+": 60, "B": 55, "C": 50, "P": 40}
CIE_MIN_FOR_SEE = 20
PAPER_PASS = 35
PAPER_MAX = 100
MAX_EXTRA = 0.25  # at most 25% more time per topic
EASY_SHARE = 0.5  # needing half the paper or less adds nothing


@dataclass(frozen=True)
class ExamNeed:
    grade: str
    paper: int  # exam marks out of 100 needed for the grade
    possible: bool


def needed_paper(cie: float, grade: str) -> ExamNeed:
    """The lowest exam paper mark (/100) that gives at least this grade, with this CIE."""
    paper = max(PAPER_PASS, math.ceil((GRADE_MIN[grade] - cie) * 2))
    return ExamNeed(grade, paper, cie >= CIE_MIN_FOR_SEE and paper <= PAPER_MAX)


def exam_need(entry: dict) -> ExamNeed | None:
    """From a grade_entries row; None unless the exam is still to come and there is a target."""
    if entry.get("cie_only") or entry.get("see") is not None or entry.get("cie") is None:
        return None
    grade = entry.get("target_grade")
    if grade not in GRADE_MIN:
        return None
    return needed_paper(float(entry["cie"]), grade)


def exam_factor(need: ExamNeed | None) -> float:
    """1.0 .. 1.25: more time per topic the more of the exam paper the target needs."""
    if need is None:
        return 1.0
    share = min(need.paper, PAPER_MAX) / PAPER_MAX
    extra = MAX_EXTRA * min(max((share - EASY_SHARE) / (1 - EASY_SHARE), 0.0), 1.0)
    return round(1 + extra, 3)


def exam_note(need: ExamNeed | None) -> str | None:
    if need is None:
        return None
    factor = exam_factor(need)
    if not need.possible:
        return f"grade {need.grade} needs more than the exam can give, so as much time as possible"
    if factor <= 1.0:
        return None
    return (
        f"you need {need.paper}/100 in the exam for grade {need.grade}, "
        f"so {round((factor - 1) * 100)}% more time"
    )
