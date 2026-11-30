"""Typed application settings. Secrets are read from environment variables only."""
from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "NEXUS OS"
    environment: str = "development"
    log_level: str = "INFO"
    default_locale: str = "fa"
    supported_locales: str = "fa,en"
    supabase_url: str | None = None
    supabase_publishable_key: str | None = None
    supabase_secret_key: SecretStr | None = None

    @property
    def locales(self) -> tuple[str, ...]:
        return tuple(item.strip() for item in self.supported_locales.split(",") if item.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
