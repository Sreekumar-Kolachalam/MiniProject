"""Text extraction from typed PDFs (PyMuPDF) and a simple scanned-PDF check."""

from dataclasses import dataclass

import pymupdf

# A typed question paper has hundreds of characters per page; a scan has ~0.
MIN_CHARS_PER_PAGE = 100


@dataclass(frozen=True)
class ExtractedText:
    pages: list[str]

    @property
    def text(self) -> str:
        return "\n".join(self.pages)

    @property
    def avg_chars_per_page(self) -> float:
        if not self.pages:
            return 0.0
        return sum(len(p.strip()) for p in self.pages) / len(self.pages)

    @property
    def looks_scanned(self) -> bool:
        """Very little selectable text: probably a scan or photo saved as PDF."""
        return self.avg_chars_per_page < MIN_CHARS_PER_PAGE


class ExtractError(Exception):
    """The file could not be opened as a PDF."""


def extract_pdf(data: bytes) -> ExtractedText:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # noqa: BLE001 - PyMuPDF raises several error types
        raise ExtractError(f"could not open PDF: {exc}") from exc
    with doc:
        return ExtractedText(pages=[page.get_text() for page in doc])
