"""Split a document into ~700-character chunks on paragraph and sentence boundaries."""

import re

from .answer import sentences

CHUNK_CHARS = 700


def _pieces(paragraph: str, limit: int) -> list[str]:
    """A paragraph as sentences, with very long sentences cut at the limit."""
    out: list[str] = []
    for sentence in sentences(paragraph):
        while len(sentence) > limit:
            out.append(sentence[:limit])
            sentence = sentence[limit:]
        if sentence.strip():
            out.append(sentence.strip())
    return out


def split_chunks(text: str, limit: int = CHUNK_CHARS) -> list[str]:
    """Chunks that keep paragraphs together when they fit; headings stay with what follows."""
    paragraphs = [re.sub(r"[ \t]+", " ", p).strip() for p in re.split(r"\n\s*\n", text)]
    chunks: list[str] = []
    current = ""
    for paragraph in filter(None, paragraphs):
        for piece in [paragraph] if len(paragraph) <= limit else _pieces(paragraph, limit):
            joined = f"{current}\n{piece}" if current else piece
            if len(joined) <= limit:
                current = joined
            else:
                chunks.append(current)
                current = piece
    if current:
        chunks.append(current)
    return chunks
