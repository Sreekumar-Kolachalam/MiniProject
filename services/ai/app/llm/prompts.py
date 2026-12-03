"""Prompt builders. Inputs are syllabus, question, note and plan text only, never profile data."""

from collections.abc import Sequence
from typing import Any

TUTOR = (
    "You help Indian engineering students (VTU) prepare for university exams. "
    "Write plainly, in short sentences, for a student who is new to the topic."
)
GROUNDED = (
    TUTOR + " Answer ONLY from the numbered sources given. Cite every claim with its source "
    "number in square brackets, like [1]. If the sources do not answer the question, reply "
    "exactly: I don't know from the available sources."
)
PARSER = (
    "You turn the text of an exam question paper into JSON. Copy question text exactly; never "
    "invent questions or marks. Reply with JSON only."
)
NOT_FOUND = "I don't know from the available sources."


def plan_prompt(tasks: Sequence[dict[str, Any]]) -> str:
    lines = [
        f"- {t['date']}: {t['kind']} {t.get('topic') or ''} ({t['minutes']} min)."
        f" Why: {t['reason']}"
        for t in tasks
    ]
    return (
        "Here is my study plan for the next days, with the planner's reason for each task:\n"
        + "\n".join(lines)
        + "\n\nIn 4-6 friendly sentences, explain what I'm doing this week and why, "
        "and give one tip for staying on track. Do not change the plan."
    )


def topic_prompt(topic: str, unit: str, keywords: Sequence[str]) -> str:
    hint = f" Key words: {', '.join(keywords)}." if keywords else ""
    return (
        f"Explain the topic '{topic}' (from the module '{unit}') simply.{hint}\n"
        "Use: a one-line definition, 3-5 key points, one everyday example, and one line on "
        "how it is usually asked in exams. Under 200 words."
    )


def sources_block(sources: Sequence[dict[str, Any]]) -> str:
    parts = []
    for i, s in enumerate(sources, start=1):
        origin = s.get("source") or s.get("kind")
        year = f", {s['year']}" if s.get("year") else ""
        parts.append(f"[{i}] ({origin}{year}) {s.get('title') or ''}: {s.get('snippet') or ''}")
    return "\n".join(parts)


def search_prompt(question: str, sources: Sequence[dict[str, Any]]) -> str:
    return f"Sources:\n{sources_block(sources)}\n\nQuestion: {question}"


def example_answer_prompt(question: str, marks: int | None, guide: str) -> str:
    size = f"a {marks}-mark" if marks else "an"
    return (
        f"Write {size} model answer for this exam question:\n{question}\n\n"
        f"Follow this structure: {guide}\n"
        "Mark where a diagram should go with [Diagram: ...]. Keep it to the length a student "
        "could write in the exam."
    )


def notes_answer_prompt(question: str, marks: int | None, pages: Sequence[dict[str, Any]]) -> str:
    """Change request #22: an exam answer written only from the student's chosen notes pages."""
    size = f"a {marks}-mark" if marks else "an"
    return (
        f"Sources (pages of my notes):\n{sources_block(pages)}\n\n"
        f"Write {size} exam answer to this question using only these pages:\n{question}\n"
        "Cite the page source for every point, like [1]. Mark where a diagram should go with "
        "[Diagram: ...]. Keep it to the length a student could write in the exam."
    )


def parse_prompt(text: str, main_total: int) -> str:
    return (
        "Split this question paper into sub-questions. Reply with JSON of the form "
        '{"questions": [{"module": 1, "q_no": 1, "part": "a", "marks": 10, "text": "..."}]}. '
        f'Each main question is worth {main_total} marks in total. Use part "" when a '
        "question has no sub-parts.\n\nPaper text:\n" + text
    )
