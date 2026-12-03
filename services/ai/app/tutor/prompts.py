"""Tutor prompts (change request #14). The level comes from the learner model (#13); only topic,
question and chat text plus that level go to the model, never profile data."""

import re
from collections.abc import Sequence

from ..llm.prompts import TUTOR

LEVEL_STYLE = {
    "starting": (
        "The student is just starting this topic. Use very simple words and short sentences, "
        "one idea at a time, an everyday analogy, and a tiny worked example. Explain every "
        "technical term the first time you use it."
    ),
    "getting_there": (
        "The student knows the basics. Explain clearly with the correct technical terms, "
        "describe a labelled diagram in words where it helps, and give one exam-style example."
    ),
    "exam_ready": (
        "The student knows this topic well. Be brief and exam-focused: the key points, how "
        "marks are usually given, common mistakes, and one tricky case."
    ),
}
SLOW_PACE_STYLE = "They take longer than most, so go step by step and don't rush."

TUTOR_SYSTEM = (
    TUTOR + " You are a patient tutor. Teach so the student understands; don't just give text to "
    "copy. Never call the student weak or slow, and never mention their level or scores. Keep "
    "replies under 250 words unless you are writing an exam answer. End most replies with ONE "
    "short question that checks understanding, on its own line starting with 'Check:'. When the "
    "student's message answers your previous check question, start your reply with exactly one "
    "tag: [CORRECT], [PARTLY] or [WRONG]. After [WRONG] or [PARTLY], explain it again in a "
    "different way (a new analogy or smaller steps) and ask a new check question. After "
    "[CORRECT], go one step deeper."
)

CHECK_TAG = re.compile(r"^\s*\[(CORRECT|PARTLY|WRONG)\]\s*", re.IGNORECASE)
CHECK_SCORE = {"CORRECT": 2, "PARTLY": 1, "WRONG": 0}  # out of 2
WORDS_PER_MARK = 40
HISTORY_TURNS = 10


def style_for(level: str, slow: bool) -> str:
    style = LEVEL_STYLE.get(level, LEVEL_STYLE["getting_there"])
    return f"{style} {SLOW_PACE_STYLE}" if slow else style


def answer_length(marks: int | None) -> int:
    """Roughly how many words an exam answer of this size needs (VTU: 4-10 marks)."""
    return max(marks or 5, 2) * WORDS_PER_MARK


def explain_question_prompt(
    question: str, marks: int | None, topic: str, unit: str, level: str, slow: bool
) -> str:
    size = f"{marks} marks" if marks else "marks not given"
    return (
        f"Exam question ({size}): {question}\n"
        f"Syllabus topic: {topic} (module: {unit})\n"
        f"How to teach this student: {style_for(level, slow)}\n\n"
        "Reply in three parts with exactly these headings:\n"
        "## Exam answer\n"
        f"An answer a student could write in the exam, about {answer_length(marks)} words, "
        "with headings or points as examiners expect. Mark diagrams with [Diagram: ...].\n"
        "## Understand it\n"
        "Explain the idea behind the answer, taught the way described above.\n"
        "## Check\n"
        "One short question to check understanding, on a line starting with 'Check:'."
    )


def chat_prompt(
    subject: str,
    topic: str | None,
    level: str,
    slow: bool,
    history: Sequence[tuple[str, str]],
    message: str,
) -> str:
    about = f"Subject: {subject}." + (f" Topic: {topic}." if topic else "")
    lines = [f"{'Student' if role == 'student' else 'Tutor'}: {text}" for role, text in history]
    lines.append(f"Student: {message}")
    return (
        f"{about}\nHow to teach this student: {style_for(level, slow)}\n\n"
        "The conversation so far:\n" + "\n".join(lines) + "\n\nReply as the tutor."
    )


def read_check(reply: str) -> tuple[str, int | None]:
    """Strip the [CORRECT]/[PARTLY]/[WRONG] tag. Returns (text, score out of 2 or None)."""
    match = CHECK_TAG.match(reply)
    if not match:
        return reply.strip(), None
    return reply[match.end() :].strip(), CHECK_SCORE[match.group(1).upper()]
