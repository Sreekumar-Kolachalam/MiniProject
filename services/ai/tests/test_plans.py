from collections.abc import Callable
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.planner.service import subject_input
from tests.fake_supabase import GOOD_TOKEN, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
PLAN = "22222222-2222-2222-2222-222222222222"


@pytest.fixture
def api(make_client: Callable[..., TestClient]) -> TestClient:
    return make_client(FakeSupabase())


def test_plans_need_a_token(api: TestClient):
    assert api.post("/plans", json={"hours_per_day": 2}).status_code == 401
    assert api.post(f"/plans/{PLAN}/replan").status_code == 401


@pytest.mark.parametrize(
    "body",
    [
        {"hours_per_day": -1},
        {"hours_per_day": 30},
        {"hours_per_day": 2, "hours_by_weekday": {"9": 1}},
    ],
)
def test_bad_hours_are_rejected(api: TestClient, body: dict):
    assert api.post("/plans", json=body, headers=AUTH).status_code == 422


def test_no_exams_is_a_clear_400(api: TestClient, monkeypatch: pytest.MonkeyPatch):
    async def no_exams(*_args):
        raise ValueError("Add an exam date for at least one subject first.")

    monkeypatch.setattr("app.plans.create_plans", no_exams)
    response = api.post("/plans", json={"hours_per_day": 2}, headers=AUTH)
    assert (response.status_code, response.json()["detail"]) == (
        400,
        "Add an exam date for at least one subject first.",
    )


def test_plan_is_created_from_the_request(api: TestClient, monkeypatch: pytest.MonkeyPatch):
    seen = {}

    async def fake(_supabase, _token, _user, hours, by_weekday, start):
        seen.update(hours=hours, by_weekday=by_weekday, start=start)
        return {"plans": [], "tasks": [], "notes": []}

    monkeypatch.setattr("app.plans.create_plans", fake)
    body = {"hours_per_day": 2.5, "hours_by_weekday": {"6": 4}, "start_date": "2027-01-04"}
    assert api.post("/plans", json=body, headers=AUTH).status_code == 201
    assert seen == {"hours": 2.5, "by_weekday": {6: 4}, "start": date(2027, 1, 4)}


def test_replanning_someone_elses_plan_is_404(api: TestClient, monkeypatch: pytest.MonkeyPatch):
    async def not_mine(*_args):
        raise LookupError("plan not found")

    monkeypatch.setattr("app.plans.replan", not_mine)
    assert api.post(f"/plans/{PLAN}/replan", headers=AUTH).status_code == 404


def test_subject_input_from_an_analysis():
    analysis = {
        "basis": {"papers": 4},
        "pool": {"level": "university"},
        "topics": [
            {"topic_id": "t", "name": "COCOMO", "papers": 4, "in_last_n": 4,
             "paper_share": 1.0, "marks_per_paper": 10}
        ],
        "repeats": [{"text": "Explain COCOMO II model.", "times_asked": 4}],
    }  # fmt: skip
    s = subject_input("s", "BCS501", date(2027, 1, 20), analysis, {"t": 3}, {"t": 30})
    assert s.topics[0].last_n == 4
    assert s.repeats == ["Explain COCOMO II model. (asked 4x)"]
    assert (s.syllabus_only, s.confidence, s.studied_minutes) == (False, {"t": 3}, {"t": 30})
    assert subject_input(
        "s", "X", date(2027, 1, 20), {"topics": [], "pool": {"level": "syllabus"}}, {}, {}
    ).syllabus_only
