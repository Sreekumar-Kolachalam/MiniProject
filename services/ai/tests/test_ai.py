"""POST /ai/*: opt-in features. With AI off, every answer says so and the UI keeps its
deterministic content (decision 0014)."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.ai import provider_dep
from app.llm.prompts import NOT_FOUND

from .fake_supabase import GOOD_TOKEN, FakeSupabase
from .test_llm import FakeProvider

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
TOPIC = "11111111-1111-1111-1111-111111111111"
QUESTION = "22222222-2222-2222-2222-222222222222"
PLAN = "33333333-3333-3333-3333-333333333333"
NOTE = "44444444-4444-4444-4444-444444444444"
REQUESTS = [
    ("/ai/topic", {"topic_id": TOPIC}),
    ("/ai/example-answer", {"question_id": QUESTION, "guide": "Intro; 6 points; diagram"}),
    ("/ai/search-answer", {"q": "cocomo"}),
    ("/ai/plan-explanation", {"plan_id": PLAN}),
    ("/ai/notes-answer", {"question_id": QUESTION, "note_id": NOTE}),
]


@pytest.fixture
def fake() -> FakeSupabase:
    fake = FakeSupabase()
    fake.table_rows = {
        "ai_prefs": [{"ai_features": True, "never_send_content": False}],
        "syllabus_topics": [
            {"name": "COCOMO II", "keywords": ["cocomo"], "unit": {"title": "Estimation"}}
        ],
        "questions": [{"text": "Explain the COCOMO II model.", "marks": 10}],
        "plan_tasks": [
            {
                "date": "2026-12-01",
                "kind": "study",
                "minutes": 60,
                "reason": "High marks",
                "topic": {"name": "COCOMO II"},
            }
        ],
        "note_pages_for_questions": [{"question_id": QUESTION, "page_no": 7, "score": 1.0}],
        "note_pages": [{"page_no": 7, "text": "COCOMO II has three sub-models."}],
        "search_content": [
            {
                "kind": "question",
                "title": "Explain COCOMO II model.",
                "snippet": "COCOMO II...",
                "source": "paper",
                "year": 2025,
            }
        ],
    }
    return fake


def client_with(
    make_client: Callable[..., TestClient], fake: FakeSupabase, provider: FakeProvider | None
) -> TestClient:
    client = make_client(fake)
    client.app.dependency_overrides[provider_dep] = lambda: provider
    return client


@pytest.mark.parametrize(("path", "body"), REQUESTS)
def test_with_ai_off_every_feature_answers_unavailable(make_client, fake, path, body) -> None:
    response = client_with(make_client, fake, None).post(path, json=body, headers=AUTH)
    assert response.status_code == 200
    assert response.json()["available"] is False
    assert "not set up" in response.json()["reason"]


@pytest.mark.parametrize(("path", "body"), REQUESTS)
def test_features_need_the_students_opt_in(make_client, fake, path, body) -> None:
    fake.table_rows["ai_prefs"] = []  # never chose: default off
    provider = FakeProvider()
    response = client_with(make_client, fake, provider).post(path, json=body, headers=AUTH)
    assert response.json()["available"] is False and "Settings" in response.json()["reason"]
    assert provider.prompts == []


@pytest.mark.parametrize(("path", "body"), REQUESTS)
def test_features_work_when_everything_is_on(make_client, fake, path, body) -> None:
    provider = FakeProvider(reply="Here you go [1].")
    response = client_with(make_client, fake, provider).post(path, json=body, headers=AUTH)
    assert response.json() | {"sources": []} == {
        "available": True,
        "text": "Here you go [1].",
        "reason": None,
        "cached": False,
        "sources": [],
    }
    assert len(provider.prompts) == 1


def test_never_send_my_content_blocks_only_own_data(make_client, fake) -> None:
    fake.table_rows["ai_prefs"] = [{"ai_features": True, "never_send_content": True}]
    provider = FakeProvider()
    client = client_with(make_client, fake, provider)
    plan = client.post("/ai/plan-explanation", json={"plan_id": PLAN}, headers=AUTH).json()
    assert plan["available"] is False and "own content" in plan["reason"]
    topic = client.post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH).json()
    assert topic["available"] is True  # syllabus text is not the student's content


def test_search_answer_is_built_only_from_retrieved_sources(make_client, fake) -> None:
    provider = FakeProvider(reply="COCOMO II estimates effort [1].")
    client = client_with(make_client, fake, provider)
    result = client.post("/ai/search-answer", json={"q": "cocomo"}, headers=AUTH).json()
    assert result["sources"][0]["title"] == "Explain COCOMO II model."
    assert "[1] (paper, 2025) Explain COCOMO II model." in provider.prompts[0]


def test_nothing_found_means_i_dont_know_without_asking_the_model(make_client, fake) -> None:
    fake.table_rows["search_content"] = []
    provider = FakeProvider()
    client = client_with(make_client, fake, provider)
    result = client.post("/ai/search-answer", json={"q": "principal"}, headers=AUTH).json()
    assert result["text"] == NOT_FOUND and provider.prompts == []


def test_kill_switch_turns_features_off(make_client, fake) -> None:
    fake.table_rows["app_flags"] = [{"enabled": False}]
    client = client_with(make_client, fake, FakeProvider())
    result = client.post("/ai/topic", json={"topic_id": TOPIC}, headers=AUTH).json()
    assert result["available"] is False and "switched off" in result["reason"]
    status = client.get("/ai/status", headers=AUTH).json()
    assert status == {
        "server": True,
        "mode": "builtin",  # the old "AI features" switch, no choice saved yet
        "own_key": False,
        "switched_on": False,
        "ai_features": True,
        "never_send_content": False,
    }


def test_ai_endpoints_need_a_login(make_client, fake) -> None:
    client = client_with(make_client, fake, FakeProvider())
    assert client.post("/ai/topic", json={"topic_id": TOPIC}).status_code == 401


def test_notes_answer_uses_only_the_matching_pages(make_client, fake) -> None:
    provider = FakeProvider(reply="Three sub-models [1].")
    client = client_with(make_client, fake, provider)
    body = {"question_id": QUESTION, "note_id": NOTE}
    result = client.post("/ai/notes-answer", json=body, headers=AUTH).json()
    assert result["sources"][0]["source"] == "page 7"
    assert "[1] (page 7) : COCOMO II has three sub-models." in provider.prompts[0]


def test_notes_answer_without_matching_pages_does_not_ask_the_model(make_client, fake) -> None:
    fake.table_rows["note_pages_for_questions"] = []  # and the question has no topic
    provider = FakeProvider()
    client = client_with(make_client, fake, provider)
    body = {"question_id": QUESTION, "note_id": NOTE}
    result = client.post("/ai/notes-answer", json=body, headers=AUTH).json()
    assert result["text"] == NOT_FOUND and provider.prompts == []


def test_notes_answer_respects_never_send_my_content(make_client, fake) -> None:
    fake.table_rows["ai_prefs"] = [{"ai_features": True, "never_send_content": True}]
    client = client_with(make_client, fake, FakeProvider())
    body = {"question_id": QUESTION, "note_id": NOTE}
    result = client.post("/ai/notes-answer", json=body, headers=AUTH).json()
    assert result["available"] is False and "own content" in result["reason"]
