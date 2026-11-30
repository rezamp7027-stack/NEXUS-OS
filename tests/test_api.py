import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from nexus.api.main import WorkspaceCreate, app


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
