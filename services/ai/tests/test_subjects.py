from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.fake_supabase import GOOD_TOKEN, SUBJECT_ID, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}


def test_analysis_requires_a_token(make_client: Callable[..., TestClient]):
    assert make_client(FakeSupabase()).get(f"/subjects/{SUBJECT_ID}/analysis").status_code == 401


def test_cached_analysis_is_returned(make_client: Callable[..., TestClient]):
    fake = FakeSupabase(analyses={SUBJECT_ID: {"basis": {"papers": 5}, "topics": []}})
    response = make_client(fake).get(f"/subjects/{SUBJECT_ID}/analysis", headers=AUTH)
    assert response.status_code == 200
    assert response.json()["basis"] == {"papers": 5}
    assert fake.inserted == {}  # nothing recomputed


def test_unknown_subject_is_404(make_client: Callable[..., TestClient]):
    other = "11111111-1111-1111-1111-111111111111"
    assert (
        make_client(FakeSupabase()).get(f"/subjects/{other}/analysis", headers=AUTH).status_code
        == 404
    )


def test_missing_analysis_is_computed_and_cached(make_client: Callable[..., TestClient]):
    fake = FakeSupabase()
    fake.syllabus = [
        {"id": "u5", "unit_no": 5, "syllabus_topics": [{"id": "t1", "name": "COCOMO"}]}
    ]
    response = make_client(fake).get(f"/subjects/{SUBJECT_ID}/analysis", headers=AUTH)
    assert response.status_code == 200
    body = response.json()
    assert body["basis"]["papers"] == 0  # no shared processed papers yet
    assert SUBJECT_ID in fake.analyses
