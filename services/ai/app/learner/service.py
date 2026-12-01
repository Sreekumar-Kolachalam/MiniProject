"""Load a student's learner model from the database (as that student, so RLS applies)."""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any

from ..supabase import Supabase
from .model import CheckIn, LearnerProfile, QuickCheck, build_profile, difficulty_factor

HISTORY_LIMIT = "500"  # most recent check-ins / checks used


@dataclass(frozen=True)
class TaskHistory:
    """What the student already did in a plan, so a replan keeps it (and its revisions)."""

    studied_minutes: dict[str, int] = field(default_factory=dict)
    studied_on: dict[str, date] = field(default_factory=dict)
    revised: set[tuple[str, date]] = field(default_factory=set)


def task_history(tasks: list[dict[str, Any]]) -> TaskHistory:
    """From one plan's task rows (date, topic_id, minutes, kind, done)."""
    minutes: dict[str, int] = {}
    first: dict[str, date] = {}
    revised: set[tuple[str, date]] = set()
    for t in tasks:
        topic = t.get("topic_id")
        if not t["done"] or not topic:
            continue
        day = date.fromisoformat(t["date"])
        if t["kind"] == "study":
            minutes[topic] = minutes.get(topic, 0) + t["minutes"]
            first[topic] = min(first.get(topic, day), day)
        elif t["kind"] == "revision":
            revised.add((topic, day))
    return TaskHistory(minutes, first, revised)


def _when(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def checkins_from(rows: list[dict[str, Any]]) -> list[CheckIn]:
    return [
        CheckIn(
            topic_id=r.get("topic_id"),
            kind=r["kind"],
            planned=r["planned_minutes"],
            actual=r["actual_minutes"],
            understanding=r.get("understanding"),
            at=_when(r["created_at"]),
        )
        for r in rows
    ]


def checks_from(rows: list[dict[str, Any]]) -> list[QuickCheck]:
    return [
        QuickCheck(r["topic_id"], r["score"], r["out_of"], _when(r["created_at"])) for r in rows
    ]


async def load_profile(
    supabase: Supabase, token: str, confidence: dict[str, int] | None = None
) -> LearnerProfile:
    if confidence is None:
        rows = await supabase.select_as_user(
            token, "topic_confidence", {"select": "topic_id,score"}
        )
        confidence = {r["topic_id"]: r["score"] for r in rows}
    checkins = await supabase.select_as_user(
        token,
        "task_checkins",
        {
            "select": "topic_id,kind,planned_minutes,actual_minutes,understanding,created_at",
            "order": "created_at.desc",
            "limit": HISTORY_LIMIT,
        },
    )
    checks = await supabase.select_as_user(
        token,
        "topic_checks",
        {
            "select": "topic_id,score,out_of,created_at",
            "order": "created_at.desc",
            "limit": HISTORY_LIMIT,
        },
    )
    return build_profile(confidence, checkins_from(checkins), checks_from(checks))


async def load_difficulty(supabase: Supabase, token: str, subject_id: str) -> dict[str, float]:
    """All students' time on each topic (only topics with 3+ students), as 0.75x-1.5x."""
    rows = await supabase.rpc_as_user(token, "topic_difficulty", {"p_subject_id": subject_id})
    return {r["topic_id"]: difficulty_factor(r["ratio"]) for r in rows}
