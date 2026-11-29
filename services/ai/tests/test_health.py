from fastapi.testclient import TestClient


def test_health_returns_ok_without_a_token(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "studypilot-ai", "version": "0.1.0"}


def test_unknown_route_is_404(client: TestClient):
    assert client.get("/nope").status_code == 404
