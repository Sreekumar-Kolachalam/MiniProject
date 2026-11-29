"""Sentence embeddings (all-MiniLM-L6-v2, 384 numbers per text).

Optional: if sentence-transformers is not installed or EMBEDDINGS=off, the tagger
runs with keywords + TF-IDF only and questions get no embedding.
"""

import os
from functools import lru_cache
from typing import Protocol

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIMENSIONS = 384


class Embedder(Protocol):
    def encode(self, texts: list[str]) -> list[list[float]]:
        """Unit-length vectors, one per text."""
        ...


class SentenceEmbedder:
    def __init__(self, model_name: str = MODEL_NAME) -> None:
        from sentence_transformers import SentenceTransformer  # heavy import, only when used

        self._model = SentenceTransformer(model_name)

    def encode(self, texts: list[str]) -> list[list[float]]:
        vectors = self._model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
        return [[float(x) for x in v] for v in vectors]


@lru_cache
def default_embedder() -> Embedder | None:
    """The shared model, loaded once per process; None when embeddings are switched off."""
    if os.environ.get("EMBEDDINGS", "on").lower() in ("off", "0", "false"):
        return None
    try:
        return SentenceEmbedder()
    except ImportError:
        return None
