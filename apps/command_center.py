"""Bilingual NEXUS OS Command Center backed by the authenticated Supabase Edge API."""
from __future__ import annotations

import os
from typing import Any
from urllib.parse import quote

import httpx
import streamlit as st

from nexus.data.csv_ingest import parse_market_csv


def setting(name: str, default: str = "") -> str:
    """Read deployment configuration from environment or Streamlit secrets."""
    value = os.getenv(name)
    if value:
        return value
    try:
        secret_value = st.secrets.get(name, default)
    except (AttributeError, KeyError, FileNotFoundError):
        return default
    return str(secret_value) if secret_value is not None else default


SUPABASE_URL = setting("SUPABASE_URL").rstrip("/")
PUBLISHABLE_KEY = setting("SUPABASE_PUBLISHABLE_KEY")
API_URL = setting(
    "NEXUS_API_URL",
    f"{SUPABASE_URL}/functions/v1/nexus-api" if SUPABASE_URL else "",
).rstrip("/")
INGEST_URL = setting(
    "NEXUS_INGEST_URL",
    f"{SUPABASE_URL}/functions/v1/nexus-ingest" if SUPABASE_URL else "",
).rstrip("/")
APP_URL = setting("NEXUS_APP_URL", "http://localhost:8501").rstrip("/")
TIMEOUT = httpx.Timeout(15.0, connect=5.0)
CSV_TEMPLATE = (
    "symbol,asset_class,price,currency,observed_at,source_key,retrieved_at,"
    "source_uri,license,checksum\n"
)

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
        "confirm_email": "حساب ساخته شد. لینک تأیید به ایمیل شما ارسال شده است.",
        "email_verify_success": "ایمیل تأیید شد و وارد حساب شدی.",
        "email_verify_failed": "تأیید ایمیل ناموفق بود یا لینک منقضی شده است.",
        "config_error": (
            "تنظیمات اتصال Supabase کامل نیست. متغیرهای محیطی یا Streamlit Secrets را طبق README تنظیم کن."
        ),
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
        "market_import": "ورود داده‌های بازار از CSV",
        "csv_upload": "فایل CSV",
        "download_template": "دریافت قالب CSV",
        "import_csv": "اعتبارسنجی و ورود داده‌ها",
        "import_success": "تعداد رکوردهای ثبت‌شده",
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
        "confirm_email": "Account created. Check your email for the confirmation link.",
        "email_verify_success": "Email verified. You are signed in.",
        "email_verify_failed": "Email verification failed or the link has expired.",
        "config_error": (
            (
                "Supabase connection settings are missing. Configure environment variables "
                "or Streamlit Secrets as described in README."
            )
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
        "market_import": "Import market data from CSV",
        "csv_upload": "CSV file",
        "download_template": "Download CSV template",
        "import_csv": "Validate and import",
        "import_success": "Records written",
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
    base_url: str | None = None,
) -> Any | None:
    session = st.session_state.get("nexus_session", {})
    token = session.get("access_token")
    if not token:
        return None
    endpoint = (base_url or API_URL).rstrip("/")
    headers = {
        "apikey": PUBLISHABLE_KEY,
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    try:
        response = httpx.request(
            method,
            f"{endpoint}/{path.lstrip('/')}",
            headers=headers,
            json=payload,
            timeout=TIMEOUT,
        )
        if response.status_code == 401 and refresh_session():
            session = st.session_state["nexus_session"]
            headers["Authorization"] = f"Bearer {session['access_token']}"
            response = httpx.request(
                method,
                f"{endpoint}/{path.lstrip('/')}",
                headers=headers,
                json=payload,
                timeout=TIMEOUT,
            )
        if response.status_code >= 400:
            return None
        return response.json() if response.content else None
    except (httpx.HTTPError, ValueError):
        return None


def handle_auth_callback(t: dict[str, str]) -> None:
    token_hash = st.query_params.get("token_hash")
    token_type = st.query_params.get("type")
    if not token_hash or not token_type:
        return
    if token_type not in {"signup", "email", "magiclink", "recovery", "invite", "email_change"}:
        st.error(t["email_verify_failed"])
        return
    result = auth_request("verify", {"token_hash": token_hash, "type": token_type})
    if isinstance(result, dict) and result.get("access_token"):
        save_session(result)
        st.query_params.clear()
        st.success(t["email_verify_success"])
        st.rerun()
    st.error(t["email_verify_failed"])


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
            redirect = quote(APP_URL, safe="")
            result = auth_request(
                f"signup?redirect_to={redirect}",
                {"email": email, "password": password},
            )
            if result and result.get("access_token"):
                save_session(result)
                st.rerun()
            if result and (result.get("user") or result.get("id")):
                st.success(t["confirm_email"])
            else:
                st.error(t["auth_error"])


def render_market_import(t: dict[str, str], workspace_id: str) -> None:
    with st.expander(t["market_import"], expanded=False):
        st.download_button(
            t["download_template"],
            data=CSV_TEMPLATE,
            file_name="nexus_market_data_template.csv",
            mime="text/csv",
        )
        uploaded_file = st.file_uploader(
            t["csv_upload"],
            type=["csv"],
            key=f"csv-{workspace_id}",
        )
        if uploaded_file is None:
            return
        try:
            csv_content = uploaded_file.getvalue().decode("utf-8-sig")
            observations, report = parse_market_csv(csv_content)
        except (UnicodeDecodeError, ValueError):
            st.error(t["api_error"])
            return
        quality_columns = st.columns(3)
        quality_columns[0].metric("Accepted", report.accepted)
        quality_columns[1].metric("Rejected", report.rejected)
        quality_columns[2].metric("Duplicates", report.duplicates)
        if report.warnings:
            st.warning(" · ".join(report.warnings[:5]))
        source_keys = {item.provenance.source_key for item in observations}
        if not observations:
            st.warning(t["api_error"])
            return
        if len(source_keys) != 1:
            st.error("CSV must contain exactly one source_key per import.")
            return
        if st.button(t["import_csv"], key=f"import-{workspace_id}"):
            payload = {
                "source_key": next(iter(source_keys)),
                "observations": [
                    {
                        "symbol": item.symbol,
                        "asset_class": item.asset_class.value,
                        "price": str(item.price),
                        "currency": item.currency,
                        "observed_at": item.observed_at.isoformat(),
                        "retrieved_at": item.provenance.retrieved_at.isoformat(),
                        "source_uri": item.provenance.source_uri,
                        "license": item.provenance.license,
                        "checksum": item.provenance.checksum,
                        "metadata": item.metadata,
                    }
                    for item in observations
                ],
            }
            result = api_request(
                "POST",
                f"/workspaces/{workspace_id}/market-observations",
                payload,
                base_url=INGEST_URL,
            )
            if isinstance(result, dict) and result.get("status") == "succeeded":
                st.success(f"{t['import_success']}: {result.get('records_written', 0)}")
                st.caption(f"Ingestion run: {result.get('ingestion_run_id', '')}")
            else:
                st.error(t["api_error"])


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
        render_market_import(t, workspace_id)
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
    handle_auth_callback(t)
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
