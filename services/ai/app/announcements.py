"""POST /announcements/prepare: read the deadline from the text and find possible duplicates.

The student always sees the parsed deadline and can edit it before posting (decision 0011).
Dates are read in Indian order: day, month, year ("05/12" = 5 December).
"""

import re
from datetime import datetime, time, timedelta, timezone
from typing import Annotated
from uuid import UUID

import dateparser
from dateparser.search import search_dates
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from rapidfuzz import fuzz

from .auth import CurrentUser, current_user, get_supabase
from .ratelimit import rate_limit
from .supabase import Supabase
from .tagging.text import normalize

router = APIRouter(prefix="/announcements", tags=["announcements"])

IST = timezone(timedelta(hours=5, minutes=30))
DUPLICATE_THRESHOLD = 80
SAME_DAY_THRESHOLD = 50  # same deadline day: wording may differ a lot ("12/12" vs "12th Dec")
RECENT_DAYS = 45
END_OF_DAY = time(23, 59)

_NUMERIC_DATE = re.compile(r"(?<![\w-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?![\w-])")
_HAS_TIME = re.compile(r"\d{1,2}[:.]\d{2}|\b\d{1,2}\s*(am|pm)\b|\bnoon\b|\bmidnight\b", re.I)
# a time written just after a date: "12/12 at 10:30", "12/12, 5 pm"
_TIME_AFTER = re.compile(
    r"^\s*,?\s*(?:at|by|@)?\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})", re.I
)
# a date phrase must contain a number or a day word ("May I ..." is not a date)
_DATE_WORDS = re.compile(
    r"\d|\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
    r"next week|next month)\b",
    re.I,
)
_SETTINGS = {
    "DATE_ORDER": "DMY",
    "PREFER_DATES_FROM": "future",
    "TIMEZONE": "Asia/Kolkata",
    "RETURN_AS_TIMEZONE_AWARE": False,
}


class Deadline(BaseModel):
    at: datetime  # timezone-aware, IST
    matched: str


def _settings(now: datetime) -> dict:
    return {**_SETTINGS, "RELATIVE_BASE": now.astimezone(IST).replace(tzinfo=None)}


def _with_time(value: datetime, matched: str) -> datetime:
    """No time mentioned -> end of that day. Always returned in IST."""
    if not _HAS_TIME.search(matched):
        value = datetime.combine(value.date(), END_OF_DAY)
    return value.replace(tzinfo=IST)


def parse_deadline(text: str, now: datetime) -> Deadline | None:
    """The first date in the text that is not in the past, or None."""
    settings = _settings(now)
    floor = now.astimezone(IST) - timedelta(days=1)
    for m in _NUMERIC_DATE.finditer(text):  # "12/12", "05-01-2027": dateparser can miss these
        parsed = dateparser.parse(m.group(0), languages=["en"], settings=settings)
        if not parsed:
            continue
        value = datetime.combine(parsed.date(), END_OF_DAY)
        matched = m.group(0)
        if t := _TIME_AFTER.match(text[m.end() :]):  # "12/12 at 10:30"
            clock = dateparser.parse(t.group(1), languages=["en"])
            if clock:
                value = datetime.combine(parsed.date(), clock.time())
                matched = f"{matched} {t.group(1)}"
        value = value.replace(tzinfo=IST)
        if value >= floor:
            return Deadline(at=value, matched=matched)
    for matched, parsed in search_dates(text, languages=["en"], settings=settings) or []:
        if not _DATE_WORDS.search(matched):
            continue  # false hits like "on" or "May I ..."
        value = _with_time(parsed, matched)
        if value >= floor:
            return Deadline(at=value, matched=matched.strip())
    return None


def _same_day(a: datetime | None, iso: str | None) -> bool:
    if a is None or not iso:
        return False
    return datetime.fromisoformat(iso).astimezone(IST).date() == a.astimezone(IST).date()


def similar_posts(
    text: str,
    posts: list[dict],
    deadline: datetime | None = None,
    threshold: int = DUPLICATE_THRESHOLD,
) -> list[dict]:
    """Existing posts that say nearly the same thing (or share the deadline day), best first."""
    target = normalize(text)
    scored = []
    for p in posts:
        score = fuzz.token_set_ratio(target, normalize(f"{p['title']} {p.get('body') or ''}"))
        needed = SAME_DAY_THRESHOLD if _same_day(deadline, p.get("deadline")) else threshold
        if score >= needed:
            scored.append(
                {
                    "id": p["id"],
                    "title": p["title"],
                    "state": p["state"],
                    "similarity": round(score),
                }
            )
    return sorted(scored, key=lambda s: -s["similarity"])


class PrepareRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(default="", max_length=4000)
    subject_id: UUID | None = None


class Prepared(BaseModel):
    deadline: datetime | None
    matched: str | None
    duplicates: list[dict]


@router.post("/prepare", dependencies=[Depends(rate_limit("prepare"))])
async def prepare(
    body: PrepareRequest,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> Prepared:
    text = f"{body.title}. {body.body}"
    deadline = parse_deadline(text, datetime.now(IST))
    since = (datetime.now(IST) - timedelta(days=RECENT_DAYS)).isoformat()
    params = {"select": "id,title,body,state,deadline", "created_at": f"gte.{since}"}
    if body.subject_id:
        params["subject_id"] = f"eq.{body.subject_id}"
    # Read as the student: RLS limits this to their own college's posts.
    posts = await supabase.select_as_user(user.access_token, "announcements", params)
    return Prepared(
        deadline=deadline.at if deadline else None,
        matched=deadline.matched if deadline else None,
        duplicates=similar_posts(text, posts, deadline.at if deadline else None),
    )
