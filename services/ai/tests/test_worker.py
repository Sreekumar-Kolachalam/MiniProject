import asyncio

import httpx
import pytest

from app.config import Settings
from app.supabase import Supabase
from app.worker import HANDLERS, JobType, Worker
from tests.fake_supabase import FakeSupabase

PAPER = "00000000-0000-0000-0000-0000000000p1"


def job(type_: str = "ingest_paper") -> dict:
    return {"id": "job-1", "type": type_, "target_id": PAPER, "attempts": 1}


def run(fake: FakeSupabase, handlers: dict[str, JobType] | None = None) -> bool:
    async def go() -> bool:
        settings = Settings(
            supabase_url="http://supabase.test",
            supabase_anon_key="anon",
            supabase_service_role_key="service-key",
        )
        async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as client:
            worker = Worker(Supabase(settings, client), handlers or HANDLERS, "test-worker")
            return await worker.run_once()

    return asyncio.run(go())


@pytest.fixture(autouse=True)
def no_stub_delay(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.worker.STUB_SECONDS", 0)


def statuses(fake: FakeSupabase) -> list[str]:
    return [values["status"] for table, _, values in fake.patches if table == "papers"]


def test_empty_queue_does_nothing():
    fake = FakeSupabase()
    assert run(fake) is False
    assert [name for name, _ in fake.rpc_calls] == ["claim_job"]


def test_ingest_stub_moves_paper_to_processing_then_done():
    fake = FakeSupabase(claimable=[job()])
    assert run(fake) is True
    assert statuses(fake) == ["processing", "done"]
    assert [name for name, _ in fake.rpc_calls] == ["claim_job", "finish_job"]


def test_handler_error_is_recorded_for_retry():
    async def boom(_job, _supabase):
        raise RuntimeError("parser exploded")

    fake = FakeSupabase(claimable=[job()], fail_job_result="queued")
    run(fake, {"ingest_paper": JobType(run=boom)})
    name, params = fake.rpc_calls[-1]
    assert name == "fail_job"
    assert params["p_error"] == "RuntimeError: parser exploded"
    assert statuses(fake) == []  # not given up yet: paper untouched


def test_paper_is_marked_failed_after_last_attempt():
    async def boom(_job, _supabase):
        raise RuntimeError("still broken")

    fake = FakeSupabase(claimable=[job()], fail_job_result="failed")
    run(fake, {"ingest_paper": JobType(run=boom, on_give_up=HANDLERS["ingest_paper"].on_give_up)})
    assert statuses(fake) == ["failed"]
    assert fake.patches[-1][2]["status_reason"] == "Processing failed: RuntimeError: still broken"


def test_unknown_job_type_fails_the_job():
    fake = FakeSupabase(claimable=[job("mystery")])
    run(fake)
    assert fake.rpc_calls[-1][0] == "fail_job"
    assert "unknown job type" in fake.rpc_calls[-1][1]["p_error"]
