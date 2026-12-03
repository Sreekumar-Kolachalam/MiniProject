"""VTU question-paper rules (ported from the original Streamlit prototype's parser).

How a VTU paper looks after text extraction (one item per line):

    Module – 1
    Q.1                      <- question number (also "Q.01", "Q.10")
    a. Explain the ...       <- sub-part (also "a.", "a" alone, "a Explain ...")
    ... continued text ...
    10                       <- marks: a bare number line (before or after Bloom level / CO)
    L2 CO1
    b.
    ...
    OR
    Q.2 ...

Each module has two main questions, Q(2m-1) OR Q(2m), each worth 20 marks.
"""

import re

from ..models import ParsedQuestion

UNIVERSITY = "VTU"
MAIN_QUESTION_TOTAL = 20

PATTERNS: dict[str, re.Pattern[str]] = {
    # "Module – 1", "Module-1", "MODULE - 2" (any dash type)
    "module": re.compile(r"^\s*module\s*[-–—]?\s*(\d+)\s*$", re.I),
    # "Q.1", "Q.01", "Q.10" at the start of a line, optionally followed by text
    "question": re.compile(r"^\s*Q\.?\s*0*(\d{1,2})\b\s*(.*)$"),
    # Sub-part letter at the start of a line: "a.", "a", "a. Explain", "b  Elucidate".
    # Only accepted if it is the *next expected* letter (checked in code),
    # so a wrapped line like "a neat diagram." is not mistaken for part a.
    "subpart": re.compile(r"^\s*([a-e])(?:\.|\s|$)\s*(.*)$"),
    # Marks: a line that is only a 1-2 digit number, e.g. "10", "08", "6 "
    "marks": re.compile(r"^\s*(\d{1,2})\s*$"),
    # Bloom's level / course outcome columns: "L2", "CO1", "L2 CO1"
    "level_co": re.compile(r"^\s*(L\d)?\s*(CO\d)?\s*$"),
    # Page furniture, not question text
    "noise": re.compile(
        r"^\s*("
        r"OR"  # between the two choices of a module
        r"|[*\s]+"  # "* * * * *" end marker
        r"|USN|BCS\d+\w*|M|L|C|COs|Marks"  # column headers / code
        r"|\*?Bloom.*|Taxonomy|Level"  # model paper column header/footer
        r"|VTU-.*|\d{2}-\d{2}-\d{4}.*"  # download watermark timestamps
        r"|(AD\s*-\s*)+AD"  # watermark
        r"|Page\s+\d+\s+of\s+\d+|\d+\s+of\s+\d+"  # page numbers
        r")\s*$",
        re.I,
    ),
    # End of the paper: "* * * * *" or the model paper's "Bloom's Taxonomy Level:" footer
    "end": re.compile(r"^\s*(\*\s*\*\s*\*|Bloom.s Taxonomy Level\s*:)", re.I),
}

# Some model papers have the columns "Level | COs | Marks", where the CO is a bare number:
# "L1", "1", "10". When the header shows COs right before Marks, the first number is the CO.
MIN_LABELS = 4  # level/CO lines needed before marks must sit next to one
TRAILING_LEVEL = re.compile(r"^(.*\S)\s+L[1-6]$")
CO_BEFORE_MARKS = re.compile(r"^\s*COs?\s*\n\s*Marks\s*$", re.I | re.M)


# -- OCR text ---------------------------------------------------------------------------
# Tesseract reads the question table row by row, e.g. "Q.2 | a. | Explain ... | 10 | L2 | CO1",
# or without borders: "Q.01 a" / "Define ... LI col" with the marks on the next line.
# OCR misreads: CO5 -> COS/col, L2 -> 12/Ll/LI/Ul, "|" -> } { ] [ J, Module -> Medule.
# Numbers in labels may be misread as letters: "Q.l" = Q.1, "Q.I0" = Q.10, "Module-l" = Module 1.
_OCR_DIGIT = r"[\dlI|O]"
_OCR_DIGITS = str.maketrans({"l": "1", "i": "1", "I": "1", "|": "1", "O": "0", "o": "0"})
_OCR_MODULE = re.compile(rf"^\s*m.{{1,3}}ule\b\s*[^\w\s]*\s*({_OCR_DIGIT}{{1,2}})\b", re.I)
_OCR_QUESTION = re.compile(
    rf"^Q\.?\s*0*({_OCR_DIGIT}{{1,2}})(?![a-z])[\s_.]*(?:[JI|]?([a-e])[.)]?(?=\s|$))?\s*(.*)$",
    re.I,
)
_OCR_SUBPART = re.compile(r"^([a-e])[.)]?$")
_OCR_CO = re.compile(r"^C?C[O0Qo][\dlIiSs|]{1,2}$", re.I)
_OCR_LEVEL = re.compile(r"^(?:L\d|[LIlU1£][1-6lIi2]|Dv|v\)|D|Li)$", re.I)  # only next to a CO
_OCR_LABEL_STRICT = re.compile(r"^(?:L\d|C?C[O0Qo][\dlIiSs|]{1,2})$", re.I)  # safe alone
_OCR_MARKS = re.compile(r"^(\d{1,2})[)\]}]?$")
_OCR_BORDERS = str.maketrans({"}": "|", "{": "|", "]": "|", "[": "|"})


def ocr_number(label: str) -> int:
    """'l' -> 1, 'I0' -> 10, '07' -> 7."""
    return int(label.translate(_OCR_DIGITS))


def normalize_ocr_text(text: str) -> str:
    """Turn OCR output into the one-item-per-line shape that split_questions expects."""
    out: list[str] = []
    for raw in text.splitlines():
        if m := _OCR_MODULE.match(raw):
            out.append(f"Module - {ocr_number(m.group(1))}")
            continue
        cells = [c.strip(" _") for c in raw.translate(_OCR_BORDERS).split("|")]
        cells = [c for c in cells if c]
        for i, cell in enumerate(cells):
            out += _ocr_cell_lines(cell, rest=cells[i + 1 :])
    return "\n".join(out)


def _ocr_cell_lines(cell: str, rest: list[str]) -> list[str]:
    if m := _OCR_QUESTION.match(cell):
        lines = [f"Q.{ocr_number(m.group(1))}"]
        if m.group(2):
            lines.append(f"{m.group(2).lower()}.")
        return lines + (_ocr_cell_lines(m.group(3), rest) if m.group(3) else [])
    if _OCR_SUBPART.match(cell):
        return [f"{cell[0]}."]
    if _OCR_LABEL_STRICT.match(cell):
        return []
    if (columns := _column_tokens(cell)) is not None:
        return columns
    if m := _OCR_MARKS.match(cell):
        return [m.group(1)]
    if len(cell) > 3 and cell[0] in "abcde" and cell[1:3] in (". ", ") "):
        return [f"{cell[0]}."] + _ocr_cell_lines(cell[3:].strip(), rest)  # "b. Explain ..."
    text, marks = _split_tail(cell, rest)
    return [text, marks] if marks else [text]


def _column_tokens(cell: str) -> list[str] | None:
    """If the cell holds only the marks/level/CO columns ('10) L2', 'Ll co2'), the marks in it.

    Returns None when the cell contains real text.
    """
    tokens = cell.split()
    if len(tokens) == 2 and (m := _OCR_MARKS.match(tokens[0])) and _OCR_LEVEL.match(tokens[1]):
        return [m.group(1)]  # "06 Ll": marks and a misread level
    if not tokens or not all(
        _OCR_MARKS.match(t) or _OCR_CO.match(t) or _OCR_LEVEL.match(t) for t in tokens
    ):
        return None
    if not any(_OCR_CO.match(t) or re.fullmatch(r"L\d", t) for t in tokens):
        return None  # e.g. "D" or "Li" alone could be ordinary words
    return [m.group(1) for t in tokens if (m := _OCR_MARKS.match(t))]


def _split_tail(cell: str, rest: list[str]) -> tuple[str, str | None]:
    """Peel marks / level / CO tokens off the end of a text cell, in any order.

    'Define ... engineering. LI col 10' -> ('Define ... engineering.', '10')
    'Explain COCOMO II model. 10' + next cells 'L2', 'CO5' -> ('Explain COCOMO II model.', '10')
    """
    tokens = cell.split()
    marks: str | None = None
    saw_label = False
    while len(tokens) > 1:
        last = tokens[-1]
        if marks is None and (m := _OCR_MARKS.match(last)):
            marks = m.group(1)
        elif _OCR_CO.match(last):
            saw_label = True
            if len(tokens) > 2 and _OCR_LEVEL.match(tokens[-2]):
                tokens.pop()
        elif re.fullmatch(r"L\d", last):
            saw_label = True
        else:
            break
        tokens.pop()
    text = " ".join(tokens)
    if marks and not saw_label and not _marks_plausible(text, rest):
        return cell, None  # a number that belongs to the sentence
    return text, marks


def _marks_plausible(text: str, rest: list[str]) -> bool:
    """A bare trailing number is marks if label columns follow or the sentence has ended."""
    labels_follow = bool(rest) and all(
        _OCR_CO.match(r) or _OCR_LEVEL.match(r) or _column_tokens(r) is not None for r in rest
    )
    return labels_follow or text.endswith((".", "?", ")", ":"))


def or_group(q_no: int) -> str:
    """VTU pairs Q1/Q2, Q3/Q4, ...: both sides of the choice get the same group."""
    first = q_no if q_no % 2 else q_no - 1
    return f"Q{first}/Q{first + 1}"


class _Builder:
    """Collects lines into the sub-question currently being read."""

    def __init__(self) -> None:
        self.rows: list[ParsedQuestion] = []
        self.current: ParsedQuestion | None = None
        self.lines: list[str] = []
        self.level_seen = False
        self.co_skipped = False

    def start(self, module: int, q_no: int, part: str, first_text: str) -> None:
        self.close()
        self.current = ParsedQuestion(module=module, q_no=q_no, part=part, marks=None, text="")
        self.lines = []
        self.level_seen = False  # "L2" read for this part
        self.co_skipped = False  # the bare CO number read (papers with a "COs" column)
        if first_text.strip():
            self.add_text(first_text)

    def add_text(self, line: str) -> None:
        if tail := TRAILING_LEVEL.match(line):  # "... client server communication L2"
            line = tail.group(1)
            self.level_seen = True
        self.lines.append(line)

    def close(self) -> None:
        if self.current is None:
            return
        self.current.text = re.sub(r"\s+", " ", " ".join(self.lines)).strip()
        self.current.or_group = or_group(self.current.q_no)
        self.current.is_or_alternative = True
        self.rows.append(self.current)
        self.current = None

    def next_letter(self, q_no: int) -> str:
        """The sub-part letter we expect next ('a' for a fresh question)."""
        cur = self.current
        if cur is None or cur.q_no != q_no or not cur.part:
            return "a"
        return chr(ord(cur.part) + 1)


def split_questions(text: str) -> list[ParsedQuestion]:
    """Split paper text into one ParsedQuestion per sub-part (Q1a, Q1b, ...)."""
    b = _Builder()
    module: int | None = None
    q_no: int | None = None
    co_column = bool(CO_BEFORE_MARKS.search(text))

    lines = [raw.strip() for raw in text.splitlines() if raw.strip()]
    # Papers that print level/CO columns put the marks next to them (OCR clean-up drops labels).
    labelled = sum(_is_label(x) for x in lines) >= MIN_LABELS
    for i, line in enumerate(lines):
        if PATTERNS["end"].match(line) and q_no is not None:
            break
        if m := PATTERNS["module"].match(line):
            module = int(m.group(1))
            continue
        if module is None:
            continue  # still in the header (title, instructions)
        if m := PATTERNS["question"].match(line):
            q_no = int(m.group(1))
            _start_question(b, module, q_no, m.group(2).strip())
            continue
        if q_no is None:
            continue
        m = PATTERNS["subpart"].match(line)
        if m and m.group(1) == b.next_letter(q_no):
            b.start(module, q_no, m.group(1), m.group(2))
            continue
        if b.current is None:
            continue
        m = PATTERNS["marks"].match(line)
        if m and b.current.marks is None and (not labelled or _next_to_label(lines, i)):
            if co_column and b.level_seen and not b.co_skipped:
                b.co_skipped = True  # "L1 / 1 / 10": the 1 is the course outcome
            else:
                b.current.marks = int(m.group(1))
            continue
        if m := PATTERNS["level_co"].match(line):
            b.level_seen = b.level_seen or bool(m.group(1))
            b.co_skipped = b.co_skipped or bool(m.group(2))  # "CO1" printed: no bare CO number
        if PATTERNS["level_co"].match(line) or PATTERNS["noise"].match(line):
            continue
        b.add_text(line)
    b.close()
    return b.rows


def _is_label(line: str) -> bool:
    """'L2', 'CO1', 'L2 CO1' (Bloom level / course outcome columns)."""
    m = PATTERNS["level_co"].match(line)
    return bool(m and (m.group(1) or m.group(2))) or bool(TRAILING_LEVEL.match(line))


def _starts_something(line: str) -> bool:
    """A new part, question or module, the OR between choices, or the end of the paper."""
    return bool(
        re.match(r"^[a-e](?:\.|\s|$)", line)
        or PATTERNS["question"].match(line)
        or PATTERNS["module"].match(line)
        or PATTERNS["end"].match(line)
        or line.upper() == "OR"
    )


def _next_to_label(lines: list[str], i: int) -> bool:
    """Marks sit beside the level/CO columns ('08', 'L2', 'CO2' or 'L1', '1', '10').

    A bare number with no label next to it is part of the question, e.g. the 0 and 1
    of a transition table.
    """
    if lines[i].lstrip("0") == "":
        return False  # 0 is never marks
    before = lines[max(i - 2, 0) : i]
    near = [*before[-1:], *lines[i + 1 : i + 2]]
    if any(_is_label(x) for x in near):
        return True
    if i + 1 == len(lines) or _starts_something(lines[i + 1]):
        return True  # "Q.4 Explain QFD in detail." / "20" / next question
    # "L1 / 1 / 10": the CO is a bare number between the level and the marks
    return len(before) == 2 and _is_label(before[0]) and bool(PATTERNS["marks"].match(before[1]))


def _start_question(b: _Builder, module: int, q_no: int, rest: str) -> None:
    """Handle the text that follows "Q.N" on the same line."""
    b.close()
    if not rest:
        return
    sub = PATTERNS["subpart"].match(rest)
    if sub:
        b.start(module, q_no, sub.group(1), sub.group(2))
    else:  # question without sub-parts: text starts right after "Q.3"
        b.start(module, q_no, "", rest)
