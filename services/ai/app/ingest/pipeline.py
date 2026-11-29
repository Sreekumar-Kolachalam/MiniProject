"""The ingest_paper job: file -> text -> questions -> checks -> saved rows.

Outcomes:
  done    questions saved and every check passed
  review  a person needs to look (scan needs OCR, no format, checks failed);
          parsed questions are still saved so the reviewer can see them
Errors (network, missing file) are raised so the worker retries the job.
"""

from typing import Any

from ..files import MAX_UPLOAD_BYTES
from ..supabase import Supabase
from .extract import ExtractError, extract_pdf
from .formats import get_format
from .models import ParsedQuestion
from .validate import validate

NEEDS_OCR = "needs OCR"
MAX_REASON_PROBLEMS = 10


class IngestError(Exception):
    """Something went wrong that a retry might fix."""


async def set_paper_status(
    supabase: Supabase, paper_id: str, status: str, reason: str | None = None
) -> None:
    await supabase.update_as_service(
        "papers", {"id": f"eq.{paper_id}"}, {"status": status, "status_reason": reason}
    )


async def load_paper(supabase: Supabase, paper_id: str) -> dict[str, Any]:
    rows = await supabase.select_as_service(
        "papers",
        {
            "id": f"eq.{paper_id}",
            "select": "id,file_path,subject:subjects(university:universities(short_name))",
        },
    )
    if not rows:
        raise IngestError(f"paper {paper_id} not found")
    return rows[0]


def university_of(paper: dict[str, Any]) -> str:
    return paper["subject"]["university"]["short_name"]


def question_rows(paper_id: str, questions: list[ParsedQuestion]) -> list[dict[str, Any]]:
    return [
        {
            "paper_id": paper_id,
            "module_no": q.module,
            "q_no": str(q.q_no),
            "part": q.part or None,
            "text": q.text,
            "marks": q.marks,
            "is_or_alternative": q.is_or_alternative,
            "or_group": q.or_group,
        }
        for q in questions
    ]


async def replace_questions(
    supabase: Supabase, paper_id: str, questions: list[ParsedQuestion]
) -> None:
    """Re-processing a paper replaces its questions instead of adding duplicates."""
    await supabase.delete_as_service("questions", {"paper_id": f"eq.{paper_id}"})
    await supabase.insert_as_service("questions", question_rows(paper_id, questions))


def review_reason(problems: list[str]) -> str:
    shown = problems[:MAX_REASON_PROBLEMS]
    more = len(problems) - len(shown)
    return "; ".join(shown) + (f"; and {more} more" if more else "")


async def ingest_paper(job: dict[str, Any], supabase: Supabase) -> None:
    paper_id = job["target_id"]
    paper = await load_paper(supabase, paper_id)
    await set_paper_status(supabase, paper_id, "processing")

    outcome = await _parse(supabase, paper)
    if isinstance(outcome, str):  # needs a person before we can read it
        await set_paper_status(supabase, paper_id, "review", outcome)
        return

    questions, main_total = outcome
    await replace_questions(supabase, paper_id, questions)
    problems = validate(questions, main_total)
    if problems:
        await set_paper_status(supabase, paper_id, "review", review_reason(problems))
    else:
        await set_paper_status(supabase, paper_id, "done")


async def _parse(
    supabase: Supabase, paper: dict[str, Any]
) -> tuple[list[ParsedQuestion], int] | str:
    """Parsed questions + expected marks per main question, or a review reason."""
    path: str = paper["file_path"]
    if not path.endswith(".pdf"):
        return NEEDS_OCR  # photos: OCR arrives in Step 1.4
    data = await supabase.download(path, MAX_UPLOAD_BYTES)
    if data is None:
        raise IngestError(f"file {path} not found in storage")
    try:
        extracted = extract_pdf(data)
    except ExtractError:
        return "The PDF could not be opened"
    if extracted.looks_scanned:
        return NEEDS_OCR
    university = university_of(paper)
    fmt = get_format(university)
    if fmt is None:
        return f"No question-paper format for {university} yet"
    return fmt.split_questions(extracted.text), fmt.MAIN_QUESTION_TOTAL
