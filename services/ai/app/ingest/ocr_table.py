"""Table-aware OCR for scanned VTU papers.

VTU papers print the questions in a bordered table: | Q.1 | a. | question text | M | L | C |.
Read as one page, Tesseract keeps the question text but drops the narrow columns (question
number, part letter, marks), so the splitter finds nothing. Here we:

1. find the table's vertical ruling lines (long runs of ink, numpy only) and erase all lines,
2. cut the question-text column into single text lines (blank gaps between them),
3. read each line on its own, plus, at the same height, the marks cell and the question
   number cell (only where they have ink),
4. rebuild the paper from what reads reliably:
   - every marks figure starts a new part (each part has exactly one, beside its first line),
   - questions start at "Module" / "OR" rows and at a question number read in the Q column
     (Module m -> Q(2m-1) OR Q(2m) when no number is read),
   and write it in the splitter's one-item-per-line shape ("Module - 1", "Q.1", "a.", text, 10).

Single part letters ("a.", "b.") are not read: in narrow cells Tesseract rarely gets them.
No table found -> None, and the caller uses the plain OCR reading.
"""

import re
from dataclasses import dataclass, field

import numpy as np
import pytesseract
from PIL import Image

from .ocr import MIN_CHARS, MIN_MEAN_CONFIDENCE, preprocess

# Finding the table
MIN_LINE_FRACTION = 0.05  # column-line ink adds up to this share of the page height
COLUMN_STRENGTH = 0.35  # a column line is at least this strong compared to the strongest
MIN_HLINE_FRACTION = 0.25  # a horizontal ruling line spans at least this share of the width
RULE_FRACTION = 0.6  # straight ink across this share of a column (over a few rows) is a line
BORDER_SLACK = 10  # px: a row may start this far above its cell's top border on a tilted scan
RULE_SPREAD = 4  # px: rows on each side a slightly tilted line may spread over
MERGE_PX = 14  # vertical lines closer than this are one line
MIN_VLINE_PX = 60  # px: shorter vertical ink is a letter stroke, not a ruling line
MIN_BANDS = 4  # columns needed to call it a question table (Q, text, marks, ...)
EDGE_PX = 6  # stay this far inside a column, clear of its border lines
# Cutting the text column into lines
ROW_INK = 0.004  # share of a pixel row that must be ink to count as text
ROW_GAP = 6  # px: blank gaps up to this size do not split a line
MIN_ROW = 14  # px: shorter strips are specks
ROW_PAD = 6  # px of margin added around each strip before reading it
MIN_CELL_INK = 40  # ink pixels needed before a marks / number cell is worth reading
# Reading
MIN_LINE_CONF = 30.0  # a line Tesseract is less sure of than this is noise
SAME_ROW = 15  # px: a question number this close below a row is on it
PAGE_STEP = 100_000  # y offset per page, so rows from several pages sort in reading order
LINE_CONFIG = "--psm 7"
DIGITS_CONFIG = "--psm 7 -c tessedit_char_whitelist=0123456789()"

EDGE_NOISE = " |_‘’“”'\"~=;"  # left over from cell borders at the ends of a line
_MODULE = re.compile(r"^\W*m.{1,3}ule\b\s*[^\w\s]*\s*([\dlIO|]{1,2})\b", re.I)
_OR = re.compile(r"^\W*OR\W*$", re.I)
_Q_LABEL = re.compile(r"Q\s*[.,]?\s*0*([\dlIO|]{1,2})\b", re.I)
_MARKS = re.compile(r"^\(?(\d{1,2})\)?$")
_DIGITS = str.maketrans({"l": "1", "L": "1", "i": "1", "I": "1", "|": "1", "O": "0", "o": "0"})


@dataclass
class Word:
    text: str
    y: float  # top of the row, page offset included
    conf: float = 0.0


@dataclass
class TableReading:
    text: str
    mean_confidence: float
    chars: int
    pages_with_table: int

    @property
    def trusted(self) -> bool:
        return self.mean_confidence >= MIN_MEAN_CONFIDENCE and self.chars >= MIN_CHARS


# -- finding the table ---------------------------------------------------------------------
def ink_threshold(a: np.ndarray) -> int:
    """Otsu's threshold: the grey level that best separates ink from paper."""
    hist = np.bincount(a.ravel(), minlength=256).astype(np.float64)
    levels = np.arange(256)
    weight = np.cumsum(hist)
    mean = np.cumsum(hist * levels)
    total, total_mean = weight[-1], mean[-1]
    between = np.zeros(256)
    valid = (weight > 0) & (weight < total)
    w0, m0 = weight[valid], mean[valid]
    between[valid] = (total_mean * w0 / total - m0) ** 2 / (w0 * (total - w0))
    return int(np.argmax(between)) + 1  # Otsu's level itself is ink: pixels < this are ink


def runs(mask: np.ndarray, length: int, axis: int) -> np.ndarray:
    """Pixels that belong to a run of at least `length` ink pixels along `axis`.

    A morphological opening with a straight line, done with cumulative sums.
    """
    m = (mask.T if axis == 1 else mask).astype(np.int32)
    n = m.shape[0]
    if length > n:
        return np.zeros_like(mask)
    c = np.vstack([np.zeros((1, m.shape[1]), np.int32), np.cumsum(m, axis=0)])
    starts = ((c[length:] - c[:-length]) == length).astype(np.int32)  # all-ink window from i
    s = np.vstack([np.zeros((1, m.shape[1]), np.int32), np.cumsum(starts, axis=0)])
    idx = np.arange(n)
    lo = np.clip(idx - length + 1, 0, starts.shape[0])
    hi = np.clip(idx + 1, 0, starts.shape[0])
    covered = (s[hi] - s[lo]) > 0
    return covered.T if axis == 1 else covered


def spans(flags: np.ndarray, gap: int) -> list[tuple[int, int]]:
    """(start, end) of the runs of True, joining runs separated by at most `gap` Falses."""
    idx = np.flatnonzero(flags)
    if idx.size == 0:
        return []
    out = [[int(idx[0]), int(idx[0])]]
    for i in idx[1:]:
        if i - out[-1][1] <= gap + 1:
            out[-1][1] = int(i)
        else:
            out.append([int(i), int(i)])
    return [(a, b) for a, b in out]


@dataclass
class Table:
    columns: list[int]  # x of each vertical line, left to right
    top: int
    bottom: int
    page: np.ndarray  # the page with the ruling lines erased
    threshold: int  # grey level below which a pixel is ink
    original: np.ndarray  # the page as scanned (after clean-up), lines and all


def find_table(gray: Image.Image) -> Table | None:
    a = np.asarray(gray)
    threshold = ink_threshold(a)
    ink = a < threshold
    h, w = ink.shape
    vertical = runs(ink, max(int(h * 0.02), MIN_VLINE_PX), axis=0)
    horizontal = runs(ink, int(w * MIN_HLINE_FRACTION), axis=1)
    score = vertical.sum(axis=0)
    columns = [round((s + e) / 2) for s, e in spans(score >= h * MIN_LINE_FRACTION, MERGE_PX)]
    if columns:  # lines in a figure are much weaker than the table's own column lines
        strength = [int(score[max(x - MERGE_PX, 0) : x + MERGE_PX + 1].max()) for x in columns]
        strongest = max(strength)
        columns = [
            x for x, s in zip(columns, strength, strict=True) if s >= COLUMN_STRENGTH * strongest
        ]
    if len(columns) < MIN_BANDS + 1:
        return None
    # The table is where most column lines run together (the USN boxes above have their own).
    near = np.stack(
        [vertical[:, max(x - MERGE_PX, 0) : x + MERGE_PX + 1].any(axis=1) for x in columns],
        axis=1,
    )
    rows = np.flatnonzero(near.sum(axis=1) >= max(3, len(columns) // 2 + 1))
    if rows.size == 0:
        return None
    page = a.copy()
    page[vertical | horizontal] = 255
    return Table(columns, int(rows.min()), int(rows.max()), page, threshold, a)


# -- reading one page ----------------------------------------------------------------------
def _band(table: Table, first: int, last: int | None = None) -> tuple[np.ndarray, list[int]]:
    """Columns first..last of the table (one column if last is None), with its ruling lines.

    Returns the column with its lines whitened, and the height of each line across it (the
    borders between its cells). A ruling line is long straight runs of ink, added up over a
    few rows so a slightly tilted line still counts; a diagonal watermark never does.
    """
    left = table.columns[first] + EDGE_PX
    right = table.columns[(first if last is None else last) + 1] - EDGE_PX
    original = table.original[table.top : table.bottom + 1, left:right]
    band = table.page[table.top : table.bottom + 1, left:right].copy()
    if not band.size:
        return band, []
    straight = runs(original < table.threshold, max(band.shape[1] // 8, 20), axis=1)
    per_row = straight.sum(axis=1)
    window = np.convolve(per_row, np.ones(2 * RULE_SPREAD + 1), mode="same")
    rules = window >= band.shape[1] * RULE_FRACTION
    band[straight] = 255
    return band, [round((a + b) / 2) for a, b in spans(rules, 2)]


def text_rows(band: np.ndarray, threshold: int) -> list[tuple[int, int]]:
    """Top and bottom of each line of text in a column."""
    ink = (band < threshold).sum(axis=1)
    rows = spans(ink > max(2, band.shape[1] * ROW_INK), ROW_GAP)
    return [(a, b) for a, b in rows if b - a >= MIN_ROW]


def _read(cell: np.ndarray, config: str) -> tuple[str, float]:
    d = pytesseract.image_to_data(
        Image.fromarray(cell), config=config, output_type=pytesseract.Output.DICT
    )
    words = [(t.strip(), float(c)) for t, c in zip(d["text"], d["conf"], strict=True) if t.strip()]
    if not words:
        return "", 0.0
    return " ".join(t for t, _ in words), sum(c for _, c in words) / len(words)


def _cell(band: np.ndarray, top: int, bottom: int, threshold: int) -> np.ndarray | None:
    cell = band[max(top - ROW_PAD, 0) : bottom + ROW_PAD + 1]
    if cell.size == 0 or int((cell < threshold).sum()) < MIN_CELL_INK:
        return None
    return np.pad(cell, 10, constant_values=255)


@dataclass
class PageReading:
    lines: list[Word]
    marks: list[Word]
    labels: list[Word]  # question numbers, text = "7"


def read_page(image: Image.Image, offset: float = 0.0) -> PageReading | None:
    """The text, marks and question numbers of one page, row by row; None without a table."""
    table = find_table(preprocess(image))
    if table is None:
        return None
    widths = [b - a for a, b in zip(table.columns, table.columns[1:], strict=False)]
    text_i = int(np.argmax(widths))
    text, cell_tops = _band(table, text_i)
    marks_band = _band(table, text_i + 1)[0] if text_i + 1 < len(widths) else None
    left, question_tops = _band(table, 0, text_i - 1) if text_i > 0 else (None, [])
    reading = PageReading([], [], [])
    figures: list[int] = []  # where each marks figure's ink starts, in the column
    for top, bottom in text_rows(text, table.threshold):
        y = offset + table.top + top
        cell = _cell(text, top, bottom, table.threshold)
        if cell is None:
            continue
        line, conf = _read(cell, LINE_CONFIG)
        line = line.strip(EDGE_NOISE)  # stray border bits and quote marks at the ends
        if line and conf >= MIN_LINE_CONF:  # placed in its cell, so it sorts with its marks
            cell_top = offset + table.top + _cell_top(cell_tops, top)
            reading.lines.append(Word(line, max(y, cell_top), conf))
        # A marks figure or question number may sit in the middle of its cell; it belongs to
        # the whole cell, so it counts from the cell's top border.
        if marks_band is not None and (figure := _marks(marks_band, top, bottom, table.threshold)):
            value, ink = figure
            if all(abs(ink - seen) > SAME_ROW for seen in figures):  # not read from a line above
                figures.append(ink)
                start = offset + table.top + _cell_top(cell_tops, top)
                if any(w.y == start for w in reading.marks):  # no line between two parts
                    start = y
                reading.marks.append(Word(value, start))
        if left is not None:
            start = offset + table.top + _cell_top(question_tops, top)
            if not any(w.y == start for w in reading.labels):
                reading.labels += _label(left, top, bottom, table.threshold, start)
    return reading


def _cell_top(borders: list[int], top: int) -> float:
    """The border just above a row; the row's own top if there is none."""
    above = [b for b in borders if b <= top + BORDER_SLACK]  # a tilted scan shifts a few px
    return above[-1] + 0.5 if above else float(top)


def _marks(band: np.ndarray, top: int, bottom: int, threshold: int) -> tuple[str, int] | None:
    """The marks figure beside a row, and the height where its ink starts in the column."""
    cell = _cell(band, top, bottom, threshold)
    if cell is None:
        return None
    value, _ = _read(cell, DIGITS_CONFIG)
    m = _MARKS.match(value)
    if not m or not 1 <= int(m.group(1)) <= 20:
        return None
    first = max(top - ROW_PAD, 0)
    ink_rows = np.flatnonzero((band[first : bottom + ROW_PAD + 1] < threshold).any(axis=1))
    return m.group(1), first + int(ink_rows[0])


def _label(band: np.ndarray, top: int, bottom: int, threshold: int, y: float) -> list[Word]:
    cell = _cell(band, top, bottom, threshold)
    if cell is None:
        return []
    text, _ = _read(cell, LINE_CONFIG)
    m = _Q_LABEL.search(text)
    if not m:
        return []
    number = int(m.group(1).translate(_DIGITS))
    return [Word(str(number), y)] if 1 <= number <= 10 else []


# -- rebuilding the paper ------------------------------------------------------------------
@dataclass
class _Question:
    top: float
    number: int | None = None
    module: int | None = None
    parts: list[tuple[str, list[str]]] = field(default_factory=list)  # (marks, text lines)
    loose: list[str] = field(default_factory=list)  # text before the first marks figure


def _questions(lines: list[Word], marks: list[Word], labels: list[Word]) -> list[_Question]:
    """Questions start at Module / OR rows and read numbers; parts start at marks figures."""
    # A question number a few px below its row's first marks figure or line is on that row.
    starts = sorted({w.y for w in marks} | {w.y for w in lines})
    labels = [
        Word(w.text, next((y for y in starts if w.y - SAME_ROW <= y <= w.y), w.y)) for w in labels
    ]
    # On the same row: the question number first, then the marks figure, then the text.
    events = sorted(
        [(w.y, 2, i, w.text) for i, w in enumerate(lines)]  # i keeps a cell's lines in order
        + [(w.y, 1, 0, w.text) for w in marks]
        + [(w.y, 0, 0, w.text) for w in labels]
    )
    questions: list[_Question] = []
    current: _Question | None = None

    def fresh(y: float) -> _Question:
        nonlocal current
        if current is None or current.parts or current.loose:
            current = _Question(y)
            questions.append(current)
        return current

    for y, kind, _, text in events:
        if kind == 0:
            fresh(y).number = int(text)
        elif kind == 2 and (m := _MODULE.match(text)):
            fresh(y).module = int(m.group(1).translate(_DIGITS))
        elif kind == 2 and _OR.match(text):
            fresh(y)
        elif current is None:
            continue  # above the first Module row (headings)
        elif kind == 1:
            current.parts.append((text, []))
        elif current.parts:
            current.parts[-1][1].append(text)
        else:
            current.loose.append(text)
    previous = 0
    for q in questions:
        if q.number is None:
            q.number = 2 * q.module - 1 if q.module else previous + 1
        previous = q.number
    return [q for q in questions if q.parts]


def _write(questions: list[_Question]) -> list[str]:
    out: list[str] = []
    module = None
    for q in questions:
        assert q.number is not None
        m = (q.number + 1) // 2
        if m != module:
            out.append(f"Module - {m}")
            module = m
        elif q.number % 2 == 0:
            out.append("OR")
        out.append(f"Q.{q.number}")
        parts = q.parts
        if q.loose:  # text above the first marks figure belongs to the first part
            parts = [(parts[0][0], q.loose + parts[0][1]), *parts[1:]]
        for letter, (marks, text) in zip("abcde", parts, strict=False):
            if len(parts) > 1:
                out.append(f"{letter}.")
            elif text:
                out[-1] = f"{out[-1]} {text[0]}"  # one part: text follows "Q.3" on its line
                text = text[1:]
            out += text
            out.append(marks)
    return out


def read_table(images: list[Image.Image]) -> TableReading | None:
    """The whole paper read table-aware, or None if no page has a question table."""
    lines: list[Word] = []
    marks: list[Word] = []
    labels: list[Word] = []
    pages = 0
    for n, image in enumerate(images):
        page = read_page(image, offset=n * PAGE_STEP)
        if page is None:
            continue
        pages += 1
        lines += page.lines
        marks += page.marks
        labels += page.labels
    if not pages:
        return None
    text = "\n".join(_write(_questions(lines, marks, labels)))
    mean = sum(w.conf for w in lines) / len(lines) if lines else 0.0
    return TableReading(text, round(mean, 1), len(text.strip()), pages)
