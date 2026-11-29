"""tick(): create due notifications (idempotent), then send claimed ones."""

import logging
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from typing import Any

from ..supabase import Supabase
from .rules import (
    IST,
    Draft,
    announcement_drafts,
    daily_plan_drafts,
    deadline_drafts,
    recipients_for,
    render,
    shift_for_quiet_hours,
)
from .senders import EmailSender, SendError, TelegramSender

log = logging.getLogger("studypilot.notify")
MAX_ATTEMPTS = 3
RETRY_AFTER = timedelta(minutes=10)


@dataclass
class Senders:
    email: EmailSender | None = None
    telegram: TelegramSender | None = None


# -- loading ----------------------------------------------------------------------------
async def _prefs(supabase: Supabase) -> dict[str, dict[str, Any]]:
    rows = await supabase.select_as_service("notification_prefs", {"select": "*"})
    return {r["user_id"]: r for r in rows}


async def _todays_tasks(supabase: Supabase, today: str) -> dict[str, list[dict]]:
    plans = await supabase.select_as_service(
        "study_plans",
        {"select": "id,user_id,subject_id,subject:subjects(code)", "order": "generated_at.desc"},
    )
    latest: dict[tuple[str, str], dict] = {}
    for p in plans:
        latest.setdefault((p["user_id"], p["subject_id"]), p)
    by_id = {p["id"]: p for p in latest.values()}
    if not by_id:
        return {}
    tasks = await supabase.select_as_service(
        "plan_tasks",
        {
            "plan_id": f"in.({','.join(by_id)})",
            "date": f"eq.{today}",
            "done": "eq.false",
            "select": "plan_id,minutes,kind,topic:syllabus_topics(name)",
        },
    )
    out: dict[str, list[dict]] = {}
    for t in tasks:
        plan = by_id[t["plan_id"]]
        out.setdefault(plan["user_id"], []).append(
            {
                "kind": t["kind"],
                "minutes": t["minutes"],
                "topic": (t.get("topic") or {}).get("name"),
                "subject": (plan.get("subject") or {}).get("code"),
            }  # fmt: skip
        )
    return out


async def _trusted_announcements(supabase: Supabase, params: dict[str, str]) -> list[dict]:
    rows = await supabase.select_as_service(
        "announcements",
        {
            "state": "in.(confirmed,official)",
            "select": "id,title,deadline,state,author_id,college_id,"
            "subject:subjects(code,branch,semester)",
            **params,
        },
    )
    for r in rows:
        r["subject_code"] = (r.get("subject") or {}).get("code")
    return rows


# -- creating ------------------------------------------------------------------------------
def _allowed(draft: Draft, prefs: dict[str, dict[str, Any]]) -> bool:
    p = prefs.get(draft.user_id, {})
    if draft.type == "daily_plan":
        return p.get("plan_reminders", True)
    return p.get("deadline_reminders", True)


def _quiet(value: str | time | None) -> time | None:
    return time.fromisoformat(value) if isinstance(value, str) else value


async def create_due(supabase: Supabase, now: datetime) -> int:
    prefs = await _prefs(supabase)
    today = now.astimezone(IST).date()
    drafts: list[Draft] = daily_plan_drafts(await _todays_tasks(supabase, today.isoformat()), today)

    students = await supabase.select_as_service(
        "profiles", {"select": "id,college_id,branch,semester", "banned_at": "is.null"}
    )
    soon = await _trusted_announcements(
        supabase,
        {
            "deadline": f"gte.{now.isoformat()}",
            "and": f"(deadline.lte.{(now + timedelta(days=4)).isoformat()})",
        },
    )
    fresh = await _trusted_announcements(
        supabase, {"updated_at": f"gte.{(now - timedelta(days=1)).isoformat()}"}
    )
    recipients = {a["id"]: recipients_for(a, students) for a in soon + fresh}
    drafts += deadline_drafts(soon, recipients, now)
    drafts += announcement_drafts(fresh, recipients, now)

    rows = []
    for d in drafts:
        if not _allowed(d, prefs):
            continue
        p = prefs.get(d.user_id, {})
        send_at = shift_for_quiet_hours(
            d.send_at, _quiet(p.get("quiet_hours_start")), _quiet(p.get("quiet_hours_end"))
        )
        rows.append({"user_id": d.user_id, "type": d.type, "idempotency_key": d.key,
                     "send_at": send_at.isoformat(), "payload": d.payload})  # fmt: skip
    if rows:
        await supabase.upsert_as_service("notifications", rows, "idempotency_key", ignore=True)
    return len(rows)


# -- sending -------------------------------------------------------------------------------
async def _deliver(
    supabase: Supabase, n: dict[str, Any], prefs: dict[str, Any], senders: Senders
) -> tuple[list[str], list[str]]:
    """(channels that worked, errors)."""
    subject, text = render(n["type"], n["payload"])
    ok, errors = [], []
    if senders.telegram and prefs.get("telegram_enabled", True) and prefs.get("telegram_chat_id"):
        try:
            await senders.telegram.send(prefs["telegram_chat_id"], text)
            ok.append("telegram")
        except SendError as exc:
            errors.append(str(exc))
    if senders.email and prefs.get("email_enabled", True):
        email = await supabase.user_email(n["user_id"])
        if email:
            try:
                await senders.email.send(email, subject, text)
                ok.append("email")
            except SendError as exc:
                errors.append(str(exc))
    return ok, errors


async def send_due(supabase: Supabase, senders: Senders, now: datetime) -> dict[str, int]:
    claimed = await supabase.rpc_rows("claim_notifications", {"p_limit": 50})
    if not claimed:
        return {}
    prefs = await _prefs(supabase)
    counts = {"sent": 0, "skipped": 0, "retry": 0, "failed": 0}
    for n in claimed:
        ok, errors = await _deliver(supabase, n, prefs.get(n["user_id"], {}), senders)
        if ok:
            values = {"status": "sent", "sent_at": now.isoformat(), "channels": ok, "error": None}
            counts["sent"] += 1
        elif not errors:
            values = {"status": "skipped", "error": "no channel set up"}
            counts["skipped"] += 1
        elif n["attempts"] < MAX_ATTEMPTS:
            values = {
                "status": "pending",
                "send_at": (now + RETRY_AFTER).isoformat(),
                "error": "; ".join(errors),
            }
            counts["retry"] += 1
        else:
            values = {"status": "failed", "error": "; ".join(errors)}
            counts["failed"] += 1
        await supabase.update_as_service("notifications", {"id": f"eq.{n['id']}"}, values)
    return counts


async def tick(supabase: Supabase, senders: Senders, now: datetime | None = None) -> dict[str, int]:
    now = now or datetime.now(IST)
    considered = await create_due(supabase, now)  # duplicates are skipped by the database
    counts = await send_due(supabase, senders, now)
    if counts:
        log.info("notifications: %s", counts)
    return {"considered": considered, **counts}
