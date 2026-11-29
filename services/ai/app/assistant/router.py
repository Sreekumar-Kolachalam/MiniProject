"""POST /assistant/ask: answers college questions only from verified documents, with sources."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..ai import ProviderDep, prefs_of
from ..auth import CurrentUser, current_user, get_supabase
from ..ratelimit import rate_limit
from ..supabase import Supabase
from .answer import Hit
from .service import ai_answer, ask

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

    prefs = await prefs_of(supabase, user)

    async def written(hits: list[Hit]) -> str | None:
        return await ai_answer(supabase, provider, user.id, body.question, hits)

    result = await ask(
        search, college_id, body.question.strip(), ai=written if prefs["ai_features"] else None
    )
    return AnswerOut(**result.__dict__)
