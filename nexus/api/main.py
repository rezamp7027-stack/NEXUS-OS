"""Authenticated HTTP API using Supabase's user-scoped Data API.

The API deliberately never uses the service-role key. All tenant reads and
workspace provisioning execute with the caller's JWT and database RLS.
"""
from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager
from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, field_validator

from nexus.core.config import get_settings

settings = get_settings()
bearer = HTTPBearer(auto_error=False)


class UserContext(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: UUID
    email: str | None = None


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}$")

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("workspace name cannot be blank")
        return normalized


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(12.0, connect=5.0))
    yield
    await app.state.http.aclose()


app = FastAPI(
    title="NEXUS OS API",
    version="0.2.0",
    description="Workspace-scoped intelligence platform API.",
    docs_url="/docs" if settings.environment != "production" else None,
    redoc_url=None,
    lifespan=lifespan,
)

allowed_origins = [
    item.strip()
    for item in os.getenv("NEXUS_CORS_ORIGINS", "").split(",")
    if item.strip()
]
if allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )


def _supabase_config() -> tuple[str, str]:
    url = settings.supabase_url
    key = settings.supabase_publishable_key
    if not url or not key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase API is not configured on this server.",
        )
    return url.rstrip("/"), key


async def get_access_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return credentials.credentials


AccessToken = Annotated[str, Depends(get_access_token)]


async def get_current_user(request: Request, token: AccessToken) -> UserContext:
    base_url, api_key = _supabase_config()
    try:
        response = await request.app.state.http.get(
            f"{base_url}/auth/v1/user",
            headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503, detail="Authentication provider unavailable."
        ) from exc
    if response.status_code != 200:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = response.json()
        return UserContext(id=payload["id"], email=payload.get("email"))
    except (ValueError, KeyError, TypeError) as exc:
        raise HTTPException(status_code=401, detail="Invalid authentication response.") from exc


CurrentUser = Annotated[UserContext, Depends(get_current_user)]


async def _rest(
    request: Request,
    user_token: str,
    path: str,
    *,
    method: str = "GET",
    params: dict[str, str] | None = None,
    payload: dict[str, Any] | None = None,
) -> Any:
    base_url, api_key = _supabase_config()
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {user_token}",
        "Accept": "application/json",
    }
    if payload is not None:
        headers["Content-Type"] = "application/json"
    try:
        response = await request.app.state.http.request(
            method,
            f"{base_url}/rest/v1/{path.lstrip('/')}",
            headers=headers,
            params=params,
            json=payload,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Database API unavailable.") from exc
    if response.status_code >= 400:
        if response.status_code in (401, 403):
            raise HTTPException(status_code=403, detail="Access denied by workspace permissions.")
        if response.status_code == 409:
            raise HTTPException(
                status_code=409,
                detail="The requested resource conflicts with existing data.",
            )
        if response.status_code == 400:
            raise HTTPException(
                status_code=422,
                detail="The request violates database validation rules.",
            )
        raise HTTPException(status_code=502, detail="Database request failed.")
    if response.status_code == 204 or not response.content:
        return None
    try:
        return response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="Database returned an invalid response.",
        ) from exc


@app.get("/health/live", tags=["health"])
async def live() -> dict[str, str]:
    return {"status": "alive", "service": "nexus-api", "version": app.version}


@app.get("/health/ready", tags=["health"])
async def ready() -> dict[str, str]:
    _supabase_config()
    return {"status": "configured", "service": "nexus-api"}


@app.get("/api/v1/me", tags=["identity"])
async def me(user: CurrentUser) -> dict[str, str | None]:
    return {"id": str(user.id), "email": user.email}


@app.get("/api/v1/workspaces", tags=["workspaces"])
async def list_workspaces(
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> list[dict[str, Any]]:
    rows = await _rest(
        request,
        token,
        "workspaces",
        params={"select": "id,name,slug,created_at", "order": "created_at.desc"},
    )
    return rows if isinstance(rows, list) else []


@app.post("/api/v1/workspaces", status_code=201, tags=["workspaces"])
async def create_workspace(
    body: WorkspaceCreate,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, str]:
    workspace_id = await _rest(
        request,
        token,
        "rpc/create_workspace",
        method="POST",
        payload={"p_name": body.name, "p_slug": body.slug},
    )
    try:
        return {"id": str(UUID(str(workspace_id))), "status": "created"}
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="Workspace provisioning returned an invalid identifier.",
        ) from exc


@app.get("/api/v1/workspaces/{workspace_id}/overview", tags=["workspaces"])
async def workspace_overview(
    workspace_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, Any]:
    membership_rows = await _rest(
        request,
        token,
        "workspace_members",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "user_id": f"eq.{user.id}",
            "select": "role",
        },
    )
    if not isinstance(membership_rows, list) or not membership_rows:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    is_admin = membership_rows[0].get("role") in {"owner", "admin"}
    scoped = {"workspace_id": f"eq.{workspace_id}", "select": "id,status"}
    sources, ingestions, alerts = await asyncio.gather(
        _rest(request, token, "data_sources", params=scoped),
        _rest(request, token, "ingestion_runs", params=scoped),
        _rest(
            request,
            token,
            "alerts",
            params={**scoped, "select": "id,status,severity"},
        ),
    )
    approvals = (
        await _rest(request, token, "approvals", params=scoped)
        if is_admin
        else []
    )

    def counts(rows: Any, key: str = "status") -> dict[str, int]:
        result: dict[str, int] = {}
        for row in rows if isinstance(rows, list) else []:
            value = str(row.get(key, "unknown"))
            result[value] = result.get(value, 0) + 1
        return result

    return {
        "workspace_id": str(workspace_id),
        "data_sources": counts(sources),
        "ingestion_runs": counts(ingestions),
        "alerts_by_status": counts(alerts),
        "alerts_by_severity": counts(alerts, "severity"),
        "approvals": counts(approvals),
    }
