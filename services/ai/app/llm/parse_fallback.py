"""When the regex splitter's result fails validation, ask the model once for JSON questions.

The answer is checked with pydantic and then with the same `validate()` as regex output, so
the model can never make a paper pass that the checks would fail.
"""

import json
import re

from pydantic import BaseModel, Field, ValidationError

from ..ingest.formats.vtu import or_group
from ..ingest.models import ParsedQuestion
from ..ingest.validate import validate
from ..supabase import Supabase
from .client import AiUnavailable, complete
from .prompts import PARSER, parse_prompt
from .providers import Provider

MAX_PAPER_CHARS = 20_000


class LlmQuestion(BaseModel):
    module: int = Field(ge=1, le=10)
    q_no: int = Field(ge=1, le=20)
    part: str = Field(default="", max_length=2)
    marks: int | None = Field(default=None, ge=1, le=20)
    text: str = Field(min_length=3, max_length=2000)


class LlmPaper(BaseModel):
    questions: list[LlmQuestion] = Field(min_length=1, max_length=80)


def read_json(text: str) -> LlmPaper | None:
    """The model's JSON (also inside a ``` block), or None when it isn't valid."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return None
    try:
        return LlmPaper.model_validate(json.loads(match.group(0)))
    except (ValueError, ValidationError):
        return None


def to_questions(paper: LlmPaper) -> list[ParsedQuestion]:
    """VTU questions come in OR pairs (Q1/Q2, Q3/Q4, ...), as in the regex splitter."""
    return [
        ParsedQuestion(
            module=q.module,
            q_no=q.q_no,
            part=q.part.strip().lower(),
            marks=q.marks,
            text=q.text.strip(),
            or_group=or_group(q.q_no),
            is_or_alternative=True,
        )
        for q in paper.questions
    ]


async def llm_parse(
    supabase: Supabase, provider: Provider | None, text: str, main_total: int
) -> list[ParsedQuestion] | None:
    """Questions that pass validation, or None (the paper then stays in review)."""
    try:
        reply = await complete(
            supabase,
            provider,
            parse_prompt(text[:MAX_PAPER_CHARS], main_total),
            system=PARSER,
            user_id=None,
            max_tokens=8000,
        )
    except AiUnavailable:
        return None
    paper = read_json(reply.text)
    if paper is None:
        return None
    questions = to_questions(paper)
    return questions if not validate(questions, main_total) else None
