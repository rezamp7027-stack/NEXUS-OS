import asyncio
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from nexus.api.main import (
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
