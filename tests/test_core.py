from nexus.core.config import Settings
from nexus.core.health import health_payload


def test_default_locales_are_bilingual() -> None:
    assert Settings().locales == ("fa", "en")


def test_health_payload_is_process_only() -> None:
    payload = health_payload()
    assert payload["status"] == "ok"
    assert payload["checks"]["process"] == "ok"
