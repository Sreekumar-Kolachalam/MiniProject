from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.files import sha256_hex
from tests.fake_supabase import GOOD_TOKEN, SUBJECT_ID, FakeSupabase

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
PDF = b"%PDF-1.7 a real looking paper"


@pytest.fixture
def fake() -> FakeSupabase:
    return FakeSupabase()


@pytest.fixture
def api(make_client: Callable[..., TestClient], fake: FakeSupabase) -> TestClient:
    return make_client(fake)


def upload(fake: FakeSupabase, data: bytes = PDF, ext: str = "pdf") -> str:
    path = f"{SUBJECT_ID}/{sha256_hex(data)}.{ext}"
    fake.objects[path] = data
    return path


def body(path: str, **extra) -> dict:
    return {
        "subject_id": SUBJECT_ID,
        "year": 2024,
        "exam_type": "regular",
        "file_path": path,
        **extra,
    }


def test_register_requires_a_token(api: TestClient, fake: FakeSupabase):
    assert api.post("/papers", json=body(upload(fake))).status_code == 401


def test_new_upload_creates_a_queued_paper_and_job(api: TestClient, fake: FakeSupabase):
    response = api.post("/papers", json=body(upload(fake)), headers=AUTH)
    assert response.status_code == 201
    assert response.json()["status"] == "queued"
    assert response.json()["duplicate"] is False
    assert len(fake.papers) == 1 and len(fake.jobs) == 1
    name, params = next(c for c in fake.rpc_calls if c[0] == "register_paper")
    assert name == "register_paper"
    assert params["p_file_hash"] == sha256_hex(PDF)
    assert params["p_visibility"] == "shared"


def test_same_pdf_twice_creates_one_paper(api: TestClient, fake: FakeSupabase):
    path = upload(fake)
    first = api.post("/papers", json=body(path), headers=AUTH).json()
    second = api.post("/papers", json=body(path), headers=AUTH).json()
    assert second["duplicate"] is True
    assert second["paper_id"] == first["paper_id"]
    assert len(fake.papers) == 1 and len(fake.jobs) == 1


def test_share_off_registers_a_private_paper(api: TestClient, fake: FakeSupabase):
    api.post("/papers", json=body(upload(fake), share=False), headers=AUTH)
    assert next(p for n, p in fake.rpc_calls if n == "register_paper")["p_visibility"] == "private"


def test_file_type_is_checked_by_content(api: TestClient, fake: FakeSupabase):
    fake_pdf = b"MZ this is an exe renamed to .pdf"
    path = upload(fake, fake_pdf, "pdf")
    response = api.post("/papers", json=body(path), headers=AUTH)
    assert response.status_code == 415
    assert fake.deleted == [path]
    assert fake.papers == {}


def test_extension_must_match_content(api: TestClient, fake: FakeSupabase):
    png = b"\x89PNG\r\n\x1a\n image"
    path = upload(fake, png, "pdf")
    assert api.post("/papers", json=body(path), headers=AUTH).status_code == 415


def test_hash_must_match_the_path(api: TestClient, fake: FakeSupabase):
    path = f"{SUBJECT_ID}/{'0' * 64}.pdf"
    fake.objects[path] = PDF
    assert api.post("/papers", json=body(path), headers=AUTH).status_code == 400
    assert fake.deleted == [path]


def test_too_large_is_rejected(api: TestClient, fake: FakeSupabase):
    big = b"%PDF-" + b"0" * (15 * 1024 * 1024)
    path = upload(fake, big)
    assert api.post("/papers", json=body(path), headers=AUTH).status_code == 413


def test_missing_upload_is_400(api: TestClient):
    path = f"{SUBJECT_ID}/{'b' * 64}.pdf"
    assert api.post("/papers", json=body(path), headers=AUTH).status_code == 400


def test_path_must_belong_to_the_subject(api: TestClient, fake: FakeSupabase):
    other = "11111111-1111-1111-1111-111111111111"
    path = f"{other}/{sha256_hex(PDF)}.pdf"
    fake.objects[path] = PDF
    assert api.post("/papers", json=body(path), headers=AUTH).status_code == 400


@pytest.mark.parametrize("year", [1999, 2101])
def test_year_is_validated(api: TestClient, fake: FakeSupabase, year: int):
    assert api.post("/papers", json=body(upload(fake), year=year), headers=AUTH).status_code == 422


def test_status_returns_paper_and_job(api: TestClient, fake: FakeSupabase):
    paper_id = api.post("/papers", json=body(upload(fake)), headers=AUTH).json()["paper_id"]
    fake.visible_papers.add(paper_id)
    response = api.get(f"/papers/{paper_id}/status", headers=AUTH)
    assert response.status_code == 200
    assert response.json() == {
        "paper_id": paper_id,
        "status": "queued",
        "reason": None,
        "job": {"status": "queued", "attempts": 0, "error": None},
    }


def test_status_of_a_paper_hidden_by_rls_is_404(api: TestClient, fake: FakeSupabase):
    paper_id = api.post("/papers", json=body(upload(fake)), headers=AUTH).json()["paper_id"]
    assert api.get(f"/papers/{paper_id}/status", headers=AUTH).status_code == 404


def test_status_requires_a_token(api: TestClient):
    assert api.get(f"/papers/{SUBJECT_ID}/status").status_code == 401


# -- reading straight away (no background worker on the live site) -----------------------------


class Papers:
    """A database holding one paper whose status the steps change."""

    def __init__(self, status: str) -> None:
        self.status = status

    async def select_as_service(self, _table: str, _params: dict) -> list[dict]:
        return [{"status": self.status}]


def test_a_queued_paper_is_read_and_the_analysis_refreshed(monkeypatch) -> None:  # noqa: ANN001
    import asyncio  # noqa: PLC0415

    import app.papers as papers  # noqa: PLC0415

    db, calls = Papers("queued"), []

    async def ingest(job: dict, _db: object) -> None:
        calls.append(("read", job["target_id"]))
        db.status = "done"

    async def analyse(job: dict, _db: object) -> None:
        calls.append(("analyse", job["target_id"]))

    monkeypatch.setattr(papers, "ingest_paper", ingest)
    monkeypatch.setattr(papers, "analyse_subject", analyse)
    asyncio.run(papers.process_paper("p1", "s1", db))  # type: ignore[arg-type]
    assert calls == [("read", "p1"), ("analyse", "s1")]


def test_a_paper_already_read_is_left_alone(monkeypatch) -> None:  # noqa: ANN001
    import asyncio  # noqa: PLC0415

    import app.papers as papers  # noqa: PLC0415

    async def ingest(_job: dict, _db: object) -> None:
        raise AssertionError("must not read it again")

    monkeypatch.setattr(papers, "ingest_paper", ingest)
    asyncio.run(papers.process_paper("p1", "s1", Papers("done")))  # type: ignore[arg-type]


def test_a_paper_that_cannot_be_read_is_marked_failed(monkeypatch) -> None:  # noqa: ANN001
    import asyncio  # noqa: PLC0415

    import app.papers as papers  # noqa: PLC0415

    marked = []

    async def ingest(_job: dict, _db: object) -> None:
        raise RuntimeError("broken file")

    async def mark(_db: object, paper_id: str, status: str, reason: str | None = None) -> None:
        marked.append((paper_id, status, reason))

    monkeypatch.setattr(papers, "ingest_paper", ingest)
    monkeypatch.setattr(papers, "set_paper_status", mark)
    asyncio.run(papers.process_paper("p1", "s1", Papers("queued")))  # type: ignore[arg-type]
    assert marked == [("p1", "failed", "Processing failed: broken file")]
