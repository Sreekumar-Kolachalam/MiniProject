"""OCR for scanned PDFs and photos (Tesseract via pytesseract).

Steps: render/open image -> preprocess (grayscale, contrast, deskew, upscale) -> OCR with
word confidences -> quality score. Low quality means "ask the uploader for a clearer copy".
"""

import io
from dataclasses import dataclass

import numpy as np
import pymupdf
import pytesseract
from PIL import Image, ImageOps

RENDER_DPI = 300
MIN_WIDTH = 1800  # upscale small phone photos so letters are big enough
DESKEW_LIMIT = 6.0  # degrees
DESKEW_STEP = 0.5
TESSERACT_CONFIG = "--psm 4"  # one column of text of variable sizes: suits question tables

# Trust OCR text only when Tesseract is fairly sure and found a real page of text.
MIN_MEAN_CONFIDENCE = 70.0
MIN_CHARS = 400

UNREADABLE = "unreadable - ask uploader for a clearer copy"


class OcrUnavailable(Exception):
    """Tesseract is not installed on this machine."""


@dataclass(frozen=True)
class OcrResult:
    text: str
    mean_confidence: float  # 0-100, average over recognised words
    chars: int

    @property
    def trusted(self) -> bool:
        return self.mean_confidence >= MIN_MEAN_CONFIDENCE and self.chars >= MIN_CHARS

    @property
    def quality(self) -> float:
        """0..1 score shown in logs and the eval report."""
        return round(min(1.0, self.mean_confidence / 100) * min(1.0, self.chars / MIN_CHARS), 3)


def tesseract_available() -> bool:
    try:
        pytesseract.get_tesseract_version()
    except (pytesseract.TesseractNotFoundError, OSError):
        return False
    return True


# -- images ---------------------------------------------------------------------------
def pdf_to_images(data: bytes, dpi: int = RENDER_DPI) -> list[Image.Image]:
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        return [
            Image.open(
                io.BytesIO(page.get_pixmap(dpi=dpi, colorspace=pymupdf.csGRAY).tobytes("png"))
            )
            for page in doc
        ]


def open_image(data: bytes) -> Image.Image:
    """Open a JPG/PNG, honouring the phone's rotation flag."""
    return ImageOps.exif_transpose(Image.open(io.BytesIO(data)))


def estimate_skew(gray: Image.Image) -> float:
    """Angle (degrees) that makes text lines most horizontal: rows of ink become sharpest."""
    small = gray.copy()
    small.thumbnail((800, 800))
    ink = np.asarray(small) < 128

    def sharpness(angle: float) -> float:
        rotated = Image.fromarray(ink.astype(np.uint8) * 255).rotate(angle, fillcolor=0)
        rows = np.asarray(rotated).sum(axis=1).astype(float)
        return float(np.var(rows))

    angles = np.arange(-DESKEW_LIMIT, DESKEW_LIMIT + DESKEW_STEP / 2, DESKEW_STEP)
    return float(max(angles, key=sharpness))


def preprocess(image: Image.Image) -> Image.Image:
    gray = ImageOps.autocontrast(image.convert("L"), cutoff=1)
    angle = estimate_skew(gray)
    if abs(angle) >= DESKEW_STEP:
        gray = gray.rotate(angle, expand=True, fillcolor=255, resample=Image.Resampling.BICUBIC)
    if gray.width < MIN_WIDTH:
        scale = MIN_WIDTH / gray.width
        gray = gray.resize((MIN_WIDTH, round(gray.height * scale)), Image.Resampling.LANCZOS)
    return gray


# -- OCR -------------------------------------------------------------------------------
def ocr_images(images: list[Image.Image]) -> OcrResult:
    if not tesseract_available():
        raise OcrUnavailable("Tesseract is not installed")
    texts: list[str] = []
    confidences: list[float] = []
    for image in images:
        clean = preprocess(image)
        data = pytesseract.image_to_data(
            clean, config=TESSERACT_CONFIG, output_type=pytesseract.Output.DICT
        )
        confidences += [
            float(c)
            for c, w in zip(data["conf"], data["text"], strict=True)
            if w.strip() and float(c) >= 0
        ]
        texts.append(pytesseract.image_to_string(clean, config=TESSERACT_CONFIG))
    text = "\n".join(texts)
    mean = sum(confidences) / len(confidences) if confidences else 0.0
    return OcrResult(text=text, mean_confidence=round(mean, 1), chars=len(text.strip()))


def page_images(data: bytes, kind: str) -> list[Image.Image]:
    """kind: 'pdf' (one image per page) or 'jpg'/'png' (a photo)."""
    return pdf_to_images(data) if kind == "pdf" else [open_image(data)]


def ocr_file(data: bytes, kind: str) -> OcrResult:
    """kind: 'pdf' (a scanned PDF) or 'jpg'/'png' (a photo)."""
    return ocr_images(page_images(data, kind))
