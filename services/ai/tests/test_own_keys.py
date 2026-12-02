"""A student's own AI key (change request #11): providers, key test/save/delete, per-student AI."""

import asyncio
import json
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import provider_dep
from app.llm.client import OWN_KEY_DAILY_LIMIT, complete
from app.llm.providers import (
    PROVIDERS,
    ClaudeProvider,
    OpenAICompatibleProvider,
    ProviderError,
    status_reason,
    user_provider,
)
from app.llm.router import key_hint

from .fake_supabase import GOOD_TOKEN, USER_ID, FakeSupabase
from .test_llm import SETTINGS, FakeProvider

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
TOPIC = "11111111-1111-1111-1111-111111111111"


# -- providers ---------------------------------------------------------------------------


def test_only_known_providers_and_https_hosts() -> None:
    assert set(PROVIDERS) == {
        "openai",
        "gemini",
        "groq",
        "openrouter",
        "deepseek",
        "mistral",
        "anthropic",
    }
    assert all(p.base_url.startswith("https://") for p in PROVIDERS.values())
    with pytest.raises(ProviderError, match="isn't supported"):
        user_provider(httpx.AsyncClient(), "http://169.254.169.254", "m", "k" * 20)


def test_claude_uses_the_sdk_and_everything_else_the_openai_api() -> None:
    client = httpx.AsyncClient()
    assert isinstance(user_provider(client, "anthropic", "", "sk-ant-x" * 3), ClaudeProvider)
    groq = user_provider(client, "groq", "", "gsk_" + "x" * 20)
    assert isinstance(groq, OpenAICompatibleProvider)
    assert groq.model == PROVIDERS["groq"].example_model and groq.own_key


def call_openai(
    handler: Callable[[httpx.Request], httpx.Response], provider_id: str = "gemini"
) -> str:
    async def go() -> str:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            p = user_provider(client, provider_id, "gemini-2.5-flash", "AIza-secret-KEY-9876")
            return await p.generate("sys", "hello", 50)

    return asyncio.run(go())


def test_openai_compatible_request_goes_to_the_listed_host_with_the_key() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"choices": [{"message": {"content": " Hi! "}}]})

    assert call_openai(handler) == "Hi!"
    req = seen[0]
    assert (
        str(req.url) == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    )
    assert req.headers["authorization"] == "Bearer AIza-secret-KEY-9876"
    body = json.loads(req.content)
    assert body["model"] == "gemini-2.5-flash" and body["messages"][0] == {
        "role": "system",
        "content": "sys",
    }


@pytest.mark.parametrize(
    ("status", "words"), [(401, "rejected this key"), (404, "model name"), (429, "credit")]
)
def test_provider_errors_are_plain_and_never_contain_the_key(status: int, words: str) -> None:
    with pytest.raises(ProviderError) as err:
        call_openai(lambda request: httpx.Response(status, json={"error": "AIza-secret-KEY-9876"}))
    assert words in err.value.reason and "AIza" not in err.value.reason
    assert status_reason(status) == err.value.reason


def test_unreadable_answers_and_network_errors_are_reported() -> None:
    with pytest.raises(ProviderError, match="couldn't read"):
        call_openai(lambda request: httpx.Response(200, json={"oops": True}))

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    with pytest.raises(ProviderError, match="Couldn't reach Google Gemini"):
        call_openai(down)


def test_key_hint_is_only_the_last_four() -> None:
    assert key_hint("sk-proj-abcdef123456") == "3456"


# -- own key in complete() --------------------------------------------------------------------


class OwnKeyProvider(FakeProvider):
    own_key = True


def test_own_key_uses_its_own_daily_cap_and_shows_the_providers_reason() -> None:
    fake = FakeSupabase()

    async def go(provider: Any) -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            from app.supabase import Supabase  # noqa: PLC0415

            return await complete(
                Supabase(SETTINGS, client), provider, "Explain RIP", system="s", user_id=USER_ID
            )

    asyncio.run(go(OwnKeyProvider()))
    assert fake.rate_counts == {(USER_ID, "ai_own"): 1}
    assert OWN_KEY_DAILY_LIMIT == 200

    class Broken(OwnKeyProvider):
        async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
            raise ProviderError("The provider rejected this key. Check it was copied fully.")

    from app.llm.client import AiUnavailable  # noqa: PLC0415

    with pytest.raises(AiUnavailable, match="rejected this key"):
        asyncio.run(go(Broken(reply="x", model="m2")))


# -- endpoints ------------------------------------------------------------------------------


@pytest.fixture
def fake() -> FakeSupabase:
    fake = FakeSupabase()
    fake.table_rows = {
        "syllabus_topics": [{"name": "RIP", "keywords": [], "unit": {"title": "Network Layer"}}],
    }
    return fake


def client_with(make_client: Callable[..., TestClient], fake: FakeSupabase) -> TestClient:
    client = make_client(fake)
    client.app.dependency_overrides[provider_dep] = lambda: None  # no server AI
    return client


def test_providers_list_has_labels_and_example_models(make_client, fake) -> None:
    body = client_with(make_client, fake).get("/llm/providers").json()
    assert {"id": "groq", "label": "Groq", "example_model": "llama-3.3-70b-versatile"} in body


def test_saving_a_key_tests_it_first_then_stores_only_through_the_service(
    make_client, fake, monkeypatch
) -> None:
    calls: list[tuple[str, str, str]] = []

    class Ok(FakeProvider):
        own_key = True

    def fake_user_provider(client: Any, provider_id: str, model: str, api_key: str) -> Ok:
        calls.append((provider_id, model, api_key))
        return Ok(reply="OK")

    monkeypatch.setattr("app.llm.router.user_provider", fake_user_provider)
    client = client_with(make_client, fake)
    res = client.post(
        "/llm/key", json={"provider": "groq", "api_key": "  gsk_secret_ABCD1234  "}, headers=AUTH
    )
    assert res.status_code == 200
    assert res.json() == {
        "provider": "groq",
        "model": "llama-3.3-70b-versatile",
        "key_hint": "1234",
    }
    assert "gsk_secret" not in res.text  # the key is never sent back
    assert calls == [("groq", "llama-3.3-70b-versatile", "gsk_secret_ABCD1234")]
    name, params = fake.saved_keys[0]
    assert (
        name == "save_llm_key"
        and params["p_key"] == "gsk_secret_ABCD1234"
        and params["p_user"] == USER_ID
    )


def test_a_rejected_key_is_not_saved(make_client, fake, monkeypatch) -> None:
    class Bad(FakeProvider):
        own_key = True

        async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
            raise ProviderError("The provider rejected this key. Check it was copied fully.")

    monkeypatch.setattr("app.llm.router.user_provider", lambda *a: Bad())
    res = client_with(make_client, fake).post(
        "/llm/key", json={"provider": "openai", "api_key": "sk-wrong-000000"}, headers=AUTH
    )
    assert res.status_code == 400 and "rejected this key" in res.json()["detail"]
    assert fake.saved_keys == []


@pytest.mark.parametrize(
    "body",
    [
        {"provider": "my-server", "api_key": "x" * 20},
        {"provider": "openai", "api_key": "short"},
        {"provider": "openai", "api_key": "has a space in it 123"},
        {"provider": "openai", "api_key": "x" * 20, "model": "gpt 4; drop table"},
    ],
)
def test_bad_key_requests_are_refused(make_client, fake, body) -> None:
    assert client_with(make_client, fake).post("/llm/key", json=body, headers=AUTH).status_code in (
        400,
        422,
    )
    assert fake.saved_keys == []


def test_key_tests_are_limited_per_hour(make_client, fake, monkeypatch) -> None:
    monkeypatch.setattr("app.llm.router.user_provider", lambda *a: FakeProvider(reply="OK"))
    fake.rate_counts[(USER_ID, "llm_key")] = 5
    res = client_with(make_client, fake).post(
        "/llm/key", json={"provider": "openai", "api_key": "sk-" + "x" * 20}, headers=AUTH
    )
    assert res.status_code == 429


def test_removing_a_key(make_client, fake) -> None:
    assert client_with(make_client, fake).delete("/llm/key", headers=AUTH).status_code == 204
    assert fake.saved_keys == [("delete_llm_key", {"p_user": USER_ID})]


def test_with_an_own_key_ai_works_without_the_server_model_or_opt_in(
    make_client, fake, monkeypatch
) -> None:
    fake.table_rows["get_llm_key"] = [
        {"provider": "groq", "model": "llama-3.3-70b-versatile", "api_key": "gsk_x"}
    ]
    used = OwnKeyProvider(reply="RIP is a distance vector protocol.")
    monkeypatch.setattr("app.ai.user_provider", lambda *a: used)
    client = client_with(make_client, fake)
    res = client.post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH).json()
    assert res["available"] is True and res["text"] == "RIP is a distance vector protocol."
    assert client.get("/ai/status", headers=AUTH).json()["own_key"] is True


def test_without_a_key_or_opt_in_ai_stays_off(make_client, fake) -> None:
    res = (
        client_with(make_client, fake)
        .post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH)
        .json()
    )
    assert res["available"] is False and "Settings" in res["reason"]


def test_never_send_my_content_still_applies_with_an_own_key(
    make_client, fake, monkeypatch
) -> None:
    fake.table_rows["get_llm_key"] = [{"provider": "groq", "model": "m", "api_key": "gsk_x"}]
    fake.table_rows["ai_prefs"] = [{"ai_features": False, "never_send_content": True}]
    monkeypatch.setattr("app.ai.user_provider", lambda *a: OwnKeyProvider())
    res = (
        client_with(make_client, fake)
        .post("/ai/plan-explanation", json={"plan_id": TOPIC}, headers=AUTH)
        .json()
    )
    assert res["available"] is False and "own content" in res["reason"]


def test_provider_error_details_for_the_log_never_contain_the_key() -> None:
    from app.llm.providers import error_detail

    key = "gsk_REALSECRET123456"
    message = "The model `x` does not exist or you do not have access to it."
    body = {"error": {"message": f"{message} key {key} sk-abc123xyz", "code": "model_not_found"}}
    detail = error_detail(httpx.Response(404, json=body), key)
    assert "does not exist or you do not have access" in detail
    assert "REALSECRET" not in detail and "sk-abc123xyz" not in detail
    assert (
        error_detail(httpx.Response(502, text="<html>Bad gateway</html>"), key)
        == "<html>Bad gateway</html>"
    )
