from collections.abc import Callable
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.announcements import IST, parse_deadline, similar_posts
from tests.fake_supabase import GOOD_TOKEN, FakeSupabase

NOW = datetime(2026, 11, 29, 10, 0, tzinfo=IST)


def at(*args: int) -> datetime:
    return datetime(*args, tzinfo=IST)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("IA-2 on 12/12 for BCS501", at(2026, 12, 12, 23, 59)),  # day/month, end of day
        ("Submit record by 05-01-2027", at(2027, 1, 5, 23, 59)),  # 5 January, not May 1
        ("Assignment due tomorrow 5 pm", at(2026, 11, 30, 17, 0)),
        ("Fee last date 3rd December", at(2026, 12, 3, 23, 59)),
        ("Lab internals on Monday", at(2026, 11, 30, 23, 59)),
        ("Quiz on 1/11", at(2027, 11, 1, 23, 59)),  # 1 Nov already passed: next one
        ("Seminar 10.12.26 at 10:30", at(2026, 12, 10, 10, 30)),
    ],
)
def test_deadlines_are_read_in_indian_order(text: str, expected: datetime):
    found = parse_deadline(text, NOW)
    assert found is not None
    assert found.at == expected


@pytest.mark.parametrize(
    "text", ["No date here, just a reminder", "Bring your ID card", "May I submit late?"]
)
def test_text_without_a_date_has_no_deadline(text: str):
    assert parse_deadline(text, NOW) is None


def test_the_matched_words_are_returned_for_the_student_to_check():
    assert parse_deadline("IA-2 on 12/12", NOW).matched == "12/12"


def test_similar_posts_are_flagged_as_possible_duplicates():
    posts = [
        {"id": "1", "title": "IA-2 for BCS501 on 12/12", "body": "", "state": "confirmed"},
        {"id": "2", "title": "Library closed on Saturday", "body": "", "state": "unverified"},
    ]
    dupes = similar_posts("BCS501 IA-2 on 12/12", posts)
    assert [d["id"] for d in dupes] == ["1"]
    assert dupes[0]["state"] == "confirmed" and dupes[0]["similarity"] >= 80


def test_a_reworded_post_with_the_same_deadline_day_is_a_likely_duplicate():
    post = {
        "id": "1",
        "title": "IA-2 for BCS501 on 12/12",
        "body": "Room 204",
        "state": "confirmed",
    }
    existing = [{**post, "deadline": "2026-12-12T23:59:00+05:30"}]
    reworded = "BCS501 IA 2 on 12th Dec"
    assert similar_posts(reworded, existing) == []  # wording alone is too different
    same_day = parse_deadline(reworded, NOW).at
    assert [d["id"] for d in similar_posts(reworded, existing, same_day)] == ["1"]


def test_prepare_needs_a_token(make_client: Callable[..., TestClient]):
    assert (
        make_client(FakeSupabase())
        .post("/announcements/prepare", json={"title": "IA on 12/12"})
        .status_code
        == 401
    )


def test_prepare_returns_a_deadline_and_duplicates(make_client: Callable[..., TestClient]):
    response = make_client(FakeSupabase()).post(
        "/announcements/prepare",
        json={"title": "IA-2 on 12/12/2099", "body": "Room 204"},
        headers={"Authorization": f"Bearer {GOOD_TOKEN}"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["deadline"].startswith("2099-12-12T23:59")
    assert body["matched"] == "12/12/2099"
    assert body["duplicates"] == []
