"""Change request #14: the AI tutor teaches at the student's level and checks understanding."""

import json
from collections.abc import Callable
from datetime import UTC, datetime

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import provider_dep
from app.learner.model import CheckIn, LearnerProfile, build_profile
from app.tutor.prompts import (
    LEVEL_STYLE,
    SLOW_PACE_STYLE,
    answer_length,
    chat_prompt,
    explain_question_prompt,
    read_check,
)
from app.tutor.router import student_level, title_from

from .fake_supabase import GOOD_TOKEN, FakeSupabase
from .test_llm import FakeProvider

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
QUESTION = "22222222-2222-2222-2222-222222222222"
TOPIC = "11111111-1111-1111-1111-111111111111"
SUBJECT = "00000000-0000-0000-0000-000000000004"
CHAT = "55555555-5555-5555-5555-555555555555"


# -- prompts ------------------------------------------------------------------------------------
def test_each_level_gets_its_own_teaching_style():
    weak = explain_question_prompt("Explain COCOMO.", 10, "COCOMO", "Estimation", "starting", False)
    strong = explain_question_prompt(
        "Explain COCOMO.", 10, "COCOMO", "Estimation", "exam_ready", False
    )
    assert LEVEL_STYLE["starting"] in weak and "everyday analogy" in weak
    assert LEVEL_STYLE["exam_ready"] in strong and "everyday analogy" not in strong
    assert "about 400 words" in weak  # sized to 10 marks
    for heading in ("## Exam answer", "## Understand it", "## Check"):
        assert heading in weak


def test_slow_pace_adds_step_by_step_and_answer_length_follows_marks():
    assert SLOW_PACE_STYLE in explain_question_prompt("Q", 4, "T", "U", "getting_there", True)
    assert (answer_length(4), answer_length(None)) == (160, 200)


def test_chat_prompt_contains_history_but_no_level_words_for_the_student():
    history = [("student", "What is COCOMO?"), ("tutor", "A cost model.")]
    prompt = chat_prompt("BCS501 SE", "COCOMO", "starting", False, history, "Why?")
    assert "Student: What is COCOMO?\nTutor: A cost model.\nStudent: Why?" in prompt
    assert "Topic: COCOMO." in prompt


@pytest.mark.parametrize(
    ("reply", "text", "score"),
    [
        ("[CORRECT] Yes! Now...", "Yes! Now...", 2),
        ("[partly] Close.", "Close.", 1),
        ("  [WRONG]\nLet's try another way.", "Let's try another way.", 0),
        ("No tag here.", "No tag here.", None),
    ],
)
def test_the_tutors_verdict_is_read_and_removed(reply, text, score):
    assert read_check(reply) == (text, score)


def test_level_is_the_topics_or_the_average_of_known_topics():
    at = datetime(2027, 1, 1, tzinfo=UTC)
    profile = build_profile({"a": 5, "b": 1}, [CheckIn("a", "study", 60, 60, 5, at)], [])
    assert student_level(profile, "a") == "exam_ready"
    assert student_level(profile, "b") == "starting"
    assert student_level(profile, None) == "getting_there"  # (1.0 + 0.0) / 2
    assert student_level(LearnerProfile(1.0, 0), None) == "starting"


def test_chat_titles_are_short():
    assert title_from("  What   is\nCOCOMO? ") == "What is COCOMO?"
    assert len(title_from("x" * 300)) == 80


# -- endpoints ----------------------------------------------------------------------------------
class Echo(FakeSupabase):
    """Inserts return the rows with an id, like PostgREST with return=representation."""

    def __call__(self, request: httpx.Request) -> httpx.Response:
        response = super().__call__(request)
        path = request.url.path
        if request.method == "POST" and path.startswith("/rest/v1/") and "/rpc/" not in path:
            rows = [{"id": CHAT, **r} for r in json.loads(request.content)]
            return httpx.Response(201, json=rows)
        return response


@pytest.fixture
def fake() -> Echo:
    fake = Echo()
    fake.table_rows = {
        "ai_prefs": [{"ai_features": True, "never_send_content": False}],
        "questions": [
            {
                "id": QUESTION,
                "text": "Explain the COCOMO II model.",
                "marks": 10,
                "topic_id": TOPIC,
                "topic": {
                    "name": "COCOMO II",
                    "unit": {"title": "Estimation", "subject_id": SUBJECT},
                },
            }
        ],  # fmt: skip
        "tutor_chats": [],
        "tutor_messages": [],
        "task_checkins": [],
        "topic_checks": [],
        "topic_confidence": [{"topic_id": TOPIC, "score": 1}],
        "syllabus_topics": [{"name": "COCOMO II"}],
        "subjects": [{"code": "BCS501", "name": "Software Engineering"}],
    }
    return fake


def client_with(
    make_client: Callable[..., TestClient], fake: FakeSupabase, provider: FakeProvider | None
) -> TestClient:
    client = make_client(fake)
    client.app.dependency_overrides[provider_dep] = lambda: provider
    return client


def test_one_click_explain_answers_at_the_students_level_and_saves_a_chat(make_client, fake):
    provider = FakeProvider(reply="## Exam answer\n...\n## Check\nCheck: what does II add?")
    result = client_with(make_client, fake, provider).post(
        "/tutor/explain", json={"question_id": QUESTION}, headers=AUTH
    )
    body = result.json()
    assert body["available"] is True and body["chat_id"] == CHAT
    assert body["level_label"] == "Just starting"  # confidence 1/5
    assert LEVEL_STYLE["starting"] in provider.prompts[0]
    assert fake.inserted["tutor_chats"][0]["question_id"] == QUESTION
    roles = [m["role"] for m in fake.inserted["tutor_messages"]]
    assert roles == ["student", "tutor"]


def test_explaining_the_same_question_again_reopens_the_chat_for_free(make_client, fake):
    fake.table_rows["tutor_chats"] = [{"id": CHAT}]
    fake.table_rows["tutor_messages"] = [{"content": "Saved explanation."}]
    provider = FakeProvider()
    body = (
        client_with(make_client, fake, provider)
        .post("/tutor/explain", json={"question_id": QUESTION}, headers=AUTH)
        .json()
    )
    assert (body["text"], body["chat_id"]) == ("Saved explanation.", CHAT)
    assert provider.prompts == [] and "tutor_chats" not in fake.inserted


def test_without_ai_the_tutor_says_why_and_saves_nothing(make_client, fake):
    fake.table_rows["ai_prefs"] = []
    client = client_with(make_client, fake, FakeProvider())
    explain = client.post("/tutor/explain", json={"question_id": QUESTION}, headers=AUTH).json()
    chat = client.post(
        "/tutor/message", json={"subject_id": SUBJECT, "text": "What is COCOMO?"}, headers=AUTH
    ).json()
    assert explain["available"] is False and "Settings" in explain["reason"]
    assert chat["available"] is False
    assert "tutor_chats" not in fake.inserted and "tutor_messages" not in fake.inserted


def test_a_new_chat_is_created_for_a_subject(make_client, fake):
    provider = FakeProvider(reply="COCOMO estimates effort.\nCheck: what does it estimate?")
    body = (
        client_with(make_client, fake, provider)
        .post(
            "/tutor/message",
            json={"subject_id": SUBJECT, "topic_id": TOPIC, "text": "What is COCOMO?"},
            headers=AUTH,
        )
        .json()
    )
    assert body["available"] is True and body["check"] is None
    assert fake.inserted["tutor_chats"][0]["title"] == "What is COCOMO?"
    assert "Subject: BCS501" in provider.prompts[0] and "Topic: COCOMO II." in provider.prompts[0]


def test_a_wrong_answer_is_re_explained_and_saved_as_a_check(make_client, fake):
    fake.table_rows["tutor_chats"] = [
        {"id": CHAT, "subject_id": SUBJECT, "topic_id": TOPIC,
         "subject": {"code": "BCS501", "name": "Software Engineering"},
         "topic": {"name": "COCOMO II"}}
    ]  # fmt: skip
    fake.table_rows["tutor_messages"] = [
        {"role": "tutor", "content": "Check: what does COCOMO estimate?"},
        {"role": "student", "content": "What is COCOMO?"},
    ]  # newest first, as the database returns them
    provider = FakeProvider(
        reply="[WRONG] Not quite. Think of it like a quote for building a house…"
    )
    body = (
        client_with(make_client, fake, provider)
        .post("/tutor/message", json={"chat_id": CHAT, "text": "The bugs"}, headers=AUTH)
        .json()
    )
    assert body["check"] == 0 and body["text"].startswith("Not quite.")
    assert "Student: What is COCOMO?\nTutor: Check: what does COCOMO estimate?\nStudent: The bugs" \
        in provider.prompts[0]  # fmt: skip
    assert fake.inserted["topic_checks"] == [
        {"user_id": "aaaaaaaa-0000-0000-0000-00000000000a", "topic_id": TOPIC, "score": 0,
         "out_of": 2, "source": "tutor"}
    ]  # fmt: skip


def test_someone_elses_chat_is_404_and_bad_messages_are_refused(make_client, fake):
    client = client_with(make_client, fake, FakeProvider())
    assert client.post(
        "/tutor/message", json={"chat_id": CHAT, "text": "hi"}, headers=AUTH
    ).status_code == 404  # fmt: skip
    assert client.post("/tutor/message", json={"text": "hi"}, headers=AUTH).status_code == 422
    too_long = {"subject_id": SUBJECT, "text": "x" * 2001}
    assert client.post("/tutor/message", json=too_long, headers=AUTH).status_code == 422


def test_tutor_needs_a_login(client: TestClient):
    assert client.post("/tutor/explain", json={"question_id": QUESTION}).status_code == 401
