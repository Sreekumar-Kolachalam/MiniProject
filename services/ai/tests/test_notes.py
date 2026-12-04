import asyncio
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.files import sha256_hex
from app.notes import ingest_note, note_text
from app.supabase import Supabase
from tests.fake_supabase import GOOD_TOKEN, SUBJECT_ID, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
TOPIC = "33333333-3333-3333-3333-333333333333"
UNIT = "55555555-5555-5555-5555-555555555555"
REAL_PDF = Path(__file__).resolve().parent / "fixtures" / "papers" / "BCS501-dec-2024-jan-2025.pdf"


@pytest.fixture
def fake() -> FakeSupabase:
    return FakeSupabase(topics={TOPIC: SUBJECT_ID}, units={UNIT: SUBJECT_ID})


def upload(fake: FakeSupabase, data: bytes = b"%PDF-1.4 my notes") -> str:
    path = f"{SUBJECT_ID}/{sha256_hex(data)}.pdf"
    fake.objects[path] = data
    return path


def body(path: str, **extra) -> dict:
    return {
        "subject_id": SUBJECT_ID,
        "topic_id": TOPIC,
        "title": "COCOMO summary",
        "file_path": path,
        **extra,
    }


def test_register_needs_a_token(make_client: Callable[..., TestClient], fake: FakeSupabase):
    assert make_client(fake).post("/notes", json=body(upload(fake))).status_code == 401


def test_a_note_is_registered_with_its_topic_and_unit(make_client, fake):
    response = make_client(fake).post("/notes", json=body(upload(fake), share=False), headers=AUTH)
    assert response.status_code == 201 and response.json()["duplicate"] is False
    params = dict(fake.rpc_calls)["register_note"]
    assert (params["p_topic_id"], params["p_unit_id"], params["p_visibility"]) == (
        TOPIC,
        "unit-x",
        "private",
    )


def test_notes_for_a_whole_module_need_no_topic(make_client, fake):
    response = make_client(fake).post(
        "/notes", json=body(upload(fake), topic_id=None, unit_id=UNIT), headers=AUTH
    )
    assert response.status_code == 201
    params = dict(fake.rpc_calls)["register_note"]
    assert (params["p_topic_id"], params["p_unit_id"]) == (None, UNIT)


def test_notes_for_the_whole_subject_need_no_module(make_client, fake):
    response = make_client(fake).post(
        "/notes", json=body(upload(fake), topic_id=None), headers=AUTH
    )
    assert response.status_code == 201
    params = dict(fake.rpc_calls)["register_note"]
    assert (params["p_topic_id"], params["p_unit_id"]) == (None, None)


def test_a_module_from_another_subject_is_refused(make_client, fake):
    other = "66666666-6666-6666-6666-666666666666"
    fake.units[other] = "some-other-subject"
    response = make_client(fake).post(
        "/notes", json=body(upload(fake), topic_id=None, unit_id=other), headers=AUTH
    )
    assert response.status_code == 400
    assert "register_note" not in dict(fake.rpc_calls)


def test_a_topic_outside_the_chosen_module_is_refused(make_client, fake):
    response = make_client(fake).post("/notes", json=body(upload(fake), unit_id=UNIT), headers=AUTH)
    assert response.status_code == 400
    assert "register_note" not in dict(fake.rpc_calls)


def test_the_same_file_twice_is_one_note(make_client, fake):
    client, path = make_client(fake), upload(fake)
    first = client.post("/notes", json=body(path), headers=AUTH).json()
    second = client.post("/notes", json=body(path), headers=AUTH).json()
    assert second == {"note_id": first["note_id"], "duplicate": True}


def test_a_topic_from_another_subject_is_refused(make_client, fake):
    other = "44444444-4444-4444-4444-444444444444"
    fake.topics[other] = "some-other-subject"
    response = make_client(fake).post(
        "/notes", json=body(upload(fake), topic_id=other), headers=AUTH
    )
    assert response.status_code == 400


def test_a_renamed_non_pdf_is_rejected_and_deleted(make_client, fake):
    path = upload(fake, b"MZ not a pdf at all")
    assert make_client(fake).post("/notes", json=body(path), headers=AUTH).status_code == 415
    assert fake.deleted == [path]


@pytest.mark.parametrize("title", ["", "ab", "x" * 121])
def test_title_length_is_checked(make_client, fake, title: str):
    assert (
        make_client(fake)
        .post("/notes", json=body(upload(fake), title=title), headers=AUTH)
        .status_code
        == 422
    )


def test_typed_pdf_text_is_extracted():
    assert "waterfall" in note_text(REAL_PDF.read_bytes(), "pdf").lower()


def test_ingest_note_saves_text_and_marks_done(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)
    fake = FakeSupabase()
    path = upload(fake, REAL_PDF.read_bytes())
    fake.notes["n1"] = {"id": "n1", "title": "Paper as notes", "file_path": path, "file_hash": "h"}

    async def go():
        settings = Settings(
            supabase_url="http://x", supabase_anon_key="a", supabase_service_role_key="service-key"
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            await ingest_note({"target_id": "n1"}, Supabase(settings, client))

    asyncio.run(go())
    final = [values for table, _, values in fake.patches if table == "notes"][-1]
    assert final["status"] == "done"
    assert "waterfall" in final["content_text"].lower()


# -- processed straight after upload (the live site has no background worker) -------------------
STUCK = "77777777-7777-7777-7777-777777777777"


def note_statuses(fake: FakeSupabase) -> list[str]:
    return [
        values["status"]
        for table, _, values in fake.patches
        if table == "notes" and "status" in values
    ]


@pytest.fixture
def indexed(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Page indexing (tested in test_note_pages.py) replaced by a recorder."""
    calls: list[str] = []

    async def index(job: dict, supabase: Supabase) -> None:
        calls.append(job["target_id"])

    monkeypatch.setattr("app.note_pages.index_note_pages", index)
    return calls


def test_an_upload_is_processed_straight_away(make_client, fake, monkeypatch, indexed):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)
    path = upload(fake, REAL_PDF.read_bytes())
    assert make_client(fake).post("/notes", json=body(path), headers=AUTH).status_code == 201
    assert note_statuses(fake) == ["processing", "done"]


def test_uploading_a_stuck_note_again_processes_it(make_client, fake, monkeypatch, indexed):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)
    path = upload(fake, REAL_PDF.read_bytes())
    fake.notes[STUCK] = {
        "id": STUCK,
        "title": "Old",
        "file_path": path,
        "file_hash": path[37:-4],
        "status": "queued",
    }
    response = make_client(fake).post("/notes", json=body(path), headers=AUTH)
    assert response.json() == {"note_id": STUCK, "duplicate": True}
    assert note_statuses(fake) == ["processing", "done"]


def test_a_note_already_processed_is_not_redone(make_client, fake):
    path = upload(fake, REAL_PDF.read_bytes())
    fake.notes[STUCK] = {
        "id": STUCK,
        "title": "Old",
        "file_path": path,
        "file_hash": path[37:-4],
        "status": "done",
    }
    make_client(fake).post("/notes", json=body(path), headers=AUTH)
    assert note_statuses(fake) == []


def test_a_note_that_cannot_be_read_is_marked_failed(make_client, fake, monkeypatch, indexed):
    async def broken(job: dict, supabase: Supabase) -> None:
        raise RuntimeError("unreadable")

    monkeypatch.setattr("app.notes.ingest_note", broken)
    assert (
        make_client(fake).post("/notes", json=body(upload(fake)), headers=AUTH).status_code == 201
    )
    assert note_statuses(fake) == ["failed"] and indexed == []


def test_a_pdf_upload_is_also_indexed_by_page(make_client, fake, monkeypatch, indexed):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)
    response = make_client(fake).post(
        "/notes", json=body(upload(fake, REAL_PDF.read_bytes())), headers=AUTH
    )
    assert indexed == [response.json()["note_id"]]


def test_an_image_upload_is_not_indexed_by_page(make_client, fake, monkeypatch, indexed):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)
    data = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    path = f"{SUBJECT_ID}/{sha256_hex(data)}.png"
    fake.objects[path] = data
    assert make_client(fake).post("/notes", json=body(path), headers=AUTH).status_code == 201
    assert indexed == []


def test_a_note_read_before_but_never_indexed_is_indexed_when_uploaded_again(
    make_client, fake, indexed
):
    path = upload(fake, REAL_PDF.read_bytes())
    fake.notes[STUCK] = {
        "id": STUCK,
        "title": "Old",
        "file_path": path,
        "file_hash": path[37:-4],
        "status": "done",
        "pages_status": "none",
    }
    make_client(fake).post("/notes", json=body(path), headers=AUTH)
    assert note_statuses(fake) == [] and indexed == [STUCK]


def test_a_page_index_failure_is_recorded_and_the_note_still_shows(make_client, fake, monkeypatch):
    monkeypatch.setattr("app.notes.default_embedder", lambda: None)

    async def broken(job: dict, supabase: Supabase) -> None:
        raise RuntimeError("bad pages")

    monkeypatch.setattr("app.note_pages.index_note_pages", broken)
    make_client(fake).post("/notes", json=body(upload(fake, REAL_PDF.read_bytes())), headers=AUTH)
    pages = [v["pages_status"] for t, _, v in fake.patches if t == "notes" and "pages_status" in v]
    assert note_statuses(fake) == ["processing", "done"] and pages == ["failed"]
