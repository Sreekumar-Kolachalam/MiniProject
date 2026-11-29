"""Email (Resend) and Telegram senders over plain HTTPS. Silent when not configured."""

from dataclasses import dataclass

import httpx


class SendError(Exception):
    """The provider refused or failed to deliver."""


@dataclass
class EmailSender:
    api_key: str
    sender: str  # e.g. "StudyPilot <plans@yourdomain>"
    client: httpx.AsyncClient

    async def send(self, to: str, subject: str, text: str) -> None:
        response = await self.client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={"from": self.sender, "to": [to], "subject": subject, "text": text},
        )
        if response.status_code >= 300:
            raise SendError(f"resend {response.status_code}")


@dataclass
class TelegramSender:
    token: str
    client: httpx.AsyncClient

    async def send(self, chat_id: int, text: str) -> None:
        response = await self.client.post(
            f"https://api.telegram.org/bot{self.token}/sendMessage",
            json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
        )
        if response.status_code >= 300:
            raise SendError(f"telegram {response.status_code}")
