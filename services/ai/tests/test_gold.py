"""The parser must reproduce every verified gold file exactly (Step 1.2 target: 100%)."""

from pathlib import Path

import pytest

from app.ingest.extract import extract_pdf
from app.ingest.formats import get_format
from app.ingest.gold import compare, load_gold
from app.ingest.validate import validate

ROOT = Path(__file__).resolve().parents[3]
GOLD_FILES = sorted((Path(__file__).parent / "gold").glob("*.json"))


@pytest.mark.parametrize("gold_path", GOLD_FILES, ids=lambda p: p.stem)
def test_parser_matches_gold(gold_path: Path):
    gold = load_gold(gold_path)
    if not gold["verified"]:
        pytest.skip("gold file not checked by a person yet")
    fmt = get_format(gold["university"])
    assert fmt is not None

    text = extract_pdf((ROOT / gold["source"]).read_bytes()).text
    parsed = fmt.split_questions(text)
    result = compare(parsed, gold["questions"])

    assert result.problems == []
    assert result.accuracy == 1.0
    assert validate(parsed, fmt.MAIN_QUESTION_TOTAL) == []


def test_there_are_five_verified_gold_papers():
    verified = [p for p in GOLD_FILES if load_gold(p)["verified"]]
    assert len(verified) == 5
