"""Typed, provenance-aware contracts shared by ingestion and analytics."""
from datetime import datetime, timezone
from decimal import Decimal
from enum import StrEnum
from typing import Any
from pydantic import BaseModel, ConfigDict, Field, field_validator

class AssetClass(StrEnum):
    FX = "fx"
    COMMODITY = "commodity"
    EQUITY = "equity"
    CRYPTO = "crypto"
    INDEX = "index"
    OTHER = "other"

class DataProvenance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source_key: str = Field(min_length=1, max_length=120)
    retrieved_at: datetime
    source_uri: str | None = None
    checksum: str | None = None
    license: str | None = None

    @field_validator("retrieved_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("retrieved_at must be timezone-aware")
        return value.astimezone(timezone.utc)

class MarketObservation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=40)
    asset_class: AssetClass
    price: Decimal = Field(ge=0)
    currency: str = Field(min_length=3, max_length=8)
    observed_at: datetime
    provenance: DataProvenance
    metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("observed_at")
    @classmethod
    def normalize_observed_at(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("observed_at must be timezone-aware")
        return value.astimezone(timezone.utc)

class QualityReport(BaseModel):
    accepted: int = Field(ge=0)
    rejected: int = Field(ge=0)
    duplicates: int = Field(ge=0)
    warnings: list[str] = Field(default_factory=list)
