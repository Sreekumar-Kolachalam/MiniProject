"""What to notify, and when (pure functions; decision 0012)."""

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

IST = timezone(timedelta(hours=5, minutes=30))
SEND_TIME = time(7, 0)
DEADLINE_OFFSETS = (3, 1, 0)  # days before the deadline
LATE_GRACE = timedelta(hours=12)  # still send if we notice up to 12 h late
LOOKAHEAD = timedelta(hours=24)


@dataclass
class Draft:
    user_id: str
    type: str  # daily_plan | deadline | announcement
    key: str
    send_at: datetime
    payload: dict[str, Any] = field(default_factory=dict)


def at_send_time(day: date) -> datetime:
    return datetime.combine(day, SEND_TIME, tzinfo=IST)


def _due_soon(send_at: datetime, now: datetime) -> bool:
    return now - LATE_GRACE <= send_at <= now + LOOKAHEAD


def daily_plan_drafts(tasks_by_user: dict[str, list[dict]], today: date) -> list[Draft]:
    """One 07:00 message per student who has unfinished tasks today."""
    drafts = []
    for user_id, tasks in tasks_by_user.items():
        if not tasks:
            continue
        drafts.append(
            Draft(
                user_id=user_id,
                type="daily_plan",
                key=f"daily:{user_id}:{today.isoformat()}",
                send_at=at_send_time(today),
                payload={
                    "date": today.isoformat(),
                    "total_minutes": sum(t["minutes"] for t in tasks),
                    "tasks": tasks,
                },
            )
        )
    return drafts


def deadline_drafts(
    announcements: list[dict], recipients: dict[str, list[str]], now: datetime
) -> list[Draft]:
    """Alerts at 07:00 IST 3 days before, 1 day before and on the day of a trusted deadline."""
    drafts = []
    for a in announcements:
        deadline = datetime.fromisoformat(a["deadline"]).astimezone(IST)
        for offset in DEADLINE_OFFSETS:
            send_at = at_send_time(deadline.date() - timedelta(days=offset))
            if not _due_soon(send_at, now) or send_at > deadline:
                continue
            for user_id in recipients.get(a["id"], []):
                drafts.append(
                    Draft(
                        user_id=user_id,
                        type="deadline",
                        key=f"deadline:{a['id']}:{user_id}:{offset}d",
                        send_at=send_at,
                        payload={
                            "title": a["title"],
                            "deadline": a["deadline"],
                            "days_left": offset,
                            "subject": a.get("subject_code"),
                        },  # fmt: skip
                    )
                )
    return drafts


def announcement_drafts(
    announcements: list[dict], recipients: dict[str, list[str]], now: datetime
) -> list[Draft]:
    """A message when an announcement becomes confirmed or official."""
    return [
        Draft(
            user_id=user_id,
            type="announcement",
            key=f"announce:{a['id']}:{user_id}",
            send_at=now,
            payload={
                "title": a["title"],
                "state": a["state"],
                "deadline": a.get("deadline"),
                "subject": a.get("subject_code"),
            },  # fmt: skip
        )
        for a in announcements
        for user_id in recipients.get(a["id"], [])
        if user_id != a.get("author_id")
    ]


def recipients_for(announcement: dict, students: list[dict]) -> list[str]:
    """Students of the announcement's college; for a subject, only its branch and semester."""
    subject = announcement.get("subject") or None
    return [
        s["id"]
        for s in students
        if s.get("college_id") == announcement["college_id"]
        and (
            subject is None
            or (s.get("branch") == subject["branch"] and s.get("semester") == subject["semester"])
        )
    ]


def shift_for_quiet_hours(send_at: datetime, start: time | None, end: time | None) -> datetime:
    """Move a message out of the student's quiet hours (to when they end)."""
    if start is None or end is None or start == end:
        return send_at
    local = send_at.astimezone(IST)
    t = local.time()
    quiet = start <= t < end if start < end else (t >= start or t < end)
    if not quiet:
        return send_at
    end_day = local.date() if (start < end or t < end) else local.date() + timedelta(days=1)
    return datetime.combine(end_day, end, tzinfo=IST)


def render(type_: str, payload: dict[str, Any]) -> tuple[str, str]:
    """(subject line, message text) for email and Telegram."""
    if type_ == "daily_plan":
        lines = [f"Today's plan ({payload['total_minutes']} min):"]
        for t in payload["tasks"][:8]:
            what = t.get("topic") or "past papers"
            subject = f" · {t['subject']}" if t.get("subject") else ""
            lines.append(f"• {t['kind'].title()}: {what} ({t['minutes']} min){subject}")
        return "Your StudyPilot plan for today", "\n".join(lines)
    if type_ == "deadline":
        when = (
            datetime.fromisoformat(payload["deadline"])
            .astimezone(IST)
            .strftime("%a %d %b, %I:%M %p")
        )
        left = {0: "today", 1: "tomorrow"}.get(
            payload["days_left"], f"in {payload['days_left']} days"
        )
        return (
            f"Deadline {left}: {payload['title']}",
            f"Reminder: {payload['title']} is due {left} ({when}).",
        )
    state = "official" if payload.get("state") == "official" else "confirmed by your classmates"
    return f"New announcement: {payload['title']}", f"{payload['title']} is now {state}."
