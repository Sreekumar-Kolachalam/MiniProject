"""Find the same question asked in different papers (possibly reworded)."""

from dataclasses import dataclass

from rapidfuzz import fuzz

from ..tagging.text import normalize

EMBEDDING_THRESHOLD = 0.85
FUZZY_THRESHOLD = 85


@dataclass(frozen=True)
class Q:
    id: str
    paper_id: str
    year: int
    text: str
    topic_id: str | None = None
    embedding: tuple[float, ...] | None = None


def _similar(a: Q, b: Q, embedding_threshold: float, fuzzy_threshold: float) -> bool:
    if a.embedding and b.embedding:
        cosine = sum(x * y for x, y in zip(a.embedding, b.embedding, strict=True))
        if cosine >= embedding_threshold:
            return True
    return fuzz.token_set_ratio(normalize(a.text), normalize(b.text)) >= fuzzy_threshold


def find_repeats(
    questions: list[Q],
    embedding_threshold: float = EMBEDDING_THRESHOLD,
    fuzzy_threshold: float = FUZZY_THRESHOLD,
) -> list[dict]:
    """Clusters of similar questions that appear in at least two different papers."""
    parent = list(range(len(questions)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, a in enumerate(questions):
        for j in range(i + 1, len(questions)):
            b = questions[j]
            if a.paper_id != b.paper_id and _similar(a, b, embedding_threshold, fuzzy_threshold):
                parent[find(i)] = find(j)

    groups: dict[int, list[Q]] = {}
    for i, q in enumerate(questions):
        groups.setdefault(find(i), []).append(q)

    clusters = []
    for members in groups.values():
        papers = {q.paper_id for q in members}
        if len(papers) < 2:
            continue
        members.sort(key=lambda q: q.year)
        topics = [q.topic_id for q in members if q.topic_id]
        clusters.append(
            {
                "text": min((q.text for q in members), key=len),
                "times_asked": len(papers),
                "years": sorted({q.year for q in members}),
                "topic_id": max(set(topics), key=topics.count) if topics else None,
                "questions": [{"id": q.id, "year": q.year, "text": q.text} for q in members],
            }
        )
    clusters.sort(key=lambda c: (-c["times_asked"], c["text"]))
    return clusters
