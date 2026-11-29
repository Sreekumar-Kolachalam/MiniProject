"""Question-paper formats, one module per university.

To add a university, add `formats/<name>.py` with UNIVERSITY, MAIN_QUESTION_TOTAL,
PATTERNS and split_questions(text), then register it in FORMATS below.
"""

from types import ModuleType

from . import vtu

FORMATS: dict[str, ModuleType] = {vtu.UNIVERSITY: vtu}


def get_format(university_short_name: str) -> ModuleType | None:
    return FORMATS.get(university_short_name.upper())
