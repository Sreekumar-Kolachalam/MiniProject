"""Text normalisation shared by keyword matching and TF-IDF (ported from prototype/tagger.py)."""

import re

STOPWORDS = {
    "the", "a", "an", "of", "and", "is", "what", "some", "ways", "each",
    "to", "for", "with", "in", "on", "its", "that", "versus",
}  # fmt: skip


def normalize(text: str) -> str:
    """Lowercase, drop punctuation/apostrophes, crude singularisation."""
    text = text.lower().replace("’", "").replace("'", "")
    text = text.replace("modelling", "modeling").replace("-", " ")
    out = []
    for word in re.findall(r"[a-z0-9]+", text):
        if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]  # requirements -> requirement, models -> model
        out.append(word)
    return " ".join(out)


def phrase(text: str) -> str:
    """Normalized phrase with leading/trailing stopwords removed."""
    words = normalize(text).split()
    while words and words[0] in STOPWORDS:
        words.pop(0)
    while words and words[-1] in STOPWORDS:
        words.pop()
    return " ".join(words)
