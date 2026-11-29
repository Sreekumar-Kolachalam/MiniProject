"""Redaction and metadata stripping for shared content (decision 0013)."""

import asyncio
import io

import pymupdf
import pytest
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from app.privacy import REMOVED, clean_stored_file, redact, strip_metadata

ARTIST = 0x013B  # EXIF tag: Artist
ORIENTATION = 0x0112


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Name: Ravi Kumar\nQ1 Explain COCOMO.", f"Name: {REMOVED}\nQ1 Explain COCOMO."),
        ("USN: 1AB22CS001", f"USN: {REMOVED}"),
        ("written by 1ab22cs001 in class", f"written by {REMOVED} in class"),
        ("Roll No. - 42", f"Roll No. - {REMOVED}"),
        ("call 98450 12345", f"call {REMOVED}"),
        ("call +91-9845012345 now", f"call {REMOVED} now"),
        ("mail ravi.k@college.edu.in", f"mail {REMOVED}"),
    ],
)
def test_personal_details_are_removed(text: str, expected: str) -> None:
    assert redact(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "Name the phases of the SDLC. (10 marks)",
        "BCS501 Module-2 Q3 (20 marks), 2024 scheme",
        "Explain the 4+1 view model with a 1234567890 byte example",
        "The USN box at the top is blank",
    ],
)
def test_ordinary_question_text_is_unchanged(text: str) -> None:
    assert redact(text) == text


def pdf_with(metadata: dict[str, str]) -> bytes:
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 50), "Explain COCOMO II.")
    doc.set_metadata(metadata)
    return doc.tobytes()


def test_pdf_author_is_removed_and_text_kept() -> None:
    cleaned = strip_metadata(pdf_with({"author": "Ravi Kumar", "creator": "Word"}), "pdf")
    doc = pymupdf.open(stream=cleaned, filetype="pdf")
    assert not doc.metadata["author"] and not doc.metadata["creator"]
    assert "Explain COCOMO II." in doc[0].get_text()


def test_pdf_without_metadata_is_left_alone() -> None:
    doc = pymupdf.open()
    doc.new_page()
    doc.set_metadata({})
    data = doc.tobytes()
    assert strip_metadata(data, "pdf") == data


def test_broken_files_are_passed_through_for_the_parser_to_reject() -> None:
    assert strip_metadata(b"not a pdf", "pdf") == b"not a pdf"
    assert strip_metadata(b"not a photo", "jpg") == b"not a photo"


def jpeg_with_exif(orientation: int | None = None) -> bytes:
    exif = Image.Exif()
    exif[ARTIST] = "Ravi Kumar"
    if orientation:
        exif[ORIENTATION] = orientation
    out = io.BytesIO()
    Image.new("RGB", (40, 20), "white").save(out, "JPEG", exif=exif.tobytes())
    return out.getvalue()


def test_photo_exif_is_removed() -> None:
    cleaned = strip_metadata(jpeg_with_exif(), "jpg")
    image = Image.open(io.BytesIO(cleaned))
    assert not image.getexif() and b"Ravi" not in cleaned


def test_photo_rotation_is_applied_before_exif_is_dropped() -> None:
    cleaned = Image.open(io.BytesIO(strip_metadata(jpeg_with_exif(orientation=6), "jpg")))
    assert cleaned.size == (20, 40)  # turned upright, as the phone showed it


def test_png_text_chunks_are_removed() -> None:
    info = PngInfo()
    info.add_text("Author", "Ravi Kumar")
    out = io.BytesIO()
    Image.new("RGB", (10, 10)).save(out, "PNG", pnginfo=info)
    cleaned = strip_metadata(out.getvalue(), "png")
    assert b"Ravi" not in cleaned


def test_clean_photo_is_left_alone() -> None:
    out = io.BytesIO()
    Image.new("RGB", (10, 10)).save(out, "JPEG")
    assert strip_metadata(out.getvalue(), "jpg") == out.getvalue()


class Store:
    def __init__(self) -> None:
        self.saved: list[tuple[str, str, str]] = []

    async def replace_object(
        self, path: str, data: bytes, content_type: str, bucket: str = "papers"
    ) -> None:
        self.saved.append((bucket, path, content_type))


def test_stored_copy_is_overwritten_only_when_something_was_removed() -> None:
    store = Store()
    dirty = pdf_with({"author": "Ravi Kumar"})
    asyncio.run(clean_stored_file(store, "notes", "s/x.pdf", dirty))
    assert store.saved == [("notes", "s/x.pdf", "application/pdf")]

    clean = strip_metadata(dirty, "pdf")
    asyncio.run(clean_stored_file(store, "notes", "s/y.pdf", clean))
    assert len(store.saved) == 1
