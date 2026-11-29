from collections.abc import AsyncIterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import get_http_client
from app.config import Settings, get_settings
from app.main import create_app
from app.telegram import BAD_CODE, LINKED, start_code


def client_with(link_result: str | None) -> tuple[TestClient, list]:
    sent: list = []

    def handler(request: httpx.Request) -> httpx.Response:
        if "link_telegram" in str(request.url):
            return httpx.Response(200, json=link_result)
        if "api.telegram.org" in str(request.url):
            sent.append(request.content.decode())
            return httpx.Response(200)
        return httpx.Response(404)

    app = create_app([])
    settings = Settings(
        supabase_url="http://x",
        supabase_anon_key="a",
        supabase_service_role_key="k",
        telegram_bot_token="bot",
        telegram_webhook_secret="s3cret",
    )

    async def http() -> AsyncIterator[httpx.AsyncClient]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            yield c

    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_http_client] = http
    return TestClient(app), sent


def update(text: str) -> dict:
    return {"message": {"text": text, "chat": {"id": 4242}}}


@pytest.mark.parametrize(
    ("text", "expected"),
    [("/start AB12CD", (4242, "AB12CD")), ("/start", (4242, None)), ("hello", None)],
)
def test_start_code(text, expected):
    assert start_code(update(text)) == expected


def test_webhook_needs_the_secret():
    client, _ = client_with("user-id")
    assert client.post("/telegram/webhook", json=update("/start AB12CD")).status_code == 401
    wrong = {"X-Telegram-Bot-Api-Secret-Token": "wrong"}
    assert (
        client.post("/telegram/webhook", json=update("/start AB12CD"), headers=wrong).status_code
        == 401
    )


def test_a_good_code_links_and_replies():
    client, sent = client_with("user-id")
    r = client.post(
        "/telegram/webhook",
        json=update("/start AB12CD"),
        headers={"X-Telegram-Bot-Api-Secret-Token": "s3cret"},
    )
    assert r.status_code == 200
    assert LINKED.split("!")[0] in sent[0]


def test_a_bad_code_gets_a_helpful_reply():
    client, sent = client_with(None)
    client.post(
        "/telegram/webhook",
        json=update("/start NOPE00"),
        headers={"X-Telegram-Bot-Api-Secret-Token": "s3cret"},
    )
    assert BAD_CODE.split(".")[0] in sent[0]
