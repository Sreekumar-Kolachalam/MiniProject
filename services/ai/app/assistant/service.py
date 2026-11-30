"""Answering a college question, and indexing a document. Shared by the API and the eval."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from ..ingest.pipeline import vector_literal
from ..llm.client import AiUnavailable, complete
from ..llm.prompts import GROUNDED, NOT_FOUND, sources_block
from ..llm.providers import Provider
from ..privacy import redact
from ..supabase import Supabase
from ..tagging.embedder import default_embedder
from .answer import UNCONFIRMED_NOTE, Hit, best_sentences, dont_know, is_relevant, rank_key
from .chunking import split_chunks

MAX_SOURCES = 3
Search = Callable[[dict[str, Any]], Awaitable[list[dict[str, Any]]]]


@dataclass
class Answer:
    known: bool
    answer: str
    mode: str  # "search" (no model) or "ai"
    sources: list[dict[str, Any]] = field(default_factory=list)


def to_hit(row: dict[str, Any]) -> Hit:
    return Hit(
        kind=row["kind"],
        title=row["title"],
        text=row["text"],
        source_url=row.get("source_url"),
        last_updated=str(row["last_updated"]),
        similarity=float(row.get("similarity") or 0),
        score=float(row.get("fts_rank") or 0) + float(row.get("similarity") or 0),
        trust=row.get("trust"),
    )


def citation(hit: Hit) -> dict[str, Any]:
    return {
        "kind": hit.kind,
        "title": hit.title,
        "last_updated": hit.last_updated,
        "source_url": hit.source_url,
        "snippet": hit.text[:400],
        "unconfirmed": hit.unconfirmed,
    }


def query_vector(question: str) -> str | None:
    embedder = default_embedder()
    return vector_literal(embedder.encode([question])[0]) if embedder else None


async def find_hits(search: Search, college_id: str, question: str) -> list[Hit]:
    rows = await search(
        {
            "p_college_id": college_id,
            "p_query": question,
            "p_query_embedding": query_vector(question),
            "p_limit": 8,
        }
    )
    relevant = [h for h in map(to_hit, rows) if is_relevant(question, h)]
    return sorted(relevant, key=lambda h: rank_key(question, h))[:MAX_SOURCES]


async def ai_answer(
    supabase: Supabase, provider: Provider | None, user_id: str, question: str, hits: list[Hit]
) -> str | None:
    """A written answer from the sources only, or None when AI is not available."""
    sources = [
        {
            # The AI must know a source is unconfirmed, so it can say so (change request #12).
            "source": f"{h.title} (UNCONFIRMED announcement)" if h.unconfirmed else h.title,
            "year": h.last_updated,
            "title": "",
            "snippet": h.text,
        }
        for h in hits
    ]
    try:
        result = await complete(
            supabase,
            provider,
            f"Sources:\n{sources_block(sources)}\n\nQuestion: {question}",
            system=GROUNDED,
            user_id=user_id,
        )
    except AiUnavailable:
        return None
    return result.text


async def ask(
    search: Search,
    college_id: str,
    question: str,
    *,
    ai: Callable[[list[Hit]], Awaitable[str | None]] | None = None,
) -> Answer:
    hits = await find_hits(search, college_id, question)
    if not hits:
        return Answer(known=False, answer=dont_know(question), mode="search")
    sources = [citation(h) for h in hits]
    written = await ai(hits) if ai else None
    if written is not None:
        if NOT_FOUND.rstrip(".") in written:
            return Answer(known=False, answer=dont_know(question), mode="ai")
        return Answer(known=True, answer=written, mode="ai", sources=sources)
    text = best_sentences(question, hits[0].text)
    if hits[0].unconfirmed:
        text = f"{UNCONFIRMED_NOTE} {text}"
    return Answer(known=True, answer=text, mode="search", sources=sources)


async def ingest_kb_document(job: dict[str, Any], supabase: Supabase) -> None:
    """Worker job: redact, chunk and embed a document, replacing its old chunks."""
    doc_id = job["target_id"]
    rows = await supabase.select_as_service(
        "kb_documents", {"id": f"eq.{doc_id}", "select": "id,title,body"}
    )
    if not rows:
        return  # deleted after the job was queued: nothing to index (its chunks went with it)
    chunks = split_chunks(redact(rows[0]["body"]))
    embedder = default_embedder()
    vectors = (
        embedder.encode([f"{rows[0]['title']}. {c}" for c in chunks])
        if embedder and chunks
        else None
    )
    await supabase.delete_as_service("kb_chunks", {"document_id": f"eq.{doc_id}"})
    if chunks:
        await supabase.insert_as_service(
            "kb_chunks",
            [
                {
                    "document_id": doc_id,
                    "chunk_no": i,
                    "text": text,
                    "embedding": vector_literal(vectors[i]) if vectors is not None else None,
                }
                for i, text in enumerate(chunks)
            ],
        )
    await supabase.update_as_service("kb_documents", {"id": f"eq.{doc_id}"}, {"status": "indexed"})


async def ingest_kb_document_gave_up(job: dict[str, Any], error: str, supabase: Supabase) -> None:
    await supabase.update_as_service(
        "kb_documents", {"id": f"eq.{job['target_id']}"}, {"status": "failed"}
    )
