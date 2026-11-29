from app.analysis.pool import (
    SYLLABUS_ONLY_MESSAGE,
    CandidatePaper,
    SimilarSubject,
    Student,
    choose_pool,
    syllabus_overlap,
    usable_by,
)

SUBJECT = "bcs501"
ME = Student("me", "college-a")


def paper(
    id_,
    year=2024,
    visibility="shared",
    uploader="other",
    college="college-b",
    subject=SUBJECT,
    linked=(),
):
    return CandidatePaper(id_, subject, year, visibility, uploader, college, frozenset(linked))


def pool(papers, similar=(), min_papers=3):
    return choose_pool(ME, SUBJECT, "VTU", list(papers), list(similar), min_papers)


def test_own_papers_come_first_and_can_be_private():
    choice = pool([paper("p1", uploader="me", visibility="private"), paper("p2", uploader="me"),
                   paper("p3", uploader="me"), paper("x", college="college-a")])  # fmt: skip
    assert choice.level_name == "own"
    assert choice.paper_ids == ["p1", "p2", "p3"]
    assert choice.message == "Based on 3 papers from your uploads (2024)"


def test_a_duplicate_upload_counts_as_your_own():
    p = paper("p1", visibility="private", uploader="someone", linked={"me"})
    assert usable_by(p, ME)


def test_college_level_adds_classmates_shared_papers():
    choice = pool(
        [
            paper("mine", uploader="me", year=2023),
            paper("c1", college="college-a", year=2024),
            paper("c2", college="college-a", year=2025),
            paper("u1", college="college-b"),
        ]
    )
    assert choice.level_name == "college"
    assert choice.paper_ids == ["c1", "c2", "mine"]
    assert choice.message == "Based on 3 papers from your college (2023–2025)"


def test_university_level_for_a_brand_new_student():
    choice = pool([paper(f"u{i}", year=2021 + i) for i in range(5)])
    assert choice.level_name == "university"
    assert len(choice.paper_ids) == 5
    assert choice.message == "Based on 5 papers from VTU (2021–2025)"


def test_privacy_other_students_private_papers_are_never_used():
    secret = paper("secret", visibility="private", uploader="classmate", college="college-a")
    choice = pool([secret, paper("u1"), paper("u2"), paper("u3")])
    assert "secret" not in choice.paper_ids
    assert not usable_by(secret, ME)
    assert pool([secret]).level_name == "syllabus"


def test_fewer_than_enough_papers_still_uses_what_there_is():
    choice = pool([paper("c1", college="college-a")])
    assert (choice.level_name, choice.paper_ids) == ("college", ["c1"])
    assert choice.message == "Based on 1 paper from your college (2024)"


def test_approximate_match_from_a_similar_subject_elsewhere():
    other = paper("o1", subject="xyz-se", year=2022)
    similar = [SimilarSubject("xyz-se", "XYZ University CS503", 0.72)]
    choice = pool([other], similar)
    assert (choice.level_name, choice.approximate, choice.paper_ids) == (
        "approximate",
        True,
        ["o1"],
    )
    assert (
        choice.message
        == "Approximate match: 1 papers from XYZ University CS503 (topic overlap 72%)"
    )


def test_low_overlap_subjects_are_not_used():
    choice = pool(
        [paper("o1", subject="xyz-maths")], [SimilarSubject("xyz-maths", "XYZ MA101", 0.2)]
    )
    assert choice.level_name == "syllabus"


def test_private_papers_of_other_subjects_are_never_used():
    secret = paper("o1", subject="xyz-se", visibility="private")
    assert pool([secret], [SimilarSubject("xyz-se", "XYZ CS503", 0.9)]).level_name == "syllabus"


def test_nothing_found_means_syllabus_only():
    choice = pool([])
    assert (choice.level, choice.paper_ids, choice.message) == (5, [], SYLLABUS_ONLY_MESSAGE)


def test_syllabus_overlap():
    se = ["Waterfall model", "Requirements engineering", "Agile process", "COCOMO estimation"]
    similar = ["Waterfall and spiral model", "Requirements engineering", "Agile process models"]
    maths = ["Matrices", "Differential equations", "Laplace transform"]
    assert syllabus_overlap(se, similar) > 0.5
    assert syllabus_overlap(se, maths) == 0.0
    assert syllabus_overlap(se, []) == 0.0
