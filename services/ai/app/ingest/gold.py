"""Compare parser output with a hand-checked gold file (used by tests and the eval script)."""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .models import ParsedQuestion

FIELDS = ("module", "q_no", "part", "marks", "or_group", "is_or_alternative")


def load_gold(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _key(q_no: int, part: str) -> str:
    return f"Q{q_no}{part}"


@dataclass
class Comparison:
    expected: int
    correct: int
    problems: list[str]

    @property
    def accuracy(self) -> float:
        return self.correct / self.expected if self.expected else 0.0


def compare(parsed: list[ParsedQuestion], gold_questions: list[dict[str, Any]]) -> Comparison:
    """A gold question counts as correct only if every field and the text match."""
    found = {q.qid: q for q in parsed}
    problems: list[str] = []
    correct = 0
    for g in gold_questions:
        key = _key(g["q_no"], g["part"])
        q = found.pop(key, None)
        if q is None:
            problems.append(f"{key}: missing")
            continue
        wrong = [f for f in FIELDS if getattr(q, f) != g[f]]
        if _norm(q.text) != _norm(g["text"]):
            wrong.append("text")
        if wrong:
            problems.append(f"{key}: wrong {', '.join(wrong)}")
        else:
            correct += 1
    problems += [f"{key}: extra (not in gold)" for key in found]
    return Comparison(expected=len(gold_questions), correct=correct, problems=problems)
