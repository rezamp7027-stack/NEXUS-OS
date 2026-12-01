from pathlib import Path

from streamlit.testing.v1 import AppTest

APP_PATH = Path(__file__).resolve().parents[1] / "apps" / "command_center.py"


def test_command_center_demo_landing_renders():
    app = AppTest.from_file(str(APP_PATH), default_timeout=20).run()
    assert not app.exception


def test_command_center_strategy_lab_renders_without_files():
    app = AppTest.from_file(str(APP_PATH), default_timeout=20).run()
    app.sidebar.radio[1].set_value("آزمایشگاه استراتژی").run()
    assert not app.exception
    assert any("بک‌تست XAUUSD" in item.value for item in app.subheader)


def test_command_center_traderspy_page_renders_without_fetching():
    app = AppTest.from_file(str(APP_PATH), default_timeout=20).run()
    app.sidebar.radio[1].set_value("بازار زنده TraderSpy").run()
    assert not app.exception
