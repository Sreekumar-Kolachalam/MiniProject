"""LOCAL DEV ONLY: OCR accuracy on real scans, against a typed copy of the same exam.

Each pair is one exam that we have both as a college's scan and as a typed PDF (or gold set).
A question counts as right when the scan gives the same question number, part and marks, and
its text is at least 80% similar to the typed text.
Run from services/ai:  .venv/bin/python -m scripts.eval_scan_pairs
"""

import sys
from pathlib import Path

from rapidfuzz import fuzz

from app.ingest.formats import vtu
from app.ingest.gold import load_gold
from app.ingest.models import ParsedQuestion
from app.ingest.pipeline import read_paper

from .paper_manifest import DATASET

GOLD = Path(__file__).resolve().parents[1] / "tests" / "gold"
PAPERS = DATASET / "papers"
SIMILAR = 80
PAIRS = [  # (scan, typed copy: a PDF or a gold JSON)
    (
        PAPERS / "BCS501" / "BCS501-dec-2025-jan-2026-acharya-scan-for-ocr-test.pdf",
        GOLD / "BCS501-dec-2025-jan-2026.json",
    ),
    (
        PAPERS / "BCS502" / "BCS502-dec-2025-jan-2026-acharya.pdf",
        PAPERS / "BCS502" / "BCS502-dec-2025-jan-2026-bldeacet.pdf",
    ),
    (
        PAPERS / "BCS503" / "BCS503-dec-2025-jan-2026-acharya.pdf",
        PAPERS / "BCS503" / "BCS503-dec-2025-jan-2026-bldeacet.pdf",
    ),
]


def typed_questions(path: Path) -> dict[str, tuple[int | None, str]]:
    if path.suffix == ".json":
        return {
            f"Q{q['q_no']}{q['part'] or ''}": (q["marks"], q["text"])
            for q in load_gold(path)["questions"]
        }
    reading = read_paper(vtu, path.read_bytes(), "pdf")
    assert not isinstance(reading, str), reading
    return {q.qid: (q.marks, q.text) for q in reading[0]}


def score(scan: list[ParsedQuestion], typed: dict[str, tuple[int | None, str]]) -> int:
    right = 0
    for q in scan:
        if q.qid in typed:
            marks, text = typed[q.qid]
            if q.marks == marks and fuzz.ratio(q.text.lower(), text.lower()) >= SIMILAR:
                right += 1
    return right


def main() -> int:
    total_right = total = 0
    for scan_path, typed_path in PAIRS:
        if not scan_path.exists() or not typed_path.exists():
            print(f"missing (see docs/datasets.md): {scan_path.name}")
            continue
        typed = typed_questions(typed_path)
        reading = read_paper(vtu, scan_path.read_bytes(), "pdf")
        if isinstance(reading, str):
            print(f"{scan_path.name:58} not read: {reading}")
            total += len(typed)
            continue
        questions, problems, _, how = reading
        right = score(questions, typed)
        status = "passes the checks" if not problems else f"{len(problems)} problems"
        print(f"{scan_path.name:58} {right:2}/{len(typed):<2} right  ({how}, {status})")
        total_right += right
        total += len(typed)
    if total:
        print(f"{'ALL':58} {total_right:2}/{total:<2} right  ({total_right / total:.0%})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
