"""POST /telegram/webhook: links a student's Telegram chat from '/start CODE'."""

from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException

from .auth import get_http_client, get_supabase
from .config import Settings, get_settings
from .notify.senders import SendError, TelegramSender
from .supabase import Supabase

router = APIRouter(prefix="/telegram", tags=["telegram"])

LINKED = "You're linked! StudyPilot will send your daily plan here at 7 AM."
BAD_CODE = "That code didn't work or has expired. Get a new one in StudyPilot → Settings."
HELP = "Hi! Open StudyPilot → Settings → Telegram, then send me /start followed by your code."


def start_code(update: dict[str, Any]) -> tuple[int, str | None] | None:
    """(chat id, code or None) for a '/start ...' message; None for anything else."""
    message = update.get("message") or {}
    text = (message.get("text") or "").strip()
    chat_id = (message.get("chat") or {}).get("id")
    if chat_id is None or not text.startswith("/start"):
        return None
    parts = text.split(maxsplit=1)
    return chat_id, parts[1].strip() if len(parts) > 1 else None


@router.post("/webhook")
async def webhook(
    update: dict[str, Any],
    settings: Annotated[Settings, Depends(get_settings)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
    client: Annotated[httpx.AsyncClient, Depends(get_http_client)],
    secret: Annotated[str | None, Header(alias="X-Telegram-Bot-Api-Secret-Token")] = None,
) -> dict[str, bool]:
    if not settings.telegram_webhook_secret or secret != settings.telegram_webhook_secret:
        raise HTTPException(status_code=401, detail="bad secret")
    parsed = start_code(update)
    if parsed is None:
        return {"ok": True}
    chat_id, code = parsed
    linked = bool(code) and bool(
        await supabase.rpc_scalar("link_telegram", {"p_code": code, "p_chat_id": chat_id})
    )
    reply = LINKED if linked else (BAD_CODE if code else HELP)
    if settings.telegram_bot_token:
        try:
            await TelegramSender(settings.telegram_bot_token, client).send(chat_id, reply)
        except SendError:
            pass  # the link itself worked; the reply is a courtesy
    return {"ok": True}
