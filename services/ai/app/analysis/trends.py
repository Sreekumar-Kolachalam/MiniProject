"""Is a topic asked more or less often lately? (recent half of papers vs older half)."""

import pandas as pd

MIN_PAPERS = 4
CHANGE = 0.25  # difference in "share of papers asking it" that counts as a trend


def topic_trends(questions: pd.DataFrame, topic_ids: list[str]) -> dict[str, str]:
    """topic_id -> 'rising' | 'falling' | 'steady' | 'not enough data'."""
    papers = (
        questions.groupby("paper_id")
        .agg(order=("order", "first"))
        .sort_values("order")
        .index.tolist()
    )
    if len(papers) < MIN_PAPERS:
        return dict.fromkeys(topic_ids, "not enough data")
    half = len(papers) // 2
    older, recent = set(papers[:half]), set(papers[-half:])
    out = {}
    for topic_id in topic_ids:
        asked_in = set(questions.loc[questions["topic_id"] == topic_id, "paper_id"])
        change = len(asked_in & recent) / len(recent) - len(asked_in & older) / len(older)
        out[topic_id] = (
            "rising" if change >= CHANGE else "falling" if change <= -CHANGE else "steady"
        )
    return out
