"""The optional AI layer's wrapper, providers and parsing fallback (decision 0014)."""

import asyncio
import json
from typing import Any

import httpx
import pytest

from app.config import Settings
from app.llm.client import DAILY_LIMIT, AiUnavailable, complete, input_hash
from app.llm.parse_fallback import llm_parse, read_json
from app.llm.providers import OllamaProvider, ProviderError, get_provider
from app.supabase import Supabase

from .fake_supabase import USER_ID, FakeSupabase

SETTINGS = Settings(
    supabase_url="http://supabase.test",
    supabase_anon_key="anon",
    supabase_service_role_key="service-key",
)


class FakeProvider:
    name = "fake"

    def __init__(
        self, reply: str = "Simple answer.", fail: bool = False, model: str = "m1"
    ) -> None:
        self.model = model
        self.reply = reply
        self.fail = fail
        self.prompts: list[str] = []

    async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
        self.prompts.append(prompt)
        if self.fail:
            raise ProviderError("down")
        return self.reply


def run_complete(
    fake: FakeSupabase, provider: Any, prompt: str = "Explain COCOMO", **kw: Any
) -> Any:
    async def go() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            return await complete(
                Supabase(SETTINGS, client),
                provider,
                prompt,
                system="s",
                user_id=kw.pop("user_id", USER_ID),
                **kw,
            )

    return asyncio.run(go())


def test_no_provider_means_ai_is_off() -> None:
    with pytest.raises(AiUnavailable, match="not set up"):
        run_complete(FakeSupabase(), None)


def test_kill_switch_stops_every_call() -> None:
    fake, provider = FakeSupabase(), FakeProvider()
    fake.table_rows["app_flags"] = [{"enabled": False}]
    with pytest.raises(AiUnavailable, match="switched off"):
        run_complete(fake, provider)
    assert provider.prompts == [] and not fake.rate_counts


def test_answers_are_cached_and_stored() -> None:
    fake, provider = FakeSupabase(), FakeProvider()
    result = run_complete(fake, provider)
    assert (result.text, result.cached) == ("Simple answer.", False)
    stored = fake.inserted["llm_cache"][0]
    assert stored["input_hash"] == input_hash(provider, "s", "Explain COCOMO")
    assert stored["output"] == "Simple answer." and stored["model"] == "m1"
    assert fake.rate_counts[(USER_ID, "ai")] == 1


def test_a_cached_answer_costs_nothing() -> None:
    fake, provider = FakeSupabase(), FakeProvider()
    fake.table_rows["llm_cache"] = [{"output": "From cache."}]
    result = run_complete(fake, provider)
    assert (result.text, result.cached) == ("From cache.", True)
    assert provider.prompts == [] and not fake.rate_counts


def test_daily_limit_blocks_the_21st_request() -> None:
    fake, provider = FakeSupabase(), FakeProvider()
    fake.rate_counts[(USER_ID, "ai")] = DAILY_LIMIT
    with pytest.raises(AiUnavailable, match="20 AI requests"):
        run_complete(fake, provider)
    assert provider.prompts == []


def test_system_jobs_have_no_student_limit() -> None:
    fake = FakeSupabase()
    run_complete(fake, FakeProvider(), user_id=None)
    assert not fake.rate_counts


def test_personal_details_never_reach_the_model() -> None:
    provider = FakeProvider()
    run_complete(
        FakeSupabase(), provider, prompt="Name: Ravi Kumar\nUSN 1AB22CS001, ravi@x.in: explain RMMM"
    )
    sent = provider.prompts[0]
    assert "Ravi" not in sent and "1AB22CS001" not in sent and "ravi@x.in" not in sent
    assert "explain RMMM" in sent


def test_a_failing_model_is_reported_not_raised() -> None:
    with pytest.raises(AiUnavailable, match="not answering"):
        run_complete(FakeSupabase(), FakeProvider(fail=True))


def test_cache_key_depends_on_model_and_prompt() -> None:
    a, b = FakeProvider(model="m1"), FakeProvider(model="m2")
    assert input_hash(a, "s", "p") != input_hash(b, "s", "p")
    assert input_hash(a, "s", "p") != input_hash(a, "s", "q")


# -- providers ----------------------------------------------------------------


def ollama_with(handler: Any) -> str:
    async def go() -> str:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await OllamaProvider(client, "http://ollama.test", "").generate("sys", "hi", 50)

    return asyncio.run(go())


def test_ollama_request_and_answer() -> None:
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(200, json={"response": " Hello! "})

    assert ollama_with(handler) == "Hello!"
    assert seen[0]["model"] == "llama3.2" and seen[0]["stream"] is False
    assert seen[0]["system"] == "sys" and seen[0]["options"] == {"num_predict": 50}


def test_ollama_errors_become_provider_errors() -> None:
    with pytest.raises(ProviderError):
        ollama_with(lambda request: httpx.Response(500))

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    with pytest.raises(ProviderError):
        ollama_with(down)


def test_provider_choice_from_settings() -> None:
    client = httpx.AsyncClient()
    assert get_provider(SETTINGS, client) is None  # default: off
    ollama = get_provider(SETTINGS.model_copy(update={"llm_provider": "ollama"}), client)
    assert isinstance(ollama, OllamaProvider)
    # Hosted provider without a key, or without the (not yet approved) SDK: off, not a crash.
    assert get_provider(SETTINGS.model_copy(update={"llm_provider": "anthropic"}), client) is None
    try:
        import anthropic  # noqa: F401, PLC0415
    except ImportError:
        keyed = SETTINGS.model_copy(update={"llm_provider": "anthropic", "anthropic_api_key": "k"})
        assert get_provider(keyed, client) is None


# -- parsing fallback ------------------------------------------------------------


def paper_json(marks: int = 20) -> str:
    questions = [
        {
            "module": (q + 1) // 2,
            "q_no": q,
            "part": "",
            "marks": marks,
            "text": f"Explain topic {q}.",
        }
        for q in range(1, 11)
    ]
    return "```json\n" + json.dumps({"questions": questions}) + "\n```"


def test_read_json_accepts_fenced_json_and_rejects_junk() -> None:
    paper = read_json(paper_json())
    assert paper is not None and len(paper.questions) == 10
    assert read_json("Sorry, I can't.") is None
    assert read_json('{"questions": [{"module": 1}]}') is None  # missing fields


def parse_with(provider: FakeProvider) -> Any:
    async def go() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(FakeSupabase())) as client:
            return await llm_parse(Supabase(SETTINGS, client), provider, "Q1 ...", 20)

    return asyncio.run(go())


def test_valid_llm_questions_are_used_with_or_pairs() -> None:
    questions = parse_with(FakeProvider(reply=paper_json()))
    assert questions is not None and len(questions) == 10
    assert questions[0].or_group == "Q1/Q2" and questions[1].or_group == "Q1/Q2"


def test_llm_questions_that_fail_validation_are_rejected() -> None:
    assert parse_with(FakeProvider(reply=paper_json(marks=15))) is None  # not 20 per question
    assert parse_with(FakeProvider(reply="not json")) is None
    assert parse_with(FakeProvider(fail=True)) is None
