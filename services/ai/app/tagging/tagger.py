"""Tag each question to a syllabus TOPIC (and its unit), or send it to review.

Order (first confident answer wins):
  1. keyword: topic names and topic keywords found in the question text
  2. tfidf:   TF-IDF cosine similarity to each topic's name + keywords + unit title
  3. embedding: MiniLM cosine similarity to the same topic text
The module printed in the paper is a strong hint: topics in that unit get a boost,
but a clearly better match in another unit still wins (papers sometimes misplace topics).
Below REVIEW_BELOW confidence the topic is left empty and the question needs review.
"""

from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .embedder import Embedder
from .text import normalize, phrase

REVIEW_BELOW = 0.5
HINT_KEYWORD_BOOST = 1.5
HINT_SIMILARITY_BOOST = 1.15
TFIDF_MIN = 0.20
EMBEDDING_MIN = 0.45


@dataclass(frozen=True)
class Topic:
    id: str
    unit_id: str
    unit_no: int
    unit_title: str
    name: str
    keywords: tuple[str, ...] = ()

    @property
    def document(self) -> str:
        return " ".join([self.name, *self.keywords, self.unit_title])


@dataclass
class TagResult:
    topic_id: str | None
    unit_id: str | None
    method: str  # keyword | tfidf | embedding | unclassified
    confidence: float
    needs_review: bool
    matched: str = ""
    embedding: list[float] | None = field(default=None, repr=False)


class Tagger:
    def __init__(self, topics: list[Topic], embedder: Embedder | None = None) -> None:
        if not topics:
            raise ValueError("a subject needs at least one syllabus topic to tag against")
        self.topics = topics
        self.embedder = embedder
        self.unit_ids = {t.unit_no: t.unit_id for t in topics}
        self._phrases = self._build_phrases(topics)
        self._vectorizer = TfidfVectorizer(
            preprocessor=normalize,
            ngram_range=(1, 2),
            stop_words=sorted({normalize(w) for w in ENGLISH_STOP_WORDS}),
            sublinear_tf=True,
        )
        self._topic_matrix = self._vectorizer.fit_transform([t.document for t in topics])
        self._topic_vectors = embedder.encode([t.document for t in topics]) if embedder else None

    @staticmethod
    def _build_phrases(topics: list[Topic]) -> list[tuple[int, str, float]]:
        """(topic index, phrase, weight). A single word shared by several topics counts half."""
        raw = [(i, phrase(p)) for i, t in enumerate(topics) for p in (t.name, *t.keywords)]
        owners: dict[str, set[int]] = defaultdict(set)
        for i, p in raw:
            owners[p].add(i)
        out = []
        for i, p in raw:
            if not p:
                continue
            words = len(p.split())
            weight = words if words > 1 or len(owners[p]) == 1 else 0.5
            out.append((i, p, float(weight)))
        return out

    # -- public ------------------------------------------------------------------
    def tag_many(self, texts: list[str], module_hints: list[int | None]) -> list[TagResult]:
        vectors = self.embedder.encode(texts) if self.embedder else [None] * len(texts)
        return [
            self._tag(text, hint, vector)
            for text, hint, vector in zip(texts, module_hints, vectors, strict=True)
        ]

    def tag(self, text: str, module_hint: int | None = None) -> TagResult:
        return self.tag_many([text], [module_hint])[0]

    # -- stages ------------------------------------------------------------------
    def _tag(self, text: str, hint: int | None, vector: list[float] | None) -> TagResult:
        for stage in (self._by_keyword, self._by_tfidf):
            result = stage(text, hint)
            if result:
                return self._finish(result, hint, vector)
        if vector is not None and self._topic_vectors is not None:
            result = self._by_embedding(vector, hint)
            if result:
                return self._finish(result, hint, vector)
        return self._unclassified(hint, vector)

    def _by_keyword(self, text: str, hint: int | None) -> TagResult | None:
        padded = f" {normalize(text)} "
        scores: dict[int, float] = defaultdict(float)
        matched: dict[int, list[str]] = defaultdict(list)
        for i, p, weight in self._phrases:
            if f" {p} " in padded:
                scores[i] += weight
                matched[i].append(p)
        if not scores:
            return None
        boosted = {
            i: s * (HINT_KEYWORD_BOOST if self._in_unit(i, hint) else 1) for i, s in scores.items()
        }
        ranked = sorted(boosted.items(), key=lambda kv: -kv[1])
        best, best_score = ranked[0]
        runner_up = ranked[1][1] if len(ranked) > 1 else 0.0
        if runner_up == best_score:
            return None  # tie: let TF-IDF decide
        confidence = min(0.95, 0.55 + 0.1 * scores[best])
        if runner_up >= 0.75 * best_score:
            confidence -= 0.15
        return self._result(best, "keyword", confidence, ", ".join(matched[best]))

    def _by_tfidf(self, text: str, hint: int | None) -> TagResult | None:
        sims = cosine_similarity(self._vectorizer.transform([text]), self._topic_matrix)[0]
        return self._best_similarity(list(sims), hint, "tfidf", TFIDF_MIN, lambda s: 0.3 + s)

    def _by_embedding(self, vector: list[float], hint: int | None) -> TagResult | None:
        assert self._topic_vectors is not None
        sims = [sum(a * b for a, b in zip(vector, t, strict=True)) for t in self._topic_vectors]
        return self._best_similarity(sims, hint, "embedding", EMBEDDING_MIN, lambda s: s)

    def _best_similarity(
        self,
        sims: list[float],
        hint: int | None,
        method: str,
        minimum: float,
        to_confidence: Callable[[float], float],
    ) -> TagResult | None:
        boosted = [
            s * (HINT_SIMILARITY_BOOST if self._in_unit(i, hint) else 1) for i, s in enumerate(sims)
        ]
        best = max(range(len(boosted)), key=boosted.__getitem__)
        if sims[best] < minimum:
            return None
        return self._result(best, method, min(0.9, to_confidence(float(sims[best]))))

    # -- helpers -----------------------------------------------------------------
    def _in_unit(self, topic_index: int, unit_no: int | None) -> bool:
        return unit_no is not None and self.topics[topic_index].unit_no == unit_no

    def _result(self, i: int, method: str, confidence: float, matched: str = "") -> TagResult:
        t = self.topics[i]
        return TagResult(t.id, t.unit_id, method, round(confidence, 3), False, matched)

    def _finish(self, result: TagResult, hint: int | None, vector: list[float] | None) -> TagResult:
        """Apply the hint check and the review threshold; attach the embedding."""
        result.embedding = vector
        if hint is not None and hint in self.unit_ids and result.unit_id != self.unit_ids[hint]:
            result.confidence = round(result.confidence * 0.8, 3)  # disagrees with the paper
        if result.confidence < REVIEW_BELOW:
            return self._unclassified(hint, vector, result.confidence, result.matched)
        return result

    def _unclassified(
        self,
        hint: int | None,
        vector: list[float] | None,
        confidence: float = 0.0,
        matched: str = "",
    ) -> TagResult:
        unit_id = self.unit_ids.get(hint) if hint is not None else None
        return TagResult(None, unit_id, "unclassified", round(confidence, 3), True, matched, vector)
