"""Opt-in AI features (decision 0014). Every answer has `available`; when it is false the web
app keeps showing its deterministic content (plan reasons, answer guides, search results)."""

from datetime import timedelta
from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .auth import CurrentUser, current_user, get_http_client, get_supabase
from .config import Settings, get_settings
from .llm.client import AiUnavailable, Completion, ai_switched_on, complete
from .llm.prompts import (
    GROUNDED,
    NOT_FOUND,
    TUTOR,
    example_answer_prompt,
    notes_answer_prompt,
    plan_prompt,
    search_prompt,
    topic_prompt,
)
from .llm.providers import Provider, ProviderError, get_provider, user_provider
from .planner.service import today_ist
from .supabase import Supabase

router = APIRouter(prefix="/ai", tags=["ai"])
MAX_SOURCES = 5
PLAN_DAYS = 7


class AiAnswer(BaseModel):
    available: bool
    text: str | None = None
    reason: str | None = None
    cached: bool = False
    sources: list[dict[str, Any]] = []


class AiStatus(BaseModel):
    server: bool  # the server has a provider configured (the built-in AI is ready)
    mode: str = "standard"  # the student's choice: standard | builtin | own_key
    own_key: bool  # the student uses their own key
    switched_on: bool  # the admins' kill switch
    ai_features: bool  # the student's setting
    never_send_content: bool


def provider_dep(
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.AsyncClient, Depends(get_http_client)],
) -> Provider | None:
    return get_provider(settings, client)


ProviderDep = Annotated[Provider | None, Depends(provider_dep)]
UserDep = Annotated[CurrentUser, Depends(current_user)]
SupabaseDep = Annotated[Supabase, Depends(get_supabase)]


async def prefs_of(supabase: Supabase, user: CurrentUser) -> dict[str, bool]:
    rows = await supabase.select_as_user(
        user.access_token,
        "ai_prefs",
        {"user_id": f"eq.{user.id}", "select": "ai_features,never_send_content"},
    )
    return rows[0] if rows else {"ai_features": False, "never_send_content": False}


async def own_provider(supabase: Supabase, user: CurrentUser) -> Provider | None:
    """The student's own AI (change request #11), if they saved a key and chose to use it."""
    rows = await supabase.rpc_rows("get_llm_key", {"p_user": user.id})  # service role only
    if not rows:
        return None
    row = rows[0]
    try:
        return user_provider(supabase.http, row["provider"], row.get("model") or "", row["api_key"])
    except ProviderError as exc:
        raise AiUnavailable(exc.reason) from exc


async def llm_mode(supabase: Supabase, user: CurrentUser) -> str | None:
    """standard | builtin | own_key (decision 0017), or None if the student never chose."""
    rows = await supabase.select_as_user(
        user.access_token, "llm_settings", {"user_id": f"eq.{user.id}", "select": "mode"}
    )
    return str(rows[0]["mode"]) if rows else None


BUILTIN_NOT_READY = (
    "StudyPilot's built-in AI is not set up on this server yet. "
    "You can use your own key in Settings."
)


async def choose_provider(
    supabase: Supabase, user: CurrentUser, server: Provider | None, own_content: bool
) -> Provider | None:
    """Which AI answers this student (decision 0017): their own key, else StudyPilot's built-in
    AI if they chose it (or had switched on AI features before). Raises AiUnavailable with a
    reason the UI shows."""
    own = await own_provider(supabase, user)  # only returns a key in own_key mode
    prefs = await prefs_of(supabase, user)
    if own is None:
        mode = await llm_mode(supabase, user)
        # Before #15, "AI features" switched the server AI on; it counts until a choice is made.
        builtin = mode == "builtin" or (mode is None and prefs["ai_features"])
        if not builtin:
            raise AiUnavailable("Choose an AI in Settings to use this")
        if server is None:
            raise AiUnavailable(BUILTIN_NOT_READY)
    if own_content and prefs["never_send_content"]:
        raise AiUnavailable("You chose never to send your own content to AI")
    return own or server


def answer(result: Completion, sources: list[dict[str, Any]] | None = None) -> AiAnswer:
    return AiAnswer(available=True, text=result.text, cached=result.cached, sources=sources or [])


@router.get("/status")
async def status(user: UserDep, supabase: SupabaseDep, provider: ProviderDep) -> AiStatus:
    prefs = await prefs_of(supabase, user)
    try:
        own = await own_provider(supabase, user) is not None
    except AiUnavailable:
        own = True  # a key is saved, even if it can't be used right now
    return AiStatus(
        server=provider is not None,
        mode=await llm_mode(supabase, user) or ("builtin" if prefs["ai_features"] else "standard"),
        own_key=own,
        switched_on=await ai_switched_on(supabase),
        ai_features=prefs["ai_features"],
        never_send_content=prefs["never_send_content"],
    )


class PlanBody(BaseModel):
    plan_id: UUID


@router.post("/plan-explanation")
async def plan_explanation(
    body: PlanBody, user: UserDep, supabase: SupabaseDep, provider: ProviderDep
) -> AiAnswer:
    try:
        provider = await choose_provider(supabase, user, provider, own_content=True)
        start = today_ist()
        tasks = await supabase.select_as_user(
            user.access_token,
            "plan_tasks",
            {
                "plan_id": f"eq.{body.plan_id}",
                "date": f"gte.{start}",
                "and": f"(date.lt.{start + timedelta(days=PLAN_DAYS)})",
                "select": "date,kind,minutes,reason,topic:syllabus_topics(name)",
                "order": "date,kind",
            },
        )
        if not tasks:
            raise HTTPException(status_code=404, detail="No tasks in the next 7 days")
        rows = [{**t, "topic": (t.get("topic") or {}).get("name")} for t in tasks]
        result = await complete(
            supabase, provider, plan_prompt(rows), system=TUTOR, user_id=user.id
        )
    except AiUnavailable as exc:
        return AiAnswer(available=False, reason=exc.reason)
    return answer(result)


class TopicBody(BaseModel):
    topic_id: UUID


@router.post("/topic")
async def explain_topic(
    body: TopicBody, user: UserDep, supabase: SupabaseDep, provider: ProviderDep
) -> AiAnswer:
    try:
        provider = await choose_provider(supabase, user, provider, own_content=False)
        rows = await supabase.select_as_user(
            user.access_token,
            "syllabus_topics",
            {"id": f"eq.{body.topic_id}", "select": "name,keywords,unit:syllabus_units(title)"},
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Topic not found")
        topic = rows[0]
        prompt = topic_prompt(topic["name"], topic["unit"]["title"], topic.get("keywords") or [])
        result = await complete(supabase, provider, prompt, system=TUTOR, user_id=user.id)
    except AiUnavailable as exc:
        return AiAnswer(available=False, reason=exc.reason)
    return answer(result)


class SearchBody(BaseModel):
    q: str = Field(min_length=2, max_length=200)
    subject_id: UUID | None = None


@router.post("/search-answer")
async def search_answer(
    body: SearchBody, user: UserDep, supabase: SupabaseDep, provider: ProviderDep
) -> AiAnswer:
    try:
        provider = await choose_provider(supabase, user, provider, own_content=False)
        # Retrieval runs as the student, so private papers/notes of others never get in.
        sources = await supabase.rpc_as_user(
            user.access_token,
            "search_content",
            {
                "p_query": body.q.strip(),
                "p_query_embedding": None,
                "p_subject_id": str(body.subject_id) if body.subject_id else None,
                "p_unit_no": None,
                "p_types": ["question", "note", "topic"],
                "p_limit": MAX_SOURCES,
            },
        )
        if not sources:
            return AiAnswer(available=True, text=NOT_FOUND)
        prompt = search_prompt(body.q.strip(), sources)
        result = await complete(supabase, provider, prompt, system=GROUNDED, user_id=user.id)
    except AiUnavailable as exc:
        return AiAnswer(available=False, reason=exc.reason)
    return answer(result, sources)


class ExampleBody(BaseModel):
    question_id: UUID
    guide: str = Field(default="", max_length=600)  # the web app's answer-guide steps


@router.post("/example-answer")
async def example_answer(
    body: ExampleBody, user: UserDep, supabase: SupabaseDep, provider: ProviderDep
) -> AiAnswer:
    try:
        provider = await choose_provider(supabase, user, provider, own_content=False)
        rows = await supabase.select_as_user(
            user.access_token, "questions", {"id": f"eq.{body.question_id}", "select": "text,marks"}
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Question not found")
        prompt = example_answer_prompt(rows[0]["text"], rows[0]["marks"], body.guide)
        result = await complete(
            supabase, provider, prompt, system=TUTOR, user_id=user.id, max_tokens=1500
        )
    except AiUnavailable as exc:
        return AiAnswer(available=False, reason=exc.reason)
    return answer(result)


class NotesAnswerBody(BaseModel):
    question_id: UUID
    note_id: UUID


MAX_NOTE_PAGES = 3
PAGE_CHARS = 2500


async def answer_pages(
    supabase: Supabase, user: CurrentUser, note_id: UUID, question: dict[str, Any]
) -> list[dict[str, Any]]:
    """The note pages that answer a question (as the student, so only readable notes): the
    full-text matches, else the pages tagged to the question's topic."""
    token = user.access_token
    matches = await supabase.rpc_as_user(
        token,
        "note_pages_for_questions",
        {"p_note": str(note_id), "p_questions": [question["id"]]},
    )
    params = {"note_id": f"eq.{note_id}", "select": "page_no,text", "order": "page_no"}
    if matches:
        numbers = ",".join(str(m["page_no"]) for m in matches)
        params["page_no"] = f"in.({numbers})"
    elif question.get("topic_id"):
        params["topic_id"] = f"eq.{question['topic_id']}"
        params["limit"] = str(MAX_NOTE_PAGES)
    else:
        return []
    return await supabase.select_as_user(token, "note_pages", params)


@router.post("/notes-answer")
async def notes_answer(
    body: NotesAnswerBody, user: UserDep, supabase: SupabaseDep, provider: ProviderDep
) -> AiAnswer:
    """Change request #22: answer a past question from the student's chosen notes PDF."""
    try:
        # The pages may be the student's own notes, so "never send my content" applies.
        provider = await choose_provider(supabase, user, provider, own_content=True)
        rows = await supabase.select_as_user(
            user.access_token,
            "questions",
            {"id": f"eq.{body.question_id}", "select": "id,text,marks,topic_id"},
        )
        if not rows:
            raise HTTPException(status_code=404, detail="Question not found")
        question = rows[0]
        question.setdefault("id", str(body.question_id))
        pages = await answer_pages(supabase, user, body.note_id, question)
        if not pages:
            return AiAnswer(available=True, text=NOT_FOUND)
        sources = [
            {"kind": "note", "source": f"page {p['page_no']}", "snippet": p["text"][:PAGE_CHARS]}
            for p in pages[:MAX_NOTE_PAGES]
        ]
        prompt = notes_answer_prompt(question["text"], question.get("marks"), sources)
        result = await complete(
            supabase, provider, prompt, system=GROUNDED, user_id=user.id, max_tokens=1500
        )
    except AiUnavailable as exc:
        return AiAnswer(available=False, reason=exc.reason)
    return answer(result, [{**s, "snippet": s["snippet"][:160]} for s in sources])
