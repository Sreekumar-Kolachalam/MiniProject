"""Change request #13: the plan adapts to each student's pace and understanding."""

import json
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from app.learner.model import (
    CheckIn,
    QuickCheck,
    build_profile,
    difficulty_factor,
    level_of,
    mastery_score,
    pace_factor,
    pace_note,
    revision_gaps,
)
from app.learner.router import checkin_message
from app.learner.service import task_history
from app.planner.core import SubjectInput, TopicStats, adapted_minutes, make_plan

from .fake_supabase import GOOD_TOKEN, USER_ID, FakeSupabase

T0 = datetime(2027, 1, 1, tzinfo=UTC)
START = date(2027, 1, 4)
AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
TASK = "44444444-4444-4444-4444-444444444444"
TOPIC = "11111111-1111-1111-1111-111111111111"


def session(planned: int, actual: int, n: int = 0, *, topic: str = "t", kind: str = "study",
            rating: int | None = None) -> CheckIn:  # fmt: skip
    return CheckIn(topic, kind, planned, actual, rating, T0 + timedelta(hours=n))


# -- pace ------------------------------------------------------------------------------------
def test_a_slow_student_gets_a_pace_above_one_and_a_fast_one_below():
    slow = [session(60, 120, i) for i in range(4)]
    fast = [session(60, 30, i) for i in range(4)]
    assert pace_factor(slow) == 2.0 and pace_factor(fast) == 0.5


def test_pace_needs_two_sessions_and_ignores_past_paper_practice():
    assert pace_factor([session(60, 120)]) == 1.0
    assert pace_factor([session(60, 120, 0, kind="pyq"), session(60, 120, 1, kind="pyq")]) == 1.0


def test_recent_sessions_count_more_and_odd_ones_are_capped():
    getting_faster = [session(60, 120, 0), session(60, 120, 1), session(60, 60, 2)]
    assert 1.0 < pace_factor(getting_faster) < 2.0
    assert pace_factor([session(60, 60, 0), session(60, 6000, 1)]) == 1.9  # 4x cap, not 100x


def test_pace_note_only_when_it_matters():
    assert pace_note(1.1) is None
    assert pace_note(1.5) == "you usually need 1.5x the planned time, so it has more time"
    assert "less time" in (pace_note(0.6) or "")


def test_topic_difficulty_is_kept_within_limits():
    assert (difficulty_factor(None), difficulty_factor(3.0), difficulty_factor(0.2)) == (
        1.0, 1.5, 0.75,
    )  # fmt: skip


# -- mastery and level -------------------------------------------------------------------
def test_mastery_weighs_quick_checks_most_then_ratings_then_confidence():
    assert mastery_score(None, None, None) is None
    assert mastery_score(5, None, None) == 1.0
    assert mastery_score(5, 1, None) == pytest.approx(0.33, abs=0.01)  # (1 + 0) / 3
    assert mastery_score(5, 1, (0, 3)) == pytest.approx(0.17, abs=0.01)  # (1 + 0 + 0) / 6


def test_levels_and_revision_gaps():
    assert [level_of(m) for m in (None, 0.2, 0.5, 0.9)] == [
        "starting", "starting", "getting_there", "exam_ready",
    ]  # fmt: skip
    assert revision_gaps(0.1) == (1, 2, 5, 10)  # weak: back sooner, more often
    assert revision_gaps(0.9) == (2, 7, 14)
    assert revision_gaps(None) == (1, 3, 7, 14)  # nothing known: the usual gaps


def test_profile_uses_the_latest_rating_and_check():
    profile = build_profile(
        {"t": 2},
        [session(60, 90, 0, rating=1), session(60, 90, 1, rating=4)],
        [QuickCheck("t", 1, 3, T0), QuickCheck("t", 3, 3, T0 + timedelta(days=1))],
    )
    t = profile.topics["t"]
    assert (t.understanding, t.check, t.sessions) == (4, (3, 3), 2)
    assert t.level == "exam_ready" and profile.pace == 1.5


# -- the planner adapts ----------------------------------------------------------------------
def topic(tid: str = "t", marks: float = 10) -> TopicStats:
    return TopicStats(tid, f"Topic {tid}", papers=5, in_last_n=5, last_n=5, paper_share=1.0,
                      marks_per_paper=marks)  # fmt: skip


def plan_for(**kw) -> list:
    s = SubjectInput("s", "BCS501", START + timedelta(days=20), [topic()], **kw)
    return make_plan([s], START, 4).tasks


def study_minutes(tasks: list) -> int:
    return sum(t.minutes for t in tasks if t.kind == "study")


def test_same_topic_30_minutes_for_one_student_and_2_hours_for_another():
    assert adapted_minutes(90, 1.0, 1.0) == 90  # no check-ins yet: the plan by marks
    fast, slow = study_minutes(plan_for(pace=0.5)), study_minutes(plan_for(pace=2.0))
    assert (fast, slow) == (45, 180)
    assert adapted_minutes(45, 0.5, 0.75) == 30  # never below 30 minutes


def test_topics_everyone_finds_hard_get_more_time_and_say_why():
    tasks = plan_for(difficulty={"t": 1.5})
    assert study_minutes(tasks) == 135
    assert "classmates usually need longer" in tasks[0].reason


def test_reasons_explain_the_students_pace():
    tasks = plan_for(pace=1.5)
    assert "you usually need 1.5x the planned time" in tasks[0].reason


def test_mastery_from_check_ins_replaces_confidence_in_priority():
    weak = TopicStats("w", "Weak", 5, 5, 5, 1.0, 10)
    strong = TopicStats("k", "Known", 5, 5, 5, 1.0, 10)
    s = SubjectInput("s", "BCS501", START + timedelta(days=20), [strong, weak],
                     confidence={"w": 5, "k": 1}, mastery={"w": 0.1, "k": 1.0})  # fmt: skip
    plan = make_plan([s], START, 1)
    assert plan.tasks[0].topic_id == "w"
    assert "from your check-ins you know about 10% of it" in plan.tasks[0].reason
    assert any("skipped Known (you know it well from your check-ins)" in n for n in plan.notes)


def test_weak_topics_are_revised_sooner_and_more_often():
    weak = [t.date for t in plan_for(mastery={"t": 0.1}) if t.kind == "revision"]
    strong = [t.date for t in plan_for(mastery={"t": 0.9}) if t.kind == "revision"]
    assert [(d - START).days for d in weak] == [1, 2, 5, 10]
    assert [(d - START).days for d in strong] == [2, 7, 14]


def test_low_understanding_after_studying_adds_one_more_session():
    tasks = plan_for(studied_minutes={"t": 90}, understanding={"t": 2}, studied_on={"t": START})
    extra = [t for t in tasks if t.kind == "study"]
    assert sum(t.minutes for t in extra) == 45
    assert "you rated your understanding 2/5, so one more session" in extra[0].reason
    assert plan_for(studied_minutes={"t": 90}, understanding={"t": 4}, studied_on={"t": START}) \
        and not [t for t in plan_for(studied_minutes={"t": 90}, understanding={"t": 4})
                 if t.kind == "study"]  # fmt: skip


def test_replanning_keeps_revisions_of_topics_already_studied():
    first = START - timedelta(days=2)
    tasks = plan_for(studied_minutes={"t": 90}, studied_on={"t": first})
    revisions = [(t.date - first).days for t in tasks if t.kind == "revision"]
    assert revisions == [3, 7, 14]  # +1 day was before today, so it's gone
    done = {("t", first + timedelta(days=3))}
    again = plan_for(studied_minutes={"t": 90}, studied_on={"t": first}, revised=done)
    assert [(t.date - first).days for t in again if t.kind == "revision"] == [7, 14]


def test_task_history_from_done_tasks():
    rows = [
        {"date": "2027-01-04", "topic_id": "t", "minutes": 45, "kind": "study", "done": True},
        {"date": "2027-01-03", "topic_id": "t", "minutes": 45, "kind": "study", "done": True},
        {"date": "2027-01-05", "topic_id": "t", "minutes": 15, "kind": "revision", "done": True},
        {"date": "2027-01-06", "topic_id": "u", "minutes": 60, "kind": "study", "done": False},
    ]
    h = task_history(rows)
    assert h.studied_minutes == {"t": 90}
    assert h.studied_on == {"t": date(2027, 1, 3)}
    assert h.revised == {("t", date(2027, 1, 5))}


# -- endpoints -------------------------------------------------------------------------------
def test_checkin_message_says_what_changed():
    assert "more time" in checkin_message(60, 90, None)
    assert "less time" in checkin_message(60, 30, None)
    assert "one more session" in checkin_message(60, 60, 2)
    assert checkin_message(60, 60, 3) == "Saved. Your plan is up to date."


class Recording(FakeSupabase):
    """FakeSupabase whose inserts return the rows (like PostgREST with return=representation)."""

    def __call__(self, request: httpx.Request) -> httpx.Response:
        response = super().__call__(request)
        if request.method == "POST" and request.url.path.startswith("/rest/v1/") and \
                "/rpc/" not in request.url.path:  # fmt: skip
            return httpx.Response(201, json=json.loads(request.content))
        return response


@pytest.fixture
def fake() -> Recording:
    fake = Recording()
    fake.table_rows = {
        "plan_tasks": [
            {
                "id": TASK,
                "plan_id": "p1",
                "minutes": 60,
                "kind": "study",
                "topic_id": TOPIC,
                "plan": {"subject_id": "s1"},
            },
        ],  # fmt: skip
        "task_checkins": [],
        "topic_checks": [],
        "topic_confidence": [],
    }
    return fake


def test_checkin_saves_ticks_done_and_replans(make_client, fake, monkeypatch) -> None:
    replans: list = []

    async def fake_replan(_s, _token, user_id, plan_id, _today):
        replans.append((user_id, plan_id))
        return {}

    monkeypatch.setattr("app.learner.router.replan", fake_replan)
    client = make_client(fake)
    body = {"task_id": TASK, "actual_minutes": 90, "understanding": 2}
    result = client.post("/learner/checkin", json=body, headers=AUTH)
    assert result.status_code == 200, result.text
    saved = fake.inserted["task_checkins"][0]
    assert (saved["planned_minutes"], saved["actual_minutes"], saved["understanding"]) == (
        60, 90, 2,
    )  # fmt: skip
    assert ("plan_tasks", {"id": f"eq.{TASK}"}, {"done": True}) in fake.patches
    assert replans == [(USER_ID, "p1")]
    assert result.json()["replanned"] is True and "more time" in result.json()["message"]


def test_checkin_on_someone_elses_task_is_404(make_client, fake) -> None:
    fake.table_rows["plan_tasks"] = []  # RLS hides it
    body = {"task_id": TASK, "actual_minutes": 30}
    assert make_client(fake).post("/learner/checkin", json=body, headers=AUTH).status_code == 404
    assert "task_checkins" not in fake.inserted


@pytest.mark.parametrize(
    "body",
    [
        {"task_id": TASK, "actual_minutes": 0},
        {"task_id": TASK, "actual_minutes": 601},
        {"task_id": TASK, "actual_minutes": 30, "understanding": 6},
    ],
)
def test_bad_checkins_are_refused(make_client, fake, body) -> None:
    assert make_client(fake).post("/learner/checkin", json=body, headers=AUTH).status_code == 422


def test_quick_check_is_saved_and_returns_progress(make_client, fake) -> None:
    fake.table_rows["topic_checks"] = [
        {"topic_id": TOPIC, "score": 1, "out_of": 3, "created_at": "2027-01-04T10:00:00Z"}
    ]
    client = make_client(fake)
    result = client.post(
        "/learner/check", json={"topic_id": TOPIC, "score": 1, "out_of": 3}, headers=AUTH
    )
    assert result.status_code == 200
    assert fake.inserted["topic_checks"][0]["source"] == "self"
    assert result.json()["level"] == "starting" and result.json()["check"] == [1, 3]
    too_high = {"topic_id": TOPIC, "score": 4, "out_of": 3}
    assert client.post("/learner/check", json=too_high, headers=AUTH).status_code == 422


def test_profile_lists_pace_and_topics(make_client, fake) -> None:
    fake.table_rows["task_checkins"] = [
        {"topic_id": TOPIC, "kind": "study", "planned_minutes": 60, "actual_minutes": 120,
         "understanding": 3, "created_at": f"2027-01-0{i}T10:00:00Z"}
        for i in range(1, 4)
    ]  # fmt: skip
    fake.table_rows["topic_difficulty"] = [{"topic_id": TOPIC, "ratio": 1.3, "students": 4}]
    result = make_client(fake).get("/learner/profile?subject_id=" + TOPIC, headers=AUTH).json()
    assert result["pace"] == 2.0 and "2.0x" in result["pace_note"]
    assert result["topics"][0]["level_label"] == "Getting there"
    assert result["difficulty"] == {TOPIC: 1.3}


def test_learner_endpoints_need_a_login(client: TestClient) -> None:
    assert client.get("/learner/profile").status_code == 401
    assert client.post("/learner/checkin", json={}).status_code == 401
