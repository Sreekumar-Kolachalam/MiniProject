"""Background worker: `python -m app.worker`.

Polls the jobs table every few seconds, claims one job at a time with
`claim_job` (SELECT ... FOR UPDATE SKIP LOCKED, so several workers can run
safely), runs its handler, and records success or the error. Failed jobs are
retried by the database up to max_attempts (3) times.
"""

import asyncio
import logging
import os
import socket
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

from .config import get_settings
from .supabase import Supabase

log = logging.getLogger("studypilot.worker")

Job = dict[str, Any]
Handler = Callable[[Job, Supabase], Awaitable[None]]
GiveUp = Callable[[Job, str, Supabase], Awaitable[None]]

POLL_SECONDS = 3.0
STUB_SECONDS = float(os.environ.get("INGEST_STUB_SECONDS", "2"))


@dataclass(frozen=True)
class JobType:
    run: Handler
    on_give_up: GiveUp | None = None  # called when the job has failed for good


# -- ingest_paper (stub until Step 1.2) -----------------------------------------
async def set_paper_status(
    supabase: Supabase, paper_id: str, status: str, reason: str | None = None
) -> None:
    await supabase.update_as_service(
        "papers", {"id": f"eq.{paper_id}"}, {"status": status, "status_reason": reason}
    )


async def ingest_paper(job: Job, supabase: Supabase) -> None:
    """Stub: marks the paper processing, waits a moment, marks it done."""
    paper_id = job["target_id"]
    await set_paper_status(supabase, paper_id, "processing")
    await asyncio.sleep(STUB_SECONDS)
    await set_paper_status(supabase, paper_id, "done")


async def ingest_paper_gave_up(job: Job, error: str, supabase: Supabase) -> None:
    await set_paper_status(supabase, job["target_id"], "failed", f"Processing failed: {error}")


HANDLERS: dict[str, JobType] = {
    "ingest_paper": JobType(run=ingest_paper, on_give_up=ingest_paper_gave_up),
}


# -- the loop ---------------------------------------------------------------------
class Worker:
    def __init__(self, supabase: Supabase, handlers: dict[str, JobType], worker_id: str) -> None:
        self.supabase = supabase
        self.handlers = handlers
        self.worker_id = worker_id

    async def run_once(self) -> bool:
        """Claim and run one job. Returns False when the queue was empty."""
        rows = await self.supabase.rpc_rows("claim_job", {"p_worker": self.worker_id})
        if not rows:
            return False
        job = rows[0]
        job_type = self.handlers.get(job["type"])
        if job_type is None:
            await self._fail(job, None, f"unknown job type {job['type']!r}")
            return True
        try:
            await job_type.run(job, self.supabase)
        except Exception as exc:  # noqa: BLE001 - any handler error is recorded, not fatal
            log.exception("job %s (%s) failed", job["id"], job["type"])
            await self._fail(job, job_type, f"{type(exc).__name__}: {exc}")
            return True
        await self.supabase.rpc_scalar("finish_job", {"p_job_id": job["id"]})
        log.info("job %s (%s) done", job["id"], job["type"])
        return True

    async def _fail(self, job: Job, job_type: JobType | None, error: str) -> None:
        status = await self.supabase.rpc_scalar(
            "fail_job", {"p_job_id": job["id"], "p_error": error}
        )
        if status == "failed" and job_type and job_type.on_give_up:
            await job_type.on_give_up(job, error, self.supabase)

    async def run_forever(self, poll_seconds: float = POLL_SECONDS) -> None:
        log.info("worker %s started", self.worker_id)
        while True:
            try:
                did_work = await self.run_once()
            except Exception:  # noqa: BLE001 - e.g. database briefly unreachable
                log.exception("worker loop error; retrying")
                did_work = False
            if not did_work:
                await asyncio.sleep(poll_seconds)


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # don't log every poll request
    worker_id = f"{socket.gethostname()}-{os.getpid()}"
    async with httpx.AsyncClient(timeout=30) as client:
        await Worker(Supabase(get_settings(), client), HANDLERS, worker_id).run_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
