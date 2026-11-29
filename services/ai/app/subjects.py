"""GET /subjects/{id}/analysis: the analysis built from this student's paper pool."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from .analysis.student import analysis_for_student
from .auth import CurrentUser, current_user, get_supabase
from .ratelimit import rate_limit
from .supabase import Supabase

router = APIRouter(prefix="/subjects", tags=["subjects"])


@router.get("/{subject_id}/analysis", dependencies=[Depends(rate_limit("analysis"))])
async def subject_analysis(
    subject_id: UUID,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> dict[str, Any]:
    # Only for subjects the student can see (reference data is readable when logged in).
    subjects = await supabase.select_as_user(
        user.access_token, "subjects", {"id": f"eq.{subject_id}", "select": "id"}
    )
    if not subjects:
        raise HTTPException(status_code=404, detail="Subject not found")
    # The pool logic applies the privacy rule (only shared papers of other students).
    return await analysis_for_student(supabase, user.id, str(subject_id))
