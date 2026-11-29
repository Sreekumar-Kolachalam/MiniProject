"""POST /plans and POST /plans/{id}/replan."""

from datetime import date
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .auth import CurrentUser, current_user, get_supabase
from .planner.service import create_plans, replan, today_ist
from .ratelimit import rate_limit
from .supabase import Supabase

router = APIRouter(prefix="/plans", tags=["plans"])


class PlanRequest(BaseModel):
    hours_per_day: float = Field(ge=0, le=16)
    hours_by_weekday: dict[int, Annotated[float, Field(ge=0, le=16)]] | None = None  # 0 = Monday
    start_date: date | None = None


@router.post("", status_code=201, dependencies=[Depends(rate_limit("plans"))])
async def new_plan(
    body: PlanRequest,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> dict[str, Any]:
    if body.hours_by_weekday and not set(body.hours_by_weekday) <= set(range(7)):
        raise HTTPException(
            status_code=422, detail="hours_by_weekday keys must be 0 (Mon) to 6 (Sun)"
        )
    try:
        return await create_plans(
            supabase,
            user.access_token,
            user.id,
            body.hours_per_day,
            body.hours_by_weekday,
            body.start_date or today_ist(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{plan_id}/replan", dependencies=[Depends(rate_limit("plans"))])
async def replan_plan(
    plan_id: UUID,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> dict[str, Any]:
    try:
        return await replan(supabase, user.access_token, user.id, str(plan_id), today_ist())
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Plan not found") from exc
