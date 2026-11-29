"""GET /subjects/{id}/analysis: the cached topic-level analysis for a subject."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from .analysis.service import analyse_and_store
from .auth import CurrentUser, current_user, get_supabase
from .supabase import Supabase

router = APIRouter(prefix="/subjects", tags=["subjects"])


@router.get("/{subject_id}/analysis")
async def subject_analysis(
    subject_id: UUID,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> dict[str, Any]:
    # Read as the user: RLS only returns analyses for subjects at the user's university.
    cached = await supabase.select_as_user(
        user.access_token,
        "subject_analysis",
        {"subject_id": f"eq.{subject_id}", "select": "result"},
    )
    if cached:
        return cached[0]["result"]
    # Nothing cached yet: only compute if the user may see this subject at all.
    subjects = await supabase.select_as_user(
        user.access_token, "subjects", {"id": f"eq.{subject_id}", "select": "id"}
    )
    if not subjects:
        raise HTTPException(status_code=404, detail="Subject not found")
    return await analyse_and_store(supabase, str(subject_id))
