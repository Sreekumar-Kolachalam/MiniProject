"""Table-aware OCR for scanned papers (app/ingest/ocr_table.py)."""

import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from app.ingest.formats import vtu
from app.ingest.ocr import tesseract_available
from app.ingest.ocr_table import Word, _questions, _write, find_table, read_table
from app.ingest.validate import validate

needs_tesseract = pytest.mark.skipif(not tesseract_available(), reason="Tesseract not installed")


def rebuilt(lines: list[Word], marks: list[Word], labels: list[Word]) -> list[str]:
    return _write(_questions(lines, marks, labels))


# -- rebuilding the paper from rows ---------------------------------------------------------
def test_each_marks_figure_starts_a_part_and_or_moves_to_the_next_question() -> None:
    lines = [
        Word("Module - 1", 0),
        Word("Explain the waterfall model.", 100),
        Word("Explain prototyping", 200),
        Word("with an example.", 240),
        Word("OR", 300),
        Word("Explain the spiral model.", 400),
    ]
    marks = [Word("10", 100), Word("10", 200), Word("20", 400)]
    assert rebuilt(lines, marks, []) == [
        "Module - 1",
        "Q.1",
        "a.",
        "Explain the waterfall model.",
        "10",
        "b.",
        "Explain prototyping",
        "with an example.",
        "10",
        "OR",
        "Q.2 Explain the spiral model.",
        "20",
    ]


def test_a_question_number_read_in_its_column_wins_over_the_count() -> None:
    lines = [Word("Module - 2", 0), Word("Define a DFA.", 100)]
    assert rebuilt(lines, [Word("20", 100)], [Word("4", 100)]) == [
        "Module - 2",
        "Q.4 Define a DFA.",
        "20",
    ]


def test_a_number_a_few_pixels_below_its_row_stays_on_that_row() -> None:
    lines = [Word("Module - 3", 0), Word("Explain patents.", 100), Word("Explain designs.", 200)]
    marks = [Word("10", 100), Word("10", 200)]
    out = rebuilt(lines, marks, [Word("5", 104)])
    assert out == [
        "Module - 3",
        "Q.5",
        "a.",
        "Explain patents.",
        "10",
        "b.",
        "Explain designs.",
        "10",
    ]


def test_text_above_the_first_module_row_is_left_out() -> None:
    lines = [Word("Fifth Semester B.E. Degree Examination", 0), Word("Module - 1", 50)]
    lines.append(Word("Explain the waterfall model.", 100))
    assert rebuilt(lines, [Word("20", 100)], [])[0] == "Module - 1"


def test_the_rebuilt_text_splits_and_passes_the_checks() -> None:
    lines = [Word("Module - 1", 0), Word("Explain the waterfall model.", 100)]
    lines += [
        Word("Explain prototyping.", 200),
        Word("OR", 300),
        Word("Explain the spiral model.", 400),
    ]
    marks = [Word("10", 100), Word("10", 200), Word("20", 400)]
    questions = vtu.split_questions("\n".join(rebuilt(lines, marks, [])))
    assert [(q.qid, q.marks) for q in questions] == [("Q1a", 10), ("Q1b", 10), ("Q2", 20)]
    problems = validate(questions, 20)
    assert not [p for p in problems if "marks" in p or "parts add up" in p]


# -- finding the table ----------------------------------------------------------------------
def ruled_page(
    columns: list[int], rows: list[int], size: tuple[int, int] = (1600, 2000)
) -> Image.Image:
    page = Image.new("L", size, 255)
    draw = ImageDraw.Draw(page)
    top, bottom = rows[0], rows[-1]
    for x in columns:
        draw.line([(x, top), (x, bottom)], fill=0, width=3)
    for y in rows:
        draw.line([(columns[0], y), (columns[-1], y)], fill=0, width=3)
    return page


def test_the_tables_column_lines_are_found_and_erased() -> None:
    columns = [100, 200, 260, 1300, 1380, 1450, 1520]
    table = find_table(ruled_page(columns, [300, 500, 700, 1700]))
    assert table is not None
    assert all(abs(a - b) <= 3 for a, b in zip(table.columns, columns, strict=True))
    assert table.top <= 302 and table.bottom >= 1698
    assert np.asarray(table.page)[600, 150] == 255 and np.asarray(table.page)[300, 700] == 255


def test_a_page_without_a_table_has_none() -> None:
    page = Image.new("L", (1600, 2000), 255)
    ImageDraw.Draw(page).line([(100, 100), (1500, 100)], fill=0, width=3)  # a lone rule
    assert find_table(page) is None


# -- reading a drawn table end to end -------------------------------------------------------
def drawn_paper() -> Image.Image:
    columns = [80, 220, 300, 1900, 2010, 2110, 2220]
    rows = [200, 300, 420, 540, 640, 760, 860]
    page = ruled_page(columns, rows, size=(2300, 3300))  # an A4 page at 300 dpi is 2480x3508
    draw = ImageDraw.Draw(page)
    font = ImageFont.load_default(size=40)
    cells = [  # (row top, Q, part, text, marks)
        (200, "", "", "Module - 1", ""),
        (300, "Q.1", "a.", "Explain the waterfall model with a neat diagram.", "10"),
        (420, "", "b.", "Explain prototyping and when it is used.", "10"),
        (540, "", "", "OR", ""),
        (640, "Q.2", "a.", "Explain the spiral model and its risks.", "12"),
        (760, "", "b.", "Write a note on agile methods.", "8"),
    ]
    for top, q, part, text, marks in cells:
        y = top + 30
        draw.text((100, y), q, fill=0, font=font)
        draw.text((235, y), part, fill=0, font=font)
        x = 1000 if text in ("OR", "Module - 1") else 330
        draw.text((x, y), text, fill=0, font=font)
        draw.text((1925, y), marks, fill=0, font=font)
    return page


@needs_tesseract
def test_a_ruled_question_table_is_read_into_questions_with_marks() -> None:
    reading = read_table([drawn_paper()])
    assert reading is not None and reading.pages_with_table == 1
    questions = vtu.split_questions(reading.text)
    assert [(q.qid, q.marks) for q in questions] == [
        ("Q1a", 10),
        ("Q1b", 10),
        ("Q2a", 12),
        ("Q2b", 8),
    ]
    assert questions[0].text.startswith("Explain the waterfall model")
    assert questions[3].text.startswith("Write a note on agile")
