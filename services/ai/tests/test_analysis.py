import pandas as pd

from app.analysis.compute import (
    SyllabusTopic,
    basis,
    paper_columns,
    paper_totals,
    paper_weight,
    topic_paper_matrix,
    topic_table,
    unit_table,
)
from app.analysis.repeats import Q, find_repeats
from app.analysis.trends import topic_trends

SYLLABUS = [
    SyllabusTopic("cocomo", "Empirical Estimation Models", 5),
    SyllabusTopic("scrum", "Other Agile Process Models", 3),
    SyllabusTopic("myths", "Software Myths", 1),
]


def q(paper, q_no, marks, topic, unit, year=2024, order=0, weight=1.0, part="a", group=True):
    first = q_no if q_no % 2 else q_no - 1
    return {
        "paper_id": paper, "year": year, "order": order, "weight": weight, "q_no": q_no,
        "part": part, "marks": marks, "or_group": f"Q{first}/Q{first + 1}" if group else None,
        "topic_id": topic, "unit_no": unit, "text": f"{topic} question",
    }  # fmt: skip


def full_paper(paper: str, year: int, order: int, topics: tuple[str, str]) -> list[dict]:
    """A VTU-shaped paper: 5 modules, each Q(2m-1) OR Q(2m), 2 parts x 10 marks."""
    rows = []
    for m in range(1, 6):
        for q_no in (2 * m - 1, 2 * m):
            for part in ("a", "b"):
                topic = topics[0] if (m == 5 and q_no % 2) else topics[1] if m == 3 else None
                rows.append(q(paper, q_no, 10, topic, m, year, order, part=part))
    return rows


def frame(rows: list[dict]) -> pd.DataFrame:
    return pd.DataFrame(rows)


def test_a_full_vtu_paper_totals_100_not_200():
    df = frame(full_paper("p1", 2024, 1, ("cocomo", "scrum")))
    assert df["marks"].sum() == 200  # what the prototype counted
    assert paper_totals(df) == {"p1": 100.0}


def test_or_choice_marks_are_averaged_across_the_two_sides():
    # Q9 (both parts COCOMO, 20 marks) OR Q10 (nothing tagged): COCOMO is worth 10 per paper
    df = frame([q("p1", 9, 10, "cocomo", 5, part="a"), q("p1", 9, 10, "cocomo", 5, part="b"),
                q("p1", 10, 20, None, 5)])  # fmt: skip
    cocomo = next(r for r in topic_table(df, SYLLABUS) if r["topic_id"] == "cocomo")
    assert cocomo["marks_per_paper"] == 10.0


def test_questions_outside_or_groups_count_fully():
    df = frame([q("p1", 1, 15, "myths", 1, group=False)])
    assert paper_totals(df) == {"p1": 15.0}


def test_topic_frequency_and_last_n():
    rows = full_paper("p1", 2021, 1, ("cocomo", "scrum"))
    rows += full_paper("p2", 2022, 2, ("cocomo", "cocomo"))
    rows += full_paper("p3", 2023, 3, ("cocomo", "scrum"))
    table = {r["topic_id"]: r for r in topic_table(frame(rows), SYLLABUS, last_n=2)}
    assert (
        table["cocomo"]["papers"],
        table["cocomo"]["paper_share"],
        table["cocomo"]["in_last_n"],
    ) == (3, 1.0, 2)
    assert table["scrum"]["papers"] == 2
    assert table["myths"]["papers"] == 0  # topics never asked are still listed
    # p1, p3: one OR side of module 5 (20 marks / 2 sides = 10); p2 also has both sides of
    # module 3 (40 / 2 = 20), so 30. Average over 3 papers = 50 / 3.
    assert table["cocomo"]["marks_per_paper"] == round(50 / 3, 2)


def test_topics_are_sorted_most_important_first():
    rows = full_paper("p1", 2024, 1, ("cocomo", "scrum"))
    names = [r["topic_id"] for r in topic_table(frame(rows), SYLLABUS)]
    assert names[0] == "scrum"  # 2 x 20 marks on both sides of module 3 = 20 per paper


def test_old_scheme_papers_count_half():
    assert paper_weight(None, 2022) == 1.0
    assert paper_weight(2022, 2022) == 1.0
    assert paper_weight(2018, 2022) == 0.5
    rows = full_paper("new", 2024, 2, ("cocomo", "scrum"))
    rows += [{**r, "weight": 0.5} for r in full_paper("old", 2019, 1, ("myths", "myths"))]
    table = {r["topic_id"]: r for r in topic_table(frame(rows), SYLLABUS)}
    assert table["cocomo"]["paper_share"] == round(1 / 1.5, 3)


def test_unit_table_and_basis():
    df = frame(
        full_paper("p1", 2024, 1, ("cocomo", "scrum"))
        + full_paper("p2", 2025, 2, ("cocomo", "scrum"))
    )
    units = {u["unit_no"]: u for u in unit_table(df, [1, 2, 3, 4, 5])}
    assert sum(u["marks_per_paper"] for u in units.values()) == 100.0
    assert units[3]["marks_per_paper"] == 20.0
    summary = basis(df, {"p1": "regular", "p2": "makeup"})
    assert summary["papers"] == 2 and summary["years"] == [2024, 2025]
    assert summary["sources"] == {"regular": 1, "makeup": 1}
    assert summary["old_scheme_papers"] == 0


def test_repeats_cluster_reworded_questions_across_papers():
    qs = [
        Q("a", "p1", 2023, "Explain COCOMO II model.", "cocomo"),
        Q("b", "p2", 2024, "Explain the COCOMO II model", "cocomo"),
        Q("c", "p3", 2025, "Explain COCOMO-II model with an example.", "cocomo"),
        Q("d", "p1", 2023, "Explain SCRUM.", "scrum"),
        Q("e", "p1", 2023, "Explain SCRUM with a diagram."),  # same paper: not a repeat
    ]
    clusters = find_repeats(qs)
    assert len(clusters) == 1
    assert clusters[0]["times_asked"] == 3
    assert clusters[0]["years"] == [2023, 2024, 2025]
    assert clusters[0]["topic_id"] == "cocomo"


def test_repeats_can_use_embeddings_for_rewording():
    v = (1.0, 0.0)
    qs = [Q("a", "p1", 2023, "Describe effort estimation in detail.", None, v),
          Q("b", "p2", 2024, "How do we predict project cost?", None, v)]  # fmt: skip
    assert find_repeats(qs)[0]["times_asked"] == 2
    assert find_repeats([Q(x.id, x.paper_id, x.year, x.text) for x in qs]) == []


def test_trends():
    rows = []
    for i, topics in enumerate(
        [("myths", "myths"), ("myths", "myths"), ("cocomo", "scrum"), ("cocomo", "scrum")]
    ):
        rows += full_paper(f"p{i}", 2020 + i, i, topics)
    trends = topic_trends(frame(rows), ["cocomo", "myths", "scrum"])
    assert trends == {"cocomo": "rising", "myths": "falling", "scrum": "rising"}
    assert topic_trends(frame(rows[:40]), ["cocomo"]) == {"cocomo": "not enough data"}


def test_heatmap_matrix_counts_each_or_group_once():
    rows = full_paper("p1", 2024, 1, ("cocomo", "scrum")) + full_paper(
        "p2", 2025, 2, ("cocomo", "scrum")
    )
    matrix = topic_paper_matrix(frame(rows))
    assert matrix["cocomo"] == {"p1": 10.0, "p2": 10.0}
    assert matrix["scrum"] == {"p1": 20.0, "p2": 20.0}
    cols = paper_columns(frame(rows), {"p1": "regular", "p2": "makeup"})
    assert [c["label"] for c in cols] == ["2024 regular", "2025 makeup"]


def test_repeats_do_not_chain_unrelated_questions_together():
    """Regression: 'Explain the following: ...' questions used to glue COCOMO, agile and
    quality-model questions into one 'asked 5 times' cluster."""
    qs = [
        Q("c1", "p1", 2025, "Explain COCOMO II model.", "cocomo"),
        Q("c2", "p2", 2026, "Explain the COCOMO II model.", "cocomo"),
        Q(
            "m1",
            "p1",
            2025,
            "Explain the following : i) McCall model ii) Garvin's Quality Dimensions.",
            "quality",
        ),
        Q(
            "m2",
            "p3",
            2025,
            "Explain the following software quality models. "
            "i) Garvin's quality dimensions ii) McCall's Model.",
            "quality",
        ),
        Q(
            "a1",
            "p2",
            2026,
            "Explain the following : i) Adaptive software development ii) SCRUM",
            "agile",
        ),
        Q("x1", "p3", 2025, "Explain the following agile process models.", None),
    ]
    clusters = {frozenset(q["id"] for q in c["questions"]) for c in find_repeats(qs)}
    assert frozenset({"c1", "c2"}) in clusters
    assert frozenset({"m1", "m2"}) in clusters
    assert all(not ({"c1", "c2"} & c and c - {"c1", "c2"}) for c in clusters)  # COCOMO stays alone


def test_questions_on_different_topics_are_never_repeats():
    a = Q("a", "p1", 2024, "Explain the spiral model.", "spiral")
    b = Q("b", "p2", 2025, "Explain the spiral model.", "waterfall")
    assert find_repeats([a, b]) == []
