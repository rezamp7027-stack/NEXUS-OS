"""Bilingual NEXUS OS Command Center backed by the authenticated Supabase Edge API."""
from __future__ import annotations

import os
from typing import Any

import httpx
import streamlit as st

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
API_URL = os.getenv(
    "NEXUS_API_URL",
    f"{SUPABASE_URL}/functions/v1/nexus-api" if SUPABASE_URL else "",
).rstrip("/")
TIMEOUT = httpx.Timeout(15.0, connect=5.0)

TEXT = {
    "fa": {
        "title": "NEXUS OS",
        "subtitle": "مرکز فرماندهی هوشمندی و تحلیل",
        "language": "زبان",
        "login": "ورود",
        "signup": "ساخت حساب",
        "email": "ایمیل",
        "password": "رمز عبور",
        "login_button": "ورود به حساب",
        "signup_button": "ثبت‌نام",
        "confirm_email": "حساب ساخته شد. اگر تأیید ایمیل فعال است، لینک تأیید را بررسی کن.",
        "config_error": "تنظیمات اتصال Supabase کامل نیست. فایل .env را طبق README تنظیم کن.",
        "auth_error": "ورود یا ثبت‌نام انجام نشد. اطلاعات را بررسی کن و دوباره تلاش کن.",
        "logout": "خروج",
        "workspaces": "فضاهای کاری",
        "create_workspace": "ساخت فضای کاری",
        "workspace_name": "نام فضای کاری",
        "workspace_slug": "شناسه انگلیسی (slug)",
        "create": "ایجاد",
        "overview": "نمای کلی",
        "data_sources": "منابع داده",
        "ingestions": "دریافت داده",
        "alerts": "هشدارها",
        "approvals": "درخواست‌های تأیید",
        "empty": "هنوز فضای کاری ایجاد نشده است.",
        "api_error": "دریافت اطلاعات از API ناموفق بود.",
        "created": "فضای کاری ایجاد شد.",
        "role_note": "نمایش اطلاعات بر اساس نقش و سیاست‌های امنیتی پایگاه داده محدود شده است.",
        "welcome": "برای شروع وارد حساب شو یا حساب جدید بساز.",
    },
    "en": {
        "title": "NEXUS OS",
        "subtitle": "Intelligence and Analytics Command Center",
        "language": "Language",
        "login": "Sign in",
        "signup": "Create account",
        "email": "Email",
        "password": "Password",
        "login_button": "Sign in",
        "signup_button": "Sign up",
        "confirm_email": "Account created. Check your email if confirmation is enabled.",
        "config_error": (
            "Supabase connection settings are missing. Configure .env as described in README."
        ),
        "auth_error": "Authentication failed. Check your details and try again.",
        "logout": "Sign out",
        "workspaces": "Workspaces",
        "create_workspace": "Create workspace",
        "workspace_name": "Workspace name",
        "workspace_slug": "English workspace slug",
        "create": "Create",
        "overview": "Overview",
        "data_sources": "Data sources",
        "ingestions": "Ingestion runs",
        "alerts": "Alerts",
        "approvals": "Approvals",
        "empty": "No workspace has been created yet.",
        "api_error": "The API request failed.",
        "created": "Workspace created.",
        "role_note": (
            "Visible information is constrained by your role and database security policies."
        ),
        "welcome": "Sign in or create an account to begin.",
    },
}


def save_session(payload: dict[str, Any]) -> None:
    st.session_state["nexus_session"] = {
        "access_token": payload.get("access_token", ""),
        "refresh_token": payload.get("refresh_token", ""),
        "user": payload.get("user", {}),
    }


def clear_session() -> None:
    st.session_state.pop("nexus_session", None)


def logout_session() -> None:
    session = st.session_state.get("nexus_session", {})
    token = session.get("access_token")
    if token and SUPABASE_URL and PUBLISHABLE_KEY:
        try:
            httpx.post(
                f"{SUPABASE_URL}/auth/v1/logout",
                headers={
                    "apikey": PUBLISHABLE_KEY,
                    "Authorization": f"Bearer {token}",
                },
                timeout=TIMEOUT,
            )
        except httpx.HTTPError:
            pass
    clear_session()


def auth_request(path: str, payload: dict[str, str]) -> dict[str, Any] | None:
    try:
        response = httpx.post(
            f"{SUPABASE_URL}/auth/v1/{path}",
            headers={"apikey": PUBLISHABLE_KEY, "Content-Type": "application/json"},
            json=payload,
            timeout=TIMEOUT,
        )
        if response.status_code >= 400:
            return None
        result = response.json()
        return result if isinstance(result, dict) else None
    except (httpx.HTTPError, ValueError):
        return None


def refresh_session() -> bool:
    session = st.session_state.get("nexus_session", {})
    refresh_token = session.get("refresh_token")
    if not refresh_token:
        return False
    refreshed = auth_request("token?grant_type=refresh_token", {"refresh_token": refresh_token})
    if not refreshed or not refreshed.get("access_token"):
        clear_session()
        return False
    save_session(refreshed)
    return True


def api_request(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
) -> Any | None:
    session = st.session_state.get("nexus_session", {})
    token = session.get("access_token")
    if not token:
        return None
    headers = {
        "apikey": PUBLISHABLE_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    try:
        response = httpx.request(
            method,
            f"{API_URL}/{path.lstrip('/')}",
            headers=headers,
            json=payload,
            timeout=TIMEOUT,
        )
        if response.status_code == 401 and refresh_session():
            session = st.session_state["nexus_session"]
            headers["Authorization"] = f"Bearer {session['access_token']}"
            response = httpx.request(
                method,
                f"{API_URL}/{path.lstrip('/')}",
                headers=headers,
                json=payload,
                timeout=TIMEOUT,
            )
        if response.status_code >= 400:
            return None
        return response.json() if response.content else None
    except (httpx.HTTPError, ValueError):
        return None


def render_auth(t: dict[str, str]) -> None:
    st.info(t["welcome"])
    login_tab, signup_tab = st.tabs([t["login"], t["signup"]])
    with login_tab:
        with st.form("nexus-login"):
            email = st.text_input(t["email"], key="login-email")
            password = st.text_input(t["password"], type="password", key="login-password")
            submitted = st.form_submit_button(t["login_button"], use_container_width=True)
        if submitted:
            result = auth_request(
                "token?grant_type=password",
                {"email": email, "password": password},
            )
            if result and result.get("access_token"):
                save_session(result)
                st.rerun()
            st.error(t["auth_error"])
    with signup_tab:
        with st.form("nexus-signup"):
            email = st.text_input(t["email"], key="signup-email")
            password = st.text_input(t["password"], type="password", key="signup-password")
            submitted = st.form_submit_button(t["signup_button"], use_container_width=True)
        if submitted:
            result = auth_request("signup", {"email": email, "password": password})
            if result and result.get("access_token"):
                save_session(result)
                st.rerun()
            if result and (result.get("user") or result.get("id")):
                st.success(t["confirm_email"])
            else:
                st.error(t["auth_error"])


def render_dashboard(t: dict[str, str]) -> None:
    session = st.session_state.get("nexus_session", {})
    user = session.get("user", {})
    with st.sidebar:
        st.caption(user.get("email", "Authenticated user"))
        if st.button(t["logout"], use_container_width=True):
            logout_session()
            st.rerun()
    workspaces = api_request("GET", "/workspaces")
    if not isinstance(workspaces, list):
        st.error(t["api_error"])
        return
    st.subheader(t["workspaces"])
    if workspaces:
        selected_index = st.selectbox(
            t["overview"],
            range(len(workspaces)),
            format_func=lambda index: (
                f"{workspaces[index].get('name', 'Workspace')} · "
                f"{workspaces[index].get('slug', '')}"
            ),
        )
        selected = workspaces[selected_index]
        workspace_id = selected["id"]
        overview = api_request("GET", f"/workspaces/{workspace_id}/overview")
        if not isinstance(overview, dict):
            st.error(t["api_error"])
            return
        source_count = sum(overview.get("data_sources", {}).values())
        ingestion_count = sum(overview.get("ingestion_runs", {}).values())
        alert_count = sum(overview.get("alerts_by_status", {}).values())
        approval_count = sum(overview.get("approvals", {}).values())
        columns = st.columns(4)
        columns[0].metric(t["data_sources"], source_count)
        columns[1].metric(t["ingestions"], ingestion_count)
        columns[2].metric(t["alerts"], alert_count)
        columns[3].metric(t["approvals"], approval_count)
        with st.expander(t["overview"], expanded=True):
            st.json(overview)
        st.caption(t["role_note"])
    else:
        st.info(t["empty"])

    with st.expander(t["create_workspace"], expanded=not workspaces):
        with st.form("nexus-create-workspace"):
            name = st.text_input(t["workspace_name"])
            slug = st.text_input(t["workspace_slug"])
            submitted = st.form_submit_button(t["create"], use_container_width=True)
        if submitted:
            result = api_request("POST", "/workspaces", {"name": name, "slug": slug})
            if isinstance(result, dict) and result.get("id"):
                st.success(t["created"])
                st.rerun()
            st.error(t["api_error"])


def main() -> None:
    st.set_page_config(page_title="NEXUS OS", page_icon="◈", layout="wide")
    language = st.sidebar.selectbox(
        "Language / زبان",
        ["fa", "en"],
        format_func=lambda value: "فارسی" if value == "fa" else "English",
    )
    t = TEXT[language]
    st.title(t["title"])
    st.caption(t["subtitle"])
    if not SUPABASE_URL or not PUBLISHABLE_KEY or not API_URL:
        st.error(t["config_error"])
        return
    if not st.session_state.get("nexus_session", {}).get("access_token"):
        render_auth(t)
        return
    render_dashboard(t)


if __name__ == "__main__":
    main()
