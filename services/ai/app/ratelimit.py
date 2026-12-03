"""Per-student rate limits on the costly endpoints (decision 0013).

Counts live in Postgres (`hit_rate_limit`, service role only), so limits hold across
restarts and several service instances. Over the limit -> 429 with Retry-After.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, HTTPException, status

from .auth import CurrentUser, current_user, get_supabase
from .supabase import Supabase

HOUR = 3600
DAY = 24 * HOUR


@dataclass(frozen=True)
class Limit:
    count: int
    window_seconds: int
    label: str  # shown to the student: "Too many <label> ..."


LIMITS: dict[str, Limit] = {
    "papers": Limit(20, DAY, "paper uploads today"),
    "notes": Limit(20, DAY, "note uploads today"),
    "note_pages": Limit(30, DAY, "notes read for your plans today"),
    "plans": Limit(30, DAY, "plan changes today"),
    "search": Limit(120, HOUR, "searches this hour"),
    "analysis": Limit(120, HOUR, "analysis requests this hour"),
    "prepare": Limit(60, HOUR, "announcement checks this hour"),
    "assistant": Limit(60, HOUR, "assistant questions this hour"),
    "llm_key": Limit(5, HOUR, "key tests this hour"),
    "checkins": Limit(100, DAY, "check-ins today"),
    "tutor": Limit(60, HOUR, "tutor messages this hour"),
}


def interval(seconds: int) -> str:
    """Seconds as a Postgres interval literal."""
    return f"{seconds} seconds"


def too_many(limit: Limit) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Too many {limit.label}. Please try again later.",
        headers={"Retry-After": str(limit.window_seconds)},
    )


def rate_limit(action: str) -> Callable[..., Awaitable[None]]:
    """A dependency that records one use of `action` and refuses it past the limit."""
    limit = LIMITS[action]

    async def check(
        user: Annotated[CurrentUser, Depends(current_user)],
        supabase: Annotated[Supabase, Depends(get_supabase)],
    ) -> None:
        allowed = await supabase.rpc_scalar(
            "hit_rate_limit",
            {
                "p_user": user.id,
                "p_action": action,
                "p_limit": limit.count,
                "p_window": interval(limit.window_seconds),
            },
        )
        if allowed is False:
            raise too_many(limit)

    return check
