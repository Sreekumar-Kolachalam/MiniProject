"""Checks a parsed paper before we trust it. Any problem sends the paper to review."""

from collections import defaultdict

from .models import ParsedQuestion


def validate(questions: list[ParsedQuestion], main_question_total: int) -> list[str]:
    """Human-readable problems; an empty list means the paper looks right."""
    if not questions:
        return ["No questions found"]
    problems: list[str] = []
    problems += _part_problems(questions)
    problems += _total_problems(questions, main_question_total)
    problems += _or_problems(questions)
    return problems


def _part_problems(questions: list[ParsedQuestion]) -> list[str]:
    problems: list[str] = []
    seen: set[str] = set()
    for q in questions:
        if q.qid in seen:
            problems.append(f"{q.qid}: appears twice")
        seen.add(q.qid)
        if q.marks is None:
            problems.append(f"{q.qid}: marks missing")
        if not q.text:
            problems.append(f"{q.qid}: text missing")
    return problems


def _total_problems(questions: list[ParsedQuestion], expected: int) -> list[str]:
    totals: dict[int, int] = defaultdict(int)
    for q in questions:
        totals[q.q_no] += q.marks or 0
    return [
        f"Q{q_no}: parts add up to {total}, expected {expected}"
        for q_no, total in sorted(totals.items())
        if total != expected
    ]


def _or_problems(questions: list[ParsedQuestion]) -> list[str]:
    sides: dict[str, set[int]] = defaultdict(set)
    for q in questions:
        if q.or_group:
            sides[q.or_group].add(q.q_no)
    return [
        f"{group}: only one side of the OR choice was found"
        for group, q_nos in sorted(sides.items())
        if len(q_nos) != 2
    ]
