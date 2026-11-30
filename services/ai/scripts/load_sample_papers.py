"""LOCAL DEV ONLY: load the 5 BCS501 sample papers into local Supabase and print the analysis.

Run from services/ai after `supabase db reset`, with no other worker running:
    .venv/bin/python -m scripts.load_sample_papers
Refuses to run against anything but a local Supabase.
"""

import asyncio
import hashlib
import sys
from pathlib import Path
from typing import Any

import httpx

from app.config import get_settings
from app.supabase import Supabase
from app.worker import HANDLERS, Worker

ROOT = Path(__file__).resolve().parents[3]
SUBJECT = "00000000-0000-0000-0000-000000000004"  # BCS501 in supabase/seed.sql
PAPERS = {  # file name -> (exam year, exam type)
    "BCS501-model-set-1-paper": (2024, "model"),
    "BCS501-dec-2024-jan-2025": (2025, "regular"),
    "BCS501-june-july-2025": (2025, "regular"),
    "BCS501-june-july-2025-makeup": (2025, "makeup"),
    "BCS501-dec-2025-jan-2026": (2026, "regular"),
}


async def upload(
    client: httpx.AsyncClient, url: str, headers: dict[str, str], uploader: str
) -> None:
    for name, (year, kind) in PAPERS.items():
        data = (
            ROOT / "services" / "ai" / "tests" / "fixtures" / "papers" / f"{name}.pdf"
        ).read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        path = f"{SUBJECT}/{digest}.pdf"
        await client.post(
            f"{url}/storage/v1/object/papers/{path}",
            headers={**headers, "Content-Type": "application/pdf", "x-upsert": "true"},
            content=data,
        )
        params = {
            "p_uploader": uploader,
            "p_subject_id": SUBJECT,
            "p_year": year,
            "p_exam_type": kind,
            "p_file_path": path,
            "p_file_hash": digest,
            "p_visibility": "shared",
        }
        await client.post(f"{url}/rest/v1/rpc/register_paper", headers=headers, json=params)


def show(result: dict[str, Any]) -> None:
    print("basis:", result["basis"])
    print("paper totals:", sorted(result["paper_totals"].values()))
    print("top topics:")
    for t in result["topics"][:8]:
        print(
            f"  {t['marks_per_paper']:5.1f} marks/paper  {t['papers']} papers  "
            f"{t['trend']:15}  U{t['unit_no']} {t['name']}"
        )
    print("repeated questions:", len(result["repeats"]))
    for rep in result["repeats"][:6]:
        print(f"  x{rep['times_asked']} {rep['years']} {rep['text'][:70]}")


async def main() -> None:
    settings = get_settings()
    url = settings.supabase_url
    if not url.startswith(("http://127.0.0.1", "http://localhost")):
        sys.exit("Refusing to load sample papers into a non-local Supabase")
    key = settings.supabase_service_role_key
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    async with httpx.AsyncClient(timeout=120) as client:
        user = await client.post(
            f"{url}/auth/v1/admin/users",
            headers=headers,
            json={"email": "sample-uploader@studypilot.test", "email_confirm": True},
        )
        await upload(client, url, headers, user.json()["id"])
        worker = Worker(Supabase(settings, client), HANDLERS, "sample-loader")
        while await worker.run_once():
            pass
        rows = await client.get(
            f"{url}/rest/v1/subject_analysis",
            headers=headers,
            params={"subject_id": f"eq.{SUBJECT}", "select": "result"},
        )
        show(rows.json()[0]["result"])


if __name__ == "__main__":
    asyncio.run(main())
