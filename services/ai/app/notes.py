"""POST /notes registers an uploaded note; the ingest_note job extracts its text."""

import logging
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from .auth import CurrentUser, current_user, get_supabase
from .files import MAX_UPLOAD_BYTES, parse_upload_path
from .ingest.extract import ExtractError, extract_pdf
from .ingest.ocr import OcrUnavailable, ocr_file
from .ingest.pipeline import vector_literal
from .papers import check_file
from .privacy import clean_stored_file, redact
from .ratelimit import rate_limit
from .supabase import Supabase
from .tagging.embedder import default_embedder

log = logging.getLogger(__name__)
router = APIRouter(prefix="/notes", tags=["notes"])
NOTES_BUCKET = "notes"
MAX_TEXT = 20000


class RegisterNote(BaseModel):
    subject_id: UUID
    # A note covers one topic, a whole module (unit_id only) or the whole subject (neither).
    topic_id: UUID | None = None
    unit_id: UUID | None = None
    title: str = Field(min_length=3, max_length=120)
    share: bool = True
    file_path: str


class RegisteredNote(BaseModel):
    note_id: UUID
    duplicate: bool


async def _topic_unit(supabase: Supabase, token: str, topic_id: UUID, subject_id: UUID) -> str:
    """The topic's unit, after checking the topic belongs to this subject."""
    rows = await supabase.select_as_user(
        token,
        "syllabus_topics",
        {"id": f"eq.{topic_id}", "select": "unit_id,unit:syllabus_units(subject_id)"},
    )
    if not rows or rows[0]["unit"]["subject_id"] != str(subject_id):
        raise HTTPException(status_code=400, detail="That topic is not part of this subject")
    return rows[0]["unit_id"]


async def _check_unit(supabase: Supabase, token: str, unit_id: UUID, subject_id: UUID) -> str:
    """The module, after checking it belongs to this subject."""
    rows = await supabase.select_as_user(
        token, "syllabus_units", {"id": f"eq.{unit_id}", "select": "id,subject_id"}
    )
    if not rows or rows[0]["subject_id"] != str(subject_id):
        raise HTTPException(status_code=400, detail="That module is not part of this subject")
    return str(unit_id)


async def _note_unit(supabase: Supabase, token: str, body: RegisterNote) -> str | None:
    """The note's module: from its topic, or the chosen module, or none (whole subject)."""
    if body.topic_id:
        unit_id = await _topic_unit(supabase, token, body.topic_id, body.subject_id)
        if body.unit_id and str(body.unit_id) != unit_id:
            raise HTTPException(status_code=400, detail="That topic is not in the chosen module")
        return unit_id
    if body.unit_id:
        return await _check_unit(supabase, token, body.unit_id, body.subject_id)
    return None


@router.post("", status_code=201, dependencies=[Depends(rate_limit("notes"))])
async def register_note(
    body: RegisterNote,
    background: BackgroundTasks,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> RegisteredNote:
    path = parse_upload_path(body.file_path)
    if path is None or path.subject_id != str(body.subject_id):
        raise HTTPException(
            status_code=400, detail="file_path must be '<subject_id>/<sha256>.<ext>'"
        )
    subjects = await supabase.select_as_user(
        user.access_token, "subjects", {"id": f"eq.{body.subject_id}", "select": "id"}
    )
    if not subjects:
        raise HTTPException(status_code=404, detail="Subject not found")
    unit_id = await _note_unit(supabase, user.access_token, body)
    data = await supabase.download(body.file_path, MAX_UPLOAD_BYTES, NOTES_BUCKET)
    if data is None:
        raise HTTPException(status_code=400, detail="Upload not found. Upload the file first.")
    problem = check_file(data, path.ext, path.file_hash)
    if problem:
        await supabase.delete_object(body.file_path, NOTES_BUCKET)
        raise HTTPException(status_code=problem[0], detail=problem[1])
    rows = await supabase.rpc_rows(
        "register_note",
        {
            "p_uploader": user.id,
            "p_subject_id": str(body.subject_id),
            "p_unit_id": unit_id,
            "p_topic_id": str(body.topic_id) if body.topic_id else None,
            "p_title": body.title.strip(),
            "p_file_path": body.file_path,
            "p_file_hash": path.file_hash,
            "p_visibility": "shared" if body.share else "private",
        },
    )
    registered = RegisteredNote(**rows[0])
    # No background worker on the free plan: read the note now, after answering. Uploading a
    # stuck note again (a duplicate) reads it too.
    background.add_task(process_note, str(registered.note_id), supabase)
    return registered


def note_text(data: bytes, kind: str) -> str:
    """Searchable text: typed PDF text, else OCR if readable, else empty."""
    if kind == "pdf":
        try:
            extracted = extract_pdf(data)
        except ExtractError:
            return ""
        if not extracted.looks_scanned:
            return extracted.text[:MAX_TEXT]
    try:
        ocr = ocr_file(data, kind)
    except OcrUnavailable:
        return ""
    return ocr.text[:MAX_TEXT] if ocr.trusted else ""


async def ingest_note(job: dict[str, Any], supabase: Supabase) -> None:
    note_id = job["target_id"]
    rows = await supabase.select_as_service(
        "notes", {"id": f"eq.{note_id}", "select": "id,title,file_path"}
    )
    if not rows:
        raise LookupError(f"note {note_id} not found")
    note = rows[0]
    await supabase.update_as_service("notes", {"id": f"eq.{note_id}"}, {"status": "processing"})
    data = await supabase.download(note["file_path"], MAX_UPLOAD_BYTES, NOTES_BUCKET)
    if data is None:
        raise LookupError(f"file {note['file_path']} not found")
    data = await clean_stored_file(supabase, NOTES_BUCKET, note["file_path"], data)
    text = redact(note_text(data, note["file_path"].rsplit(".", 1)[-1]))
    values: dict[str, Any] = {"content_text": text or None, "status": "done"}
    embedder = default_embedder()
    if embedder:
        values["embedding"] = vector_literal(
            embedder.encode([f"{note['title']}. {text[:2000]}"])[0]
        )
    await supabase.update_as_service("notes", {"id": f"eq.{note_id}"}, values)


async def process_note(note_id: str, supabase: Supabase) -> None:
    """Read a waiting (or failed) note, then index a PDF's pages by topic (so browsing a topic
    can open it at the right page). Work already done or under way is not repeated."""
    rows = await supabase.select_as_service(
        "notes", {"id": f"eq.{note_id}", "select": "status,pages_status,file_path"}
    )
    if not rows:
        return
    note, job = rows[0], {"target_id": note_id}
    if note.get("status", "queued") not in ("processing", "done"):
        try:
            await ingest_note(job, supabase)
        except Exception as exc:  # noqa: BLE001 - recorded on the note; the upload succeeded
            log.exception("reading note %s failed", note_id)
            await ingest_note_gave_up(job, str(exc), supabase)
            return
    if note["file_path"].endswith(".pdf") and note.get("pages_status", "none") in (
        "none",
        "failed",
    ):
        await _index_pages(job, supabase)


async def _index_pages(job: dict[str, Any], supabase: Supabase) -> None:
    # Imported here: note_pages imports this module.
    from . import note_pages

    try:
        await note_pages.index_note_pages(job, supabase)
    except Exception as exc:  # noqa: BLE001 - the note still shows; it just opens at page 1
        log.exception("indexing the pages of note %s failed", job["target_id"])
        await note_pages.index_note_pages_gave_up(job, str(exc), supabase)


async def ingest_note_gave_up(job: dict[str, Any], error: str, supabase: Supabase) -> None:
    await supabase.update_as_service(
        "notes", {"id": f"eq.{job['target_id']}"}, {"status": "failed"}
    )
