"""OCR eval report.

Real scans: put PDFs/JPGs/PNGs in tests/scans/ with a JSON next to each (same name, gold
format) to score them. Until then this makes SIMULATED scans from the 5 gold papers:
  clear scan:   300 dpi page image, 1.5° tilt, light noise, JPEG compression
  blurry photo: low resolution, strong blur, 3° tilt
Run from services/ai:  .venv/bin/python -m scripts.eval_ocr
"""

import io
import random
import sys
from pathlib import Path

from PIL import Image, ImageFilter
from rapidfuzz import fuzz

from app.ingest.formats import vtu
from app.ingest.gold import load_gold
from app.ingest.models import ParsedQuestion
from app.ingest.ocr import UNREADABLE, OcrResult, ocr_images, pdf_to_images
from app.ingest.validate import validate

ROOT = Path(__file__).resolve().parents[3]
GOLD = Path(__file__).resolve().parents[1] / "tests" / "gold"


def jpeg(image: Image.Image, quality: int) -> Image.Image:
    buf = io.BytesIO()
    image.convert("L").save(buf, format="JPEG", quality=quality)
    return Image.open(io.BytesIO(buf.getvalue()))


def clear_scan(page: Image.Image, seed: int) -> Image.Image:
    rng = random.Random(seed)
    img = page.convert("L").rotate(1.5, expand=True, fillcolor=255)
    noise = Image.effect_noise(img.size, 18).point(lambda v: 255 if v > 40 else 200)
    img = Image.composite(img, noise, Image.new("L", img.size, 235 + rng.randint(0, 10)))
    return jpeg(img, 70)


def blurry_photo(page: Image.Image) -> Image.Image:
    img = page.convert("L").resize((page.width // 4, page.height // 4))
    img = img.filter(ImageFilter.GaussianBlur(2.2)).rotate(3, expand=True, fillcolor=230)
    return jpeg(img, 40)


def structure_score(parsed: list[ParsedQuestion], gold: list[dict]) -> tuple[int, int, float]:
    """(questions with right number/part/marks/module, total, mean text similarity %)."""
    found = {q.qid: q for q in parsed}
    right, sims = 0, []
    for g in gold:
        q = found.get(f"Q{g['q_no']}{g['part']}")
        if q is None:
            sims.append(0.0)
            continue
        right += (q.marks, q.module) == (g["marks"], g["module"])
        sims.append(fuzz.ratio(q.text, g["text"]))
    return right, len(gold), sum(sims) / len(sims)


def report(name: str, ocr: OcrResult, gold: list[dict]) -> bool:
    if not ocr.trusted:
        conf = f"conf {ocr.mean_confidence:.0f}, quality {ocr.quality}"
        print(f"  {name:13} REJECTED ({UNREADABLE}); {conf}")
        return False
    parsed = vtu.split_questions(vtu.normalize_ocr_text(ocr.text))
    right, total, sim = structure_score(parsed, gold)
    problems = validate(parsed, vtu.MAIN_QUESTION_TOTAL)
    status = "done" if not problems else f"review ({len(problems)} problems)"
    print(
        f"  {name:13} conf {ocr.mean_confidence:.0f} | structure {right}/{total} | "
        f"text similarity {sim:.0f}% | would be: {status}"
    )
    return right == total and not problems


def main() -> int:
    print("SIMULATED scans made from the 5 gold papers (no real scans in tests/scans/ yet)\n")
    clear_ok = blurry_rejected = papers = 0
    for gold_path in sorted(GOLD.glob("*.json")):
        gold = load_gold(gold_path)
        pages = pdf_to_images((ROOT / gold["source"]).read_bytes(), dpi=200)
        print(gold["paper"])
        papers += 1
        clear_ok += report(
            "clear scan",
            ocr_images([clear_scan(p, i) for i, p in enumerate(pages)]),
            gold["questions"],
        )
        blurry_rejected += not report(
            "blurry photo", ocr_images([blurry_photo(p) for p in pages]), gold["questions"]
        )
    print(f"\nClear scans parsed fully correctly: {clear_ok}/{papers}")
    print(f"Blurry photos rejected:             {blurry_rejected}/{papers}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
