"""The ingest_paper job: file -> text -> questions -> checks -> topic tags -> saved rows.

Outcomes:
  done    questions saved and every check passed
  review  a person needs to look (unreadable scan, no OCR engine, no format, checks failed);
          parsed questions are still saved so the reviewer can see them
Scanned PDFs and photos go through OCR (Tesseract) and then the same rules as typed PDFs.
Errors (network, missing file) are raised so the worker retries the job.
"""

from collections.abc import Sequence
from types import ModuleType
from typing import Any

from ..files import MAX_UPLOAD_BYTES
from ..llm.parse_fallback import llm_parse
from ..llm.providers import Provider, get_provider
from ..privacy import clean_stored_file, redact
from ..supabase import PAPERS_BUCKET, Supabase
from ..tagging.embedder import Embedder, default_embedder
from ..tagging.tagger import Tagger, TagResult, Topic
from .extract import ExtractError, extract_pdf
from .formats import get_format
from .models import ParsedQuestion
from .ocr import UNREADABLE, OcrUnavailable, ocr_images, page_images, tesseract_available
from .ocr_table import read_table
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
            "select": "id,file_path,subject_id,uploader_id,"
            "subject:subjects(university:universities(short_name))",
        },
    )
    if not rows:
        raise IngestError(f"paper {paper_id} not found")
    return rows[0]


def university_of(paper: dict[str, Any]) -> str:
    return paper["subject"]["university"]["short_name"]


def get_llm(supabase: Supabase) -> Provider | None:
    """The optional AI provider (decision 0014); tests swap in a fake."""
    return get_provider(supabase.settings, supabase.http)


async def uploader_allows_ai(supabase: Supabase, uploader_id: str | None) -> bool:
    """False when the uploader chose 'never send my content to AI'."""
    if not uploader_id:
        return True
    rows = await supabase.select_as_service(
        "ai_prefs", {"user_id": f"eq.{uploader_id}", "select": "never_send_content"}
    )
    return not (rows and rows[0]["never_send_content"])


async def try_llm_parse(
    supabase: Supabase, paper: dict[str, Any], text: str, main_total: int
) -> list[ParsedQuestion] | None:
    """One LLM attempt for a paper the regex splitter could not get right."""
    provider = get_llm(supabase)
    if provider is None or not await uploader_allows_ai(supabase, paper.get("uploader_id")):
        return None
    return await llm_parse(supabase, provider, text, main_total)


def get_embedder() -> Embedder | None:
    """Indirection so tests can swap in a fake model."""
    return default_embedder()


async def load_topics(supabase: Supabase, subject_id: str) -> list[Topic]:
    units = await supabase.select_as_service(
        "syllabus_units",
        {
            "subject_id": f"eq.{subject_id}",
            "select": "id,unit_no,title,syllabus_topics(id,name,keywords)",
        },
    )
    return [
        Topic(
            id=t["id"],
            unit_id=u["id"],
            unit_no=u["unit_no"],
            unit_title=u["title"],
            name=t["name"],
            keywords=tuple(t["keywords"] or ()),
        )
        for u in units
        for t in u["syllabus_topics"]
    ]


async def tag_questions(
    supabase: Supabase, subject_id: str, questions: list[ParsedQuestion]
) -> list[TagResult | None]:
    """Topic tags for each question; all None if the subject has no syllabus yet."""
    topics = await load_topics(supabase, subject_id)
    if not topics or not questions:
        return [None] * len(questions)
    tagger = Tagger(topics, get_embedder())
    return list(tagger.tag_many([q.text for q in questions], [q.module for q in questions]))


def vector_literal(vector: list[float]) -> str:
    """pgvector text format: [0.1,0.2,...]."""
    return "[" + ",".join(f"{x:.6f}" for x in vector) + "]"


def question_rows(
    paper_id: str, questions: list[ParsedQuestion], tags: list[TagResult | None]
) -> list[dict[str, Any]]:
    rows = []
    for q, tag in zip(questions, tags, strict=True):
        row: dict[str, Any] = {
            "paper_id": paper_id,
            "module_no": q.module,
            "q_no": str(q.q_no),
            "part": q.part or None,
            "text": redact(q.text),
            "marks": q.marks,
            "is_or_alternative": q.is_or_alternative,
            "or_group": q.or_group,
            "unit_id": None,
            "topic_id": None,
            "tag_method": None,
            "tag_confidence": None,
            "needs_review": True,
            "embedding": None,
        }
        if tag is not None:
            row |= {
                "unit_id": tag.unit_id,
                "topic_id": tag.topic_id,
                "tag_method": tag.method,
                "tag_confidence": tag.confidence,
                "needs_review": tag.needs_review,
                "embedding": vector_literal(tag.embedding) if tag.embedding else None,
            }
        rows.append(row)
    return rows


async def replace_questions(
    supabase: Supabase,
    paper_id: str,
    questions: list[ParsedQuestion],
    tags: list[TagResult | None],
) -> None:
    """Re-processing a paper replaces its questions instead of adding duplicates."""
    await supabase.delete_as_service("questions", {"paper_id": f"eq.{paper_id}"})
    await supabase.insert_as_service("questions", question_rows(paper_id, questions, tags))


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

    questions, main_total, text = outcome
    problems = validate(questions, main_total)
    if problems:
        # Optional AI layer: one structured-JSON attempt; if that fails too, keep 'review'.
        llm_questions = await try_llm_parse(supabase, paper, text, main_total)
        if llm_questions is not None:
            questions, problems = llm_questions, []
    tags = await tag_questions(supabase, paper["subject_id"], questions)
    await replace_questions(supabase, paper_id, questions, tags)
    if problems:
        await set_paper_status(supabase, paper_id, "review", review_reason(problems))
    else:
        await set_paper_status(supabase, paper_id, "done")
        # A new processed paper changes the subject's analysis: recompute in the background.
        await supabase.rpc_rows(
            "enqueue_job", {"p_type": "analyse_subject", "p_target": paper["subject_id"]}
        )


async def _parse(
    supabase: Supabase, paper: dict[str, Any]
) -> tuple[list[ParsedQuestion], int, str] | str:
    """Parsed questions, expected marks per main question and the paper text; or a review reason."""
    path: str = paper["file_path"]
    kind = path.rsplit(".", 1)[-1]
    data = await supabase.download(path, MAX_UPLOAD_BYTES)
    if data is None:
        raise IngestError(f"file {path} not found in storage")
    data = await clean_stored_file(supabase, PAPERS_BUCKET, path, data)

    university = university_of(paper)
    fmt = get_format(university)
    if fmt is None:
        return f"No question-paper format for {university} yet"

    reading = read_paper(fmt, data, kind)
    if isinstance(reading, str):
        return reading
    questions, _, text, _ = reading
    return questions, fmt.MAIN_QUESTION_TOTAL, text


def read_paper(
    fmt: ModuleType, data: bytes, kind: str
) -> tuple[list[ParsedQuestion], list[str], str, str] | str:
    """A paper file -> (questions, problems, text used, how it was read), or a review reason.

    Typed PDFs use their text. Scans and photos are read twice, as plain OCR and table-aware
    (ocr_table.py); a typed PDF whose text fails the checks (a garbled scanner text layer) also
    gets the table-aware reading. The split that passes the checks wins (best_split).
    """
    try:
        typed = _typed_pdf_text(data) if kind == "pdf" else None
    except ExtractError:
        return "The PDF could not be opened"
    if typed is not None:
        questions, problems, text = best_split(fmt, typed, scanned=False)
        if not problems or not tesseract_available():
            return questions, problems, text, "typed"
        table = read_table(page_images(data, kind))
        if table is None or not table.trusted:
            return questions, problems, text, "typed"
        best = best_split(fmt, typed, scanned=False, extra=[table.text])
        return *best, "table OCR" if best[2] == table.text else "typed"
    try:
        images = page_images(data, kind)
        ocr = ocr_images(images)
    except OcrUnavailable:
        return NEEDS_OCR
    table = read_table(images)
    if not ocr.trusted and not (table and table.trusted):
        return UNREADABLE
    best = best_split(fmt, ocr.text, scanned=True, extra=[table.text] if table else [])
    return *best, "table OCR" if table and best[2] == table.text else "OCR"


def best_split(
    fmt: ModuleType, text: str, *, scanned: bool, extra: Sequence[str] = ()
) -> tuple[list[ParsedQuestion], list[str], str]:
    """Split the text as it is and after OCR clean-up (plus any `extra` readings, used as they
    are, such as the table-aware OCR); keep the best result.

    Some "typed" PDFs carry a scanner's OCR layer ("Q.l", "06 Ll"), so they need the clean-up
    too. A split that passes every check wins; otherwise the one with more questions. Earlier
    candidates win ties: the plain text first, then the extra readings.
    Returns (questions, problems, text used).
    """
    own = [fmt.normalize_ocr_text(text)] if scanned else [text, fmt.normalize_ocr_text(text)]
    candidates = [*own, *extra]
    best: tuple[list[ParsedQuestion], list[str], str] | None = None
    for candidate in candidates:
        questions = fmt.split_questions(candidate)
        problems = validate(questions, fmt.MAIN_QUESTION_TOTAL)
        if best is None or _rank(questions, problems) < _rank(best[0], best[1]):
            best = (questions, problems, candidate)
    assert best is not None
    return best


def _rank(questions: list[ParsedQuestion], problems: list[str]) -> tuple[int, int, int]:
    return (1 if problems else 0, -len(questions), len(problems))


def _typed_pdf_text(data: bytes) -> str | None:
    """Selectable text of a typed PDF, or None if it looks scanned (raises ExtractError)."""
    extracted = extract_pdf(data)
    return None if extracted.looks_scanned else extracted.text
