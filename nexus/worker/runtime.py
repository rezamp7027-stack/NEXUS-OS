"""Lease-aware NEXUS worker that consumes external-mode PGMQ jobs."""

from __future__ import annotations

import argparse
import logging
import os
import signal
import socket
import threading
from collections.abc import Callable
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any
from uuid import uuid4

from nexus.worker.exceptions import NonRetryableJobError, RetryableJobError
from nexus.worker.handlers import HANDLERS, JobContext

LOGGER = logging.getLogger("nexus.worker")


@dataclass(frozen=True, slots=True)
class WorkerSettings:
    supabase_url: str
    service_role_key: str
    worker_id: str
    poll_interval_seconds: float = 1.0
    lease_seconds: int = 120

    @classmethod
    def from_env(cls) -> WorkerSettings:
        url = os.getenv("SUPABASE_URL", "").strip()
        key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        if not url or not key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        worker_id = os.getenv("NEXUS_WORKER_ID", "").strip() or f"{socket.gethostname()}-{uuid4()}"
        poll = float(os.getenv("NEXUS_WORKER_POLL_INTERVAL", "1"))
        lease = int(os.getenv("NEXUS_WORKER_LEASE_SECONDS", "120"))
        if not 0.1 <= poll <= 30:
            raise RuntimeError("NEXUS_WORKER_POLL_INTERVAL must be between 0.1 and 30 seconds")
        if not 15 <= lease <= 3600:
            raise RuntimeError("NEXUS_WORKER_LEASE_SECONDS must be between 15 and 3600")
        return cls(url.rstrip("/"), key, worker_id, poll, lease)


def _create_client(url: str, key: str) -> Any:
    try:
        from supabase import create_client
    except ImportError as exc:
        raise RuntimeError('Install the worker extra with: pip install -e ".[worker]"') from exc
    return create_client(url, key)



@contextmanager
def _job_deadline(timeout_seconds: int):
    """Interrupt a synchronous handler at its configured wall-clock deadline."""
    if (
        not hasattr(signal, "setitimer")
        or threading.current_thread() is not threading.main_thread()
    ):
        yield
        return
    previous_handler = signal.getsignal(signal.SIGALRM)

    def deadline_handler(_signum: int, _frame: Any) -> None:
        raise TimeoutError("Job exceeded its configured wall-clock timeout")

    previous_timer = signal.getitimer(signal.ITIMER_REAL)
    signal.signal(signal.SIGALRM, deadline_handler)
    signal.setitimer(signal.ITIMER_REAL, max(1, timeout_seconds))
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous_handler)
        if previous_timer[0] > 0:
            signal.setitimer(signal.ITIMER_REAL, previous_timer[0], previous_timer[1])

class LeaseKeeper(threading.Thread):
    """Renews one claimed job lease while its handler is running."""

    def __init__(self, settings: WorkerSettings, job_id: str, stop_event: threading.Event) -> None:
        super().__init__(name=f"lease-{job_id[:8]}", daemon=True)
        self.settings = settings
        self.job_id = job_id
        self.stop_event = stop_event
        self.lost = threading.Event()
        self.interval = max(5.0, min(30.0, settings.lease_seconds / 3))

    def run(self) -> None:
        client = _create_client(self.settings.supabase_url, self.settings.service_role_key)
        while not self.stop_event.wait(self.interval):
            try:
                client.rpc(
                    "nexus_renew_job_lease",
                    {
                        "p_job_id": self.job_id,
                        "p_worker_id": self.settings.worker_id,
                        "p_lease_seconds": self.settings.lease_seconds,
                    },
                ).execute()
            except Exception:
                LOGGER.exception("job lease renewal failed", extra={"job_id": self.job_id})
                self.lost.set()
                return


class JobWorker:
    def __init__(
        self,
        settings: WorkerSettings,
        client: Any | None = None,
        client_factory: Callable[[str, str], Any] = _create_client,
    ) -> None:
        self.settings = settings
        self.client = client or client_factory(settings.supabase_url, settings.service_role_key)
        self.client_factory = client_factory
        self.stop_event = threading.Event()

    def stop(self) -> None:
        self.stop_event.set()

    def run_once(self) -> int:
        response = self.client.rpc(
            "nexus_claim_jobs",
            {
                "p_worker_id": self.settings.worker_id,
                "p_batch_size": 1,
                "p_lease_seconds": self.settings.lease_seconds,
            },
        ).execute()
        jobs = response.data or []
        for job in jobs:
            self._process(job)
        return len(jobs)

    def _process(self, job: dict[str, Any]) -> None:
        job_id = str(job["id"])
        job_type = str(job["job_type"])
        handler = HANDLERS.get(job_type)
        stop_lease = threading.Event()
        keeper = LeaseKeeper(self.settings, job_id, stop_lease)
        keeper.start()
        try:
            if handler is None:
                raise NonRetryableJobError(f"No external handler registered for {job_type}")
            context = JobContext(
                job_id=job_id,
                workspace_id=str(job["workspace_id"]),
                requested_by=str(job["requested_by"]),
                worker_id=self.settings.worker_id,
                attempt=int(job["attempts"]),
                timeout_seconds=int(job.get("timeout_seconds", 120)),
            )
            with _job_deadline(context.timeout_seconds):
                result = handler(job.get("payload") or {}, context)
            if keeper.lost.is_set():
                raise RetryableJobError("Worker lease was lost before acknowledgement")
            self.client.rpc(
                "nexus_complete_job",
                {"p_job_id": job_id, "p_worker_id": self.settings.worker_id, "p_result": result},
            ).execute()
            LOGGER.info("job completed", extra={"job_id": job_id, "job_type": job_type})
        except NonRetryableJobError as exc:
            self._fail(job_id, "non_retryable_handler_error", str(exc), False)
        except Exception as exc:
            LOGGER.exception("job handler failed", extra={"job_id": job_id, "job_type": job_type})
            self._fail(job_id, "worker_handler_error", str(exc)[:1000], True)
        finally:
            stop_lease.set()
            keeper.join(timeout=2)

    def _fail(self, job_id: str, code: str, message: str, retryable: bool) -> None:
        try:
            self.client.rpc(
                "nexus_fail_job",
                {
                    "p_job_id": job_id,
                    "p_worker_id": self.settings.worker_id,
                    "p_error": {"code": code, "message": message[:1000]},
                    "p_retryable": retryable,
                },
            ).execute()
        except Exception:
            LOGGER.exception("failed to record job failure", extra={"job_id": job_id})

    def run_forever(self) -> None:
        LOGGER.info("NEXUS worker started", extra={"worker_id": self.settings.worker_id})
        while not self.stop_event.is_set():
            try:
                claimed = self.run_once()
                if claimed == 0:
                    self.stop_event.wait(self.settings.poll_interval_seconds)
            except Exception:
                LOGGER.exception("worker poll failed")
                self.stop_event.wait(min(10.0, self.settings.poll_interval_seconds * 5))
        LOGGER.info("NEXUS worker stopped", extra={"worker_id": self.settings.worker_id})


def main() -> None:
    parser = argparse.ArgumentParser(description="NEXUS external background worker")
    parser.add_argument("--once", action="store_true", help="claim and process at most one job")
    args = parser.parse_args()
    logging.basicConfig(
        level=os.getenv("NEXUS_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    worker = JobWorker(WorkerSettings.from_env())
    signal.signal(signal.SIGTERM, lambda _signum, _frame: worker.stop())
    signal.signal(signal.SIGINT, lambda _signum, _frame: worker.stop())
    if args.once:
        worker.run_once()
    else:
        worker.run_forever()


if __name__ == "__main__":
    main()
