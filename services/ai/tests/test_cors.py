from fastapi.testclient import TestClient

from tests.conftest import WEB_ORIGIN


def preflight(client: TestClient, origin: str):
    return client.options(
        "/me",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )


def test_web_app_origin_is_allowed(client: TestClient):
    response = preflight(client, WEB_ORIGIN)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN


def test_other_origins_are_rejected(client: TestClient):
    response = preflight(client, "https://evil.example")
    assert "access-control-allow-origin" not in response.headers
