import json
from pathlib import Path

import pytest

from app.tagging.tagger import REVIEW_BELOW, Tagger, Topic
from app.tagging.text import normalize, phrase

FIXTURE = Path(__file__).parent / "fixtures" / "bcs501_topics.json"


def bcs501() -> list[Topic]:
    return [
        Topic(
            r["name"],
            f"unit-{r['unit_no']}",
            r["unit_no"],
            r["unit_title"],
            r["name"],
            tuple(r["keywords"]),
        )
        for r in json.loads(FIXTURE.read_text())
    ]


TOPICS = [
    Topic("waterfall", "u1", 1, "Process Models", "Waterfall model"),
    Topic("spiral", "u1", 1, "Process Models", "Evolutionary process models", ("spiral",)),
    Topic("usecase", "u2", 2, "Requirements Modeling", "Developing use cases", ("use case",)),
    Topic("cocomo", "u5", 5, "Project Estimation", "Empirical Estimation Models", ("cocomo",)),
    Topic("quality-models", "u5", 5, "Software Quality", "Software quality models", ("mccall",)),
]


class FakeEmbedder:
    """Puts each text on an axis by the first matching word; unknown text on its own axis."""

    AXES = [("waterfall",), ("spiral",), ("use case",), ("estimation", "effort"), ("quality",)]

    def encode(self, texts: list[str]) -> list[list[float]]:
        out = []
        for text in texts:
            v = [0.0] * (len(self.AXES) + 1)
            lower = text.lower()
            hit = next(
                (i for i, words in enumerate(self.AXES) if any(w in lower for w in words)),
                len(self.AXES),
            )
            v[hit] = 1.0
            out.append(v)
        return out


def test_normalize_and_phrase():
    assert normalize("Requirements' Modelling-Tools") == "requirement modeling tool"
    assert phrase("The waterfall model of") == "waterfall model"


def test_keyword_match_picks_the_topic():
    r = Tagger(TOPICS).tag("Explain COCOMO II model.", module_hint=5)
    assert (r.topic_id, r.unit_id, r.method) == ("cocomo", "u5", "keyword")
    assert r.confidence >= REVIEW_BELOW and not r.needs_review
    assert r.matched == "cocomo"


def test_module_hint_breaks_a_cross_unit_tie():
    topics = [
        Topic("a", "u1", 1, "One", "Alpha", ("prototype",)),
        Topic("b", "u2", 2, "Two", "Beta", ("prototype",)),
    ]
    assert Tagger(topics).tag("Explain the prototype.", module_hint=2).topic_id == "b"


def test_a_clearly_better_match_in_another_unit_wins_over_the_hint():
    r = Tagger(TOPICS).tag("Explain the COCOMO estimation model", module_hint=1)
    assert r.topic_id == "cocomo"
    assert r.unit_id == "u5"


def test_disagreeing_with_the_printed_module_lowers_confidence():
    tagger = Tagger(TOPICS)
    agree = tagger.tag("Explain COCOMO II model.", module_hint=5)
    disagree = tagger.tag("Explain COCOMO II model.", module_hint=1)
    assert disagree.confidence < agree.confidence


def test_tfidf_is_used_when_no_keyword_matches():
    r = Tagger(TOPICS).tag(
        "Describe the empirical models used for estimating effort.", module_hint=5
    )
    assert (r.method, r.topic_id) == ("tfidf", "cocomo")


def test_embedding_is_used_when_keywords_and_tfidf_fail():
    # shares no words with any topic, so only the (fake) meaning-based stage can place it
    r = Tagger(TOPICS, FakeEmbedder()).tag("How much effort will this take?", module_hint=None)
    assert (r.method, r.topic_id) == ("embedding", "cocomo")
    assert r.embedding is not None and len(r.embedding) == 6


def test_nothing_confident_goes_to_review_with_the_hinted_unit():
    r = Tagger(TOPICS, FakeEmbedder()).tag("Write short notes on zebras.", module_hint=2)
    assert r.topic_id is None
    assert r.unit_id == "u2"
    assert (r.method, r.needs_review) == ("unclassified", True)
    assert r.embedding is not None  # stored even when unclassified


def test_without_embedder_there_is_no_embedding():
    assert Tagger(TOPICS).tag("Explain COCOMO II model.").embedding is None


def test_a_subject_without_topics_is_an_error():
    with pytest.raises(ValueError):
        Tagger([])


@pytest.mark.parametrize(
    ("text", "module", "topic"),
    [
        ("Explain COCOMO II model.", 5, "Empirical Estimation Models"),
        ("Explain SCRUM with a neat diagram.", 3, "Other Agile Process Models"),
        (
            "Explain Boehm Spiral process model with a neat diagram.",
            1,
            "Evolutionary process models",
        ),
        ("Explain McCall's quality model.", 5, "Software quality models"),
        ("Explain QFD in requirement elicitation.", 2, "Eliciting Requirements"),
    ],
)
def test_real_bcs501_examples(text: str, module: int, topic: str):
    assert Tagger(bcs501()).tag(text, module).topic_id == topic
