"""Minimal NEXUS Command Center shell; install with the optional UI extra."""
import streamlit as st

from nexus.core.config import get_settings
from nexus.core.health import health_payload

settings = get_settings()
st.set_page_config(page_title=settings.app_name, page_icon="◈", layout="wide")
st.title("NEXUS OS")
st.caption("Intelligence · Analytics · Automation")
health = health_payload()
left, middle, right = st.columns(3)
left.metric("Core process", health["status"].upper())
middle.metric("Default language", settings.default_locale.upper())
right.metric("Modules", "9 planned")
st.subheader("System modules")
modules = [
    ("Financial Intelligence", "Foundation"),
    ("Data Engineering", "Foundation"),
    ("Business Intelligence", "Planned"),
    ("AI & ML Lab", "Planned"),
    ("Research & Knowledge", "Planned"),
    ("Autonomous Agents", "Planned"),
    ("Automation Hub", "Planned"),
    ("Security & Observability", "Foundation"),
    ("Command Center", "Prototype"),
]
for row in range(0, len(modules), 3):
    cols = st.columns(3)
    for col, (name, module_status) in zip(cols, modules[row : row + 3], strict=False):
        with col:
            st.markdown(f"**{name}**")
            st.caption(module_status)
st.info(
    "Live database and market data are enabled only after server-side secrets "
    "and source connectors are configured."
)
