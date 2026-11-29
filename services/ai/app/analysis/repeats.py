"""Find the same question asked in different papers (possibly reworded)."""

from dataclasses import dataclass

from rapidfuzz import fuzz

from ..tagging.text import normalize

EMBEDDING_THRESHOLD = 0.85
FUZZY_THRESHOLD = 90
MIN_WHOLE_MATCH = 60


@dataclass(frozen=True)
class Q:
    id: str
    paper_id: str
    year: int
    text: str
    topic_id: str | None = None
    embedding: tuple[float, ...] | None = None


def _similar(a: Q, b: Q, embedding_threshold: float, fuzzy_threshold: float) -> bool:
    # Questions tagged to different topics are never the same question.
    if a.topic_id and b.topic_id and a.topic_id != b.topic_id:
        return False
    if a.embedding and b.embedding:
        cosine = sum(x * y for x, y in zip(a.embedding, b.embedding, strict=True))
        if cosine >= embedding_threshold:
            return True
    # token_set_ratio: the same key words, in any order ("COCOMO-II model with an example").
    # token_sort_ratio as a floor: a short question whose words are merely a subset of a long
    # one ("Explain the following: ...") is not the same question.
    x, y = normalize(a.text), normalize(b.text)
    return (
        fuzz.token_set_ratio(x, y) >= fuzzy_threshold
        and fuzz.token_sort_ratio(x, y) >= MIN_WHOLE_MATCH
    )


def find_repeats(
    questions: list[Q],
    embedding_threshold: float = EMBEDDING_THRESHOLD,
    fuzzy_threshold: float = FUZZY_THRESHOLD,
) -> list[dict]:
    """Clusters of similar questions that appear in at least two different papers.

    Each cluster is led by its first question; a question joins a cluster only if it is
    similar to that leader (no chaining A~B~C into one cluster when A and C differ).
    """
    clusters: list[list[Q]] = []
    for q in sorted(questions, key=lambda x: (x.year, x.paper_id, x.id)):
        home = next(
            (
                c
                for c in clusters
                if q.paper_id not in {m.paper_id for m in c}
                and _similar(c[0], q, embedding_threshold, fuzzy_threshold)
            ),
            None,
        )
        if home is None:
            clusters.append([q])
        else:
            home.append(q)

    out = []
    for members in clusters:
        papers = {q.paper_id for q in members}
        if len(papers) < 2:
            continue
        topics = [q.topic_id for q in members if q.topic_id]
        out.append(
            {
                "text": min((q.text for q in members), key=len),
                "times_asked": len(papers),
                "years": sorted({q.year for q in members}),
                "topic_id": max(set(topics), key=topics.count) if topics else None,
                "questions": [{"id": q.id, "year": q.year, "text": q.text} for q in members],
            }
        )
    out.sort(key=lambda c: (-c["times_asked"], c["text"]))
    return out
