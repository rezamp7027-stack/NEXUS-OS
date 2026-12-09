"""Explicit allowlist of external worker job handlers."""

from __future__ import annotations

import platform
import socket
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


@dataclass(frozen=True, slots=True)
class JobContext:
    job_id: str
    workspace_id: str
    requested_by: str
    worker_id: str
    attempt: int
    timeout_seconds: int


def system_worker_health(payload: dict[str, Any], context: JobContext) -> dict[str, Any]:
    """Return a bounded diagnostic record without exposing host secrets."""
    return {
        "status": "ok",
        "worker_id": context.worker_id,
        "hostname": socket.gethostname()[:128],
        "python_version": platform.python_version(),
        "runtime": "nexus-python-worker",
        "job_id": context.job_id,
        "workspace_id": context.workspace_id,
        "attempt": context.attempt,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "payload_keys": sorted(payload.keys())[:32],
    }


HANDLERS = {
    "system.worker_health": system_worker_health,
}
