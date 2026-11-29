"""Tagging accuracy, reported separately for the original papers and unseen papers.

Run from services/ai:
    .venv/bin/python -m scripts.eval_tagger              # with embeddings (needs the model)
    EMBEDDINGS=off .venv/bin/python -m scripts.eval_tagger

Truth used:
  topic: verified labels in tests/gold/topics/<paper>.json, or a "topic" field on the
         question (unseen papers)
  unit:  the gold "unit" field if present, else the module printed in the paper (a proxy:
         papers sometimes misplace topics, so a few "wrong" units may really be right)
"""

import json
import sys
from collections import Counter
from pathlib import Path

from app.tagging.embedder import default_embedder
from app.tagging.tagger import Tagger, Topic

HERE = Path(__file__).resolve().parents[1]
GOLD = HERE / "tests" / "gold"
TOPICS = HERE / "tests" / "fixtures" / "bcs501_topics.json"


def load_topics() -> list[Topic]:
    rows = json.loads(TOPICS.read_text())
    return [
        Topic(
            id=r["name"],
            unit_id=f"unit-{r['unit_no']}",
            unit_no=r["unit_no"],
            unit_title=r["unit_title"],
            name=r["name"],
            keywords=tuple(r["keywords"]),
        )
        for r in rows
    ]


def topic_labels(paper_file: Path) -> dict[tuple[int, str], dict]:
    """Verified human topic labels for a paper (tests/gold/topics/<paper>.json), if any."""
    path = GOLD / "topics" / paper_file.name
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    if not data.get("verified"):
        return {}
    return {(q["q_no"], q["part"]): q for q in data["questions"]}


def evaluate(tagger: Tagger, files: list[Path]) -> dict[str, float | int]:
    unit_ok = unit_n = topic_ok = topic_n = review = total = 0
    methods: Counter[str] = Counter()
    for path in files:
        gold = json.loads(path.read_text())
        if not gold.get("verified"):
            continue
        qs = gold["questions"]
        labels = topic_labels(path)
        results = tagger.tag_many([q["text"] for q in qs], [q["module"] for q in qs])
        for q, r in zip(qs, results, strict=True):
            total += 1
            methods[r.method] += 1
            review += r.needs_review
            label = labels.get((q["q_no"], q["part"]), {})
            unit_truth = label.get("unit") or q.get("unit", q["module"])
            unit_n += 1
            unit_ok += r.unit_id == f"unit-{unit_truth}"
            topic_truth = label.get("topic") or q.get("topic")
            if topic_truth:
                topic_n += 1
                topic_ok += r.topic_id == topic_truth
    return {
        "questions": total,
        "unit_accuracy": unit_ok / unit_n if unit_n else float("nan"),
        "topic_labelled": topic_n,
        "topic_accuracy": topic_ok / topic_n if topic_n else float("nan"),
        "sent_to_review": review,
        **{f"method_{k}": v for k, v in sorted(methods.items())},
    }


def show(title: str, stats: dict[str, float | int]) -> None:
    print(f"\n{title}")
    if not stats["questions"]:
        print("  no verified papers here yet")
        return
    for key, value in stats.items():
        text = f"{value:.1%}" if isinstance(value, float) else str(value)
        print(f"  {key:16} {text}")


def main() -> int:
    tagger = Tagger(load_topics(), default_embedder())
    print(f"embeddings: {'on' if tagger.embedder else 'off'}")
    show(
        "Original 5 papers (keywords were tuned on these)",
        evaluate(tagger, sorted(GOLD.glob("*.json"))),
    )
    show(
        "Unseen papers (tests/gold/unseen/)",
        evaluate(tagger, sorted((GOLD / "unseen").glob("*.json"))),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
