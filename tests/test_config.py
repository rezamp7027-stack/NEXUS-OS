from nexus.core.config import Settings


def test_settings_accept_nexus_environment_names() -> None:
    settings = Settings(
        NEXUS_ENV="production",
        NEXUS_DEFAULT_LOCALE="en",
        NEXUS_SUPPORTED_LOCALES="fa,en",
        SUPABASE_URL="https://project.example.test",
        SUPABASE_PUBLISHABLE_KEY="sb_publishable_test",
    )
    assert settings.environment == "production"
    assert settings.default_locale == "en"
    assert settings.locales == ("fa", "en")
    assert settings.supabase_url == "https://project.example.test"
    assert settings.supabase_publishable_key == "sb_publishable_test"
