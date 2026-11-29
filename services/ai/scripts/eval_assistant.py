"""Assistant eval (Step 5.1): 30 questions on the DEMO college documents.

LOCAL ONLY: loads the demo documents into the local Supabase for the seed's fictional
Demo Institute of Technology, indexes them, then asks every question through the same
`ask()` code the API uses (search mode, no model). Run from services/ai:
    .venv/bin/python -m scripts.eval_assistant             # the 30 tuning questions
    .venv/bin/python -m scripts.eval_assistant --holdout   # held-out set: totals only
"""

import asyncio
import json
import sys
from pathlib import Path
from typing import Any

import httpx

from app.assistant.service import Answer, ask, ingest_kb_document
from app.config import get_settings
from app.supabase import Supabase

DEMO_COLLEGE = "00000000-0000-0000-0000-000000000002"
FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "kb_demo"


def is_local(url: str) -> bool:
    return url.startswith(("http://127.0.0.1", "http://localhost"))


async def load_demo_documents(supabase: Supabase) -> None:
    docs = json.loads((FIXTURES / "documents.json").read_text())["documents"]
    await supabase.delete_as_service(
        "kb_documents", {"college_id": f"eq.{DEMO_COLLEGE}", "title": "like.*(DEMO)"}
    )
    await supabase.insert_as_service(
        "kb_documents", [{**d, "college_id": DEMO_COLLEGE} for d in docs]
    )
    rows = await supabase.select_as_service(
        "kb_documents", {"college_id": f"eq.{DEMO_COLLEGE}", "select": "id"}
    )
    for row in rows:
        await ingest_kb_document({"target_id": row["id"]}, supabase)


def correct(expected: str | None, result: Answer) -> bool:
    if expected is None:
        return not result.known
    return result.known and expected.lower() in result.answer.lower()


def report(rows: list[dict[str, Any]], details: bool = True) -> None:
    for i, r in enumerate(rows if details else [], start=1):
        mark = "ok  " if r["ok"] else "MISS"
        print(f"{i:2} {mark} {r['q'][:55]:55} -> {r['answer'][:70]}")

    def score(part: list[dict[str, Any]]) -> str:
        right = sum(r["ok"] for r in part)
        return f"{right}/{len(part)} ({100 * right / len(part):.0f}%)"

    known = [r for r in rows if r["expected"] is not None]
    unknown = [r for r in rows if r["expected"] is None]
    print(f"\nAll {len(rows)} ................ {score(rows)}")
    print(f"Answerable ............ {score(known)}")
    print(f"'I don't know' ........ {score(unknown)}")
    wrong_idk = sum(1 for r in known if not r["known"])
    guessed = sum(r["known"] for r in unknown)
    print(f"Answerable but said 'I don't know': {wrong_idk}; guessed on unknowns: {guessed}")


async def main() -> None:
    settings = get_settings()
    if not is_local(settings.supabase_url):
        sys.exit("Refusing to run: this eval writes demo data and must use local Supabase.")
    holdout = "--holdout" in sys.argv
    name = "eval_holdout.json" if holdout else "eval_questions.json"
    questions = json.loads((FIXTURES / name).read_text())["questions"]
    async with httpx.AsyncClient(timeout=30) as client:
        supabase = Supabase(settings, client)
        await load_demo_documents(supabase)

        async def search(params: dict[str, Any]) -> list[dict[str, Any]]:
            return await supabase.rpc_rows("kb_search", params)

        rows = []
        for item in questions:
            result = await ask(search, DEMO_COLLEGE, item["q"])
            rows.append(
                {
                    **item,
                    "answer": result.answer,
                    "known": result.known,
                    "ok": correct(item["expected"], result),
                }
            )
    report(rows, details=not holdout)  # held-out misses stay hidden so they can't steer tuning


if __name__ == "__main__":
    asyncio.run(main())
