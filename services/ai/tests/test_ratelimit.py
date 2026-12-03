"""Rate limits (decision 0013): past the limit an endpoint answers 429 with Retry-After."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.ratelimit import DAY, HOUR, LIMITS, interval, too_many

from .fake_supabase import USER_ID, FakeSupabase
from .test_papers import body, upload

AUTH = {"Authorization": "Bearer good-token"}


@pytest.fixture
def fake() -> FakeSupabase:
    return FakeSupabase()


@pytest.fixture
def api(make_client: Callable[..., TestClient], fake: FakeSupabase) -> TestClient:
    return make_client(fake)


def test_every_limited_action_has_a_sane_limit() -> None:
    assert set(LIMITS) == {
        "papers",
        "notes",
        "note_pages",
        "plans",
        "search",
        "analysis",
        "prepare",
        "assistant",
        "llm_key",
        "checkins",
        "tutor",
    }
    for limit in LIMITS.values():
        assert limit.count > 0 and limit.window_seconds in (HOUR, DAY)


def test_interval_is_a_postgres_literal() -> None:
    assert interval(3600) == "3600 seconds"


def test_too_many_says_when_to_retry() -> None:
    error = too_many(LIMITS["search"])
    assert error.status_code == 429
    assert error.headers == {"Retry-After": "3600"}
    assert "searches this hour" in error.detail


def test_paper_upload_past_the_daily_limit_is_refused(api: TestClient, fake: FakeSupabase) -> None:
    fake.rate_counts[(USER_ID, "papers")] = LIMITS["papers"].count
    response = api.post("/papers", json=body(upload(fake)), headers=AUTH)
    assert response.status_code == 429
    assert response.headers["retry-after"] == str(DAY)
    assert not fake.papers  # nothing was registered
    # The counter is checked with the service role, for this student and action.
    name, params = fake.rpc_calls[0]
    assert name == "hit_rate_limit"
    assert params == {
        "p_user": USER_ID,
        "p_action": "papers",
        "p_limit": 20,
        "p_window": "86400 seconds",
    }


def test_uses_under_the_limit_are_counted(api: TestClient, fake: FakeSupabase) -> None:
    assert api.post("/papers", json=body(upload(fake)), headers=AUTH).status_code == 201
    assert fake.rate_counts[(USER_ID, "papers")] == 1


def test_limits_need_a_login_first(api: TestClient, fake: FakeSupabase) -> None:
    assert api.post("/papers", json=body(upload(fake))).status_code == 401
    assert not fake.rate_counts
