import pymupdf
import pytest

from app.ingest.extract import ExtractError, extract_pdf


def make_pdf(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(40, 40, 560, 800), text, fontsize=9)
    return doc.tobytes()


TYPED_PAGE = "Module - 1\nQ.1 a. Explain the waterfall model with a neat diagram. 10\n" * 6


def test_typed_pdf_text_is_extracted():
    result = extract_pdf(make_pdf([TYPED_PAGE, TYPED_PAGE]))
    assert len(result.pages) == 2
    assert "waterfall model" in result.text
    assert not result.looks_scanned


def test_pdf_without_text_looks_scanned():
    assert extract_pdf(make_pdf(["", ""])).looks_scanned


def test_mostly_empty_pages_look_scanned():
    assert extract_pdf(make_pdf(["Scan 1", "", ""])).looks_scanned


def test_not_a_pdf_raises():
    with pytest.raises(ExtractError):
        extract_pdf(b"definitely not a pdf")
