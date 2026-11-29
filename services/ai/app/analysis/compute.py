"""Topic-level analysis of a subject's past papers (pandas only, no LLM).

Input: one row per question with columns
  paper_id, year, order (sort key: older papers first), weight, q_no, marks, or_group,
  topic_id, unit_no, text
VTU lets students answer ONE side of each OR choice (Q1 or Q2), so marks are counted once
per OR group: each side's marks are averaged. A full VTU paper therefore totals 100, not 200.
"""

from dataclasses import dataclass

import pandas as pd

DEFAULT_LAST_N = 5
OLD_SCHEME_WEIGHT = 0.5


@dataclass(frozen=True)
class SyllabusTopic:
    id: str
    name: str
    unit_no: int


def paper_weight(paper_scheme: int | None, subject_scheme: int) -> float:
    """Papers set under an older syllabus scheme count half."""
    return 1.0 if paper_scheme in (None, subject_scheme) else OLD_SCHEME_WEIGHT


def with_effective_marks(questions: pd.DataFrame) -> pd.DataFrame:
    """Add `effective`: marks divided by the number of OR sides in that question's group."""
    df = questions.copy()
    df["marks"] = df["marks"].fillna(0).astype(float)
    grouped = df["or_group"].notna()
    df["sides"] = 1
    if grouped.any():
        df.loc[grouped, "sides"] = (
            df[grouped].groupby(["paper_id", "or_group"])["q_no"].transform("nunique")
        )
    df["effective"] = df["marks"] / df["sides"]
    return df


def paper_totals(questions: pd.DataFrame) -> dict[str, float]:
    """Marks a student actually answers per paper (100 for a full VTU paper)."""
    df = with_effective_marks(questions)
    return {k: round(v, 2) for k, v in df.groupby("paper_id")["effective"].sum().items()}


def _papers(df: pd.DataFrame) -> pd.DataFrame:
    return (
        df.groupby("paper_id")
        .agg(year=("year", "first"), order=("order", "first"), weight=("weight", "first"))
        .sort_values("order")
    )


def topic_table(
    questions: pd.DataFrame, syllabus: list[SyllabusTopic], last_n: int = DEFAULT_LAST_N
) -> list[dict]:
    """One row per syllabus topic (also topics never asked), most important first."""
    df = with_effective_marks(questions)
    papers = _papers(df)
    total_weight = float(papers["weight"].sum()) or 1.0
    recent = set(papers.index[-last_n:])
    rows = []
    for topic in syllabus:
        sub = df[df["topic_id"] == topic.id]
        seen = papers.loc[papers.index.isin(sub["paper_id"].unique())]
        rows.append(
            {
                "topic_id": topic.id,
                "name": topic.name,
                "unit_no": topic.unit_no,
                "papers": int(len(seen)),
                "paper_share": round(float(seen["weight"].sum()) / total_weight, 3),
                "in_last_n": int(len(recent & set(seen.index))),
                "questions": int(len(sub)),
                "marks_per_paper": round(
                    float((sub["effective"] * sub["weight"]).sum()) / total_weight, 2
                ),
            }
        )
    rows.sort(key=lambda r: (-r["marks_per_paper"], -r["papers"], r["name"]))
    return rows


def unit_table(questions: pd.DataFrame, unit_nos: list[int]) -> list[dict]:
    df = with_effective_marks(questions)
    total_weight = float(_papers(df)["weight"].sum()) or 1.0
    out = []
    for unit_no in sorted(unit_nos):
        sub = df[df["unit_no"] == unit_no]
        out.append(
            {
                "unit_no": unit_no,
                "questions": int(len(sub)),
                "marks_per_paper": round(
                    float((sub["effective"] * sub["weight"]).sum()) / total_weight, 2
                ),
            }
        )
    return out


def topic_paper_matrix(questions: pd.DataFrame) -> dict[str, dict[str, float]]:
    """topic_id -> {paper_id: marks it carried in that paper (OR counted once)}, for the heatmap."""
    df = with_effective_marks(questions)
    df = df[df["topic_id"].notna()]
    grouped = df.groupby(["topic_id", "paper_id"])["effective"].sum()
    out: dict[str, dict[str, float]] = {}
    for (topic_id, paper_id), marks in grouped.items():
        out.setdefault(str(topic_id), {})[str(paper_id)] = round(float(marks), 2)
    return out


def paper_columns(questions: pd.DataFrame, exam_types: dict[str, str]) -> list[dict]:
    """Papers in time order, labelled for the heatmap columns."""
    papers = _papers(questions)
    return [
        {"id": pid, "year": int(row["year"]), "exam_type": exam_types.get(pid, ""),
         "label": f"{int(row['year'])} {exam_types.get(pid, '')}".strip()}
        for pid, row in papers.iterrows()
    ]  # fmt: skip


def untagged_count(questions: pd.DataFrame) -> int:
    return int(questions["topic_id"].isna().sum())


def basis(questions: pd.DataFrame, exam_types: dict[str, str]) -> dict:
    """What the analysis is built on, e.g. for 'Based on 5 papers (2024-2026)'."""
    papers = _papers(questions)
    years = sorted(int(y) for y in papers["year"].unique())
    sources: dict[str, int] = {}
    for pid in papers.index:
        kind = exam_types.get(pid, "unknown")
        sources[kind] = sources.get(kind, 0) + 1
    return {
        "papers": int(len(papers)),
        "years": [years[0], years[-1]] if years else [],
        "sources": sources,
        "old_scheme_papers": int((papers["weight"] < 1).sum()),
    }
