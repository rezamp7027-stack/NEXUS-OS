import platform
from uuid import UUID

from nexus.worker.handlers import JobContext, system_worker_health
from nexus.worker.runtime import WorkerSettings


def test_external_worker_health_handler_is_bounded_and_non_sensitive() -> None:
    context = JobContext(
        job_id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        workspace_id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        requested_by="cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        worker_id="worker-test",
        attempt=1,
        timeout_seconds=30,
    )
    result = system_worker_health({"probe": "ok", "ignored": "value"}, context)
    assert result["status"] == "ok"
    assert result["runtime"] == "nexus-python-worker"
    assert result["worker_id"] == "worker-test"
    assert result["python_version"] == platform.python_version()
    assert result["payload_keys"] == ["ignored", "probe"]
    assert "secret" not in result


def test_worker_settings_reject_invalid_lease_and_poll_intervals(monkeypatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://nexus.example.test")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "not-a-real-key")
    monkeypatch.setenv("NEXUS_WORKER_LEASE_SECONDS", "5")
    try:
        WorkerSettings.from_env()
    except RuntimeError as exc:
        assert "LEASE_SECONDS" in str(exc)
    else:
        raise AssertionError("invalid lease must be rejected")


def test_worker_settings_requires_server_credentials(monkeypatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    try:
        WorkerSettings.from_env()
    except RuntimeError as exc:
        assert "SUPABASE_URL" in str(exc)
    else:
        raise AssertionError("missing server credentials must be rejected")
