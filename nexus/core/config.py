"""Typed application settings. Secrets are read from environment variables only."""
from functools import lru_cache

from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    app_name: str = Field(default="NEXUS OS", validation_alias="NEXUS_APP_NAME")
    environment: str = Field(
        default="development",
        validation_alias=AliasChoices("NEXUS_ENV", "ENVIRONMENT"),
    )
    log_level: str = Field(
        default="INFO",
        validation_alias=AliasChoices("NEXUS_LOG_LEVEL", "LOG_LEVEL"),
    )
    default_locale: str = Field(default="fa", validation_alias="NEXUS_DEFAULT_LOCALE")
    supported_locales: str = Field(
        default="fa,en",
        validation_alias="NEXUS_SUPPORTED_LOCALES",
    )
    supabase_url: str | None = Field(
        default=None,
        validation_alias=AliasChoices("SUPABASE_URL", "NEXUS_SUPABASE_URL"),
    )
    supabase_publishable_key: str | None = Field(
        default=None,
        validation_alias=AliasChoices("SUPABASE_PUBLISHABLE_KEY", "NEXUS_SUPABASE_PUBLISHABLE_KEY"),
    )
    supabase_secret_key: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("SUPABASE_SECRET_KEY", "NEXUS_SUPABASE_SECRET_KEY"),
    )

    @property
    def locales(self) -> tuple[str, ...]:
        return tuple(item.strip() for item in self.supported_locales.split(",") if item.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
