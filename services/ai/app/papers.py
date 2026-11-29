"""POST /papers registers an uploaded file; GET /papers/{id}/status reports progress."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from .auth import CurrentUser, current_user, get_supabase
from .files import MAX_UPLOAD_BYTES, parse_upload_path, sha256_hex, sniff_kind
from .ratelimit import rate_limit
from .supabase import Supabase

router = APIRouter(prefix="/papers", tags=["papers"])

PaperStatus = Literal["queued", "processing", "done", "failed", "review"]


class RegisterPaper(BaseModel):
    subject_id: UUID
    year: int = Field(ge=2000, le=2100)
    exam_type: Literal["regular", "makeup", "model"]
    share: bool = True
    file_path: str


class Registered(BaseModel):
    paper_id: UUID
    status: PaperStatus
    duplicate: bool


class JobInfo(BaseModel):
    status: str
    attempts: int
    error: str | None


class PaperStatusOut(BaseModel):
    paper_id: UUID
    status: PaperStatus
    reason: str | None
    job: JobInfo | None


def _bad(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("papers"))],
)
async def register_paper(
    body: RegisterPaper,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> Registered:
    path = parse_upload_path(body.file_path)
    if path is None or path.subject_id != str(body.subject_id):
        raise _bad(400, "file_path must be '<subject_id>/<sha256>.<pdf|jpg|png>'")

    subjects = await supabase.select_as_user(
        user.access_token, "subjects", {"id": f"eq.{body.subject_id}", "select": "id"}
    )
    if not subjects:
        raise _bad(404, "Subject not found")

    data = await supabase.download(body.file_path, MAX_UPLOAD_BYTES)
    if data is None:
        raise _bad(400, "Upload not found. Upload the file first.")
    problem = check_file(data, path.ext, path.file_hash)
    if problem:
        await supabase.delete_object(body.file_path)
        raise _bad(*problem)

    rows = await supabase.rpc_rows(
        "register_paper",
        {
            "p_uploader": user.id,
            "p_subject_id": str(body.subject_id),
            "p_year": body.year,
            "p_exam_type": body.exam_type,
            "p_file_path": body.file_path,
            "p_file_hash": path.file_hash,
            "p_visibility": "shared" if body.share else "private",
        },
    )
    return Registered(**rows[0])


def check_file(data: bytes, ext: str, expected_hash: str) -> tuple[int, str] | None:
    """(status code, message) if the file is not acceptable, else None."""
    if len(data) > MAX_UPLOAD_BYTES:
        return 413, "File is larger than 15 MB"
    kind = sniff_kind(data)
    if kind is None:
        return 415, "Only PDF, JPG or PNG files are accepted"
    if kind != ext:
        return 415, f"File content is {kind.upper()} but the name says .{ext}"
    if sha256_hex(data) != expected_hash:
        return 400, "File hash does not match the upload path"
    return None


@router.get("/{paper_id}/status")
async def paper_status(
    paper_id: UUID,
    user: Annotated[CurrentUser, Depends(current_user)],
    supabase: Annotated[Supabase, Depends(get_supabase)],
) -> PaperStatusOut:
    # Read as the user first: if RLS hides the paper, so do we.
    papers = await supabase.select_as_user(
        user.access_token,
        "papers",
        {"id": f"eq.{paper_id}", "select": "id,status,status_reason"},
    )
    if not papers:
        raise _bad(404, "Paper not found")
    jobs = await supabase.select_as_service(
        "jobs",
        {
            "target_id": f"eq.{paper_id}",
            "select": "status,attempts,error",
            "order": "created_at.desc",
            "limit": "1",
        },
    )
    paper = papers[0]
    return PaperStatusOut(
        paper_id=paper["id"],
        status=paper["status"],
        reason=paper["status_reason"],
        job=JobInfo(**jobs[0]) if jobs else None,
    )
