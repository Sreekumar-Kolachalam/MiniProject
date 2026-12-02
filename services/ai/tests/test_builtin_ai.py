"""Change request #15: StudyPilot's built-in AI as a third choice (decision 0017)."""

from collections.abc import Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import BUILTIN_NOT_READY, provider_dep
from app.config import Settings, load_settings
from app.llm.providers import ClaudeProvider, OpenAICompatibleProvider, get_provider

from .fake_supabase import GOOD_TOKEN, FakeSupabase
from .test_llm import FakeProvider

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
TOPIC = "11111111-1111-1111-1111-111111111111"


def settings(**values: str) -> Settings:
    return Settings(supabase_url="http://x", supabase_anon_key="anon", **values)


def test_the_built_in_key_is_read_from_the_environment() -> None:
    loaded = load_settings(
        {"SUPABASE_URL": "http://x", "SUPABASE_ANON_KEY": "a", "LLM_PROVIDER": "Groq"},
        "LLM_API_KEY=gsk_server_key\n",
    )
    assert loaded.llm_provider == "groq" and loaded.llm_api_key == "gsk_server_key"


def test_a_pasted_key_with_spaces_or_a_line_break_still_works() -> None:
    loaded = load_settings(
        {"SUPABASE_URL": "http://x", "SUPABASE_ANON_KEY": "a", "LLM_API_KEY": " gsk_abc\n123 \n"}
    )
    assert loaded.llm_api_key == "gsk_abc123"


def test_built_in_ai_failures_are_logged_for_the_admin_without_the_key(caplog) -> None:
    import asyncio

    from app.llm.client import AiUnavailable, complete
    from app.llm.providers import ProviderError

    class Failing:
        name, model, own_key = "groq", "llama-3.3-70b-versatile", False

        async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
            raise ProviderError("The provider rejected this key. Check it was copied fully.", 401)

    fake = FakeSupabase()
    fake.table_rows = {"llm_cache": []}

    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
            from app.supabase import Supabase

            supabase = Supabase(settings(supabase_service_role_key="service-key"), http)
            with pytest.raises(AiUnavailable, match="not answering"):
                await complete(supabase, Failing(), "Explain COCOMO", system="s", user_id=None)

    asyncio.run(run())
    assert "provider=groq" in caplog.text and "status=401" in caplog.text
    assert "rejected this key" in caplog.text and "gsk_" not in caplog.text


def test_any_listed_provider_can_be_the_built_in_ai() -> None:
    client = httpx.AsyncClient()
    provider = get_provider(settings(llm_provider="groq", llm_api_key="gsk_x"), client)
    assert isinstance(provider, OpenAICompatibleProvider)
    assert provider.name == "groq" and provider.model == "llama-3.3-70b-versatile"
    assert provider.own_key is False  # the student's 20/day limit applies, not the own-key cap


def test_no_key_or_unknown_provider_means_no_built_in_ai() -> None:
    client = httpx.AsyncClient()
    assert get_provider(settings(llm_provider="groq"), client) is None
    assert get_provider(settings(llm_provider="madeup", llm_api_key="k"), client) is None
    assert get_provider(settings(), client) is None


def test_claude_can_use_the_generic_key() -> None:
    provider = get_provider(
        settings(llm_provider="anthropic", llm_api_key="sk-ant-x"), httpx.AsyncClient()
    )
    assert isinstance(provider, ClaudeProvider) and provider.own_key is False


@pytest.fixture
def fake() -> FakeSupabase:
    fake = FakeSupabase()
    fake.table_rows = {
        "ai_prefs": [{"ai_features": False, "never_send_content": False}],
        "llm_settings": [{"mode": "builtin"}],
        "syllabus_topics": [{"name": "COCOMO II", "keywords": [], "unit": {"title": "Estimation"}}],
    }
    return fake


def client_with(
    make_client: Callable[..., TestClient], fake: FakeSupabase, provider: FakeProvider | None
) -> TestClient:
    client = make_client(fake)
    client.app.dependency_overrides[provider_dep] = lambda: provider
    return client


def test_choosing_built_in_ai_uses_the_servers_model(make_client, fake) -> None:
    provider = FakeProvider()
    result = client_with(make_client, fake, provider).post(
        "/ai/topic", json={"topic_id": TOPIC}, headers=AUTH
    )
    assert result.json()["available"] is True and len(provider.prompts) == 1
    assert ("aaaaaaaa-0000-0000-0000-00000000000a", "ai") in fake.rate_counts


def test_built_in_ai_not_set_up_says_so_and_points_to_own_key(make_client, fake) -> None:
    result = client_with(make_client, fake, None).post(
        "/ai/topic", json={"topic_id": TOPIC}, headers=AUTH
    )
    assert result.json() == {
        "available": False,
        "text": None,
        "reason": BUILTIN_NOT_READY,
        "cached": False,
        "sources": [],
    }


def test_standard_means_no_ai_even_when_the_server_has_one(make_client, fake) -> None:
    fake.table_rows["llm_settings"] = [{"mode": "standard"}]
    provider = FakeProvider()
    result = client_with(make_client, fake, provider).post(
        "/ai/topic", json={"topic_id": TOPIC}, headers=AUTH
    )
    assert result.json()["available"] is False and "Settings" in result.json()["reason"]
    assert provider.prompts == []


def test_the_old_ai_features_switch_counts_only_until_a_choice_is_made(make_client, fake) -> None:
    fake.table_rows["ai_prefs"] = [{"ai_features": True, "never_send_content": False}]
    fake.table_rows["llm_settings"] = []  # never chose: the old switch means built-in AI
    provider = FakeProvider()
    client = client_with(make_client, fake, provider)
    assert client.post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH).json()["available"]
    fake.table_rows["llm_settings"] = [{"mode": "standard"}]  # chose standard later
    assert not client.post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH).json()["available"]


def test_status_reports_the_choice_and_whether_built_in_ai_is_ready(make_client, fake) -> None:
    status = client_with(make_client, fake, None).get("/ai/status", headers=AUTH).json()
    assert status["mode"] == "builtin" and status["server"] is False
