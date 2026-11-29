from app.ingest.models import ParsedQuestion
from app.ingest.validate import validate


def q(q_no: int, part: str, marks: int | None, text: str = "Explain.") -> ParsedQuestion:
    first = q_no if q_no % 2 else q_no - 1
    return ParsedQuestion(1, q_no, part, marks, text, f"Q{first}/Q{first + 1}", True)


GOOD = [q(1, "a", 10), q(1, "b", 10), q(2, "a", 8), q(2, "b", 8), q(2, "c", 4)]


def test_a_correct_module_has_no_problems():
    assert validate(GOOD, 20) == []


def test_nothing_parsed():
    assert validate([], 20) == ["No questions found"]


def test_marks_must_add_up_to_20():
    assert validate([q(1, "a", 10), q(1, "b", 8), q(2, "", 20)], 20) == [
        "Q1: parts add up to 18, expected 20"
    ]


def test_missing_marks_and_text_are_reported():
    problems = validate([q(1, "a", None), q(1, "b", 20, ""), q(2, "", 20)], 20)
    assert "Q1a: marks missing" in problems
    assert "Q1b: text missing" in problems


def test_or_choice_needs_both_sides():
    assert validate([q(1, "a", 10), q(1, "b", 10)], 20) == [
        "Q1/Q2: only one side of the OR choice was found"
    ]


def test_duplicate_part_is_reported():
    problems = validate([*GOOD, q(1, "a", 10)], 20)
    assert "Q1a: appears twice" in problems
