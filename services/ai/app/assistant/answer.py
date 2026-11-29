"""Deciding whether retrieved text answers a question, and picking the answer sentence.

Plain rules (no model): a hit is relevant when at least half of the question's key words
appear in it, or its embedding similarity is high (decision 0015).
"""

import re
from dataclasses import dataclass

MIN_COVERAGE = 0.5
MIN_SIMILARITY = 0.55
IDK = "I don't know. I couldn't find this in the college's verified documents."

STOPWORDS = frozenset(
    "a an and are as at be by can do does did for from get how i in is it its me my of on or "
    "our should so the their there this to was we what when where which who whom why will with "
    "you your am have has any about tell much many college".split()
)
WHO_TO_ASK = [
    (("exam", "result", "revaluation", "hall", "ticket", "marks", "grade"), "the exam section"),
    (("fee", "fees", "scholarship", "refund", "payment"), "the accounts office"),
    (("hostel", "mess", "warden", "room"), "the hostel office"),
    (("library", "book", "books"), "the library desk"),
    (("placement", "internship", "company", "job"), "the placement cell"),
]


@dataclass(frozen=True)
class Hit:
    kind: str
    title: str
    text: str
    source_url: str | None
    last_updated: str
    similarity: float


def key_words(question: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", question.lower())
    return [w for w in dict.fromkeys(words) if w not in STOPWORDS and len(w) > 1]


def _stem(word: str) -> str:
    return word[:-1] if len(word) > 3 and word.endswith("s") else word


def coverage(question: str, text: str) -> float:
    """Share of the question's key words found in the text (simple plural folding)."""
    wanted = key_words(question)
    if not wanted:
        return 0.0
    present = {_stem(w) for w in re.findall(r"[a-z0-9]+", text.lower())}
    return sum(_stem(w) in present for w in wanted) / len(wanted)


def is_relevant(question: str, hit: Hit) -> bool:
    return (
        coverage(question, f"{hit.title} {hit.text}") >= MIN_COVERAGE
        or hit.similarity >= MIN_SIMILARITY
    )


# Sentence ends, but not after titles like "Dr." or "Mr." (names would be cut off).
SENTENCE_BREAK = re.compile(
    r"(?<!\bDr\.)(?<!\bMr\.)(?<!\bMs\.)(?<!\bMrs\.)(?<!\bProf\.)(?<=[.!?])\s+|\n+"
)


def sentences(text: str) -> list[str]:
    return [s.strip() for s in SENTENCE_BREAK.split(text) if s and s.strip()]


def best_sentences(question: str, text: str, keep: int = 2) -> str:
    """The sentence(s) of `text` that share the most key words with the question."""
    lines = sentences(text)
    if not lines:
        return ""
    scored = sorted(range(len(lines)), key=lambda i: (-coverage(question, lines[i]), i))
    chosen = sorted(scored[:keep]) if coverage(question, lines[scored[0]]) > 0 else [0]
    return " ".join(lines[i] for i in chosen)


def who_to_ask(question: str) -> str:
    words = set(key_words(question))
    for keys, office in WHO_TO_ASK:
        if words & set(keys):
            return office
    return "the college office or your class rep"


def dont_know(question: str) -> str:
    return f"{IDK} Please ask {who_to_ask(question)}."
