"""The AI tutor (change request #14, decision 0017).

- POST /tutor/explain: one click on an exam question -> an exam answer sized to the marks, an
  explanation at the student's level and a check question; saved as a chat to continue.
- POST /tutor/message: chat about a subject or topic. The tutor checks understanding; its
  verdict on the student's answer ([CORRECT]/[PARTLY]/[WRONG]) is saved as a quick check, so the
  learner model and the plan follow it.
Chats are the student's own rows (RLS). With AI off every answer says why (`available: false`).
"""

from statistics import mean
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..ai import ProviderDep, choose_provider
from ..auth import CurrentUser, current_user, get_supabase
from ..learner.model import LEVEL_LABEL, LearnerProfile, level_of
from ..learner.service import load_profile
from ..llm.client import AiUnavailable, complete
from ..ratelimit import rate_limit
from ..supabase import Supabase
from .prompts import (
    HISTORY_TURNS,
    TUTOR_SYSTEM,
    chat_prompt,
    explain_question_prompt,
    read_check,
)

router = APIRouter(prefix="/tutor", tags=["tutor"])
UserDep = Annotated[CurrentUser, Depends(current_user)]
SupabaseDep = Annotated[Supabase, Depends(get_supabase)]
SLOW_PACE = 1.3
TITLE_LENGTH = 80
EXPLAIN_TOKENS = 1800
CHAT_TOKENS = 900


class TutorReply(BaseModel):
    available: bool
    text: str | None = None
    reason: str | None = None
    chat_id: str | None = None
    level_label: str | None = None
    check: int | None = None  # the tutor's verdict on the student's answer, out of 2


def student_level(profile: LearnerProfile, topic_id: str | None) -> str:
    """The topic's level; without a topic, the average of what the student has checked in on."""
    if topic_id and topic_id in profile.topics:
        return profile.topics[topic_id].level
    known = [p.mastery for p in profile.topics.values() if p.mastery is not None]
    return level_of(mean(known) if known else None)


def title_from(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= TITLE_LENGTH else text[: TITLE_LENGTH - 1].rstrip() + "…"


def one(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    return rows[0] if rows else None


async def save_messages(
    supabase: Supabase, token: str, chat_id: str, messages: list[tuple[str, str]]
) -> None:
    await supabase.insert_as_user(
        token,
        "tutor_messages",
        [{"chat_id": chat_id, "role": role, "content": text} for role, text in messages],
    )


async def new_chat(supabase: Supabase, user: CurrentUser, row: dict[str, Any]) -> dict[str, Any]:
    created = await supabase.insert_as_user(
        user.access_token, "tutor_chats", [{"user_id": user.id, **row}]
    )
    return created[0]


# -- one-click explain -------------------------------------------------------------------------
class ExplainIn(BaseModel):
    question_id: UUID


async def load_question(supabase: Supabase, token: str, question_id: str) -> dict[str, Any]:
    q = one(
        await supabase.select_as_user(
            token,
            "questions",
            {
                "id": f"eq.{question_id}",
                "select": "id,text,marks,topic_id,"
                "topic:syllabus_topics(name,unit:syllabus_units(title,subject_id))",
            },
        )
    )
    if q is None or not q.get("topic"):
        raise HTTPException(status_code=404, detail="Question not found")
    return q


@router.post("/explain", dependencies=[Depends(rate_limit("tutor"))])
async def explain(
    body: ExplainIn, user: UserDep, supabase: SupabaseDep, server: ProviderDep
) -> TutorReply:
    token = user.access_token
    q = await load_question(supabase, token, str(body.question_id))
    topic, unit = q["topic"], q["topic"]["unit"]
    profile = await load_profile(supabase, token)
    level = student_level(profile, q.get("topic_id"))
    existing = one(
        await supabase.select_as_user(
            token,
            "tutor_chats",
            {"question_id": f"eq.{q['id']}", "select": "id", "order": "created_at.desc"},
        )
    )
    if existing:  # explained before: open that chat instead of paying again
        first = one(
            await supabase.select_as_user(
                token,
                "tutor_messages",
                {
                    "chat_id": f"eq.{existing['id']}",
                    "role": "eq.tutor",
                    "select": "content",
                    "order": "created_at",
                    "limit": "1",
                },
            )
        )
        if first:
            return TutorReply(
                available=True,
                text=first["content"],
                chat_id=existing["id"],
                level_label=LEVEL_LABEL[level],
            )
    try:
        provider = await choose_provider(supabase, user, server, own_content=False)
        prompt = explain_question_prompt(
            q["text"], q.get("marks"), topic["name"], unit["title"], level,
            profile.pace >= SLOW_PACE,
        )  # fmt: skip
        result = await complete(
            supabase, provider, prompt, system=TUTOR_SYSTEM, user_id=user.id,
            max_tokens=EXPLAIN_TOKENS,
        )  # fmt: skip
    except AiUnavailable as exc:
        return TutorReply(available=False, reason=exc.reason)
    text, _ = read_check(result.text)
    chat = await new_chat(
        supabase,
        user,
        {
            "subject_id": unit["subject_id"],
            "topic_id": q.get("topic_id"),
            "question_id": q["id"],
            "title": title_from(q["text"]),
        },
    )
    await save_messages(
        supabase,
        token,
        chat["id"],
        [("student", f"Answer and explain: {q['text']}"), ("tutor", text)],
    )
    return TutorReply(available=True, text=text, chat_id=chat["id"], level_label=LEVEL_LABEL[level])


# -- chat ------------------------------------------------------------------------------------------
class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    chat_id: UUID | None = None
    subject_id: UUID | None = None  # for a new chat
    topic_id: UUID | None = None  # for a new chat, optional


async def load_chat(supabase: Supabase, token: str, chat_id: str) -> dict[str, Any]:
    chat = one(
        await supabase.select_as_user(
            token,
            "tutor_chats",
            {
                "id": f"eq.{chat_id}",
                "select": "id,subject_id,topic_id,subject:subjects(code,name),"
                "topic:syllabus_topics(name)",
            },
        )
    )
    if chat is None:
        raise HTTPException(status_code=404, detail="Chat not found")
    return chat


async def history_of(supabase: Supabase, token: str, chat_id: str) -> list[tuple[str, str]]:
    rows = await supabase.select_as_user(
        token,
        "tutor_messages",
        {
            "chat_id": f"eq.{chat_id}",
            "select": "role,content",
            "order": "created_at.desc",
            "limit": str(HISTORY_TURNS),
        },
    )
    return [(r["role"], r["content"]) for r in reversed(rows)]


async def subject_and_topic(
    supabase: Supabase, token: str, subject_id: str, topic_id: str | None
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    subject = one(
        await supabase.select_as_user(
            token, "subjects", {"id": f"eq.{subject_id}", "select": "code,name"}
        )
    )
    if subject is None:
        raise HTTPException(status_code=404, detail="Subject not found")
    topic = None
    if topic_id:
        topic = one(
            await supabase.select_as_user(
                token, "syllabus_topics", {"id": f"eq.{topic_id}", "select": "name"}
            )
        )
        if topic is None:
            raise HTTPException(status_code=404, detail="Topic not found")
    return subject, topic


@router.post("/message", dependencies=[Depends(rate_limit("tutor"))])
async def message(
    body: MessageIn, user: UserDep, supabase: SupabaseDep, server: ProviderDep
) -> TutorReply:
    token = user.access_token
    if body.chat_id:
        chat = await load_chat(supabase, token, str(body.chat_id))
        subject, topic, topic_id = chat["subject"], chat.get("topic"), chat.get("topic_id")
        history = await history_of(supabase, token, chat["id"])
    elif body.subject_id:
        topic_id = str(body.topic_id) if body.topic_id else None
        subject, topic = await subject_and_topic(supabase, token, str(body.subject_id), topic_id)
        chat, history = None, []
    else:
        raise HTTPException(status_code=422, detail="Pick a subject or a chat")

    profile = await load_profile(supabase, token)
    level = student_level(profile, topic_id)
    try:
        provider = await choose_provider(supabase, user, server, own_content=False)
        prompt = chat_prompt(
            f"{subject['code']} {subject['name']}", (topic or {}).get("name"), level,
            profile.pace >= SLOW_PACE, history, body.text.strip(),
        )  # fmt: skip
        result = await complete(
            supabase, provider, prompt, system=TUTOR_SYSTEM, user_id=user.id,
            max_tokens=CHAT_TOKENS,
        )  # fmt: skip
    except AiUnavailable as exc:
        return TutorReply(available=False, reason=exc.reason)

    text, score = read_check(result.text)
    if chat is None:
        chat = await new_chat(
            supabase,
            user,
            {
                "subject_id": str(body.subject_id),
                "topic_id": topic_id,
                "title": title_from(body.text),
            },
        )
    await save_messages(
        supabase, token, chat["id"], [("student", body.text.strip()), ("tutor", text)]
    )
    if score is not None and topic_id:  # the tutor marked the student's answer
        await supabase.insert_as_user(
            token,
            "topic_checks",
            [{"user_id": user.id, "topic_id": topic_id, "score": score, "out_of": 2,
              "source": "tutor"}],
        )  # fmt: skip
    return TutorReply(
        available=True, text=text, chat_id=chat["id"], level_label=LEVEL_LABEL[level], check=score
    )
