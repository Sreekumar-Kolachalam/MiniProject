"""LOCAL DEV ONLY: which past papers to load for each 5th-sem subject (docs/datasets.md).

One copy per subject per exam session, so no exam is counted twice. BCS501's papers are the
committed test fixtures; the others live in the git-ignored dataset/vtu/ folder.
Exam year = the year the exam ended (Dec 2024/Jan 2025 -> 2025).
"""

from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = ROOT / "services" / "ai" / "tests" / "fixtures" / "papers"
DATASET = ROOT / "dataset" / "vtu"

SUBJECTS = {  # code -> subject id (supabase/seed.sql and supabase/catalogue/cse-5th-sem.sql)
    "BCS501": "00000000-0000-0000-0000-000000000004",
    "BCS502": "00000000-0000-0000-0000-000000000005",
    "BCS503": "00000000-0000-0000-0000-000000000006",
    "BCS515C": "00000000-0000-0000-0000-000000000007",
    "BRMK557": "00000000-0000-0000-0000-000000000008",
}


@dataclass(frozen=True)
class Paper:
    code: str
    path: Path
    year: int
    exam_type: str  # model | regular | makeup

    @property
    def name(self) -> str:
        return self.path.stem


# Sessions: (file suffix, exam year, exam type). Each subject lists the one copy chosen per
# session: a typed copy (official, or a college's typed bundle split per subject) beats a scan.
SESSIONS = {
    "dec-2024-jan-2025": (2025, "regular"),
    "june-july-2025": (2025, "regular"),
    "june-july-2025-makeup": (2025, "makeup"),
    "dec-2025-jan-2026": (2026, "regular"),
    "june-july-2026": (2026, "regular"),
}
CHOSEN = {  # code -> {session: source college}
    "BCS501": {"june-july-2026": "klsvdit"},
    "BCS502": {
        "dec-2024-jan-2025": "bgscet",
        "june-july-2025": "acharya",
        "june-july-2025-makeup": "acharya",
        "dec-2025-jan-2026": "bldeacet",
        "june-july-2026": "klsvdit",
    },
    "BCS503": {
        "dec-2024-jan-2025": "bgscet",
        "june-july-2025": "acharya",
        "june-july-2025-makeup": "acharya",
        "dec-2025-jan-2026": "bldeacet",
        "june-july-2026": "klsvdit",
    },
    "BCS515C": {
        "dec-2024-jan-2025": "acharya",
        "june-july-2025": "acharya",
        "june-july-2025-makeup": "acharya",
        "dec-2025-jan-2026": "acharya",
        "june-july-2026": "klsvdit",
    },
    "BRMK557": {
        "dec-2024-jan-2025": "bgscet",
        "june-july-2025": "acharya",
        "june-july-2026": "klsvdit",
    },
}
MODELS = {  # code -> model paper files in dataset/vtu/official/
    "BCS502": ["BCS502-model.pdf"],
    "BCS503": ["BCS503-model.pdf"],
    "BCS515C": ["BCS515C-model-set-1.pdf", "BCS515C-model-set-2.pdf"],
    "BRMK557": ["BRMK557-model-set-1.pdf", "BRMK557-model-set-2.pdf"],
}


def _file(code: str, session: str, college: str) -> Path:
    """'june-july-2025-makeup' + 'acharya' -> june-july-2025-makeup-acharya.pdf."""
    return DATASET / "papers" / code / f"{code}-{session}-{college}.pdf"


def papers() -> list[Paper]:
    out = [
        Paper("BCS501", FIXTURES / "BCS501-model-set-1-paper.pdf", 2024, "model"),
        Paper("BCS501", DATASET / "official" / "BCS501-model-alternate.pdf", 2024, "model"),
        Paper("BCS501", FIXTURES / "BCS501-dec-2024-jan-2025.pdf", 2025, "regular"),
        Paper("BCS501", FIXTURES / "BCS501-june-july-2025.pdf", 2025, "regular"),
        Paper("BCS501", FIXTURES / "BCS501-june-july-2025-makeup.pdf", 2025, "makeup"),
        Paper("BCS501", FIXTURES / "BCS501-dec-2025-jan-2026.pdf", 2026, "regular"),
    ]
    for code, chosen in CHOSEN.items():
        out += [Paper(code, DATASET / "official" / f, 2024, "model") for f in MODELS.get(code, [])]
        for session, college in chosen.items():
            year, exam_type = SESSIONS[session]
            out.append(Paper(code, _file(code, session, college), year, exam_type))
    return out
