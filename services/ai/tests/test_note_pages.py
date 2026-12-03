"""Change request #22: a notes PDF indexed page by page, each page tagged to a topic."""

import asyncio
from collections.abc import Callable
from typing import Any

import pymupdf
import pytest
from fastapi.testclient import TestClient

from app.note_pages import (
    fill_gaps,
    index_note_pages,
    is_sure,
    page_texts,
    prepare_note,
    tag_pages,
)
from app.tagging.tagger import Tagger, TagResult, Topic

from .fake_supabase import GOOD_TOKEN, FakeSupabase

TOPICS = [
    Topic("t-spiral", "u1", 1, "Software process models", "Spiral model", ("risk", "quadrants")),
    Topic("t-cocomo", "u4", 4, "Project estimation", "COCOMO", ("effort", "person months", "kloc")),
]


def make_pdf(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(40, 40, 560, 800), text, fontsize=11)
    return doc.tobytes()


PAGES = [
    "The spiral model is a risk driven process model. Each loop has four quadrants.",
    "Risk analysis in every loop. Prototypes reduce the risk before building the product.",
    "COCOMO estimates effort in person months from the size of the software in KLOC.",
]


def test_every_page_gives_its_text_and_personal_details_are_removed() -> None:
    texts = page_texts(make_pdf([PAGES[0], "Call 9876543210 or mail a@b.com", ""]), ocr=False)
    assert len(texts) == 3
    assert texts[0].startswith("The spiral model")
    assert "9876543210" not in texts[1] and "a@b.com" not in texts[1]
    assert texts[2] == ""  # a blank page stays blank without OCR


def test_short_gaps_join_the_topic_around_them() -> None:
    assert fill_gaps(["a", None, "a"]) == ["a", "a", "a"]
    assert fill_gaps(["a", None, None, "a"]) == ["a", "a", "a", "a"]
    assert fill_gaps(["a", None, None, None, "a"]) == ["a", None, None, None, "a"]  # too long
    assert fill_gaps(["a", None, "b"]) == ["a", None, "b"]  # between two topics: unknown
    assert fill_gaps([None, "a", None]) == [None, "a", None]


def test_a_note_for_one_topic_fills_its_untagged_pages() -> None:
    assert fill_gaps([None, "a", None], default="t") == ["t", "a", "t"]


def test_pages_are_tagged_to_topics_with_the_question_tagger() -> None:
    tags = tag_pages(PAGES, Tagger(TOPICS), default=None)
    assert [t.topic_id for t in tags] == ["t-spiral", "t-spiral", "t-cocomo"]
    assert all(t.confidence is not None for t in tags)


def test_without_a_syllabus_every_page_gets_the_notes_topic() -> None:
    assert [t.topic_id for t in tag_pages(["x", "y"], None, default="t1")] == ["t1", "t1"]


class Store:
    """Just enough of the Supabase client for the job."""

    def __init__(self, note: dict[str, Any], pdf: bytes) -> None:
        self.note, self.pdf = note, pdf
        self.updates: list[dict[str, Any]] = []
        self.inserted: list[dict[str, Any]] = []
        self.deleted: list[dict[str, str]] = []

    async def select_as_service(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        if table == "notes":
            return [self.note] if params["id"] == f"eq.{self.note['id']}" else []
        units: dict[str, dict[str, Any]] = {}
        for t in TOPICS:
            unit = units.setdefault(
                t.unit_id,
                {
                    "id": t.unit_id,
                    "unit_no": t.unit_no,
                    "title": t.unit_title,
                    "syllabus_topics": [],
                },
            )
            unit["syllabus_topics"].append(
                {"id": t.id, "name": t.name, "keywords": list(t.keywords)}
            )
        return list(units.values())

    async def update_as_service(self, table: str, match: dict[str, str], values: dict) -> None:
        self.updates.append(values)

    async def download(self, path: str, max_bytes: int, bucket: str) -> bytes | None:
        return self.pdf if path == self.note["file_path"] else None

    async def delete_as_service(self, table: str, match: dict[str, str]) -> None:
        self.deleted.append(match)

    async def insert_as_service(self, table: str, rows: list[dict[str, Any]]) -> None:
        self.inserted += rows


def run_job(store: Store) -> None:
    asyncio.run(index_note_pages({"target_id": store.note["id"]}, store))  # type: ignore[arg-type]


def test_the_job_replaces_the_pages_and_marks_the_note_done(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.note_pages.get_embedder", lambda: None)
    monkeypatch.setattr("app.note_pages.tesseract_available", lambda: False)
    note = {"id": "n1", "subject_id": "s1", "topic_id": None, "file_path": "s1/abc.pdf"}
    store = Store(note, make_pdf(PAGES))
    run_job(store)
    assert store.updates[0] == {"pages_status": "processing"}
    assert store.updates[-1] == {"pages_status": "done", "page_count": 3}
    assert store.deleted == [{"note_id": "eq.n1"}]  # a re-index replaces old pages
    assert [(r["page_no"], r["topic_id"]) for r in store.inserted] == [
        (1, "t-spiral"),
        (2, "t-spiral"),
        (3, "t-cocomo"),
    ]


def test_only_pdf_notes_are_indexed() -> None:
    note = {"id": "n2", "subject_id": "s1", "topic_id": None, "file_path": "s1/abc.png"}
    with pytest.raises(ValueError):
        run_job(Store(note, b""))


def test_a_weak_word_overlap_does_not_tag_a_page() -> None:
    weak = TagResult("t-flow", "u2", "tfidf", 0.54, False)
    assert not is_sure(weak, "sequential flow of phases")
    assert is_sure(TagResult("t-flow", "u2", "tfidf", 0.7, False), "x")
    assert is_sure(TagResult("t-xp", "u3", "keyword", 0.55, False), "x")  # its name is on the page
    assert not is_sure(TagResult("t-xp", "u3", "keyword", 0.9, True), "x")  # tagger unsure
    assert not is_sure(TagResult("t-xp", "u3", "keyword", 0.9, False), "  ")  # blank page


# -- POST /notes/{id}/pages: reading a chosen note without a background worker ---------------
NOTE_ID = "44444444-4444-4444-4444-444444444444"
AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}


@pytest.fixture
def started(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []

    async def record(note_id: str, _supabase: object) -> None:
        calls.append(note_id)

    monkeypatch.setattr("app.note_pages.prepare_note", record)
    return calls


def test_reading_a_note_needs_a_login(make_client: Callable[..., TestClient]) -> None:
    assert make_client(FakeSupabase()).post(f"/notes/{NOTE_ID}/pages").status_code == 401


def test_only_a_note_the_student_chose_is_read(make_client, started) -> None:
    fake = FakeSupabase()
    fake.table_rows = {"plan_notes": []}  # not chosen (or not readable: RLS returns nothing)
    response = make_client(fake).post(f"/notes/{NOTE_ID}/pages", headers=AUTH)
    assert response.status_code == 404 and started == []


def test_a_chosen_note_is_read_after_the_answer(make_client, started) -> None:
    fake = FakeSupabase()
    fake.table_rows = {"plan_notes": [{"note": {"pages_status": "queued"}}]}
    response = make_client(fake).post(f"/notes/{NOTE_ID}/pages", headers=AUTH)
    assert response.status_code == 202 and response.json() == {"status": "reading"}
    assert started == [NOTE_ID]


def test_a_note_already_read_is_not_read_again(make_client, started) -> None:
    fake = FakeSupabase()
    fake.table_rows = {"plan_notes": [{"note": {"pages_status": "done"}}]}
    response = make_client(fake).post(f"/notes/{NOTE_ID}/pages", headers=AUTH)
    assert response.json() == {"status": "done"} and started == []


def test_a_failed_reading_is_recorded_on_the_note(monkeypatch: pytest.MonkeyPatch) -> None:
    note = {
        "id": "n3",
        "subject_id": "s1",
        "topic_id": None,
        "file_path": "s1/x.pdf",
        "status": "done",
    }
    store = Store(note, b"not a pdf")
    monkeypatch.setattr("app.note_pages.tesseract_available", lambda: False)
    asyncio.run(prepare_note("n3", store))  # type: ignore[arg-type]
    assert store.updates[-1] == {"pages_status": "failed"}


def test_a_note_being_read_is_not_started_twice(make_client, started) -> None:
    fake = FakeSupabase()
    fake.table_rows = {"plan_notes": [{"note": {"pages_status": "processing"}}]}
    response = make_client(fake).post(f"/notes/{NOTE_ID}/pages", headers=AUTH)
    assert response.json() == {"status": "reading"} and started == []
