import httpx
from fastapi.testclient import TestClient

from tests.conftest import GOOD_TOKEN, USER_ID, fake_supabase


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_me_without_token_is_401(client: TestClient):
    response = client.get("/me")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_me_with_malformed_header_is_401(client: TestClient):
    assert client.get("/me", headers={"Authorization": GOOD_TOKEN}).status_code == 401
    assert client.get("/me", headers={"Authorization": "Bearer "}).status_code == 401


def test_me_with_invalid_token_is_401(client: TestClient):
    assert client.get("/me", headers=auth("forged")).status_code == 401


def test_me_returns_the_callers_profile(client: TestClient):
    response = client.get("/me", headers=auth(GOOD_TOKEN))
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == USER_ID
    assert body["email"] == "a@studypilot.test"
    assert body["branch"] == "CSE"
    assert body["semester"] == 5
    assert body["college"]["name"] == "Demo Institute"


def test_me_reads_profile_with_the_users_token_not_service_role(make_client):
    seen: list[str] = []

    def spy(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/rest/v1/profiles":
            seen.append(request.headers["authorization"])
        return fake_supabase(request)

    make_client(spy).get("/me", headers=auth(GOOD_TOKEN))
    assert seen == [f"Bearer {GOOD_TOKEN}"]


def test_me_without_profile_row_is_404(make_client):
    def no_profile(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "someone-else", "email": None})
        return httpx.Response(200, json=[])

    assert make_client(no_profile).get("/me", headers=auth(GOOD_TOKEN)).status_code == 404
