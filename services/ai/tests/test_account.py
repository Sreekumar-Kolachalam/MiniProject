from collections.abc import Callable

from fastapi.testclient import TestClient

from tests.fake_supabase import GOOD_TOKEN, USER_ID, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
CONFIRM = {"confirm": "DELETE"}


def delete(client: TestClient, body: dict | None = None, headers: dict | None = None):
    return client.request("DELETE", "/me", json=body, headers=headers)


def test_delete_needs_a_token(make_client: Callable[..., TestClient]):
    assert delete(make_client(FakeSupabase()), CONFIRM).status_code == 401


def test_delete_needs_the_typed_confirmation(make_client: Callable[..., TestClient]):
    fake = FakeSupabase()
    assert delete(make_client(fake), {"confirm": "yes"}, AUTH).status_code == 422
    assert delete(make_client(fake), None, AUTH).status_code == 422
    assert fake.deleted_users == []


def test_private_uploads_are_deleted_and_the_login_removed(make_client: Callable[..., TestClient]):
    fake = FakeSupabase(
        my_private_papers=[
            {"id": "p1", "file_path": "s/a.pdf", "paper_uploads": [{"user_id": USER_ID}]}
        ]
    )
    assert delete(make_client(fake), CONFIRM, AUTH).status_code == 204
    assert fake.deleted == ["s/a.pdf"]
    assert ("papers", {"id": "eq.p1"}) in fake.deletes
    assert fake.deleted_users == [USER_ID]


def test_a_private_paper_a_classmate_also_uploaded_is_handed_over(
    make_client: Callable[..., TestClient],
):
    fake = FakeSupabase(
        my_private_papers=[
            {
                "id": "p2",
                "file_path": "s/b.pdf",
                "paper_uploads": [{"user_id": USER_ID}, {"user_id": "mate"}],
            }
        ]
    )
    assert delete(make_client(fake), CONFIRM, AUTH).status_code == 204
    assert fake.deleted == []
    assert ("papers", {"id": "eq.p2"}, {"uploader_id": "mate"}) in fake.patches
    assert fake.deleted_users == [USER_ID]
