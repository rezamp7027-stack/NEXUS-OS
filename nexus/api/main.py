"""Authenticated HTTP API using Supabase's user-scoped Data API.

The API deliberately never uses the service-role key. All tenant reads and
workspace provisioning execute with the caller's JWT and database RLS.
"""

from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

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


class BacktestRunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    strategy_key: str = Field(min_length=1, max_length=100)
    symbol: Literal["XAUUSD"]
    entry_timeframe: Literal["5m"]
    structure_timeframe: Literal["1h"]
    data_source: str = Field(min_length=1, max_length=120)
    quote_basis: Literal["bid_ask"]
    data_from: datetime
    data_to: datetime
    parameters: dict[str, Any]
    metrics: dict[str, Any]

    @field_validator("data_from", "data_to")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("backtest timestamps must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_range(self) -> BacktestRunInput:
        if self.data_to <= self.data_from:
            raise ValueError("data_to must be later than data_from")
        return self


class BacktestTradeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    setup_id: int = Field(ge=1)
    side: Literal["long", "short"]
    leg: int = Field(ge=1, le=3)
    signal_time: datetime
    entry_time: datetime
    exit_time: datetime
    entry_price: float = Field(gt=0, allow_inf_nan=False)
    stop_price: float = Field(gt=0, allow_inf_nan=False)
    target_price: float = Field(gt=0, allow_inf_nan=False)
    exit_price: float = Field(gt=0, allow_inf_nan=False)
    result_r: float = Field(allow_inf_nan=False)
    result_price: float = Field(allow_inf_nan=False)
    exit_reason: str = Field(min_length=1, max_length=40)
    sweep_level: float = Field(gt=0, allow_inf_nan=False)
    pinbar_time: datetime
    confirmation_time: datetime

    @field_validator(
        "signal_time", "entry_time", "exit_time", "pinbar_time", "confirmation_time"
    )
    @classmethod
    def require_trade_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("trade timestamps must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_event_order(self) -> BacktestTradeInput:
        if not (
            self.signal_time
            <= self.pinbar_time
            <= self.confirmation_time
            < self.entry_time
            <= self.exit_time
        ):
            raise ValueError("trade event timestamps are out of sequence")
        return self


class BacktestCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    run: BacktestRunInput
    trades: list[BacktestTradeInput] = Field(max_length=10000)


class StrategyLabRunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    strategy_key: str = Field(min_length=1, max_length=120)
    symbol: Literal["XAUUSD"] = "XAUUSD"
    entry_timeframe: Literal["5m"] = "5m"
    structure_timeframe: Literal["1h"] = "1h"
    data_source: str = Field(min_length=1, max_length=240)
    quote_basis: Literal["bid_ask", "reference_ohlc", "synthetic_spread"]
    data_from: datetime
    data_to: datetime
    parameters: dict[str, Any] = Field(default_factory=dict)
    metrics: dict[str, Any] = Field(default_factory=dict)

    @field_validator("data_from", "data_to")
    @classmethod
    def require_lab_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("strategy-lab timestamps must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_lab_range(self) -> StrategyLabRunInput:
        if self.data_to <= self.data_from:
            raise ValueError("data_to must be later than data_from")
        return self


class StrategyLabTradeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    strategy_key: str = Field(min_length=1, max_length=120)
    side: Literal["long", "short"]
    regime: str = Field(min_length=1, max_length=40)
    signal_time: datetime
    entry_time: datetime
    exit_time: datetime
    entry_price: float = Field(gt=0, allow_inf_nan=False)
    stop_price: float = Field(gt=0, allow_inf_nan=False)
    target_price: float = Field(gt=0, allow_inf_nan=False)
    exit_price: float = Field(gt=0, allow_inf_nan=False)
    result_r: float = Field(allow_inf_nan=False)
    exit_reason: str = Field(min_length=1, max_length=40)

    @field_validator("signal_time", "entry_time", "exit_time")
    @classmethod
    def require_lab_trade_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("strategy-lab trade timestamps must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_lab_trade_order(self) -> StrategyLabTradeInput:
        if not self.signal_time <= self.entry_time <= self.exit_time:
            raise ValueError("strategy-lab trade events are out of sequence")
        return self


class StrategyLabCreateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    run: StrategyLabRunInput
    trades: list[StrategyLabTradeInput] = Field(max_length=20000)


class JobEnqueueInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    job_type: str = Field(pattern=r"^[a-z][a-z0-9_.-]{2,100}$")
    payload: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=128)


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
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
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
        raise HTTPException(
            status_code=401, detail="Invalid authentication response."
        ) from exc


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
        raise HTTPException(
            status_code=503, detail="Database API unavailable."
        ) from exc
    if response.status_code >= 400:
        if response.status_code in (401, 403):
            raise HTTPException(
                status_code=403, detail="Access denied by workspace permissions."
            )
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




@app.get("/api/v1/workspaces/{workspace_id}/jobs", tags=["operations"])
async def list_workspace_jobs(
    workspace_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
    job_status: str | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    allowed_statuses = {
        "queued", "running", "retry_wait", "succeeded", "failed", "cancelled", "dead_letter"
    }
    if job_status is not None and job_status not in allowed_statuses:
        raise HTTPException(status_code=422, detail="Invalid job status filter.")
    membership = await _rest(
        request, token, "workspace_members",
        params={"workspace_id": f"eq.{workspace_id}", "user_id": f"eq.{user.id}", "select": "role"},
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    params = {
        "workspace_id": f"eq.{workspace_id}",
        "select": (
            "id,job_type,status,priority,attempts,max_attempts,error,result,request_id,"
            "created_at,updated_at,started_at,finished_at,available_at,requested_by"
        ),
        "order": "created_at.desc",
        "limit": str(min(100, max(1, limit))),
    }
    if job_status:
        params["status"] = f"eq.{job_status}"
    rows = await _rest(request, token, "nexus_jobs", params=params)
    return rows if isinstance(rows, list) else []


@app.post("/api/v1/workspaces/{workspace_id}/jobs", status_code=202, tags=["operations"])
async def enqueue_workspace_job(
    workspace_id: UUID,
    body: JobEnqueueInput,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
    idempotency_header: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
    request_id: Annotated[UUID | None, Header(alias="X-Request-ID")] = None,
) -> dict[str, Any]:
    payload_size = len(
        json.dumps(body.payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    )
    if payload_size > 65536:
        raise HTTPException(status_code=413, detail="Job payload exceeds the 64 KiB limit.")
    idempotency_key = idempotency_header or body.idempotency_key
    if idempotency_key is not None and not 1 <= len(idempotency_key) <= 128:
        raise HTTPException(status_code=422, detail="Invalid Idempotency-Key.")
    row = await _rest(
        request, token, "rpc/nexus_enqueue_job", method="POST",
        payload={
            "p_workspace_id": str(workspace_id),
            "p_job_type": body.job_type,
            "p_payload": body.payload,
            "p_idempotency_key": idempotency_key,
            "p_request_id": str(request_id or uuid4()),
        },
    )
    if isinstance(row, list):
        row = row[0] if row else None
    if not isinstance(row, dict):
        raise HTTPException(status_code=502, detail="Job enqueue returned an invalid response.")
    try:
        job_id = str(UUID(str(row["id"])))
    except (KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=502, detail="Job enqueue returned an invalid identifier."
        ) from exc
    return {
        "id": job_id,
        "status": row.get("status", "queued"),
        "job_type": row.get("job_type", body.job_type),
        "created_at": row.get("created_at"),
        "request_id": row.get("request_id"),
    }


@app.get("/api/v1/workspaces/{workspace_id}/jobs/{job_id}", tags=["operations"])
async def get_workspace_job(
    workspace_id: UUID,
    job_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, Any]:
    membership = await _rest(
        request, token, "workspace_members",
        params={"workspace_id": f"eq.{workspace_id}", "user_id": f"eq.{user.id}", "select": "role"},
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    rows = await _rest(
        request, token, "nexus_jobs",
        params={
            "workspace_id": f"eq.{workspace_id}", "id": f"eq.{job_id}",
            "select": (
                "id,workspace_id,requested_by,job_type,status,priority,payload,result,error,"
                "request_id,attempts,max_attempts,available_at,created_at,updated_at,"
                "started_at,finished_at,cancelled_at,duration_ms"
            ),
            "limit": "1",
        },
    )
    if not isinstance(rows, list) or not rows:
        raise HTTPException(status_code=404, detail="Job not found.")
    row = rows[0]
    if (
        row.get("requested_by") != str(user.id)
        and membership[0].get("role") not in {"owner", "admin"}
    ):
        row = {key: value for key, value in row.items() if key != "payload"}
    return row


@app.get("/api/v1/workspaces/{workspace_id}/jobs/{job_id}/events", tags=["operations"])
async def list_workspace_job_events(
    workspace_id: UUID,
    job_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> list[dict[str, Any]]:
    membership = await _rest(
        request, token, "workspace_members",
        params={"workspace_id": f"eq.{workspace_id}", "user_id": f"eq.{user.id}", "select": "role"},
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    rows = await _rest(
        request, token, "nexus_job_events",
        params={
            "workspace_id": f"eq.{workspace_id}", "job_id": f"eq.{job_id}",
            "select": "id,event_type,from_status,to_status,details,created_at",
            "order": "created_at.asc", "limit": "200",
        },
    )
    return rows if isinstance(rows, list) else []


@app.post("/api/v1/workspaces/{workspace_id}/jobs/{job_id}/cancel", tags=["operations"])
async def cancel_workspace_job(
    workspace_id: UUID,
    job_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, Any]:
    row = await _rest(
        request, token, "rpc/nexus_cancel_job", method="POST",
        payload={"p_job_id": str(job_id)},
    )
    if isinstance(row, list):
        row = row[0] if row else None
    if not isinstance(row, dict) or row.get("workspace_id") != str(workspace_id):
        raise HTTPException(status_code=404, detail="Job not found.")
    return {
        "id": row.get("id"),
        "status": row.get("status"),
        "cancelled_at": row.get("cancelled_at"),
    }




@app.post(
    "/api/v1/workspaces/{workspace_id}/jobs/{job_id}/retry",
    status_code=202,
    tags=["operations"],
)
async def retry_workspace_job(
    workspace_id: UUID,
    job_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, Any]:
    row = await _rest(
        request, token, "rpc/nexus_retry_job", method="POST",
        payload={"p_job_id": str(job_id)},
    )
    if isinstance(row, list):
        row = row[0] if row else None
    if not isinstance(row, dict) or row.get("workspace_id") != str(workspace_id):
        raise HTTPException(status_code=404, detail="Job not found.")
    return {
        "id": row.get("id"),
        "status": row.get("status"),
        "attempts": row.get("attempts"),
        "available_at": row.get("available_at"),
    }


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
        await _rest(request, token, "approvals", params=scoped) if is_admin else []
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


@app.get("/api/v1/workspaces/{workspace_id}/strategy-backtests", tags=["research"])
async def list_strategy_backtests(
    workspace_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> list[dict[str, Any]]:
    membership = await _rest(
        request,
        token,
        "workspace_members",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "user_id": f"eq.{user.id}",
            "select": "role",
        },
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    rows = await _rest(
        request,
        token,
        "strategy_backtest_runs",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "select": (
                "id,strategy_key,symbol,entry_timeframe,structure_timeframe,"
                "data_source,quote_basis,data_from,data_to,metrics,status,created_at"
            ),
            "order": "created_at.desc",
            "limit": "50",
        },
    )
    return rows if isinstance(rows, list) else []


@app.get(
    "/api/v1/workspaces/{workspace_id}/strategy-backtests/{run_id}/trades",
    tags=["research"],
)
async def list_strategy_backtest_trades(
    workspace_id: UUID,
    run_id: UUID,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> list[dict[str, Any]]:
    membership = await _rest(
        request,
        token,
        "workspace_members",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "user_id": f"eq.{user.id}",
            "select": "role",
        },
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    rows = await _rest(
        request,
        token,
        "strategy_backtest_trades",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "backtest_run_id": f"eq.{run_id}",
            "select": (
                "setup_id,side,leg,signal_time,entry_time,exit_time,entry_price,stop_price,"
                "target_price,exit_price,result_r,result_price,exit_reason,sweep_level,"
                "pinbar_time,confirmation_time"
            ),
            "order": "entry_time.asc",
            "limit": "10000",
        },
    )
    return rows if isinstance(rows, list) else []


@app.post(
    "/api/v1/workspaces/{workspace_id}/strategy-backtests",
    status_code=201,
    tags=["research"],
)
async def create_strategy_backtest(
    workspace_id: UUID,
    body: BacktestCreateInput,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, str | int]:
    membership = await _rest(
        request,
        token,
        "workspace_members",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "user_id": f"eq.{user.id}",
            "select": "role",
        },
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    if membership[0].get("role") not in {"owner", "admin", "analyst"}:
        raise HTTPException(status_code=403, detail="Analyst permission is required.")
    run_id = await _rest(
        request,
        token,
        "rpc/create_strategy_backtest",
        method="POST",
        payload={
            "p_workspace_id": str(workspace_id),
            "p_run": body.run.model_dump(mode="json"),
            "p_trades": [trade.model_dump(mode="json") for trade in body.trades],
        },
    )
    try:
        normalized_id = str(UUID(str(run_id)))
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="Backtest persistence returned an invalid identifier.",
        ) from exc
    return {"id": normalized_id, "status": "completed", "trade_legs": len(body.trades)}


@app.post(
    "/api/v1/workspaces/{workspace_id}/strategy-lab-runs",
    status_code=201,
    tags=["research"],
)
async def create_strategy_lab_run(
    workspace_id: UUID,
    body: StrategyLabCreateInput,
    request: Request,
    user: CurrentUser,
    token: AccessToken,
) -> dict[str, str | int]:
    membership = await _rest(
        request,
        token,
        "workspace_members",
        params={
            "workspace_id": f"eq.{workspace_id}",
            "user_id": f"eq.{user.id}",
            "select": "role",
        },
    )
    if not isinstance(membership, list) or not membership:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    if membership[0].get("role") not in {"owner", "admin", "analyst"}:
        raise HTTPException(status_code=403, detail="Analyst permission is required.")
    run_id = await _rest(
        request,
        token,
        "rpc/create_strategy_lab_run",
        method="POST",
        payload={
            "p_workspace_id": str(workspace_id),
            "p_run": body.run.model_dump(mode="json"),
            "p_trades": [trade.model_dump(mode="json") for trade in body.trades],
        },
    )
    try:
        normalized_id = str(UUID(str(run_id)))
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="Strategy-lab persistence returned an invalid identifier.",
        ) from exc
    return {"id": normalized_id, "status": "completed", "trades": len(body.trades)}
