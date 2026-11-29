"""Privacy helpers for shared content (decision 0013).

- `redact`: removes USNs, phone numbers, emails and "Name: ..." style fields from text
  that other students will see (question text, note text).
- `strip_metadata`: removes PDF author/creator info and photo EXIF (GPS, camera, owner)
  from uploaded files before they are shared.
Both are deterministic and keep everything else unchanged.
"""

import io
import re
from typing import Protocol

import pymupdf
from PIL import Image, ImageOps

REMOVED = "[removed]"

# VTU USN: 1 digit, 2-letter college code, 2-digit year, 2-3 letter branch, 3 digits.
USN = re.compile(r"\b[1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{3}\b", re.IGNORECASE)
EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")
# Indian mobile: optional +91 / 0, then 10 digits starting 6-9 (may be split 5+5).
PHONE = re.compile(r"(?<![\w+])(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\w)")
# "Name: Ravi Kumar", "USN - 1AB...", "Roll No.: 42" up to the end of the line.
LABELLED = re.compile(
    r"\b(Name|USN|Roll\s*No\.?|Register\s*No\.?|Reg\.?\s*No\.?|Phone|Mobile|Email)"
    r"(\s*[:\-]\s*)(?=\S)[^\n]*",
    re.IGNORECASE,
)


def redact(text: str) -> str:
    """Text with personal identifiers replaced by '[removed]'."""
    text = LABELLED.sub(lambda m: f"{m.group(1)}{m.group(2)}{REMOVED}", text)
    for pattern in (EMAIL, USN, PHONE):
        text = pattern.sub(REMOVED, text)
    return text


def strip_metadata(data: bytes, kind: str) -> bytes:
    """The file without identifying metadata; the same bytes if there was none."""
    if kind == "pdf":
        return _clean_pdf(data)
    if kind in ("jpg", "png"):
        return _clean_image(data, kind)
    return data


def _clean_pdf(data: bytes) -> bytes:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except (RuntimeError, ValueError):
        return data  # unreadable files are handled (and rejected) by the parser
    with doc:
        if doc.needs_pass or not _pdf_has_metadata(doc):
            return data
        doc.set_metadata({})
        doc.del_xml_metadata()
        return doc.tobytes(garbage=1, deflate=True)


def _pdf_has_metadata(doc: pymupdf.Document) -> bool:
    info = doc.metadata or {}
    personal = ("author", "creator", "producer", "title", "subject", "keywords")
    return any(info.get(key) for key in personal) or bool(doc.get_xml_metadata())


def _clean_image(data: bytes, kind: str) -> bytes:
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except (OSError, Image.DecompressionBombError):
        return data
    if not image.info.get("exif") and not image.getexif() and not _png_text(image, kind):
        return data
    # Apply the camera's rotation first, so dropping EXIF does not turn the photo.
    upright = ImageOps.exif_transpose(image)
    out = io.BytesIO()
    if kind == "jpg":
        upright.convert("RGB").save(out, "JPEG", quality=92)
    else:
        upright.save(out, "PNG")
    return out.getvalue()


def _png_text(image: Image.Image, kind: str) -> bool:
    """PNG text chunks (Author, Comment, ...) can carry names too."""
    return kind == "png" and bool(getattr(image, "text", {}))


CONTENT_TYPES = {"pdf": "application/pdf", "jpg": "image/jpeg", "png": "image/png"}


class ObjectStore(Protocol):
    async def replace_object(
        self, path: str, data: bytes, content_type: str, bucket: str = ...
    ) -> None: ...


async def clean_stored_file(store: ObjectStore, bucket: str, path: str, data: bytes) -> bytes:
    """Strip metadata; if anything was removed, overwrite the stored copy too."""
    kind = path.rsplit(".", 1)[-1]
    cleaned = strip_metadata(data, kind)
    if cleaned != data:
        await store.replace_object(path, cleaned, CONTENT_TYPES[kind], bucket)
    return cleaned
