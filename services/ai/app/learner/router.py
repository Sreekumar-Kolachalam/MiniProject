"""Check-ins, quick checks and the learner profile (change request #13, decision 0017).

All reads and writes run as the student, so RLS keeps every row private to them.
"""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from ..auth import CurrentUser, current_user, get_supabase
from ..planner.service import replan, today_ist
from ..ratelimit import rate_limit
from ..supabase import Supabase
from .model import LEVEL_LABEL, LearnerProfile, TopicProgress, pace_note
from .service import load_difficulty, load_profile

router = APIRouter(prefix="/learner", tags=["learner"])
UserDep = Annotated[CurrentUser, Depends(current_user)]
SupabaseDep = Annotated[Supabase, Depends(get_supabase)]


class TopicOut(BaseModel):
    topic_id: str
    mastery: float | None
    level: str
    level_label: str
    understanding: int | None
    check: tuple[int, int] | None
    sessions: int


class ProfileOut(BaseModel):
    pace: float
    pace_note: str | None
    sessions: int
    topics: list[TopicOut]
    difficulty: dict[str, float] = {}


def topic_out(p: TopicProgress) -> TopicOut:
    return TopicOut(
        topic_id=p.topic_id,
        mastery=p.mastery,
        level=p.level,
        level_label=LEVEL_LABEL[p.level],
        understanding=p.understanding,
        check=p.check,
        sessions=p.sessions,
    )


def profile_out(profile: LearnerProfile, difficulty: dict[str, float]) -> ProfileOut:
    return ProfileOut(
        pace=profile.pace,
        pace_note=pace_note(profile.pace),
        sessions=profile.sessions,
        topics=[topic_out(p) for p in profile.topics.values()],
        difficulty=difficulty,
    )


@router.get("/profile")
async def profile(
    user: UserDep, supabase: SupabaseDep, subject_id: Annotated[UUID | None, Query()] = None
) -> ProfileOut:
    learner = await load_profile(supabase, user.access_token)
    difficulty = (
        await load_difficulty(supabase, user.access_token, str(subject_id)) if subject_id else {}
    )
    return profile_out(learner, difficulty)


class CheckinIn(BaseModel):
    task_id: UUID
    actual_minutes: int = Field(ge=1, le=600)
    understanding: int | None = Field(default=None, ge=1, le=5)


class CheckinOut(BaseModel):
    pace: float
    pace_note: str | None
    replanned: bool
    message: str


async def my_task(supabase: Supabase, token: str, task_id: str) -> dict[str, Any]:
    rows = await supabase.select_as_user(
        token,
        "plan_tasks",
        {
            "id": f"eq.{task_id}",
            "select": "id,plan_id,minutes,kind,topic_id,plan:study_plans(subject_id)",
        },
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Task not found")
    return rows[0]


def checkin_message(minutes: int, actual: int, understanding: int | None) -> str:
    parts = []
    if actual >= minutes * 1.25:
        parts.append("It took longer than planned, so similar topics now get more time.")
    elif actual <= minutes * 0.75:
        parts.append("You were quicker than planned, so similar topics now get less time.")
    if understanding is not None and understanding <= 2:
        parts.append("You'll get one more session on it and earlier revisions.")
    elif understanding is not None and understanding >= 4:
        parts.append("Nice. Its revisions are spaced further apart.")
    return " ".join(parts) or "Saved. Your plan is up to date."


@router.post("/checkin", dependencies=[Depends(rate_limit("checkins"))])
async def checkin(body: CheckinIn, user: UserDep, supabase: SupabaseDep) -> CheckinOut:
    """Save how a task went, tick it done, and replan the rest with the updated model."""
    token = user.access_token
    task = await my_task(supabase, token, str(body.task_id))
    plan = task.get("plan") or {}
    await supabase.delete_as_user(token, "task_checkins", {"task_id": f"eq.{task['id']}"})
    await supabase.insert_as_user(
        token,
        "task_checkins",
        [
            {
                "user_id": user.id,
                "task_id": task["id"],
                "subject_id": plan.get("subject_id"),
                "topic_id": task.get("topic_id"),
                "kind": task["kind"],
                "planned_minutes": task["minutes"],
                "actual_minutes": body.actual_minutes,
                "understanding": body.understanding if task.get("topic_id") else None,
            }
        ],
    )
    await supabase.update_as_user(token, "plan_tasks", {"id": f"eq.{task['id']}"}, {"done": True})
    try:
        await replan(supabase, token, user.id, task["plan_id"], today_ist())
        replanned = True
    except LookupError:
        replanned = False
    learner = await load_profile(supabase, token)
    return CheckinOut(
        pace=learner.pace,
        pace_note=pace_note(learner.pace),
        replanned=replanned,
        message=checkin_message(task["minutes"], body.actual_minutes, body.understanding),
    )


class CheckIn(BaseModel):
    topic_id: UUID
    score: int = Field(ge=0, le=20)
    out_of: int = Field(ge=1, le=20)


@router.post("/check", dependencies=[Depends(rate_limit("checkins"))])
async def quick_check(body: CheckIn, user: UserDep, supabase: SupabaseDep) -> TopicOut:
    """A self-marked quick check on a topic. Returns the topic's updated progress."""
    if body.score > body.out_of:
        raise HTTPException(status_code=422, detail="score can't be more than out_of")
    await supabase.insert_as_user(
        user.access_token,
        "topic_checks",
        [
            {
                "user_id": user.id,
                "topic_id": str(body.topic_id),
                "score": body.score,
                "out_of": body.out_of,
                "source": "self",
            }
        ],
    )
    learner = await load_profile(supabase, user.access_token)
    progress = learner.topics.get(str(body.topic_id))
    if progress is None:  # can't happen after the insert, but keep the answer well-formed
        raise HTTPException(status_code=500, detail="Couldn't read your progress")
    return topic_out(progress)
