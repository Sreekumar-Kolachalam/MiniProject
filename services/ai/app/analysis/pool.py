"""Shared-pool fallback: which papers feed one student's analysis and plan.

Levels, widened until there are at least MIN_PAPERS papers:
  1 own         papers you uploaded (or uploaded again as a duplicate), any visibility
  2 college     shared papers of this subject from students of your college
  3 university  shared papers of this subject from anyone at your university
  4 approximate shared papers of a similar subject at another university
  5 syllabus    nothing found: plan from the syllabus only
Privacy: another student's paper is used only if it is shared. Never a private one.
"""

from dataclasses import dataclass, field

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MIN_PAPERS = 3
OVERLAP_THRESHOLD = 0.5

SYLLABUS_ONLY_MESSAGE = (
    "No past papers yet, so this plan uses the syllabus only. Upload a paper to improve it."
)
LEVEL_NAMES = {1: "own", 2: "college", 3: "university", 4: "approximate", 5: "syllabus"}


@dataclass(frozen=True)
class Student:
    id: str
    college_id: str | None


@dataclass(frozen=True)
class CandidatePaper:
    id: str
    subject_id: str
    year: int
    visibility: str  # shared | private
    uploader_id: str | None
    uploader_college_id: str | None
    linked_user_ids: frozenset[str] = field(default_factory=frozenset)


@dataclass(frozen=True)
class SimilarSubject:
    subject_id: str
    label: str  # e.g. "XYZ University CS501"
    overlap: float  # 0..1


@dataclass
class PoolChoice:
    level: int
    paper_ids: list[str]
    years: list[int]
    approximate: bool = False
    similar: SimilarSubject | None = None
    message: str = ""

    @property
    def level_name(self) -> str:
        return LEVEL_NAMES[self.level]


def is_mine(paper: CandidatePaper, student: Student) -> bool:
    return paper.uploader_id == student.id or student.id in paper.linked_user_ids


def usable_by(paper: CandidatePaper, student: Student) -> bool:
    """The privacy rule: your own papers, or papers their owner chose to share."""
    return is_mine(paper, student) or paper.visibility == "shared"


def choose_pool(
    student: Student,
    subject_id: str,
    university_label: str,
    papers: list[CandidatePaper],
    similar: list[SimilarSubject],
    min_papers: int = MIN_PAPERS,
) -> PoolChoice:
    """Pick papers level by level; papers are assumed processed ('done')."""
    usable = [p for p in papers if usable_by(p, student)]
    here = [p for p in usable if p.subject_id == subject_id]
    levels = [
        (1, [p for p in here if is_mine(p, student)]),
        (
            2,
            [p for p in here if student.college_id and p.uploader_college_id == student.college_id],
        ),
        (3, here),
    ]
    chosen: dict[str, CandidatePaper] = {}
    for level, group in levels:
        chosen.update({p.id: p for p in group})
        if len(chosen) >= min_papers:
            return _choice(level, chosen, university_label)
    if chosen:  # fewer than min_papers in total: use what there is
        return _choice(_narrowest(levels, chosen), chosen, university_label)

    for subject in sorted(similar, key=lambda s: -s.overlap):
        if subject.overlap < OVERLAP_THRESHOLD:
            break
        others = [
            p for p in usable if p.subject_id == subject.subject_id and p.visibility == "shared"
        ]
        if others:
            choice = _choice(4, {p.id: p for p in others}, university_label)
            choice.approximate, choice.similar = True, subject
            choice.message = (
                f"Approximate match: {len(others)} papers from {subject.label} "
                f"(topic overlap {subject.overlap:.0%})"
            )
            return choice
    return PoolChoice(
        level=5,
        paper_ids=[],
        years=[],
        message=SYLLABUS_ONLY_MESSAGE,
    )


def _narrowest(
    levels: list[tuple[int, list[CandidatePaper]]], chosen: dict[str, CandidatePaper]
) -> int:
    """The smallest level whose papers already cover everything chosen."""
    for level, group in levels:
        if {p.id for p in group} >= set(chosen):
            return level
    return 3


def _choice(level: int, chosen: dict[str, CandidatePaper], university_label: str) -> PoolChoice:
    years = sorted({p.year for p in chosen.values()})
    n = len(chosen)
    papers = f"{n} paper{'s' if n != 1 else ''}"
    span = f" ({years[0]}–{years[-1]})" if len(years) > 1 else f" ({years[0]})" if years else ""
    where = {1: "your uploads", 2: "your college", 3: university_label}.get(level, university_label)
    return PoolChoice(level, sorted(chosen), years, message=f"Based on {papers} from {where}{span}")


def syllabus_overlap(topics_a: list[str], topics_b: list[str]) -> float:
    """How similar two syllabi are (TF-IDF cosine of their topic lists), 0..1."""
    if not topics_a or not topics_b:
        return 0.0
    docs = [" ".join(topics_a), " ".join(topics_b)]
    matrix = TfidfVectorizer(stop_words="english", ngram_range=(1, 2)).fit_transform(docs)
    return round(float(cosine_similarity(matrix[0], matrix[1])[0][0]), 3)
