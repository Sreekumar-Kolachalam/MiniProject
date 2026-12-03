"""Change request #22: index a notes PDF page by page, so the study plan can point to pages.

Job `index_note_pages` (queued when a student first picks the note for a plan):
  1. text of every page (PDF text; OCR when a page is only a picture), personal details removed
  2. each page tagged to a syllabus topic with the same tagger as exam questions (no AI)
  3. gaps filled: an untagged page between two pages of one topic belongs to it, and a note
     uploaded for a single topic gives that topic to its untagged pages
Which pages answer a past question is worked out live in SQL (note_pages_for_questions).
"""

import logging
from dataclasses import dataclass
from typing import Annotated, Any
from uuid import UUID

import pymupdf
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel

from .auth import CurrentUser, current_user, get_supabase
from .ingest.ocr import pdf_to_images, preprocess, tesseract_available
from .ingest.pipeline import get_embedder, load_topics
from .notes import ingest_note
from .privacy import redact
from .ratelimit import rate_limit
from .supabase import Supabase
from .tagging.tagger import Tagger, TagResult

log = logging.getLogger("studypilot.note_pages")
router = APIRouter(prefix="/notes", tags=["notes"])
NOTES_BUCKET = "notes"
MAX_BYTES = 15 * 1024 * 1024
MAX_PAGES = 300
MIN_PAGE_TEXT = 40  # fewer characters than this: the page is a picture, read it with OCR
MAX_PAGE_TEXT = 6000
MAX_GAP = 2  # at most this many untagged pages in a row join the topic around them
PAGE_MIN_CONFIDENCE = 0.6  # a page is long: a weaker word overlap is chance, unless a keyword hit


@dataclass(frozen=True)
class PageTag:
    topic_id: str | None
    confidence: float | None


def ocr_page(page: pymupdf.Page) -> str:
    import pytesseract  # only needed for picture pages

    one = pymupdf.open()
    one.insert_pdf(page.parent, from_page=page.number, to_page=page.number)
    image = preprocess(pdf_to_images(one.tobytes())[0])
    return str(pytesseract.image_to_string(image, config="--psm 4"))


def page_texts(data: bytes, ocr: bool | None = None) -> list[str]:
    """One cleaned text per page (at most MAX_PAGES pages)."""
    use_ocr = tesseract_available() if ocr is None else ocr
    texts = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        for page in list(doc)[:MAX_PAGES]:
            text = page.get_text().strip()
            if len(text) < MIN_PAGE_TEXT and use_ocr:
                text = ocr_page(page).strip()
            texts.append(redact(" ".join(text.split()))[:MAX_PAGE_TEXT])
    return texts


def fill_gaps(topics: list[str | None], default: str | None = None) -> list[str | None]:
    """Untagged pages between two pages of the same topic (at most MAX_GAP) join it; any page
    still untagged gets the note's own topic, if it was uploaded for one."""
    out = list(topics)
    i = 0
    while i < len(out):
        if out[i] is not None:
            i += 1
            continue
        j = i
        while j < len(out) and out[j] is None:
            j += 1
        before = out[i - 1] if i > 0 else None
        after = out[j] if j < len(out) else None
        if before is not None and before == after and j - i <= MAX_GAP:
            out[i:j] = [before] * (j - i)
        i = j
    return [t if t is not None else default for t in out]


def is_sure(result: TagResult, text: str) -> bool:
    """Trust a page's tag if the topic's name/keyword is on it, or the match is strong."""
    if result.needs_review or result.topic_id is None or not text.strip():
        return False
    return result.method == "keyword" or result.confidence >= PAGE_MIN_CONFIDENCE


def tag_pages(texts: list[str], tagger: Tagger | None, default: str | None) -> list[PageTag]:
    """A topic per page; pages the tagger isn't sure about are left to fill_gaps."""
    if tagger is None:
        return [PageTag(default, None) for _ in texts]
    results = tagger.tag_many(texts, [None] * len(texts))
    sure = [r.topic_id if is_sure(r, t) else None for r, t in zip(results, texts, strict=True)]
    filled = fill_gaps(sure, default)
    return [
        PageTag(topic, round(r.confidence, 3) if topic == r.topic_id else None)
        for topic, r in zip(filled, results, strict=True)
    ]


async def set_pages_status(supabase: Supabase, note_id: str, values: dict[str, Any]) -> None:
    await supabase.update_as_service("notes", {"id": f"eq.{note_id}"}, values)


async def index_note_pages(job: dict[str, Any], supabase: Supabase) -> None:
    note_id = job["target_id"]
    rows = await supabase.select_as_service(
        "notes", {"id": f"eq.{note_id}", "select": "id,subject_id,topic_id,file_path"}
    )
    if not rows:
        raise LookupError(f"note {note_id} not found")
    note = rows[0]
    if not note["file_path"].endswith(".pdf"):
        raise ValueError("only PDF notes can be indexed by page")
    await set_pages_status(supabase, note_id, {"pages_status": "processing"})
    data = await supabase.download(note["file_path"], MAX_BYTES, NOTES_BUCKET)
    if data is None:
        raise LookupError(f"file {note['file_path']} not found")
    texts = page_texts(data)
    topics = await load_topics(supabase, note["subject_id"])
    tagger = Tagger(topics, get_embedder()) if topics else None
    tags = tag_pages(texts, tagger, note.get("topic_id"))
    await supabase.delete_as_service("note_pages", {"note_id": f"eq.{note_id}"})
    await supabase.insert_as_service(
        "note_pages",
        [
            {
                "note_id": note_id,
                "page_no": i + 1,
                "topic_id": tag.topic_id,
                "confidence": tag.confidence,
                "text": text,
            }
            for i, (text, tag) in enumerate(zip(texts, tags, strict=True))
        ],
    )
    await set_pages_status(supabase, note_id, {"pages_status": "done", "page_count": len(texts)})


async def index_note_pages_gave_up(job: dict[str, Any], error: str, supabase: Supabase) -> None:
    await set_pages_status(supabase, job["target_id"], {"pages_status": "failed"})


# -- on demand (no background worker needed) ----------------------------------------------
async def prepare_note(note_id: str, supabase: Supabase) -> None:
    """Process the note if it never was (text, privacy clean-up), then index its pages."""
    job = {"target_id": note_id}
    try:
        rows = await supabase.select_as_service(
            "notes", {"id": f"eq.{note_id}", "select": "status"}
        )
        if rows and rows[0]["status"] != "done":
            await ingest_note(job, supabase)
        await index_note_pages(job, supabase)
    except Exception as exc:  # noqa: BLE001 - recorded on the note, the student sees "couldn't read"
        log.exception("reading note %s for a plan failed", note_id)
        await index_note_pages_gave_up(job, str(exc), supabase)


class PagesState(BaseModel):
    status: str  # done | reading


@router.post("/{note_id}/pages", status_code=202, dependencies=[Depends(rate_limit("note_pages"))])
async def read_note_pages(
    note_id: UUID,
    background: BackgroundTasks,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> PagesState:
    """Change request #22: start reading a note the student chose for a plan (RLS: only their
    own choice of a note they can read). The page index is built after the answer is sent."""
    chosen = await supabase.select_as_user(
        user.access_token,
        "plan_notes",
        {"note_id": f"eq.{note_id}", "select": "note:notes(pages_status)", "limit": "1"},
    )
    note = chosen[0].get("note") if chosen else None
    if not note:
        raise HTTPException(status_code=404, detail="Choose this note for a plan first")
    if note["pages_status"] == "done":
        return PagesState(status="done")
    if note["pages_status"] != "processing":  # not twice at the same time
        background.add_task(prepare_note, str(note_id), supabase)
    return PagesState(status="reading")
