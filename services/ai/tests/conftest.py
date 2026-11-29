from collections.abc import AsyncIterator, Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import get_http_client
from app.config import Settings, get_settings
from app.main import create_app

SUPABASE_URL = "http://supabase.test"
GOOD_TOKEN = "good-token"
USER_ID = "aaaaaaaa-0000-0000-0000-00000000000a"
WEB_ORIGIN = "http://localhost:3000"

PROFILE = {
    "id": USER_ID,
    "name": "Student A",
    "role": "student",
    "branch": "CSE",
    "semester": 5,
    "reputation": 0,
    "college": {"id": "00000000-0000-0000-0000-000000000002", "name": "Demo Institute"},
}


def fake_supabase(request: httpx.Request) -> httpx.Response:
    """Stands in for Supabase Auth + PostgREST."""
    token = request.headers.get("authorization", "").removeprefix("Bearer ")
    if request.url.path == "/auth/v1/user":
        if token == GOOD_TOKEN:
            return httpx.Response(200, json={"id": USER_ID, "email": "a@studypilot.test"})
        return httpx.Response(401, json={"msg": "invalid JWT"})
    if request.url.path == "/rest/v1/profiles":
        if token != GOOD_TOKEN:
            return httpx.Response(401)
        wanted = request.url.params.get("id")
        return httpx.Response(200, json=[PROFILE] if wanted == f"eq.{USER_ID}" else [])
    return httpx.Response(404)


@pytest.fixture
def make_client() -> Callable[..., TestClient]:
    def build(handler: Callable[[httpx.Request], httpx.Response] = fake_supabase) -> TestClient:
        app = create_app([WEB_ORIGIN])
        settings = Settings(
            supabase_url=SUPABASE_URL,
            supabase_anon_key="anon",
            supabase_service_role_key="service-key",
            allowed_origins=[WEB_ORIGIN],
        )

        async def http_client() -> AsyncIterator[httpx.AsyncClient]:
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                yield client

        app.dependency_overrides[get_settings] = lambda: settings
        app.dependency_overrides[get_http_client] = http_client
        return TestClient(app)

    return build


@pytest.fixture
def client(make_client: Callable[..., TestClient]) -> TestClient:
    return make_client()
