import asyncio
import json
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from nexus.api.main import (
    JobEnqueueInput,
    UserContext,
    WorkspaceCreate,
    app,
    get_access_token,
    get_current_user,
    settings,
)


def test_live_health_is_public() -> None:
    response = TestClient(app).get("/health/live")
    assert response.status_code == 200
    assert response.json()["status"] == "alive"


def test_workspace_routes_require_authentication() -> None:
    with TestClient(app) as client:
        response = client.get("/api/v1/workspaces")
    assert response.status_code == 401


def test_workspace_slug_validation() -> None:
    with pytest.raises(ValidationError):
        WorkspaceCreate(name="Test Workspace", slug="INVALID SLUG")


def test_workspace_name_is_required() -> None:
    with pytest.raises(ValidationError):
        WorkspaceCreate(name="   ", slug="valid-workspace")


def test_workspace_list_forwards_user_jwt_to_postgrest(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_publishable_key", "publishable-test-key")
    monkeypatch.setitem(
        app.dependency_overrides,
        get_access_token,
        lambda: "verified-user-access-token",
    )
    monkeypatch.setitem(
        app.dependency_overrides,
        get_current_user,
        lambda: UserContext(id=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")),
    )
    captured: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers["authorization"]
        captured["apikey"] = request.headers["apikey"]
        captured["path"] = request.url.path
        return httpx.Response(
            200,
            json=[{"id": "workspace-id", "name": "Workspace", "slug": "workspace"}],
        )

    async def exercise_request() -> httpx.Response:
        app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport,
                base_url="http://nexus.test",
            ) as client:
                return await client.get("/api/v1/workspaces")
        finally:
            await app.state.http.aclose()

    response = asyncio.run(exercise_request())
    assert response.status_code == 200
    assert response.json()[0]["slug"] == "workspace"
    assert captured["authorization"] == "Bearer verified-user-access-token"
    assert captured["apikey"] == "publishable-test-key"
    assert captured["path"] == "/rest/v1/workspaces"

def test_job_enqueue_model_accepts_registered_type_shape() -> None:
    body = JobEnqueueInput(job_type="system.health_check", payload={"probe": "api"})
    assert body.job_type == "system.health_check"
    assert body.payload == {"probe": "api"}


def test_job_enqueue_model_rejects_untrusted_fields_and_bad_types() -> None:
    with pytest.raises(ValidationError):
        JobEnqueueInput(job_type="bad type", payload={})
    with pytest.raises(ValidationError):
        JobEnqueueInput(job_type="system.echo", payload=[], extra="forbidden")


def test_job_enqueue_route_uses_user_jwt_and_returns_accepted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_publishable_key", "publishable-test-key")
    monkeypatch.setitem(
        app.dependency_overrides,
        get_access_token,
        lambda: "verified-user-access-token",
    )
    monkeypatch.setitem(
        app.dependency_overrides,
        get_current_user,
        lambda: UserContext(id=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")),
    )
    captured: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers["authorization"]
        captured["apikey"] = request.headers["apikey"]
        captured["path"] = request.url.path
        captured["idempotency"] = request.headers.get("idempotency-key", "")
        payload = json.loads(request.content)
        captured["job_type"] = payload["p_job_type"]
        captured["workspace_id"] = payload["p_workspace_id"]
        return httpx.Response(200, json=[{
            "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            "status": "queued",
            "job_type": "system.health_check",
            "created_at": "2026-12-09T19:00:00+00:00",
            "request_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        }])

    async def exercise_request() -> httpx.Response:
        app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://nexus.test"
            ) as client:
                return await client.post(
                    "/api/v1/workspaces/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/jobs",
                    headers={"Idempotency-Key": "nexus-test-key"},
                    json={"job_type": "system.health_check", "payload": {"probe": "api"}},
                )
        finally:
            await app.state.http.aclose()

    response = asyncio.run(exercise_request())
    assert response.status_code == 202
    assert response.json()["status"] == "queued"
    assert captured["authorization"] == "Bearer verified-user-access-token"
    assert captured["apikey"] == "publishable-test-key"
    assert captured["path"] == "/rest/v1/rpc/nexus_enqueue_job"
    assert captured["idempotency"] == "nexus-test-key"
    assert captured["job_type"] == "system.health_check"

def test_job_retry_route_calls_authorized_retry_rpc(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_publishable_key", "publishable-test-key")
    monkeypatch.setitem(
        app.dependency_overrides,
        get_access_token,
        lambda: "verified-user-access-token",
    )
    monkeypatch.setitem(
        app.dependency_overrides,
        get_current_user,
        lambda: UserContext(id=UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")),
    )
    captured: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        captured["authorization"] = request.headers["authorization"]
        return httpx.Response(200, json=[{
            "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            "workspace_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            "status": "queued",
            "attempts": 0,
            "available_at": "2026-12-09T19:00:00+00:00",
        }])

    async def exercise_request() -> httpx.Response:
        app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://nexus.test"
            ) as client:
                return await client.post(
                    "/api/v1/workspaces/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/jobs/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/retry"
                )
        finally:
            await app.state.http.aclose()

    response = asyncio.run(exercise_request())
    assert response.status_code == 202
    assert response.json()["attempts"] == 0
    assert captured["path"] == "/rest/v1/rpc/nexus_retry_job"
    assert captured["authorization"] == "Bearer verified-user-access-token"
