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
    score: float = 0.0  # full-text rank + similarity from kb_search
    trust: str | None = None  # announcements: unverified / confirmed / official; documents: None

    @property
    def unconfirmed(self) -> bool:
        return self.trust == "unverified"


def key_words(question: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", question.lower())
    return [w for w in dict.fromkeys(words) if w not in STOPWORDS and len(w) > 1]


_SUFFIXES = (
    "inations",
    "ination",
    "ations",
    "ation",
    "ings",
    "ing",
    "ions",
    "ion",
    "ies",
    "ied",
    "ed",
    "es",
    "s",
    "ly",
)
# Words students use for things documents say differently (kept small and generic).
SYNONYMS = {
    "timings": ("open", "hours", "time"),
    "timing": ("open", "hours", "time"),
    "hours": ("open", "timings"),
    "needed": ("required", "minimum"),
    "need": ("required", "minimum"),
    "start": ("begin", "begins"),
    "starts": ("begin", "begins"),
    "begin": ("start", "starts"),
    "head": ("hod",),
}
# VTU branches: a question about one branch must not be answered from another branch's text.
BRANCHES = {
    "cse": ("cse", "computer science"),
    "ise": ("ise", "information science"),
    "ece": ("ece", "electronics and communication"),
    "eee": ("eee", "electrical and electronics", "electrical"),
    "mechanical": ("mechanical", "mech"),
    "civil": ("civil",),
    "aiml": ("aiml", "artificial intelligence"),
    "chemical": ("chemical",),
}
_BRANCH_WORDS = {
    "computer": "cse",
    "information": "ise",
    "electronics": "ece",
    "electrical": "eee",
    "mech": "mechanical",
}


def stem(word: str) -> str:
    """A light stemmer: 'applications' -> 'applic', 'apply' -> 'appli', 'books' -> 'book'."""
    for suffix in _SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            word = word[: -len(suffix)]
            break
    return word[:-1] + "i" if word.endswith("y") and len(word) > 4 else word


def _same(a: str, b: str) -> bool:
    """Equal stems, or one a prefix of the other when both are long enough to be safe."""
    return a == b or (min(len(a), len(b)) >= 5 and (a.startswith(b) or b.startswith(a)))


def _found(word: str, stems: set[str]) -> bool:
    options = (word, *SYNONYMS.get(word, ()))
    return any(_same(stem(o), s) for o in options for s in stems)


def coverage(question: str, text: str) -> float:
    """Share of the question's key words found in the text (stems, prefixes, synonyms)."""
    wanted = key_words(question)
    if not wanted:
        return 0.0
    stems = {stem(w) for w in re.findall(r"[a-z0-9]+", text.lower())}
    return sum(_found(w, stems) for w in wanted) / len(wanted)


def branches_in(text: str) -> set[str]:
    lowered = f" {text.lower()} "
    found = {b for b, names in BRANCHES.items() if any(f" {n} " in lowered for n in names)}
    return found | {_BRANCH_WORDS[w] for w in re.findall(r"[a-z]+", lowered) if w in _BRANCH_WORDS}


def branch_mismatch(question: str, text: str) -> bool:
    """The question names a branch the text never mentions (e.g. mechanical vs a CSE fact)."""
    asked = branches_in(question)
    return bool(asked) and not asked & branches_in(text)


def is_relevant(question: str, hit: Hit) -> bool:
    text = f"{hit.title} {hit.text}"
    if branch_mismatch(question, text):
        return False
    return coverage(question, text) >= MIN_COVERAGE or hit.similarity >= MIN_SIMILARITY


# Sentence ends, but not after titles like "Dr." or "Mr." (names would be cut off).
SENTENCE_BREAK = re.compile(
    r"(?<!\bDr\.)(?<!\bMr\.)(?<!\bMs\.)(?<!\bMrs\.)(?<!\bProf\.)(?<=[.!?])\s+|\n+"
)


def sentences(text: str) -> list[str]:
    return [s.strip() for s in SENTENCE_BREAK.split(text) if s and s.strip()]


def sentence_scores(question: str, lines: list[str]) -> list[float]:
    """Key-word matches per sentence; a word found in fewer sentences counts more
    ('CGPA' beats 'placement' when 'placement' is in every sentence)."""
    stems = [{stem(w) for w in re.findall(r"[a-z0-9]+", line.lower())} for line in lines]
    scores = [0.0] * len(lines)
    for word in key_words(question):
        where = [i for i, st in enumerate(stems) if _found(word, st)]
        for i in where:
            scores[i] += 1 / len(where)
    return scores


def best_sentences(question: str, text: str, keep: int = 2) -> str:
    """The sentence(s) of `text` that best answer the question, in their original order."""
    lines = sentences(text)
    if not lines:
        return ""
    scores = sentence_scores(question, lines)
    order = sorted(range(len(lines)), key=lambda i: (-scores[i], i))
    chosen = [i for i in order[:keep] if scores[i] > 0] or [0]
    return " ".join(lines[i] for i in sorted(chosen))


def best_sentence_coverage(question: str, text: str) -> float:
    return max((coverage(question, line) for line in sentences(text)), default=0.0)


UNCONFIRMED_NOTE = "Unconfirmed announcement: check before relying on it."


def rank_key(question: str, hit: Hit) -> tuple[float, int, float, float]:
    """Most of the question's words first; at equal coverage, verified sources before unconfirmed
    announcements (change request #12); then the closest single sentence, then search score."""
    return (
        -coverage(question, f"{hit.title} {hit.text}"),
        1 if hit.unconfirmed else 0,
        -best_sentence_coverage(question, hit.text),
        -hit.score,
    )


def who_to_ask(question: str) -> str:
    words = set(key_words(question))
    for keys, office in WHO_TO_ASK:
        if words & set(keys):
            return office
    return "the college office or your class rep"


def dont_know(question: str) -> str:
    return f"{IDK} Please ask {who_to_ask(question)}."
