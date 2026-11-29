from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.analysis.pool import PoolChoice, SimilarSubject
from app.analysis.student import pool_summary, retag, to_candidate
from tests.fake_supabase import GOOD_TOKEN, SUBJECT_ID, USER_ID, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}


def test_analysis_requires_a_token(make_client: Callable[..., TestClient]):
    assert make_client(FakeSupabase()).get(f"/subjects/{SUBJECT_ID}/analysis").status_code == 401


def test_unknown_subject_is_404(make_client: Callable[..., TestClient]):
    other = "11111111-1111-1111-1111-111111111111"
    assert (
        make_client(FakeSupabase()).get(f"/subjects/{other}/analysis", headers=AUTH).status_code
        == 404
    )


def test_analysis_is_built_for_the_calling_student(
    make_client: Callable[..., TestClient], monkeypatch: pytest.MonkeyPatch
):
    calls = []

    async def fake_analysis(_supabase, user_id, subject_id):
        calls.append((user_id, subject_id))
        return {"topics": [], "pool": {"message": "Based on 5 papers from VTU (2024–2026)"}}

    monkeypatch.setattr("app.subjects.analysis_for_student", fake_analysis)
    response = make_client(FakeSupabase()).get(f"/subjects/{SUBJECT_ID}/analysis", headers=AUTH)
    assert response.status_code == 200
    assert response.json()["pool"]["message"] == "Based on 5 papers from VTU (2024–2026)"
    assert calls == [(USER_ID, SUBJECT_ID)]


def test_paper_rows_become_candidates():
    row = {
        "id": "p1", "subject_id": "s", "year": 2024, "visibility": "shared", "uploader_id": "u",
        "uploader": {"college_id": "c"}, "paper_uploads": [{"user_id": "u"}, {"user_id": "v"}],
    }  # fmt: skip
    c = to_candidate(row)
    assert (c.uploader_college_id, c.linked_user_ids) == ("c", frozenset({"u", "v"}))
    assert (
        to_candidate({**row, "uploader": None, "paper_uploads": None}).uploader_college_id is None
    )


def test_pool_summary():
    choice = PoolChoice(
        4, ["a", "b"], [2022, 2024], True, SimilarSubject("x", "XYZ CS503", 0.7), "msg"
    )
    assert pool_summary(choice) == {
        "level": "approximate", "papers": 2, "years": [2022, 2024], "approximate": True,
        "similar_subject": "XYZ CS503", "overlap": 0.7, "message": "msg",
    }  # fmt: skip


def test_other_subjects_questions_are_retagged_to_our_topics():
    topic = {"id": "t1", "name": "Empirical Estimation Models", "keywords": ["cocomo"]}
    units = [{"id": "u5", "unit_no": 5, "title": "Estimation", "syllabus_topics": [topic]}]
    theirs = {"id": "q", "text": "Explain the COCOMO model.", "topic_id": "x", "unit_id": "x"}
    out = retag([theirs], units)
    assert (out[0]["topic_id"], out[0]["unit_id"]) == ("t1", "u5")


def test_stale_cached_analysis_is_not_reused():
    import asyncio

    import httpx

    from app.analysis.pool import PoolChoice
    from app.analysis.service import ANALYSIS_VERSION
    from app.analysis.student import _cached_if_same_pool
    from app.config import Settings
    from app.supabase import Supabase

    async def cached(result):
        fake = FakeSupabase(analyses={SUBJECT_ID: result})
        settings = Settings(
            supabase_url="http://x", supabase_anon_key="a", supabase_service_role_key="service-key"
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            choice = PoolChoice(3, ["p1", "p2"], [2024])
            return await _cached_if_same_pool(Supabase(settings, client), SUBJECT_ID, choice)

    fresh = {"version": ANALYSIS_VERSION, "basis": {"papers": 2}}
    assert asyncio.run(cached(fresh)) == fresh
    assert asyncio.run(cached({"basis": {"papers": 2}})) is None  # old shape, no version
    assert asyncio.run(cached({**fresh, "basis": {"papers": 3}})) is None  # different pool
