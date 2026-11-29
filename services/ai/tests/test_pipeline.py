import asyncio
from pathlib import Path

import httpx
import pymupdf
import pytest

from app.config import Settings
from app.ingest.ocr import UNREADABLE, tesseract_available
from app.ingest.pipeline import NEEDS_OCR, IngestError, ingest_paper
from app.supabase import Supabase
from tests.fake_supabase import FakeSupabase

ROOT = Path(__file__).resolve().parents[3]
REAL_PAPER = ROOT / "prototype" / "papers" / "BCS501-dec-2024-jan-2025.pdf"
PAPER_ID = "00000000-0000-0000-0000-0000000000a1"
SUBJECT = "00000000-0000-0000-0000-000000000004"


def bcs501_syllabus() -> list[dict]:
    import json

    rows = json.loads((Path(__file__).parent / "fixtures" / "bcs501_topics.json").read_text())
    units: dict[int, dict] = {}
    for r in rows:
        u = units.setdefault(
            r["unit_no"],
            {
                "id": f"unit-{r['unit_no']}",
                "unit_no": r["unit_no"],
                "title": r["unit_title"],
                "syllabus_topics": [],
            },
        )
        u["syllabus_topics"].append({"id": r["name"], "name": r["name"], "keywords": r["keywords"]})
    return list(units.values())


@pytest.fixture(autouse=True)
def no_real_model(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.ingest.pipeline.get_embedder", lambda: None)


def fake_with(file_bytes: bytes | None, ext: str = "pdf", university: str = "VTU") -> FakeSupabase:
    path = f"{SUBJECT}/{'a' * 64}.{ext}"
    fake = FakeSupabase()
    fake.syllabus = bcs501_syllabus()
    fake.papers[PAPER_ID] = {
        "id": PAPER_ID,
        "subject_id": SUBJECT,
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


def test_a_done_paper_queues_a_reanalysis_of_its_subject():
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    assert fake.enqueued == [("analyse_subject", SUBJECT)]


def test_a_paper_in_review_does_not_change_the_analysis():
    fake = fake_with(pdf(["", ""]))
    run(fake)
    assert fake.enqueued == []


def test_reprocessing_replaces_questions():
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    run(fake)
    assert len(fake.inserted["questions"]) == 20
    assert ("questions", {"paper_id": f"eq.{PAPER_ID}"}) in fake.deletes


needs_tesseract = pytest.mark.skipif(not tesseract_available(), reason="Tesseract not installed")


def scanned_copy(pdf_bytes: bytes, dpi: int = 200) -> bytes:
    """An image-only PDF of a typed PDF: what a scanner would produce."""
    src = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    out = pymupdf.open()
    for page in src:
        pix = page.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY)
        new = out.new_page(width=page.rect.width, height=page.rect.height)
        new.insert_image(new.rect, stream=pix.tobytes("png"))
    return out.tobytes()


def photo_of(pdf_bytes: bytes, scale: float, blur: float) -> bytes:
    import io

    from PIL import Image, ImageFilter

    page = pymupdf.open(stream=pdf_bytes, filetype="pdf")[0]
    img = Image.open(io.BytesIO(page.get_pixmap(dpi=200).tobytes("png"))).convert("L")
    img = img.resize((int(img.width * scale), int(img.height * scale))).filter(
        ImageFilter.GaussianBlur(blur)
    )
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=50)
    return buf.getvalue()


def test_scan_without_ocr_engine_goes_to_review_needing_ocr(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.ingest.ocr.tesseract_available", lambda: False)
    fake = fake_with(pdf(["", ""]))
    run(fake)
    assert final_status(fake) == ("review", NEEDS_OCR)
    assert "questions" not in fake.inserted


@needs_tesseract
def test_blank_scan_is_unreadable():
    fake = fake_with(pdf(["", ""]))
    run(fake)
    assert final_status(fake) == ("review", UNREADABLE)


@needs_tesseract
def test_clear_scan_is_read_with_ocr():
    fake = fake_with(scanned_copy(REAL_PAPER.read_bytes()))
    run(fake)
    assert final_status(fake) == ("done", None)
    rows = fake.inserted["questions"]
    assert len(rows) == 20
    assert all(r["marks"] == 10 for r in rows)


@needs_tesseract
def test_blurry_photo_is_rejected_with_a_helpful_message():
    fake = fake_with(photo_of(REAL_PAPER.read_bytes(), scale=0.25, blur=2.5), ext="jpg")
    run(fake)
    assert final_status(fake) == ("review", UNREADABLE)
    assert "clearer copy" in UNREADABLE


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


def test_questions_are_tagged_to_topics():
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    rows = fake.inserted["questions"]
    tagged = [r for r in rows if r["topic_id"]]
    assert len(tagged) >= 18  # nearly all of this paper's questions
    for r in tagged:
        assert r["unit_id"] and r["tag_method"] in ("keyword", "tfidf", "embedding")
        assert 0.5 <= r["tag_confidence"] <= 1
        assert r["needs_review"] is False
    cocomo = next(r for r in rows if "COCOMO" in r["text"])
    assert cocomo["topic_id"] == "Empirical Estimation Models"


def test_embeddings_are_stored_when_a_model_is_available(monkeypatch: pytest.MonkeyPatch):
    class Tiny:
        def encode(self, texts):
            return [[1.0, 0.0, 0.0] for _ in texts]

    monkeypatch.setattr("app.ingest.pipeline.get_embedder", lambda: Tiny())
    fake = fake_with(REAL_PAPER.read_bytes())
    run(fake)
    assert fake.inserted["questions"][0]["embedding"] == "[1.000000,0.000000,0.000000]"


def test_subject_without_syllabus_saves_questions_for_review():
    fake = fake_with(REAL_PAPER.read_bytes())
    fake.syllabus = []
    run(fake)
    rows = fake.inserted["questions"]
    assert all(r["topic_id"] is None and r["needs_review"] for r in rows)


def test_shared_paper_loses_its_metadata_and_personal_details():
    doc = pymupdf.open(stream=REAL_PAPER.read_bytes(), filetype="pdf")
    doc.set_metadata({"author": "Ravi Kumar"})
    doc[0].insert_text((40, 30), "Name: Ravi Kumar", fontsize=6)
    fake = fake_with(doc.tobytes())
    run(fake)
    assert final_status(fake) == ("done", None)
    stored = pymupdf.open(stream=next(iter(fake.objects.values())), filetype="pdf")
    assert not stored.metadata["author"]
    assert fake.replaced  # the shared copy was overwritten
    assert not any("Ravi" in r["text"] for r in fake.inserted["questions"])


def broken_paper_with_llm(monkeypatch: pytest.MonkeyPatch, reply: str, opted_out: bool = False):
    from tests.test_llm import FakeProvider  # noqa: PLC0415

    provider = FakeProvider(reply=reply)
    monkeypatch.setattr("app.ingest.pipeline.get_llm", lambda supabase: provider)
    module = "Module - 1\nQ.1\na. Explain the waterfall model in detail with diagram.\n10\n"
    module += "b. Explain prototyping and its uses in software projects.\n08\n"
    fake = fake_with(pdf([module]))  # parts add up to 18: fails validation
    fake.papers[PAPER_ID]["uploader_id"] = "u-1"
    if opted_out:
        fake.table_rows["ai_prefs"] = [{"never_send_content": True}]
    run(fake)
    return fake, provider


def test_llm_fallback_rescues_a_paper_the_regex_could_not_split(monkeypatch: pytest.MonkeyPatch):
    from tests.test_llm import paper_json  # noqa: PLC0415

    fake, provider = broken_paper_with_llm(monkeypatch, paper_json())
    assert len(provider.prompts) == 1
    assert final_status(fake) == ("done", None)
    assert len(fake.inserted["questions"]) == 10


def test_invalid_llm_answer_keeps_the_paper_in_review(monkeypatch: pytest.MonkeyPatch):
    fake, _ = broken_paper_with_llm(monkeypatch, "I think there are 3 questions.")
    assert final_status(fake)[0] == "review"


def test_uploader_who_opted_out_is_never_sent_to_ai(monkeypatch: pytest.MonkeyPatch):
    from tests.test_llm import paper_json  # noqa: PLC0415

    fake, provider = broken_paper_with_llm(monkeypatch, paper_json(), opted_out=True)
    assert provider.prompts == []
    assert final_status(fake)[0] == "review"
