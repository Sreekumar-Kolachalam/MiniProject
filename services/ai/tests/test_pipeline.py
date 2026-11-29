import asyncio
from pathlib import Path

import httpx
import pymupdf
import pytest

from app.config import Settings
from app.ingest.pipeline import NEEDS_OCR, IngestError, ingest_paper
from app.supabase import Supabase
from tests.fake_supabase import FakeSupabase

ROOT = Path(__file__).resolve().parents[3]
REAL_PAPER = ROOT / "prototype" / "papers" / "BCS501-dec-2024-jan-2025.pdf"
PAPER_ID = "00000000-0000-0000-0000-0000000000a1"
SUBJECT = "00000000-0000-0000-0000-000000000004"


def fake_with(file_bytes: bytes | None, ext: str = "pdf", university: str = "VTU") -> FakeSupabase:
    path = f"{SUBJECT}/{'a' * 64}.{ext}"
    fake = FakeSupabase()
    fake.papers[PAPER_ID] = {
        "id": PAPER_ID,
        "file_path": path,
        "status": "queued",
        "status_reason": None,
        "file_hash": "a" * 64,
        "subject": {"university": {"short_name": university}},
    }
    if file_bytes is not None:
        fake.objects[path] = file_bytes
    return fake


def run(fake: FakeSupabase) -> None:
    async def go() -> None:
        settings = Settings(
            supabase_url="http://supabase.test",
            supabase_anon_key="anon",
            supabase_service_role_key="service-key",
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            await ingest_paper({"target_id": PAPER_ID}, Supabase(settings, client))

    asyncio.run(go())


def final_status(fake: FakeSupabase) -> tuple[str, str | None]:
    values = [v for table, _, v in fake.patches if table == "papers"][-1]
    return values["status"], values["status_reason"]


def pdf(text_pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in text_pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(40, 40, 560, 800), text, fontsize=9)
    return doc.tobytes()


def test_real_paper_is_split_saved_and_done():
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    assert final_status(fake) == ("done", None)
    rows = fake.inserted["questions"]
    assert len(rows) == 20
    assert {r["paper_id"] for r in rows} == {PAPER_ID}
    q1a = rows[0]
    assert (q1a["module_no"], q1a["q_no"], q1a["part"], q1a["marks"]) == (1, "1", "a", 10)
    assert q1a["or_group"] == "Q1/Q2" and q1a["is_or_alternative"] is True
    statuses = [v["status"] for t, _, v in fake.patches if t == "papers"]
    assert statuses == ["processing", "done"]


def test_reprocessing_replaces_questions():
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    run(fake)
    assert len(fake.inserted["questions"]) == 20
    assert ("questions", {"paper_id": f"eq.{PAPER_ID}"}) in fake.deletes


def test_scanned_pdf_goes_to_review_needing_ocr():
    fake = fake_with(pdf(["", ""]))
    run(fake)
    assert final_status(fake) == ("review", NEEDS_OCR)
    assert "questions" not in fake.inserted


def test_photo_upload_goes_to_review_needing_ocr():
    fake = fake_with(b"\xff\xd8\xff fake jpeg", ext="jpg")
    run(fake)
    assert final_status(fake) == ("review", NEEDS_OCR)


def test_marks_not_adding_up_sends_paper_to_review_but_keeps_questions():
    module = "Module - 1\nQ.1\na. Explain the waterfall model in detail with diagram.\n10\n"
    module += "b. Explain prototyping and its uses in software projects.\n08\n"
    module += "OR\nQ.2 Explain the spiral model with a neat diagram and examples.\n20\n"
    fake = fake_with(pdf([module * 1]))
    run(fake)
    status, reason = final_status(fake)
    assert status == "review"
    assert "Q1: parts add up to 18, expected 20" in reason
    assert len(fake.inserted["questions"]) == 3


def test_unknown_university_goes_to_review():
    fake = fake_with(REAL_PAPER.read_bytes(), university="XYZ")
    run(fake)
    assert final_status(fake) == ("review", "No question-paper format for XYZ yet")


def test_broken_pdf_goes_to_review():
    fake = fake_with(b"%PDF-1.4 but then garbage")
    run(fake)
    assert final_status(fake) == ("review", "The PDF could not be opened")


def test_missing_file_raises_so_the_worker_retries():
    fake = fake_with(None)
    with pytest.raises(IngestError):
        run(fake)
