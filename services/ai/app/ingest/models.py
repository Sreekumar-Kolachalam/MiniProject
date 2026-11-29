"""Shared data shapes for the ingestion pipeline."""

from dataclasses import dataclass


@dataclass
class ParsedQuestion:
    """One sub-question (e.g. Q.3 b) as printed in the paper."""

    module: int
    q_no: int
    part: str  # "a", "b", ... or "" when the question has no sub-parts
    marks: int | None
    text: str
    or_group: str | None = None  # e.g. "Q3/Q4": both sides of an OR choice share it
    is_or_alternative: bool = False

    @property
    def qid(self) -> str:
        return f"Q{self.q_no}{self.part}"
