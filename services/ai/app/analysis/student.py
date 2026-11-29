"""One student's analysis: choose their paper pool (pool.py), then analyse those papers."""

from typing import Any

from ..supabase import Supabase
from ..tagging.tagger import Tagger, Topic
from .pool import (
    OVERLAP_THRESHOLD,
    CandidatePaper,
    PoolChoice,
    SimilarSubject,
    Student,
    choose_pool,
    syllabus_overlap,
)
from .service import ANALYSIS_VERSION, compute_analysis

PAPER_FIELDS = (
    "id,subject_id,year,exam_type,scheme_year,visibility,uploader_id,"
    "uploader:profiles(college_id),paper_uploads(user_id)"
)


def to_candidate(row: dict[str, Any]) -> CandidatePaper:
    uploader = row.get("uploader") or {}
    return CandidatePaper(
        id=row["id"],
        subject_id=row["subject_id"],
        year=row["year"],
        visibility=row["visibility"],
        uploader_id=row["uploader_id"],
        uploader_college_id=uploader.get("college_id"),
        linked_user_ids=frozenset(u["user_id"] for u in row.get("paper_uploads") or []),
    )


def pool_summary(choice: PoolChoice) -> dict[str, Any]:
    return {
        "level": choice.level_name,
        "papers": len(choice.paper_ids),
        "years": [choice.years[0], choice.years[-1]] if choice.years else [],
        "approximate": choice.approximate,
        "similar_subject": choice.similar.label if choice.similar else None,
        "overlap": choice.similar.overlap if choice.similar else None,
        "message": choice.message,
    }


def retag(questions: list[dict[str, Any]], units: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Tag another subject's questions against THIS subject's topics (approximate pool)."""
    topics = [
        Topic(
            t["id"],
            u["id"],
            u["unit_no"],
            u.get("title", ""),
            t["name"],
            tuple(t.get("keywords") or ()),
        )
        for u in units
        for t in u["syllabus_topics"]
    ]
    if not topics or not questions:
        return questions
    tags = Tagger(topics).tag_many([q["text"] for q in questions], [None] * len(questions))
    return [
        {**q, "topic_id": t.topic_id, "unit_id": t.unit_id}
        for q, t in zip(questions, tags, strict=True)
    ]


async def _subject(supabase: Supabase, subject_id: str) -> dict[str, Any]:
    rows = await supabase.select_as_service(
        "subjects",
        {
            "id": f"eq.{subject_id}",
            "select": "id,code,scheme_year,university_id,university:universities(short_name)",
        },
    )
    if not rows:
        raise LookupError(f"subject {subject_id} not found")
    return rows[0]


async def _units(supabase: Supabase, subject_id: str) -> list[dict[str, Any]]:
    return await supabase.select_as_service(
        "syllabus_units",
        {
            "subject_id": f"eq.{subject_id}",
            "select": "id,unit_no,title,syllabus_topics(id,name,keywords)",
        },
    )


async def _similar_subjects(
    supabase: Supabase, subject: dict[str, Any], units: list[dict[str, Any]]
) -> list[SimilarSubject]:
    others = await supabase.select_as_service(
        "subjects",
        {
            "university_id": f"neq.{subject['university_id']}",
            "select": "id,code,university:universities(short_name),"
            "syllabus_units(syllabus_topics(name))",
        },
    )
    ours = [t["name"] for u in units for t in u["syllabus_topics"]]
    similar = []
    for other in others:
        theirs = [t["name"] for u in other["syllabus_units"] for t in u["syllabus_topics"]]
        overlap = syllabus_overlap(ours, theirs)
        if overlap >= OVERLAP_THRESHOLD:
            label = f"{other['university']['short_name']} {other['code']}"
            similar.append(SimilarSubject(other["id"], label, overlap))
    return similar


async def _done_papers(supabase: Supabase, subject_ids: list[str]) -> list[dict[str, Any]]:
    if not subject_ids:
        return []
    return await supabase.select_as_service(
        "papers",
        {
            "subject_id": f"in.({','.join(subject_ids)})",
            "status": "eq.done",
            "select": PAPER_FIELDS,
        },
    )


async def choose_for_student(
    supabase: Supabase, user_id: str, subject_id: str
) -> tuple[PoolChoice, dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """(pool, subject, our syllabus units, paper rows in the pool)."""
    subject = await _subject(supabase, subject_id)
    units = await _units(supabase, subject_id)
    profiles = await supabase.select_as_service(
        "profiles", {"id": f"eq.{user_id}", "select": "id,college_id"}
    )
    student = Student(user_id, profiles[0]["college_id"] if profiles else None)
    rows = await _done_papers(supabase, [subject_id])
    similar: list[SimilarSubject] = []
    candidates = [to_candidate(r) for r in rows]
    if not any(c for c in candidates if c.visibility == "shared" or c.uploader_id == user_id):
        similar = await _similar_subjects(supabase, subject, units)
        rows += await _done_papers(supabase, [s.subject_id for s in similar])
        candidates = [to_candidate(r) for r in rows]
    label = subject["university"]["short_name"]
    choice = choose_pool(student, subject_id, label, candidates, similar)
    chosen = set(choice.paper_ids)
    return choice, subject, units, [r for r in rows if r["id"] in chosen]


async def analysis_for_student(supabase: Supabase, user_id: str, subject_id: str) -> dict[str, Any]:
    choice, subject, units, papers = await choose_for_student(supabase, user_id, subject_id)
    cached = await _cached_if_same_pool(supabase, subject_id, choice)
    if cached is not None:
        return {**cached, "pool": pool_summary(choice)}
    questions: list[dict[str, Any]] = []
    if papers:
        questions = await supabase.select_as_service(
            "questions",
            {
                "paper_id": f"in.({','.join(p['id'] for p in papers)})",
                "select": "id,paper_id,q_no,part,marks,or_group,topic_id,unit_id,text,embedding",
            },
        )
    if choice.approximate:
        questions = retag(questions, units)
    inputs = {"subject": subject, "units": units, "papers": papers, "questions": questions}
    return {**compute_analysis(inputs), "pool": pool_summary(choice)}


async def _cached_if_same_pool(
    supabase: Supabase, subject_id: str, choice: PoolChoice
) -> dict[str, Any] | None:
    """The cached university-wide analysis, if this student's pool is exactly that."""
    if choice.level_name != "university":
        return None
    rows = await supabase.select_as_service(
        "subject_analysis", {"subject_id": f"eq.{subject_id}", "select": "result"}
    )
    if not rows:
        return None
    result = rows[0]["result"]
    if result.get("version") != ANALYSIS_VERSION:
        return None  # computed by older code: recompute
    if result.get("basis", {}).get("papers") != len(choice.paper_ids):
        return None
    return result
