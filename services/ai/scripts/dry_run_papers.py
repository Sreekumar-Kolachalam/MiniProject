"""LOCAL DEV ONLY: run every past paper through the pipeline's steps without saving anything.

For each paper: typed text or OCR -> VTU splitter -> 20-mark checks -> topic tags.
Topics are read from the local Supabase (run `supabase db reset` + the catalogue first).
Run from services/ai:  .venv/bin/python -m scripts.dry_run_papers [CODE ...]
"""

import asyncio
import sys
from collections import Counter

import httpx

from app.config import get_settings
from app.ingest.extract import extract_pdf
from app.ingest.formats import vtu
from app.ingest.ocr import ocr_file
from app.ingest.pipeline import best_split, load_topics
from app.supabase import Supabase
from app.tagging.embedder import default_embedder
from app.tagging.tagger import Tagger, Topic

from .paper_manifest import SUBJECTS, Paper, papers


def paper_text(paper: Paper) -> tuple[str, str, bool]:
    """(how it was read, text, scanned?)."""
    data = paper.path.read_bytes()
    extracted = extract_pdf(data)
    if not extracted.looks_scanned:
        return "typed", extracted.text, False
    ocr = ocr_file(data, "pdf")
    how = f"OCR {ocr.mean_confidence:.0f}%" + ("" if ocr.trusted else " UNTRUSTED")
    return how, ocr.text, True


def report(paper: Paper, tagger: Tagger, verbose: bool) -> Counter[str]:
    how, text, scanned = paper_text(paper)
    questions, problems, _ = best_split(vtu, text, scanned=scanned)
    tags = tagger.tag_many([q.text for q in questions], [q.module for q in questions])
    confident = sum(1 for t in tags if not t.needs_review)
    status = "OK " if not problems else "REVIEW"
    print(
        f"  {status} {paper.name:48} {how:16} {len(questions):3} questions, "
        f"{confident:3} tagged confidently"
    )
    for problem in problems[:6]:
        print(f"        - {problem}")
    if verbose:
        for q, t in zip(questions, tags, strict=True):
            mark = " " if not t.needs_review else "?"
            topic = next((x.name for x in tagger.topics if x.id == t.topic_id), "-")
            label = f"M{q.module} Q{q.q_no}{q.part or ''} [{q.marks}]"
            print(f"        {mark} {label} {q.text[:60]!r} -> {topic}")
    return Counter(
        papers=1,
        ok=0 if problems else 1,
        questions=len(questions),
        confident=confident,
    )


async def topics_for(code: str) -> list[Topic]:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=60) as client:
        return await load_topics(Supabase(settings, client), SUBJECTS[code])


def main(argv: list[str]) -> None:
    verbose = "-v" in argv
    codes = [a for a in argv if not a.startswith("-")] or list(SUBJECTS)
    embedder = default_embedder()
    grand: Counter[str] = Counter()
    for code in codes:
        topics = asyncio.run(topics_for(code))
        if not topics:
            print(f"{code}: no syllabus topics in the database")
            continue
        tagger = Tagger(topics, embedder)
        print(f"{code} ({len(topics)} topics)")
        total: Counter[str] = Counter()
        for paper in (p for p in papers() if p.code == code):
            total += report(paper, tagger, verbose)
        print(
            f"  = {total['ok']}/{total['papers']} papers pass the checks, "
            f"{total['confident']}/{total['questions']} questions tagged confidently"
        )
        grand += total
    print(
        f"ALL: {grand['ok']}/{grand['papers']} papers pass, "
        f"{grand['confident']}/{grand['questions']} questions tagged confidently"
    )


if __name__ == "__main__":
    main(sys.argv[1:])
