"""POST /assistant/ask: answers college questions only from verified documents, with sources.
POST /assistant/documents/index: admins index their college's new documents straight away."""

import logging
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..ai import ProviderDep, choose_provider
from ..auth import CurrentUser, current_user, get_supabase
from ..llm.client import AiUnavailable
from ..ratelimit import rate_limit
from ..supabase import Supabase
from .answer import Hit
from .service import ai_answer, ask, ingest_kb_document, ingest_kb_document_gave_up

log = logging.getLogger(__name__)

router = APIRouter(prefix="/assistant", tags=["assistant"])


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=300)


class AnswerOut(BaseModel):
    known: bool
    answer: str
    mode: str
    sources: list[dict[str, Any]]


@router.post("/ask", dependencies=[Depends(rate_limit("assistant"))])
async def ask_question(
    body: Question,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
    provider: ProviderDep,
) -> AnswerOut:
    profiles = await supabase.select_as_user(
        user.access_token, "profiles", {"id": f"eq.{user.id}", "select": "college_id"}
    )
    college_id = profiles[0]["college_id"] if profiles else None
    if not college_id:
        raise HTTPException(status_code=400, detail="Choose your college in onboarding first")

    async def search(params: dict[str, Any]) -> list[dict[str, Any]]:
        # As the student: RLS keeps it to their college's documents and announcements.
        return await supabase.rpc_as_user(user.access_token, "kb_search", params)

    # AI writes the answer only if the student chose it (own key, or opted in to the server's AI).
    try:
        chosen = await choose_provider(supabase, user, provider, own_content=False)
    except AiUnavailable:
        chosen, use_ai = None, False
    else:
        use_ai = True

    async def written(hits: list[Hit]) -> str | None:
        return await ai_answer(supabase, chosen, user.id, body.question, hits)

    result = await ask(search, college_id, body.question.strip(), ai=written if use_ai else None)
    return AnswerOut(**result.__dict__)


class IndexOut(BaseModel):
    indexed: int
    failed: int


@router.post("/documents/index", dependencies=[Depends(rate_limit("assistant"))])
async def index_documents(
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> IndexOut:
    """Index the admin's college documents that aren't searchable yet, now.

    Saving a document queues a background job, but the live site has no background worker, so
    the admin page calls this right after a save (and when it finds a document still waiting).
    """
    me = await supabase.select_as_user(
        user.access_token, "profiles", {"id": f"eq.{user.id}", "select": "role,college_id"}
    )
    if not me or me[0].get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admins only")
    docs = await supabase.select_as_service(
        "kb_documents",
        {"college_id": f"eq.{me[0]['college_id']}", "status": "in.(queued,failed)", "select": "id"},
    )
    indexed = failed = 0
    for doc in docs:
        job = {"target_id": doc["id"]}
        try:
            await ingest_kb_document(job, supabase)
            indexed += 1
        except Exception as exc:  # noqa: BLE001 - one bad document must not stop the others
            log.exception("indexing document %s failed", doc["id"])
            await ingest_kb_document_gave_up(job, str(exc), supabase)
            failed += 1
    return IndexOut(indexed=indexed, failed=failed)
