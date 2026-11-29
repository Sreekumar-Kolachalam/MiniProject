"""Print parser accuracy per paper against the gold set.

Run from services/ai:  .venv/bin/python -m scripts.eval_parser
"""

import sys
from pathlib import Path

from app.ingest.extract import extract_pdf
from app.ingest.formats import get_format
from app.ingest.gold import compare, load_gold

ROOT = Path(__file__).resolve().parents[3]
GOLD_DIR = Path(__file__).resolve().parents[1] / "tests" / "gold"


def main() -> int:
    total_expected = total_correct = 0
    for gold_path in sorted(GOLD_DIR.glob("*.json")):
        gold = load_gold(gold_path)
        fmt = get_format(gold["university"])
        if fmt is None:
            print(f"{gold['paper']}: no format for {gold['university']}")
            continue
        text = extract_pdf((ROOT / gold["source"]).read_bytes()).text
        result = compare(fmt.split_questions(text), gold["questions"])
        mark = "" if gold["verified"] else "  (gold NOT verified)"
        score = f"{result.correct:3}/{result.expected:<3} {result.accuracy:6.1%}"
        print(f"{gold['paper']:40} {score}{mark}")
        for problem in result.problems:
            print(f"    - {problem}")
        total_expected += result.expected
        total_correct += result.correct
    if total_expected:
        overall = total_correct / total_expected
        print(f"{'ALL':40} {total_correct:3}/{total_expected:<3} {overall:6.1%}")
    return 0 if total_correct == total_expected else 1


if __name__ == "__main__":
    sys.exit(main())
