"""VTU question-paper rules (ported from prototype/parser.py).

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

    def start(self, module: int, q_no: int, part: str, first_text: str) -> None:
        self.close()
        self.current = ParsedQuestion(module=module, q_no=q_no, part=part, marks=None, text="")
        self.lines = [first_text] if first_text.strip() else []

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

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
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
        if (m := PATTERNS["marks"].match(line)) and b.current.marks is None:
            b.current.marks = int(m.group(1))
            continue
        if PATTERNS["level_co"].match(line) or PATTERNS["noise"].match(line):
            continue
        b.lines.append(line)
    b.close()
    return b.rows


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
