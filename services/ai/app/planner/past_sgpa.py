"""Last semester's SGPA shapes the plan (change request #20). Formulas only, no AI.

The student may type the SGPA of their last semester at sign-up (or on the Grades page). A lower
SGPA gets more time per topic and, below 6, revisions that come back sooner; a higher one a
lighter plan:

    factor = 1 + (7.5 - SGPA) x 0.05, kept between 0.9 and 1.2
    SGPA 9.5 -> x0.9, 7.5 -> x1.0, 5.5 -> x1.1, 3.5 or lower -> x1.2
"""

PIVOT = 7.5  # an SGPA that needs neither more nor less time
STEP = 0.05  # 5% more time per SGPA point below the pivot (less above it)
MIN_FACTOR, MAX_FACTOR = 0.9, 1.2
WEAK_BELOW = 6.0  # below this, revisions use the "starting" spacing


def sgpa_factor(sgpa: float | None) -> float:
    """0.9 .. 1.2: time per topic for this SGPA (1.0 when unknown)."""
    if sgpa is None:
        return 1.0
    return round(min(max(1 + (PIVOT - sgpa) * STEP, MIN_FACTOR), MAX_FACTOR), 3)


def needs_more_revision(sgpa: float | None) -> bool:
    return sgpa is not None and sgpa < WEAK_BELOW


def sgpa_note(sgpa: float | None) -> str | None:
    """Why the plan is longer or lighter, for the task's reason; None when it changes nothing."""
    factor = sgpa_factor(sgpa)
    if sgpa is None or factor == 1.0:
        return None
    change = round(abs(factor - 1) * 100)
    if factor < 1:
        return f"your last SGPA was {sgpa:g}, so {change}% less time"
    extra = " and earlier revisions" if needs_more_revision(sgpa) else ""
    return f"your last SGPA was {sgpa:g}, so {change}% more time{extra}"
