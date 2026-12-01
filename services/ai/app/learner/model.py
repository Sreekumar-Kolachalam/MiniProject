"""The learner model (change request #13, decision 0017). Formulas only, no AI.

- pace: how long this student takes compared with the plan, from their own check-ins
  (a weighted average of actual / planned minutes, recent sessions count more), 0.5x to 2x.
- difficulty: how long ALL students take on a topic (median ratio from 3+ students), 0.75x to 1.5x.
- mastery: how well the student knows a topic, 0 to 1, from three signals, most reliable last:
  confidence at setup (weight 1), latest "how well do you understand it" (weight 2),
  latest quick-check score (weight 3).
- level: starting (< 40%) / getting there (< 75%) / exam-ready. Drives revision gaps and how
  the AI tutor explains.
"""

from dataclasses import dataclass, field
from datetime import datetime

PACE_MIN, PACE_MAX = 0.5, 2.0
DIFFICULTY_MIN, DIFFICULTY_MAX = 0.75, 1.5
RATIO_MIN, RATIO_MAX = 0.25, 4.0  # one odd session can't swing the average too far
PACE_WEIGHT_NEW = 0.3  # each new session's share of the moving average
MIN_SESSIONS_FOR_PACE = 2
NOTE_THRESHOLD = 0.15  # pace within 15% of the plan is "about right", not worth a note

WEIGHT_CONFIDENCE, WEIGHT_UNDERSTANDING, WEIGHT_CHECK = 1, 2, 3
STARTING_BELOW, READY_FROM = 0.4, 0.75
LEVELS = ("starting", "getting_there", "exam_ready")
LEVEL_LABEL = {
    "starting": "Just starting",
    "getting_there": "Getting there",
    "exam_ready": "Exam-ready",
}
REVISION_GAPS = {  # days after first studying a topic (spaced repetition)
    "starting": (1, 2, 5, 10),
    "getting_there": (1, 3, 7, 14),
    "exam_ready": (2, 7, 14),
}
PACED_KINDS = ("study", "revision")


@dataclass(frozen=True)
class CheckIn:
    topic_id: str | None
    kind: str  # study | revision | pyq
    planned: int
    actual: int
    understanding: int | None  # 1..5, None when skipped
    at: datetime


@dataclass(frozen=True)
class QuickCheck:
    topic_id: str
    score: int
    out_of: int
    at: datetime


@dataclass(frozen=True)
class TopicProgress:
    topic_id: str
    mastery: float | None  # None: nothing known yet
    level: str
    understanding: int | None  # latest rating
    check: tuple[int, int] | None  # latest quick check (score, out of)
    sessions: int  # check-ins on this topic


@dataclass(frozen=True)
class LearnerProfile:
    pace: float
    sessions: int  # check-ins with times, used for the pace
    topics: dict[str, TopicProgress] = field(default_factory=dict)

    def mastery(self) -> dict[str, float]:
        return {t: p.mastery for t, p in self.topics.items() if p.mastery is not None}

    def understanding(self) -> dict[str, int]:
        return {t: p.understanding for t, p in self.topics.items() if p.understanding}


def clamp(value: float, low: float, high: float) -> float:
    return min(max(value, low), high)


def pace_factor(checkins: list[CheckIn]) -> float:
    """Weighted average of actual / planned minutes over study and revision sessions."""
    ratios = [
        clamp(c.actual / c.planned, RATIO_MIN, RATIO_MAX)
        for c in sorted(checkins, key=lambda c: c.at)
        if c.kind in PACED_KINDS and c.planned > 0
    ]
    if len(ratios) < MIN_SESSIONS_FOR_PACE:
        return 1.0
    average = ratios[0]
    for r in ratios[1:]:
        average = (1 - PACE_WEIGHT_NEW) * average + PACE_WEIGHT_NEW * r
    return round(clamp(average, PACE_MIN, PACE_MAX), 2)


def difficulty_factor(ratio: float | None) -> float:
    """All students' median time ratio on a topic, kept within 0.75x-1.5x. Unknown = 1."""
    return 1.0 if ratio is None else round(clamp(ratio, DIFFICULTY_MIN, DIFFICULTY_MAX), 2)


def mastery_score(
    confidence: int | None, understanding: int | None, check: tuple[int, int] | None
) -> float | None:
    parts: list[tuple[float, int]] = []
    if confidence:
        parts.append(((clamp(confidence, 1, 5) - 1) / 4, WEIGHT_CONFIDENCE))
    if understanding:
        parts.append(((clamp(understanding, 1, 5) - 1) / 4, WEIGHT_UNDERSTANDING))
    if check and check[1] > 0:
        parts.append((clamp(check[0] / check[1], 0, 1), WEIGHT_CHECK))
    if not parts:
        return None
    return round(sum(v * w for v, w in parts) / sum(w for _, w in parts), 2)


def level_of(mastery: float | None) -> str:
    if mastery is None or mastery < STARTING_BELOW:
        return "starting"
    return "getting_there" if mastery < READY_FROM else "exam_ready"


def revision_gaps(mastery: float | None) -> tuple[int, ...]:
    """Weaker topics come back sooner and more often; strong ones less often."""
    return REVISION_GAPS["getting_there"] if mastery is None else REVISION_GAPS[level_of(mastery)]


def build_profile(
    confidence: dict[str, int], checkins: list[CheckIn], checks: list[QuickCheck]
) -> LearnerProfile:
    latest_rating: dict[str, int] = {}
    sessions: dict[str, int] = {}
    for c in sorted(checkins, key=lambda c: c.at):
        if c.topic_id:
            sessions[c.topic_id] = sessions.get(c.topic_id, 0) + 1
            if c.understanding:
                latest_rating[c.topic_id] = c.understanding
    latest_check: dict[str, tuple[int, int]] = {}
    for q in sorted(checks, key=lambda q: q.at):
        latest_check[q.topic_id] = (q.score, q.out_of)

    topics = {}
    for topic_id in set(confidence) | set(latest_rating) | set(latest_check) | set(sessions):
        m = mastery_score(
            confidence.get(topic_id), latest_rating.get(topic_id), latest_check.get(topic_id)
        )
        topics[topic_id] = TopicProgress(
            topic_id=topic_id,
            mastery=m,
            level=level_of(m),
            understanding=latest_rating.get(topic_id),
            check=latest_check.get(topic_id),
            sessions=sessions.get(topic_id, 0),
        )
    timed = sum(1 for c in checkins if c.kind in PACED_KINDS)
    return LearnerProfile(pace=pace_factor(checkins), sessions=timed, topics=topics)


def pace_note(pace: float) -> str | None:
    """Plain words for the plan's reasons, or None when the student is on pace."""
    if abs(pace - 1) < NOTE_THRESHOLD:
        return None
    if pace > 1:
        return f"you usually need {pace:.1f}x the planned time, so it has more time"
    return f"you usually finish in {pace:.1f}x the planned time, so it has less time"
