"""Basic process health contract; does not imply dependency health."""

from typing import Any


def health_payload() -> dict[str, Any]:
    return {"service": "nexus-os", "status": "ok", "version": "0.1.0", "checks": {"process": "ok"}}
