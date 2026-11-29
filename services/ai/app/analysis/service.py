"""Load a subject's shared, processed papers, run the analysis and cache it."""

import json
from datetime import UTC, datetime
from typing import Any

import pandas as pd

from ..supabase import Supabase
from .compute import (
    SyllabusTopic,
    basis,
    paper_columns,
    paper_totals,
    paper_weight,
    topic_paper_matrix,
    topic_table,
    unit_table,
    untagged_count,
)
from .repeats import Q, find_repeats
from .trends import topic_trends

EXAM_ORDER = {"model": 0, "regular": 1, "makeup": 2}  # within a year
# Bump when the result's shape or rules change: older cached results are then recomputed.
ANALYSIS_VERSION = 3  # 3: repeat detection no longer chains unrelated questions
MAX_REPEATS = 25


def parse_vector(value: str | list[float] | None) -> tuple[float, ...] | None:
    """pgvector comes back from the REST API as the text '[0.1,0.2,...]'."""
    if value is None:
        return None
    if isinstance(value, str):
        value = json.loads(value)
    return tuple(float(x) for x in value)


async def load_inputs(supabase: Supabase, subject_id: str) -> dict[str, Any]:
    subjects = await supabase.select_as_service(
        "subjects", {"id": f"eq.{subject_id}", "select": "id,code,scheme_year"}
    )
    if not subjects:
        raise LookupError(f"subject {subject_id} not found")
    units = await supabase.select_as_service(
        "syllabus_units",
        {"subject_id": f"eq.{subject_id}", "select": "id,unit_no,syllabus_topics(id,name)"},
    )
    papers = await supabase.select_as_service(
        "papers",
        {
            "subject_id": f"eq.{subject_id}",
            "visibility": "eq.shared",
            "status": "eq.done",
            "select": "id,year,exam_type,scheme_year",
        },
    )
    questions: list[dict[str, Any]] = []
    if papers:
        ids = ",".join(p["id"] for p in papers)
        questions = await supabase.select_as_service(
            "questions",
            {
                "paper_id": f"in.({ids})",
                "select": "id,paper_id,q_no,part,marks,or_group,topic_id,unit_id,text,embedding",
            },
        )
    return {"subject": subjects[0], "units": units, "papers": papers, "questions": questions}


def build_frame(inputs: dict[str, Any]) -> pd.DataFrame:
    subject_scheme = inputs["subject"]["scheme_year"]
    papers = {p["id"]: p for p in inputs["papers"]}
    unit_no = {u["id"]: u["unit_no"] for u in inputs["units"]}
    rows = []
    for q in inputs["questions"]:
        paper = papers[q["paper_id"]]
        rows.append(
            {
                "id": q["id"],
                "paper_id": q["paper_id"],
                "year": paper["year"],
                "order": paper["year"] * 10 + EXAM_ORDER.get(paper["exam_type"], 1),
                "weight": paper_weight(paper.get("scheme_year"), subject_scheme),
                "q_no": int(q["q_no"]),
                "part": q["part"],
                "marks": q["marks"],
                "or_group": q["or_group"],
                "topic_id": q["topic_id"],
                "unit_no": unit_no.get(q["unit_id"]),
                "text": q["text"],
                "embedding": parse_vector(q.get("embedding")),
            }
        )
    return pd.DataFrame(rows)


def compute_analysis(inputs: dict[str, Any]) -> dict[str, Any]:
    syllabus = [
        SyllabusTopic(t["id"], t["name"], u["unit_no"])
        for u in inputs["units"]
        for t in u["syllabus_topics"]
    ]
    unit_nos = sorted(u["unit_no"] for u in inputs["units"])
    computed_at = datetime.now(UTC).isoformat()
    if not inputs["questions"]:
        empty_basis = {"papers": 0, "years": [], "sources": {}, "old_scheme_papers": 0}
        return {
            "version": ANALYSIS_VERSION,
            "computed_at": computed_at,
            "basis": empty_basis,
            "topics": [],
            "units": [],
            "repeats": [],
            "trends": {},
            "paper_totals": {},
            "papers": [],
            "matrix": {},
            "untagged_questions": 0,
        }
    df = build_frame(inputs)
    topics = topic_table(df, syllabus)
    trends = topic_trends(df, [t.id for t in syllabus])
    for row in topics:
        row["trend"] = trends.get(row["topic_id"], "not enough data")
    exam_types = {p["id"]: p["exam_type"] for p in inputs["papers"]}
    repeats = find_repeats(
        [Q(r.id, r.paper_id, int(r.year), r.text, r.topic_id, r.embedding) for r in df.itertuples()]
    )[:MAX_REPEATS]
    return {
        "version": ANALYSIS_VERSION,
        "computed_at": computed_at,
        "basis": basis(df, exam_types),
        "topics": topics,
        "units": unit_table(df, unit_nos),
        "repeats": repeats,
        "trends": trends,
        "paper_totals": paper_totals(df),
        "papers": paper_columns(df, exam_types),
        "matrix": topic_paper_matrix(df),
        "untagged_questions": untagged_count(df),
    }


async def analyse_and_store(supabase: Supabase, subject_id: str) -> dict[str, Any]:
    result = compute_analysis(await load_inputs(supabase, subject_id))
    await supabase.upsert_as_service(
        "subject_analysis",
        [
            {
                "subject_id": subject_id,
                "computed_at": result["computed_at"],
                "basis": result["basis"],
                "result": result,
            }
        ],
        on_conflict="subject_id",
    )
    return result


async def analyse_subject(job: dict[str, Any], supabase: Supabase) -> None:
    """Background job: recompute and cache a subject's analysis."""
    await analyse_and_store(supabase, job["target_id"])
