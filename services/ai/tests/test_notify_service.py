import asyncio
import json
from datetime import datetime

import httpx

from app.config import Settings
from app.notify.rules import IST
from app.notify.senders import EmailSender, TelegramSender
from app.notify.service import Senders, send_due
from app.supabase import Supabase

NOW = datetime(2026, 12, 1, 7, 0, tzinfo=IST)


def notification(attempts: int = 1) -> dict:
    payload = {"total_minutes": 60, "tasks": [{"kind": "study", "topic": "COCOMO", "minutes": 60}]}
    return {
        "id": "n1",
        "user_id": "u1",
        "type": "daily_plan",
        "payload": payload,
        "attempts": attempts,
    }


def run(
    prefs: dict,
    telegram_status: int = 200,
    email_status: int = 200,
    attempts: int = 1,
    channels=("tg", "mail"),
):
    log: dict = {"patches": [], "telegram": [], "email": []}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "claim_notifications" in url:
            return httpx.Response(200, json=[notification(attempts)])
        if "notification_prefs" in url:
            return httpx.Response(200, json=[{"user_id": "u1", **prefs}])
        if "/auth/v1/admin/users/u1" in url:
            return httpx.Response(200, json={"email": "u1@studypilot.test"})
        if request.method == "PATCH":
            log["patches"].append(json.loads(request.content))
            return httpx.Response(204)
        if "api.telegram.org" in url:
            log["telegram"].append(json.loads(request.content))
            return httpx.Response(telegram_status)
        if "api.resend.com" in url:
            log["email"].append(json.loads(request.content))
            return httpx.Response(email_status)
        return httpx.Response(404)

    async def go():
        settings = Settings(
            supabase_url="http://x", supabase_anon_key="a", supabase_service_role_key="k"
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            senders = Senders(
                email=EmailSender("re_key", "StudyPilot <p@x>", client)
                if "mail" in channels
                else None,
                telegram=TelegramSender("bot_token", client) if "tg" in channels else None,
            )
            return await send_due(Supabase(settings, client), senders, NOW)

    counts = asyncio.run(go())
    return counts, log


def test_sends_on_telegram_and_email_and_marks_sent():
    counts, log = run({"telegram_chat_id": 4242, "telegram_enabled": True, "email_enabled": True})
    assert counts["sent"] == 1
    assert log["telegram"][0]["chat_id"] == 4242 and "COCOMO" in log["telegram"][0]["text"]
    assert log["email"][0]["to"] == ["u1@studypilot.test"]
    assert log["patches"][-1]["status"] == "sent" and log["patches"][-1]["channels"] == [
        "telegram",
        "email",
    ]


def test_respects_turned_off_channels():
    counts, log = run({"telegram_chat_id": 4242, "telegram_enabled": False, "email_enabled": False})
    assert counts["skipped"] == 1 and log["telegram"] == [] and log["email"] == []


def test_without_keys_nothing_is_sent_and_it_is_skipped():
    counts, log = run({"telegram_chat_id": 4242}, channels=())
    assert counts["skipped"] == 1
    assert log["patches"][-1] == {"status": "skipped", "error": "no channel set up"}


def test_a_failed_send_is_retried_later_then_given_up():
    counts, log = run(
        {"telegram_chat_id": 4242, "email_enabled": False}, telegram_status=500, channels=("tg",)
    )
    assert counts["retry"] == 1 and log["patches"][-1]["status"] == "pending"
    counts, log = run(
        {"telegram_chat_id": 4242, "email_enabled": False},
        telegram_status=500,
        attempts=3,
        channels=("tg",),
    )
    assert counts["failed"] == 1 and log["patches"][-1]["status"] == "failed"
