"""Build and save study plans for one student (as that student, so RLS applies)."""

from datetime import date, datetime, timedelta, timezone
from typing import Any

from ..analysis.student import analysis_for_student
from ..learner.model import LearnerProfile
from ..learner.service import TaskHistory, load_difficulty, load_profile, task_history
from ..supabase import Supabase, SupabaseError
from .core import Plan, SubjectInput, TopicStats, make_plan
from .exam_need import ExamNeed, exam_need

IST = timezone(timedelta(hours=5, minutes=30))
LAST_N = 5


def today_ist() -> date:
    return datetime.now(IST).date()


def subject_input(
    subject_id: str,
    code: str,
    exam_date: date,
    analysis: dict[str, Any],
    confidence: dict[str, int],
    studied: dict[str, int],
    *,
    profile: LearnerProfile | None = None,
    difficulty: dict[str, float] | None = None,
    history: TaskHistory | None = None,
    need: ExamNeed | None = None,
    past_sgpa: float | None = None,
) -> SubjectInput:
    last_n = min(LAST_N, analysis.get("basis", {}).get("papers", 0))
    topics = [
        TopicStats(
            topic_id=t["topic_id"],
            name=t["name"],
            papers=t["papers"],
            in_last_n=t["in_last_n"],
            last_n=last_n,
            paper_share=t["paper_share"],
            marks_per_paper=t["marks_per_paper"],
        )
        for t in analysis.get("topics", [])
    ]
    return SubjectInput(
        subject_id=subject_id,
        code=code,
        exam_date=exam_date,
        topics=topics,
        confidence=confidence,
        repeats=[f"{r['text']} (asked {r['times_asked']}x)" for r in analysis.get("repeats", [])],
        syllabus_only=analysis.get("pool", {}).get("level") == "syllabus"
        or not analysis.get("basis", {}).get("papers"),
        studied_minutes=studied,
        pace=profile.pace if profile else 1.0,
        difficulty=difficulty or {},
        # Mastery only where the student checked in (else the planner uses their confidence).
        mastery={
            t: p.mastery
            for t, p in (profile.topics if profile else {}).items()
            if p.mastery is not None and (p.understanding or p.check)
        },
        understanding=profile.understanding() if profile else {},
        studied_on=history.studied_on if history else {},
        revised=history.revised if history else set(),
        exam_need=need,
        past_sgpa=past_sgpa,
    )


async def _syllabus_topics(supabase: Supabase, subject_id: str) -> list[dict[str, Any]]:
    units = await supabase.select_as_service(
        "syllabus_units",
        {"subject_id": f"eq.{subject_id}", "select": "unit_no,syllabus_topics(id,name)"},
    )
    return [
        {"topic_id": t["id"], "name": t["name"], "papers": 0, "in_last_n": 0, "paper_share": 0.0,
         "marks_per_paper": 0.0}
        for u in units for t in u["syllabus_topics"]
    ]  # fmt: skip


async def load_exam_needs(supabase: Supabase, token: str) -> dict[str, ExamNeed]:
    """Per subject: the exam mark the student's target grade needs (#18; own rows only).

    Grade targets only add time, so if they can't be read (e.g. the grades table isn't in this
    database yet) the plan is made without them instead of failing.
    """
    try:
        rows = await supabase.select_as_user(
            token,
            "grade_entries",
            {"select": "subject_id,cie,see,cie_only,target_grade", "subject_id": "not.is.null"},
        )
    except SupabaseError:
        return {}
    needs = {}
    for row in rows:
        need = exam_need(row)
        if need is not None:
            needs[row["subject_id"]] = need
    return needs


async def load_past_sgpa(supabase: Supabase, token: str) -> float | None:
    """The SGPA of the student's latest earlier semester (#20; own rows only), or None.

    Like grade targets, it only adjusts time, so if it can't be read the plan is made without it.
    """
    try:
        rows = await supabase.select_as_user(
            token,
            "past_semesters",
            {"select": "semester,sgpa", "order": "semester.desc", "limit": "1"},
        )
    except SupabaseError:
        return None
    return float(rows[0]["sgpa"]) if rows else None


async def gather_inputs(
    supabase: Supabase, token: str, user_id: str, history: dict[str, TaskHistory]
) -> list[SubjectInput]:
    exams = await supabase.select_as_user(
        token, "exams", {"select": "subject_id,exam_date,subject:subjects(code)"}
    )
    rows = await supabase.select_as_user(token, "topic_confidence", {"select": "topic_id,score"})
    confidence = {r["topic_id"]: r["score"] for r in rows}
    profile = await load_profile(supabase, token, confidence)
    needs = await load_exam_needs(supabase, token)
    past_sgpa = await load_past_sgpa(supabase, token)
    inputs = []
    for exam in exams:
        sid = exam["subject_id"]
        analysis = await analysis_for_student(supabase, user_id, sid)
        if not analysis.get("topics"):  # no papers at all: plan every syllabus topic equally
            analysis = {**analysis, "topics": await _syllabus_topics(supabase, sid)}
        inputs.append(
            subject_input(
                sid,
                exam["subject"]["code"],
                date.fromisoformat(exam["exam_date"]),
                analysis,
                confidence,
                history[sid].studied_minutes if sid in history else {},
                profile=profile,
                difficulty=await load_difficulty(supabase, token, sid),
                history=history.get(sid),
                need=needs.get(sid),
                past_sgpa=past_sgpa,
            )
        )
    return inputs


def task_rows(plan: Plan, plan_ids: dict[str, str]) -> list[dict[str, Any]]:
    return [
        {
            "plan_id": plan_ids[t.subject_id],
            "date": t.date.isoformat(),
            "topic_id": t.topic_id,
            "minutes": t.minutes,
            "kind": t.kind,
            "reason": t.reason,
        }
        for t in plan.tasks
        if t.subject_id in plan_ids
    ]


async def create_plans(
    supabase: Supabase,
    token: str,
    user_id: str,
    hours_per_day: float,
    hours_by_weekday: dict[int, float] | None,
    start: date,
) -> dict[str, Any]:
    subjects = await gather_inputs(supabase, token, user_id, {})
    if not subjects:
        raise ValueError("Add an exam date for at least one subject first.")
    plan = make_plan(subjects, start, hours_per_day, hours_by_weekday)
    basis = {
        "hours_per_day": hours_per_day,
        "hours_by_weekday": hours_by_weekday,
        "start": start.isoformat(),
        "notes": plan.notes,  # shown on the plan page (skipped topics, what didn't fit)
    }
    created = await supabase.insert_as_user(
        token,
        "study_plans",
        [{"user_id": user_id, "subject_id": s.subject_id, "basis": basis} for s in subjects],
    )
    plan_ids = {p["subject_id"]: p["id"] for p in created}
    saved = (
        await supabase.insert_as_user(token, "plan_tasks", task_rows(plan, plan_ids))
        if plan.tasks
        else []
    )
    return {"plans": created, "tasks": saved, "notes": plan.notes}


async def replan(
    supabase: Supabase, token: str, user_id: str, plan_id: str, today: date
) -> dict[str, Any]:
    """Keep finished tasks and the past; plan everything still open again from today."""
    mine = await supabase.select_as_user(
        token,
        "study_plans",
        {"select": "id,subject_id,basis,generated_at", "order": "generated_at.desc"},
    )
    if not any(p["id"] == plan_id for p in mine):
        raise LookupError("plan not found")
    latest: dict[str, dict[str, Any]] = {}
    for p in mine:
        latest.setdefault(p["subject_id"], p)
    plan_ids = {sid: p["id"] for sid, p in latest.items()}
    ids = ",".join(plan_ids.values())

    tasks = await supabase.select_as_user(
        token,
        "plan_tasks",
        {"plan_id": f"in.({ids})", "select": "plan_id,date,topic_id,minutes,kind,done"},
    )
    subject_of = {pid: sid for sid, pid in plan_ids.items()}
    history = {
        sid: task_history([t for t in tasks if t["plan_id"] == pid])
        for sid, pid in plan_ids.items()
    }
    used_today = sum(t["minutes"] for t in tasks if t["done"] and t["date"] == today.isoformat())

    await supabase.delete_as_user(
        token,
        "plan_tasks",
        {"plan_id": f"in.({ids})", "date": f"gte.{today.isoformat()}", "done": "eq.false"},
    )
    basis = latest[subject_of[plan_id]]["basis"]
    by_weekday = {int(k): v for k, v in (basis.get("hours_by_weekday") or {}).items()} or None
    subjects = [
        s
        for s in await gather_inputs(supabase, token, user_id, history)
        if s.subject_id in plan_ids
    ]
    plan = make_plan(subjects, today, basis["hours_per_day"], by_weekday, {today: used_today})
    saved = (
        await supabase.insert_as_user(token, "plan_tasks", task_rows(plan, plan_ids))
        if plan.tasks
        else []
    )
    await supabase.update_as_user(
        token,
        "study_plans",
        {"id": f"in.({ids})"},
        {"generated_at": datetime.now(IST).isoformat(), "basis": {**basis, "notes": plan.notes}},
    )
    return {
        "plans": list(latest.values()),
        "tasks": saved,
        "notes": plan.notes,
        "kept_done": sum(1 for t in tasks if t["done"]),
    }
