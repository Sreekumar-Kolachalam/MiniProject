"""File checks for uploads: real type by content (magic bytes), size, SHA-256, path format."""

import hashlib
import re
from dataclasses import dataclass
from typing import Literal

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
FileKind = Literal["pdf", "jpg", "png"]

_MAGIC: list[tuple[bytes, FileKind]] = [
    (b"%PDF-", "pdf"),
    (b"\xff\xd8\xff", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "png"),
]

_PATH = re.compile(r"^(?P<subject>[0-9a-f-]{36})/(?P<hash>[0-9a-f]{64})\.(?P<ext>pdf|jpg|png)$")


def sniff_kind(data: bytes) -> FileKind | None:
    """What the file really is, from its first bytes. None if not PDF/JPG/PNG."""
    for magic, kind in _MAGIC:
        if data.startswith(magic):
            return kind
    return None


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@dataclass(frozen=True)
class UploadPath:
    subject_id: str
    file_hash: str
    ext: FileKind


def parse_upload_path(path: str) -> UploadPath | None:
    """'<subject_id>/<sha256>.<ext>' -> parts, or None if it doesn't have that shape."""
    match = _PATH.match(path)
    if not match:
        return None
    ext: FileKind = match["ext"]  # type: ignore[assignment]
    return UploadPath(subject_id=match["subject"], file_hash=match["hash"], ext=ext)
