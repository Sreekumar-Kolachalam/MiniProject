import hashlib

import pytest

from app.files import parse_upload_path, sha256_hex, sniff_kind

SUBJECT = "00000000-0000-0000-0000-000000000004"
HASH = "a" * 64


@pytest.mark.parametrize(
    ("data", "kind"),
    [
        (b"%PDF-1.7\n...", "pdf"),
        (b"\xff\xd8\xff\xe0JFIF", "jpg"),
        (b"\x89PNG\r\n\x1a\n....", "png"),
        (b"PK\x03\x04 a zip", None),
        (b"<html>%PDF-", None),
        (b"", None),
    ],
)
def test_sniff_kind_uses_content_not_name(data, kind):
    assert sniff_kind(data) == kind


def test_sha256_hex_matches_hashlib():
    assert sha256_hex(b"paper") == hashlib.sha256(b"paper").hexdigest()


def test_parse_upload_path_accepts_the_expected_shape():
    parsed = parse_upload_path(f"{SUBJECT}/{HASH}.pdf")
    assert parsed is not None
    assert (parsed.subject_id, parsed.file_hash, parsed.ext) == (SUBJECT, HASH, "pdf")


@pytest.mark.parametrize(
    "path",
    [
        f"{SUBJECT}/{HASH}.exe",
        f"{SUBJECT}/{HASH[:-1]}.pdf",
        f"{SUBJECT}/../{HASH}.pdf",
        f"{HASH}.pdf",
        f"{SUBJECT}/{HASH.upper()}.pdf",
    ],
)
def test_parse_upload_path_rejects_anything_else(path):
    assert parse_upload_path(path) is None
