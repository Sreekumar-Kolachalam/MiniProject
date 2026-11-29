from app.ingest.formats import get_format
from app.ingest.formats.vtu import PATTERNS, or_group, split_questions

SAMPLE = """
Fifth Semester Degree Examination
Note: Answer any FIVE full questions.
Module – 1
M
L
C
Q.1
a. Explain the waterfall model.
10
L2 CO1
b.
Explain incremental process models with
a neat diagram.
10
L2
CO1
OR
Q.2
a. Explain software myths.
08
L2 CO1
b.
Explain the unified process.
08
L2 CO1
c. What is a WebApp?
04
L1 CO1
Module-2
Q.03
a
Explain CRC modeling.
L1
CO2
10
Q.4 Explain QFD in detail.
20
* * * * *
USN
BCS501
"""


def test_splits_subparts_marks_and_modules():
    rows = split_questions(SAMPLE)
    assert [r.qid for r in rows] == ["Q1a", "Q1b", "Q2a", "Q2b", "Q2c", "Q3a", "Q4"]
    assert [r.marks for r in rows] == [10, 10, 8, 8, 4, 10, 20]
    assert [r.module for r in rows] == [1, 1, 1, 1, 1, 2, 2]


def test_wrapped_line_starting_with_a_is_not_a_new_part():
    assert (
        split_questions(SAMPLE)[1].text == "Explain incremental process models with a neat diagram."
    )


def test_marks_after_co_column_and_footer_ignored():
    q3a = split_questions(SAMPLE)[5]
    assert (q3a.text, q3a.marks) == ("Explain CRC modeling.", 10)


def test_question_without_subparts_keeps_text_from_same_line():
    q4 = split_questions(SAMPLE)[-1]
    assert (q4.part, q4.text, q4.marks) == ("", "Explain QFD in detail.", 20)


def test_or_choices_share_a_group():
    rows = split_questions(SAMPLE)
    assert {r.or_group for r in rows if r.q_no in (1, 2)} == {"Q1/Q2"}
    assert {r.or_group for r in rows if r.q_no in (3, 4)} == {"Q3/Q4"}
    assert all(r.is_or_alternative for r in rows)


def test_or_group_pairs_odd_with_next_even():
    assert [or_group(n) for n in (1, 2, 9, 10)] == ["Q1/Q2", "Q1/Q2", "Q9/Q10", "Q9/Q10"]


def test_header_text_before_first_module_is_ignored():
    assert all("Answer any FIVE" not in r.text for r in split_questions(SAMPLE))


def test_patterns():
    assert PATTERNS["module"].match("Module – 3").group(1) == "3"
    assert PATTERNS["module"].match("MODULE-4").group(1) == "4"
    assert PATTERNS["question"].match("Q.10").group(1) == "10"
    assert PATTERNS["question"].match("Q.01").group(1) == "1"
    assert PATTERNS["marks"].match("08 ")
    assert not PATTERNS["marks"].match("2000.")
    assert PATTERNS["noise"].match("AD - AD - AD")


def test_formats_are_looked_up_by_university():
    assert get_format("vtu") is not None
    assert get_format("UNKNOWN") is None
