"""GET /search: questions, notes and syllabus topics in one ranked list (full-text + embeddings)."""

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from .auth import CurrentUser, current_user, get_supabase
from .ingest.pipeline import vector_literal
from .ratelimit import rate_limit
from .supabase import Supabase
from .tagging.embedder import default_embedder

router = APIRouter(tags=["search"])

Kind = Literal["question", "note", "topic"]
ALL_KINDS: list[Kind] = ["question", "note", "topic"]


def query_embedding(q: str) -> str | None:
    """The query as a pgvector literal, or None when embeddings are switched off."""
    embedder = default_embedder()
    return vector_literal(embedder.encode([q])[0]) if embedder else None


@router.get("/search", dependencies=[Depends(rate_limit("search"))])
async def search(
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
    q: Annotated[str, Query(min_length=2, max_length=200)],
    subject_id: UUID | None = None,
    unit_no: Annotated[int | None, Query(ge=1, le=10)] = None,
    type: Annotated[list[Kind] | None, Query()] = None,  # noqa: A002 - public query name
    limit: Annotated[int, Query(ge=1, le=50)] = 30,
) -> dict[str, Any]:
    query = q.strip()
    results = await supabase.rpc_as_user(
        user.access_token,
        "search_content",
        {
            "p_query": query,
            "p_query_embedding": query_embedding(query),
            "p_subject_id": str(subject_id) if subject_id else None,
            "p_unit_no": unit_no,
            "p_types": type or ALL_KINDS,
            "p_limit": limit,
        },
    )
    return {"query": query, "results": results}
