"""College assistant (Step 5.1): chunking, the relevance rule, answers and the endpoint."""

import asyncio
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.ai import provider_dep
from app.assistant.answer import (
    IDK,
    Hit,
    best_sentences,
    coverage,
    dont_know,
    is_relevant,
    key_words,
    sentences,
    who_to_ask,
)
from app.assistant.chunking import split_chunks
from app.assistant.service import ask, ingest_kb_document
from app.llm.prompts import NOT_FOUND

from .fake_supabase import GOOD_TOKEN, FakeSupabase
from .test_llm import FakeProvider

AUTH = {"Authorization": f"Bearer {GOOD_TOKEN}"}
COLLEGE = "00000000-0000-0000-0000-000000000002"
PRINCIPAL = {
    "kind": "document",
    "title": "About the institute",
    "text": "The principal of the institute is Dr. Meera Rao. The college office opens at 9:30 AM.",
    "source_url": "https://demo.example/about",
    "last_updated": "2026-07-01",
    "similarity": 0.3,
}


def hit(text: str, similarity: float = 0.0, title: str = "Doc") -> Hit:
    return Hit("document", title, text, None, "2026-01-01", similarity)


# -- rules ------------------------------------------------------------------------


def test_key_words_drop_question_words() -> None:
    assert key_words("Who is the principal of the college?") == ["principal"]
    assert key_words("When does the library open on Saturday?") == ["library", "open", "saturday"]


def test_coverage_folds_plurals() -> None:
    assert coverage("How many books can I borrow?", "Students can borrow 4 book titles") == 1.0
    assert coverage("What is the Wi-Fi password?", "The library has computers") == 0.0


def test_relevance_needs_half_the_key_words_or_a_close_embedding() -> None:
    assert is_relevant("Who is the principal?", hit("The principal is Dr. Rao."))
    assert not is_relevant("What is the Wi-Fi password?", hit("Library hours are 9 to 5."))
    assert is_relevant("Who heads the institute?", hit("The principal is Dr. Rao.", similarity=0.7))


def test_sentences_keep_titles_with_names() -> None:
    assert sentences("The principal is Dr. Meera Rao. Next.") == [
        "The principal is Dr. Meera Rao.",
        "Next.",
    ]


def test_best_sentence_is_the_one_that_answers() -> None:
    text = (
        "The library is in Block A. It is open from 9:00 AM to 1:00 PM on Saturdays. Fines apply."
    )
    assert "9:00 AM to 1:00 PM" in best_sentences("When does the library open on Saturday?", text)


def test_unknowns_say_who_to_ask() -> None:
    assert who_to_ask("When is my revaluation result?") == "the exam section"
    assert who_to_ask("How do I pay the fees?") == "the accounts office"
    assert (
        dont_know("Where do I park?") == f"{IDK} Please ask the college office or your class rep."
    )


def test_chunks_respect_the_limit_and_keep_paragraphs() -> None:
    text = "Heading\n\n" + "\n\n".join(f"Paragraph {i}. " + "word " * 40 for i in range(6))
    chunks = split_chunks(text, limit=300)
    assert all(len(c) <= 300 for c in chunks)
    assert chunks[0].startswith("Heading\nParagraph 0.")
    assert "".join(chunks).count("Paragraph") == 6


def test_a_huge_sentence_is_cut_not_lost() -> None:
    chunks = split_chunks("x" * 1600, limit=700)
    assert [len(c) for c in chunks] == [700, 700, 200]


# -- ask() --------------------------------------------------------------------------


def run_ask(rows: list[dict[str, Any]], question: str, ai: Any = None) -> Any:
    seen: list[dict[str, Any]] = []

    async def search(params: dict[str, Any]) -> list[dict[str, Any]]:
        seen.append(params)
        return rows

    result = asyncio.run(ask(search, COLLEGE, question, ai=ai))
    return result, seen


def test_known_question_answers_from_the_source_with_a_citation() -> None:
    result, seen = run_ask([PRINCIPAL], "Who is the principal?")
    assert result.known and result.mode == "search"
    assert "Dr. Meera Rao" in result.answer
    assert result.sources[0]["title"] == "About the institute"
    assert result.sources[0]["last_updated"] == "2026-07-01"
    assert seen[0]["p_college_id"] == COLLEGE


def test_unknown_question_gets_i_dont_know_not_a_guess() -> None:
    result, _ = run_ask([PRINCIPAL], "What is the Wi-Fi password?")
    assert not result.known and result.answer.startswith(IDK) and result.sources == []


def test_with_ai_the_written_answer_is_used_and_its_dont_know_respected() -> None:
    async def writes(hits: list[Hit]) -> str:
        return "The principal is Dr. Meera Rao [1]."

    result, _ = run_ask([PRINCIPAL], "Who is the principal?", ai=writes)
    assert (result.mode, result.answer) == ("ai", "The principal is Dr. Meera Rao [1].")

    async def unsure(hits: list[Hit]) -> str:
        return NOT_FOUND

    result, _ = run_ask([PRINCIPAL], "Who is the principal?", ai=unsure)
    assert not result.known and result.answer.startswith(IDK)


def test_when_ai_is_unavailable_search_mode_still_answers() -> None:
    async def off(hits: list[Hit]) -> None:
        return None

    result, _ = run_ask([PRINCIPAL], "Who is the principal?", ai=off)
    assert result.known and result.mode == "search"


# -- indexing ----------------------------------------------------------------------


def test_indexing_redacts_contact_details_and_replaces_chunks() -> None:
    import httpx  # noqa: PLC0415

    from app.config import Settings  # noqa: PLC0415
    from app.supabase import Supabase  # noqa: PLC0415

    fake = FakeSupabase()
    fake.table_rows["kb_documents"] = [
        {
            "id": "d1",
            "title": "Office",
            "body": "Call the office at 98450 12345 or office@demo.example.",
        }
    ]
    settings = Settings(
        supabase_url="http://s.test", supabase_anon_key="a", supabase_service_role_key="service-key"
    )

    async def go() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            await ingest_kb_document({"target_id": "d1"}, Supabase(settings, client))

    asyncio.run(go())
    chunk = fake.inserted["kb_chunks"][0]["text"]
    assert "98450" not in chunk and "office@demo.example" not in chunk
    assert ("kb_chunks", {"document_id": "eq.d1"}) in fake.deletes
    assert fake.patches[-1] == ("kb_documents", {"id": "eq.d1"}, {"status": "indexed"})


# -- endpoint -------------------------------------------------------------------------


@pytest.fixture
def fake() -> FakeSupabase:
    fake = FakeSupabase()
    fake.table_rows = {"profiles": [{"college_id": COLLEGE}], "kb_search": [PRINCIPAL]}
    return fake


def api(
    make_client: Callable[..., TestClient], fake: FakeSupabase, provider: Any = None
) -> TestClient:
    client = make_client(fake)
    client.app.dependency_overrides[provider_dep] = lambda: provider
    return client


def test_ask_endpoint_answers_as_the_student(make_client, fake) -> None:
    body = (
        api(make_client, fake)
        .post("/assistant/ask", json={"question": "Who is the principal?"}, headers=AUTH)
        .json()
    )
    assert body["known"] is True and "Meera Rao" in body["answer"] and body["mode"] == "search"


def test_ask_endpoint_uses_ai_only_for_students_who_opted_in(make_client, fake) -> None:
    provider = FakeProvider(reply="Dr. Meera Rao is the principal [1].")
    client = api(make_client, fake, provider)
    first = client.post(
        "/assistant/ask", json={"question": "Who is the principal?"}, headers=AUTH
    ).json()
    assert first["mode"] == "search" and provider.prompts == []
    fake.table_rows["ai_prefs"] = [{"ai_features": True, "never_send_content": False}]
    second = client.post(
        "/assistant/ask", json={"question": "Who is the principal?"}, headers=AUTH
    ).json()
    assert second["mode"] == "ai" and second["answer"] == "Dr. Meera Rao is the principal [1]."


def test_ask_needs_a_college_and_a_login(make_client, fake) -> None:
    client = api(make_client, fake)
    assert (
        client.post("/assistant/ask", json={"question": "Who is the principal?"}).status_code == 401
    )
    fake.table_rows["profiles"] = [{"college_id": None}]
    response = client.post(
        "/assistant/ask", json={"question": "Who is the principal?"}, headers=AUTH
    )
    assert response.status_code == 400


# -- tuning pass (follow-up): stems, synonyms, branches, ranking ----------------------


def test_stems_fold_common_endings() -> None:
    from app.assistant.answer import stem  # noqa: PLC0415

    assert stem("examinations") == stem("exams") == "exam"
    assert stem("books") == "book" and stem("placements") == "placement"


def test_coverage_matches_word_forms_and_synonyms() -> None:
    assert coverage("How long to apply for revaluation?", "Applications for revaluation") == 2 / 3
    assert coverage("What are the office timings?", "The office is open from 9:30 AM") == 1.0
    assert coverage("When do exams start?", "Examinations begin on 14 December") == 1.0


def test_short_words_do_not_prefix_match() -> None:
    assert coverage("Any exam rules?", "An example of the rules") == 0.5  # 'exam' != 'example'


def test_a_question_about_one_branch_is_not_answered_from_another() -> None:
    cse = hit("The head of the Computer Science and Engineering department is Dr. Kavya Shetty.")
    assert not is_relevant("Who is the head of the mechanical engineering department?", cse)
    assert is_relevant("Who is the head of the CSE department?", cse)
    assert is_relevant("Who is the head of the department?", cse)  # no branch named


def test_the_answer_sentence_prefers_rare_words() -> None:
    text = (
        "The placement cell is in Block C. Students become eligible for placements in the 7th "
        "semester. A minimum CGPA of 6.0 is required for most placement drives."
    )
    assert best_sentences("What CGPA is needed for placements?", text, keep=1).startswith(
        "A minimum CGPA"
    )


def test_hits_covering_more_of_the_question_rank_first() -> None:
    hostel = {
        **PRINCIPAL,
        "title": "Hostel",
        "text": "The hostel fee is 95,000 rupees.",
        "similarity": 0.4,
    }
    exams = {
        **PRINCIPAL,
        "title": "Exams",
        "text": "The revaluation fee is 400 rupees per course.",
        "similarity": 0.1,
    }
    result, _ = run_ask([hostel, exams], "What is the revaluation fee?")
    assert "400 rupees" in result.answer and result.sources[0]["title"] == "Exams"


def test_a_document_deleted_before_indexing_is_skipped_quietly() -> None:
    import httpx  # noqa: PLC0415

    from app.config import Settings  # noqa: PLC0415
    from app.supabase import Supabase  # noqa: PLC0415

    fake = FakeSupabase()  # no kb_documents rows: it was deleted
    settings = Settings(
        supabase_url="http://s.test", supabase_anon_key="a", supabase_service_role_key="service-key"
    )

    async def go() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            await ingest_kb_document({"target_id": "gone"}, Supabase(settings, client))

    asyncio.run(go())  # no error, so the worker doesn't retry
    assert "kb_chunks" not in fake.inserted and not fake.patches


# -- change request #12: unconfirmed announcements --------------------------------------------


def test_unconfirmed_announcements_can_answer_but_are_clearly_marked() -> None:
    post = {
        **PRINCIPAL,
        "kind": "announcement",
        "title": "Library open late",
        "text": "The library is open till 10 pm this week.",
        "trust": "unverified",
    }
    result, _ = run_ask([post], "Is the library open late?")
    assert result.known and result.answer.startswith(
        "Unconfirmed announcement: check before relying on it."
    )
    assert result.sources[0]["unconfirmed"] is True


def test_verified_sources_come_before_unconfirmed_ones() -> None:
    rumour = {
        **PRINCIPAL,
        "kind": "announcement",
        "title": "Principal",
        "text": "The principal is Dr. Somebody Else.",
        "trust": "unverified",
        "fts_rank": 0.9,
    }
    result, _ = run_ask([rumour, PRINCIPAL], "Who is the principal?")
    assert "Meera Rao" in result.answer and result.sources[0]["unconfirmed"] is False


def test_the_ai_is_told_which_sources_are_unconfirmed() -> None:
    from app.assistant.service import ai_answer  # noqa: PLC0415

    seen: list[str] = []

    class Spy:
        name, model, own_key = "spy", "m", True

        async def generate(self, system: str, prompt: str, max_tokens: int) -> str:
            seen.append(prompt)
            return "Maybe [1]."

    import httpx  # noqa: PLC0415

    from app.config import Settings  # noqa: PLC0415
    from app.supabase import Supabase  # noqa: PLC0415

    settings = Settings(
        supabase_url="http://s.test", supabase_anon_key="a", supabase_service_role_key="service-key"
    )
    post = Hit(
        "announcement",
        "Library open late",
        "Open till 10 pm.",
        None,
        "2026-12-01",
        0.0,
        trust="unverified",
    )

    async def go() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(FakeSupabase())) as client:
            await ai_answer(
                Supabase(settings, client), Spy(), "u1", "Is the library open late?", [post]
            )

    asyncio.run(go())
    assert "Library open late (UNCONFIRMED announcement)" in seen[0]


# -- indexing straight away (no background worker on the live site) ---------------------------


def test_an_admin_indexes_new_documents_straight_away(make_client) -> None:  # noqa: ANN001
    fake = FakeSupabase()
    fake.table_rows = {
        "profiles": [{"role": "admin", "college_id": COLLEGE}],
        "kb_documents": [{"id": "d1", "title": "Guide", "body": "The library is open from 8 AM."}],
    }
    response = make_client(fake).post("/assistant/documents/index", headers=AUTH)
    assert response.status_code == 200
    assert response.json() == {"indexed": 1, "failed": 0}
    assert fake.inserted["kb_chunks"][0]["text"] == "The library is open from 8 AM."
    assert fake.patches[-1] == ("kb_documents", {"id": "eq.d1"}, {"status": "indexed"})


def test_a_document_that_cannot_be_indexed_is_marked_failed(make_client) -> None:  # noqa: ANN001
    fake = FakeSupabase()
    fake.table_rows = {
        "profiles": [{"role": "admin", "college_id": COLLEGE}],
        "kb_documents": [{"id": "d1", "title": "Broken"}],  # no body: indexing raises
    }
    response = make_client(fake).post("/assistant/documents/index", headers=AUTH)
    assert response.json() == {"indexed": 0, "failed": 1}
    assert fake.patches[-1] == ("kb_documents", {"id": "eq.d1"}, {"status": "failed"})


def test_only_admins_can_index_documents(make_client) -> None:  # noqa: ANN001
    fake = FakeSupabase()
    fake.table_rows = {"profiles": [{"role": "student", "college_id": COLLEGE}]}
    assert make_client(fake).post("/assistant/documents/index", headers=AUTH).status_code == 403
    assert make_client(fake).post("/assistant/documents/index").status_code == 401
