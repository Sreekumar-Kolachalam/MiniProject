"""LOCAL DEV ONLY: load the 5th-sem past papers into local Supabase and print each analysis.

Papers come from scripts/paper_manifest.py (BCS501 fixtures + the git-ignored dataset/vtu/).
Run from services/ai after `supabase db reset` and supabase/catalogue/cse-5th-sem.sql, with no
other worker running:
    .venv/bin/python -m scripts.load_sample_papers [CODE ...]
Refuses to run against anything but a local Supabase.
"""

import asyncio
import hashlib
import sys
from typing import Any

import httpx

from app.config import get_settings
from app.supabase import Supabase
from app.worker import HANDLERS, Worker

from .paper_manifest import SUBJECTS, Paper, papers


async def upload(
    client: httpx.AsyncClient, url: str, headers: dict[str, str], uploader: str, paper: Paper
) -> None:
    if not paper.path.exists():
        print(f"  missing (see docs/datasets.md): {paper.path}")
        return
    data = paper.path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    subject = SUBJECTS[paper.code]
    path = f"{subject}/{digest}.pdf"
    await client.post(
        f"{url}/storage/v1/object/papers/{path}",
        headers={**headers, "Content-Type": "application/pdf", "x-upsert": "true"},
        content=data,
    )
    params = {
        "p_uploader": uploader,
        "p_subject_id": subject,
        "p_year": paper.year,
        "p_exam_type": paper.exam_type,
        "p_file_path": path,
        "p_file_hash": digest,
        "p_visibility": "shared",
    }
    await client.post(f"{url}/rest/v1/rpc/register_paper", headers=headers, json=params)


def show(code: str, result: dict[str, Any]) -> None:
    print(f"\n{code}  basis: {result['basis']}")
    print("  paper totals:", sorted(result["paper_totals"].values()))
    for t in result["topics"][:6]:
        print(
            f"  {t['marks_per_paper']:5.1f} marks/paper  {t['papers']} papers  "
            f"{t['trend']:15}  U{t['unit_no']} {t['name']}"
        )
    print("  repeated questions:", len(result["repeats"]))
    for rep in result["repeats"][:3]:
        print(f"    x{rep['times_asked']} {rep['years']} {rep['text'][:70]}")


async def paper_statuses(client: httpx.AsyncClient, url: str, headers: dict[str, str]) -> None:
    rows = await client.get(
        f"{url}/rest/v1/papers",
        headers=headers,
        params={"select": "status,status_reason,subject:subjects(code)", "order": "status"},
    )
    for row in rows.json():
        reason = f"  ({row['status_reason'][:80]})" if row["status_reason"] else ""
        print(f"  {row['subject']['code']:8} {row['status']}{reason}")


async def main(codes: list[str]) -> None:
    settings = get_settings()
    url = settings.supabase_url
    if not url.startswith(("http://127.0.0.1", "http://localhost")):
        sys.exit("Refusing to load sample papers into a non-local Supabase")
    key = settings.supabase_service_role_key
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    chosen = codes or list(SUBJECTS)
    async with httpx.AsyncClient(timeout=300) as client:
        user = await client.post(
            f"{url}/auth/v1/admin/users",
            headers=headers,
            json={"email": "sample-uploader@studypilot.test", "email_confirm": True},
        )
        uploader = user.json().get("id")
        if uploader is None:  # already created by an earlier run
            found = await client.get(f"{url}/auth/v1/admin/users", headers=headers)
            uploader = next(
                u["id"]
                for u in found.json()["users"]
                if u["email"] == "sample-uploader@studypilot.test"
            )
        for paper in papers():
            if paper.code in chosen:
                await upload(client, url, headers, uploader, paper)
        worker = Worker(Supabase(settings, client), HANDLERS, "sample-loader")
        while await worker.run_once():
            pass
        print("papers:")
        await paper_statuses(client, url, headers)
        for code in chosen:
            rows = await client.get(
                f"{url}/rest/v1/subject_analysis",
                headers=headers,
                params={"subject_id": f"eq.{SUBJECTS[code]}", "select": "result"},
            )
            if rows.json():
                show(code, rows.json()[0]["result"])
            else:
                print(f"\n{code}: no analysis (no processed papers)")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
