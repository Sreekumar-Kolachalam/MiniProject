import json
from collections.abc import AsyncIterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import get_http_client
from app.config import Settings, get_settings
from app.main import create_app

AUTH = {"Authorization": "Bearer good-token"}


def client(monkeypatch: pytest.MonkeyPatch, embedding: list[float] | None = None):
    calls: list = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/auth/v1/user":
            ok = request.headers.get("authorization") == "Bearer good-token"
            return httpx.Response(200 if ok else 401, json={"id": "u1", "email": "u1@t"})
        if request.url.path == "/rest/v1/rpc/hit_rate_limit":
            return httpx.Response(200, json=True)
        if request.url.path == "/rest/v1/rpc/search_content":
            calls.append((request.headers["authorization"], json.loads(request.content)))
            return httpx.Response(
                200, json=[{"kind": "question", "title": "Explain COCOMO II model."}]
            )
        return httpx.Response(404)

    class Fake:
        def encode(self, texts):
            return [embedding for _ in texts]

    monkeypatch.setattr("app.search.default_embedder", lambda: Fake() if embedding else None)
    app = create_app([])
    settings = Settings(
        supabase_url="http://x", supabase_anon_key="a", supabase_service_role_key="k"
    )

    async def http() -> AsyncIterator[httpx.AsyncClient]:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            yield c

    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_http_client] = http
    return TestClient(app), calls


def test_search_needs_a_token(monkeypatch):
    c, _ = client(monkeypatch)
    assert c.get("/search", params={"q": "cocomo"}).status_code == 401


def test_search_runs_as_the_student_with_filters(monkeypatch):
    c, calls = client(monkeypatch)
    subject = "00000000-0000-0000-0000-000000000004"
    r = c.get(
        "/search",
        params={"q": " cocomo ", "subject_id": subject, "unit_no": 5, "type": ["question", "note"]},
        headers=AUTH,
    )
    assert r.status_code == 200 and r.json()["results"][0]["kind"] == "question"
    token, params = calls[0]
    assert token == "Bearer good-token"  # the student's token, so RLS applies
    assert params == {"p_query": "cocomo", "p_query_embedding": None, "p_subject_id": subject,
                      "p_unit_no": 5, "p_types": ["question", "note"], "p_limit": 30}  # fmt: skip


def test_search_adds_the_query_embedding_when_the_model_is_on(monkeypatch):
    c, calls = client(monkeypatch, embedding=[0.5, -0.25])
    c.get("/search", params={"q": "effort estimation"}, headers=AUTH)
    assert calls[0][1]["p_query_embedding"] == "[0.500000,-0.250000]"
    assert calls[0][1]["p_types"] == ["question", "note", "topic"]


@pytest.mark.parametrize(
    "params", [{"q": "x"}, {"q": "cocomo", "type": "paper"}, {"q": "cocomo", "unit_no": 0}]
)
def test_bad_search_requests_are_rejected(monkeypatch, params):
    c, _ = client(monkeypatch)
    assert c.get("/search", params=params, headers=AUTH).status_code == 422
