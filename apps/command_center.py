"""Bilingual NEXUS OS Command Center."""

from __future__ import annotations

import math
import os
import re
from typing import Any
from urllib.parse import quote

import httpx
import pandas as pd
import streamlit as st

from nexus.data.csv_ingest import parse_market_csv
from nexus.data.ohlc_csv import parse_ohlc_csv
from nexus.integrations.traderspy import TraderSpyClient, TraderSpyError
from nexus.modules.research.xauusd_liquidity_pinbar import StrategyConfig, run_backtest


def setting(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value:
        return value
    try:
        value = st.secrets.get(name, default)
    except (AttributeError, KeyError, FileNotFoundError):
        return default
    return str(value) if value is not None else default


SUPABASE_URL = setting("SUPABASE_URL").rstrip("/")
PUBLISHABLE_KEY = setting("SUPABASE_PUBLISHABLE_KEY")
API_URL = setting(
    "NEXUS_API_URL", f"{SUPABASE_URL}/functions/v1/nexus-api" if SUPABASE_URL else ""
).rstrip("/")
INGEST_URL = setting(
    "NEXUS_INGEST_URL",
    f"{SUPABASE_URL}/functions/v1/nexus-ingest" if SUPABASE_URL else "",
).rstrip("/")
APP_URL = setting("NEXUS_APP_URL", "http://localhost:8501").rstrip("/")
TIMEOUT = httpx.Timeout(20.0, connect=6.0)
CSV_TEMPLATE = (
    "symbol,asset_class,price,currency,observed_at,source_key,retrieved_at,"
    "source_uri,license,checksum\n"
)

TEXT = {
    "fa": {
        "title": "NEXUS OS",
        "subtitle": "مرکز فرماندهی هوشمندی و تحلیل",
        "welcome": "برای شروع وارد حساب شو یا حساب جدید بساز.",
        "login": "ورود",
        "signup": "ساخت حساب",
        "email": "ایمیل",
        "password": "رمز عبور",
        "login_button": "ورود به حساب",
        "signup_button": "ثبت‌نام",
        "confirm_email": "حساب ساخته شد. لینک تأیید به ایمیل شما ارسال شده است.",
        "verify_ok": "ایمیل تأیید شد.",
        "verify_fail": "تأیید ایمیل ناموفق بود یا لینک منقضی شده است.",
        "config_error": (
            "تنظیمات اتصال Supabase کامل نیست. متغیرهای محیطی یا "
            "Streamlit Secrets را بررسی کن."
        ),
        "auth_error": "ورود یا ثبت‌نام انجام نشد. اطلاعات را بررسی کن.",
        "logout": "خروج",
        "workspaces": "فضاهای کاری",
        "create_workspace": "ساخت فضای کاری",
        "workspace_name": "نام فضای کاری",
        "workspace_slug": "شناسه انگلیسی (slug)",
        "create": "ایجاد",
        "overview": "نمای کلی",
        "sources": "منابع داده",
        "ingestions": "تاریخچه دریافت",
        "market": "داده‌های بازار",
        "strategy": "آزمایشگاه استراتژی",
        "alerts": "هشدارها",
        "approvals": "تأییدها",
        "empty": "هنوز فضای کاری ایجاد نشده است.",
        "api_error": "دریافت اطلاعات از سرویس ناموفق بود.",
        "created": "فضای کاری ایجاد شد.",
        "market_import": "ورود داده‌های بازار از CSV",
        "csv_upload": "فایل CSV",
        "download_template": "دریافت قالب CSV",
        "import_csv": "اعتبارسنجی و ورود داده‌ها",
        "import_success": "رکورد ثبت‌شده",
        "records": "رکورد",
        "latest": "آخرین قیمت‌ها",
        "no_data": "داده‌ای برای نمایش وجود ندارد.",
        "role_note": "اطلاعات بر اساس عضویت و نقش فضای کاری نمایش داده می‌شود.",
        "all": "همه",
        "search": "جست‌وجو",
        "status": "وضعیت",
        "symbol": "نماد",
        "price": "قیمت",
        "time": "زمان",
        "source": "منبع",
        "severity": "شدت",
        "title_col": "عنوان",
        "details": "جزئیات",
        "accepted": "پذیرفته‌شده",
        "rejected": "ردشده",
        "duplicates": "تکراری",
        "invalid_csv": "ساختار فایل CSV معتبر نیست یا ستون‌های لازم را ندارد.",
        "slug_hint": "فقط حروف کوچک انگلیسی، عدد و خط تیره؛ حداقل ۲ کاراکتر.",
        "refresh": "به‌روزرسانی",
        "traderspy": "بازار زنده کریپتو",
    },
    "en": {
        "title": "NEXUS OS",
        "subtitle": "Intelligence and Analytics Command Center",
        "welcome": "Sign in or create an account to begin.",
        "login": "Sign in",
        "signup": "Create account",
        "email": "Email",
        "password": "Password",
        "login_button": "Sign in",
        "signup_button": "Sign up",
        "confirm_email": "Account created. Check your email for the confirmation link.",
        "verify_ok": "Email verified.",
        "verify_fail": "Email verification failed or the link has expired.",
        "config_error": (
            "Supabase connection settings are missing. Configure environment variables "
            "or Streamlit Secrets."
        ),
        "auth_error": "Authentication failed. Check your details.",
        "logout": "Sign out",
        "workspaces": "Workspaces",
        "create_workspace": "Create workspace",
        "workspace_name": "Workspace name",
        "workspace_slug": "English workspace slug",
        "create": "Create",
        "overview": "Overview",
        "sources": "Data sources",
        "ingestions": "Ingestion history",
        "market": "Market data",
        "strategy": "Strategy lab",
        "alerts": "Alerts",
        "approvals": "Approvals",
        "empty": "No workspace has been created yet.",
        "api_error": "The service request failed.",
        "created": "Workspace created.",
        "market_import": "Import market data from CSV",
        "csv_upload": "CSV file",
        "download_template": "Download CSV template",
        "import_csv": "Validate and import",
        "import_success": "Records written",
        "records": "Records",
        "latest": "Latest prices",
        "no_data": "No data available.",
        "role_note": "Information is scoped to your workspace membership and role.",
        "all": "All",
        "search": "Search",
        "status": "Status",
        "symbol": "Symbol",
        "price": "Price",
        "time": "Time",
        "source": "Source",
        "severity": "Severity",
        "title_col": "Title",
        "details": "Details",
        "accepted": "Accepted",
        "rejected": "Rejected",
        "duplicates": "Duplicates",
        "invalid_csv": "CSV format is invalid or required columns are missing.",
        "slug_hint": "Lowercase English letters, numbers and hyphens; at least 2 characters.",
        "refresh": "Refresh",
        "traderspy": "Live crypto markets",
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
    refresh_token = st.session_state.get("nexus_session", {}).get("refresh_token")
    if not refresh_token:
        return False
    result = auth_request(
        "token?grant_type=refresh_token", {"refresh_token": refresh_token}
    )
    if not result or not result.get("access_token"):
        clear_session()
        return False
    save_session(result)
    return True


def api_request(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    base_url: str | None = None,
) -> Any | None:
    token = st.session_state.get("nexus_session", {}).get("access_token")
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
            headers["Authorization"] = (
                f"Bearer {st.session_state['nexus_session']['access_token']}"
            )
            response = httpx.request(
                method,
                f"{endpoint}/{path.lstrip('/')}",
                headers=headers,
                json=payload,
                timeout=TIMEOUT,
            )
        if response.status_code >= 400:
            try:
                detail = response.json().get("error") or response.json().get("detail")
            except ValueError:
                detail = None
            st.session_state["nexus_last_api_error"] = (
                f"{response.status_code}: {detail or response.reason_phrase}"
            )
            return None
        return response.json() if response.content else None
    except (httpx.HTTPError, ValueError) as exc:
        st.session_state["nexus_last_api_error"] = str(exc)
        return None


def logout_session() -> None:
    session = st.session_state.get("nexus_session", {})
    token = session.get("access_token")
    if token and SUPABASE_URL and PUBLISHABLE_KEY:
        try:
            httpx.post(
                f"{SUPABASE_URL}/auth/v1/logout",
                headers={"apikey": PUBLISHABLE_KEY, "Authorization": f"Bearer {token}"},
                timeout=TIMEOUT,
            )
        except httpx.HTTPError:
            pass
    clear_session()


def handle_auth_callback(t: dict[str, str]) -> None:
    token_hash, token_type = (
        st.query_params.get("token_hash"),
        st.query_params.get("type"),
    )
    if not token_hash or not token_type:
        return
    if token_type not in {
        "signup",
        "email",
        "magiclink",
        "recovery",
        "invite",
        "email_change",
    }:
        st.error(t["verify_fail"])
        return
    result = auth_request("verify", {"token_hash": token_hash, "type": token_type})
    if result and result.get("access_token"):
        save_session(result)
        st.query_params.clear()
        st.success(t["verify_ok"])
        st.rerun()
    st.error(t["verify_fail"])


def render_auth(t: dict[str, str]) -> None:
    st.info(t["welcome"])
    login_tab, signup_tab = st.tabs([t["login"], t["signup"]])
    with login_tab:
        with st.form("nexus-login"):
            email = st.text_input(t["email"], key="login-email")
            password = st.text_input(
                t["password"], type="password", key="login-password"
            )
            submitted = st.form_submit_button(t["login_button"], width="stretch")
        if submitted:
            result = auth_request(
                "token?grant_type=password", {"email": email, "password": password}
            )
            if result and result.get("access_token"):
                save_session(result)
                st.rerun()
            st.error(t["auth_error"])
    with signup_tab:
        with st.form("nexus-signup"):
            email = st.text_input(t["email"], key="signup-email")
            password = st.text_input(
                t["password"], type="password", key="signup-password"
            )
            submitted = st.form_submit_button(t["signup_button"], width="stretch")
        if submitted:
            result = auth_request(
                f"signup?redirect_to={quote(APP_URL, safe='')}",
                {"email": email, "password": password},
            )
            if result and result.get("access_token"):
                save_session(result)
                st.rerun()
            elif result and (result.get("user") or result.get("id")):
                st.success(t["confirm_email"])
            else:
                st.error(t["auth_error"])


def _records_frame(rows: Any) -> pd.DataFrame:
    if not isinstance(rows, list) or not rows:
        return pd.DataFrame()
    return pd.json_normalize(rows, sep="_")


def _show_error(t: dict[str, str]) -> None:
    detail = st.session_state.get("nexus_last_api_error")
    st.error(f"{t['api_error']} {detail}" if detail else t["api_error"])


def render_strategy_lab(
    language: str,
    workspace_id: str | None = None,
    can_save: bool = False,
) -> None:
    fa = language == "fa"
    labels = {
        "title": "بک‌تست XAUUSD · نقدینگی و پین‌بار"
        if fa
        else "XAUUSD · Liquidity Sweep + Pin Bar",
        "description": (
            "ورود M5، ساختار H1، سه فایل مستقل BID M5، ASK M5 و BID H1. "
            "زمان‌های بدون منطقه زمانی UTC فرض می‌شوند."
            if fa
            else "M5 entries, H1 structure. Upload separate BID M5, ASK M5 and BID H1 CSV files. "
            "Naive timestamps are interpreted as UTC."
        ),
        "research_only": (
            "فقط ابزار تحقیق و بک‌تست است؛ هیچ سفارش واقعی ارسال نمی‌کند. "
            "نتیجه مثبت یا منفی این نمونه به‌تنهایی اثبات‌کننده مزیت معاملاتی نیست."
            if fa
            else (
                "Research only. No live orders are placed. "
                "A single backtest sample does not prove a tradable edge."
            )
        ),
        "bid_m5": "فایل BID پنج‌دقیقه‌ای" if fa else "BID M5 CSV",
        "ask_m5": "فایل ASK پنج‌دقیقه‌ای" if fa else "ASK M5 CSV",
        "bid_h1": "فایل BID یک‌ساعته" if fa else "BID H1 CSV",
        "template": "دانلود قالب OHLC" if fa else "Download OHLC template",
        "legs": "تعداد پله‌های خروج" if fa else "Target legs",
        "tolerance": "حداقل عبور از نقدینگی × ATR" if fa else "Sweep tolerance × ATR",
        "entry_buffer": "فاصله ورود از بسته‌شدن پین‌بار ($)"
        if fa
        else "Entry buffer from pin close ($)",
        "stop_buffer": "حاشیه حد ضرر ($)" if fa else "Stop buffer ($)",
        "slippage": "اسلیپیج هر اجرا ($)" if fa else "Slippage per fill ($)",
        "holding": "حداکثر کندل نگهداری" if fa else "Maximum holding bars",
        "age": "حداکثر عمر سطح H1 (ساعت)" if fa else "Maximum H1 level age (hours)",
        "run": "اجرای بک‌تست" if fa else "Run backtest",
        "missing": "هر سه فایل BID M5، ASK M5 و BID H1 را بارگذاری کن."
        if fa
        else "Upload all three files: BID M5, ASK M5 and BID H1.",
        "legs_metric": "تعداد پله‌ها" if fa else "Trade legs",
        "setups": "ستاپ‌های پرشده" if fa else "Filled setups",
        "win_rate": "نرخ برد" if fa else "Win rate",
        "pf": "Profit Factor",
        "expectancy": "امید ریاضی (R)" if fa else "Expectancy (R)",
        "net_r": "خالص R" if fa else "Net R",
        "drawdown": "افت سرمایه تحقق‌یافته (R)" if fa else "Realized drawdown (R)",
        "ledger": "دفتر معاملات" if fa else "Trade ledger",
        "download": "دانلود دفتر معاملات" if fa else "Download trade ledger",
        "save": "ذخیره در فضای کاری" if fa else "Save to workspace",
        "saved": "نتایج بک‌تست در دیتابیس ذخیره شد."
        if fa
        else "Backtest results saved to the database.",
        "history": "بک‌تست‌های قبلی" if fa else "Previous backtests",
        "no_history": "هنوز بک‌تستی ذخیره نشده است."
        if fa
        else "No saved backtests yet.",
        "no_trades": "در این بازه معامله‌ای با شرایط تعریف‌شده پیدا نشد."
        if fa
        else "No filled trades matched the current rules in this data window.",
        "negative": "امید ریاضی این نمونه منفی است؛ آن را مبنای معامله زنده قرار نده."
        if fa
        else "This sample has negative expectancy. Do not use it as a live-trading signal.",
        "no_save": "ذخیره‌سازی فقط برای نقش‌های owner، admin و analyst فعال است."
        if fa
        else "Saving requires the owner, admin or analyst workspace role.",
    }
    st.subheader(labels["title"])
    st.caption(labels["description"])
    st.warning(labels["research_only"])

    key_suffix = workspace_id or "demo"
    state_key = f"nexus_xauusd_backtest_{key_suffix}"
    template = (
        "timestamp,open,high,low,close\n"
        "2026-01-01T00:00:00Z,2300.00,2302.00,2298.00,2301.00\n"
    )
    st.download_button(
        labels["template"],
        template,
        file_name="xauusd_ohlc_template.csv",
        mime="text/csv",
        key=f"xauusd-template-{key_suffix}",
    )
    uploads = st.columns(3)
    with uploads[0]:
        bid_m5_file = st.file_uploader(
            labels["bid_m5"], type=["csv"], key=f"xauusd-bid-m5-{key_suffix}"
        )
    with uploads[1]:
        ask_m5_file = st.file_uploader(
            labels["ask_m5"], type=["csv"], key=f"xauusd-ask-m5-{key_suffix}"
        )
    with uploads[2]:
        bid_h1_file = st.file_uploader(
            labels["bid_h1"], type=["csv"], key=f"xauusd-bid-h1-{key_suffix}"
        )

    controls = st.columns(3)
    legs = controls[0].select_slider(
        labels["legs"], options=[1, 2, 3], value=3, key=f"xauusd-legs-{key_suffix}"
    )
    tolerance = controls[1].number_input(
        labels["tolerance"],
        min_value=0.03,
        max_value=0.75,
        value=0.12,
        step=0.01,
        key=f"xauusd-tolerance-{key_suffix}",
    )
    slippage = controls[2].number_input(
        labels["slippage"],
        min_value=0.0,
        max_value=0.5,
        value=0.02,
        step=0.01,
        key=f"xauusd-slippage-{key_suffix}",
    )
    controls2 = st.columns(3)
    entry_buffer = controls2[0].number_input(
        labels["entry_buffer"],
        min_value=0.0,
        max_value=0.5,
        value=0.02,
        step=0.01,
        key=f"xauusd-entry-buffer-{key_suffix}",
    )
    stop_buffer = controls2[1].number_input(
        labels["stop_buffer"],
        min_value=0.0,
        max_value=0.5,
        value=0.05,
        step=0.01,
        key=f"xauusd-stop-buffer-{key_suffix}",
    )
    holding = controls2[2].select_slider(
        labels["holding"],
        options=[24, 48, 96, 144, 288, 432, 576],
        value=288,
        key=f"xauusd-holding-{key_suffix}",
    )
    max_age = st.select_slider(
        labels["age"],
        options=[24, 48, 72, 120, 168, 240, 360, 720],
        value=240,
        key=f"xauusd-age-{key_suffix}",
    )

    if st.button(labels["run"], type="primary", key=f"xauusd-run-{key_suffix}"):
        if not (bid_m5_file and ask_m5_file and bid_h1_file):
            st.error(labels["missing"])
        else:
            try:
                bid_m5 = parse_ohlc_csv(bid_m5_file.getvalue())
                ask_m5 = parse_ohlc_csv(ask_m5_file.getvalue())
                bid_h1 = parse_ohlc_csv(bid_h1_file.getvalue())
                config = StrategyConfig(
                    legs=int(legs),
                    level_tolerance_atr=float(tolerance),
                    entry_buffer_price=float(entry_buffer),
                    stop_buffer_price=float(stop_buffer),
                    slippage_price=float(slippage),
                    max_holding_bars=int(holding),
                    max_level_age_h1=int(max_age),
                )
                trade_frame, metrics = run_backtest(bid_m5, ask_m5, bid_h1, config)
                st.session_state[state_key] = {
                    "trades": trade_frame,
                    "metrics": metrics,
                    "saved_id": None,
                }
                st.success(
                    "Backtest completed." if not fa else "بک‌تست با موفقیت اجرا شد."
                )
            except (ValueError, TypeError, KeyError) as exc:
                st.error(
                    f"{'خطای داده یا تنظیمات' if fa else 'Data or configuration error'}: {exc}"
                )

    result = st.session_state.get(state_key)
    if result:
        metrics = result["metrics"]
        trades = result["trades"]
        values = st.columns(4)
        values[0].metric(labels["legs_metric"], metrics.get("trade_legs", 0))
        values[1].metric(labels["setups"], metrics.get("setups", 0))
        values[2].metric(
            labels["win_rate"],
            "—"
            if metrics.get("win_rate_pct") is None
            else f"{metrics['win_rate_pct']:.2f}%",
        )
        values[3].metric(
            labels["pf"],
            "—"
            if metrics.get("profit_factor") is None
            else f"{metrics['profit_factor']:.3f}",
        )
        values2 = st.columns(3)
        values2[0].metric(
            labels["expectancy"],
            "—"
            if metrics.get("expectancy_r") is None
            else f"{metrics['expectancy_r']:.4f}R",
        )
        values2[1].metric(labels["net_r"], f"{metrics.get('net_r', 0):.3f}R")
        values2[2].metric(
            labels["drawdown"], f"{metrics.get('max_drawdown_r', 0):.3f}R"
        )
        if metrics.get("expectancy_r") is not None and metrics["expectancy_r"] < 0:
            st.warning(labels["negative"])
        st.caption(
            f"{metrics['data'].get('m5_bars', 0):,} M5 bars · "
            f"{metrics['data'].get('h1_bars', 0):,} H1 bars · "
            f"{metrics['data'].get('from_utc')} → {metrics['data'].get('to_utc')}"
        )
        if trades.empty:
            st.info(labels["no_trades"])
        else:
            st.subheader(labels["ledger"])
            st.dataframe(trades, width="stretch", hide_index=True)
            st.download_button(
                labels["download"],
                trades.to_csv(index=False).encode("utf-8-sig"),
                file_name="xauusd-liquidity-pinbar-trades.csv",
                mime="text/csv",
                key=f"xauusd-download-{key_suffix}",
            )
        if workspace_id and can_save and result.get("saved_id") is None:
            if st.button(labels["save"], key=f"xauusd-save-{key_suffix}"):
                time_columns = [
                    "signal_time",
                    "entry_time",
                    "exit_time",
                    "pinbar_time",
                    "confirmation_time",
                ]
                trade_records = []
                for item in trades.to_dict(orient="records"):
                    row = dict(item)
                    for column in time_columns:
                        row[column] = pd.Timestamp(row[column]).isoformat()
                    row["entry_price"] = float(row.pop("entry"))
                    row["stop_price"] = float(row.pop("stop"))
                    row["target_price"] = float(row.pop("target"))
                    row["exit_price"] = float(row.pop("exit"))
                    row["setup_id"] = int(row["setup_id"])
                    row["leg"] = int(row["leg"])
                    trade_records.append(row)
                payload = {
                    "run": {
                        "strategy_key": "xauusd_liquidity_pinbar_v1",
                        "symbol": "XAUUSD",
                        "entry_timeframe": "5m",
                        "structure_timeframe": "1h",
                        "data_source": "broker_csv_upload",
                        "quote_basis": "bid_ask",
                        "data_from": metrics["data"]["from_utc"],
                        "data_to": metrics["data"]["to_utc"],
                        "parameters": metrics["config"],
                        "metrics": metrics,
                    },
                    "trades": trade_records,
                }
                saved = api_request(
                    "POST", f"/workspaces/{workspace_id}/strategy-backtests", payload
                )
                if isinstance(saved, dict) and saved.get("id"):
                    result["saved_id"] = saved["id"]
                    st.success(labels["saved"])
                else:
                    _show_error(TEXT[language])
        elif workspace_id and not can_save:
            st.info(labels["no_save"])
        elif not workspace_id:
            st.caption(
                "Demo mode: results are not persisted."
                if not fa
                else "حالت نمایشی: نتایج در دیتابیس ذخیره نمی‌شوند."
            )

    if workspace_id:
        history = api_request("GET", f"/workspaces/{workspace_id}/strategy-backtests")
        if isinstance(history, list):
            if history:
                st.subheader(labels["history"])
                history_rows = []
                for item in history:
                    saved_metrics = item.get("metrics") or {}
                    history_rows.append(
                        {
                            "Created": item.get("created_at"),
                            "Symbol": item.get("symbol"),
                            "Quote": item.get("quote_basis"),
                            "Legs": saved_metrics.get("trade_legs"),
                            "Win rate %": saved_metrics.get("win_rate_pct"),
                            "Profit factor": saved_metrics.get("profit_factor"),
                            "Expectancy R": saved_metrics.get("expectancy_r"),
                        }
                    )
                st.dataframe(
                    pd.DataFrame(history_rows), width="stretch", hide_index=True
                )
            else:
                st.caption(labels["no_history"])


def render_traderspy(language: str) -> None:
    fa = language == "fa"
    st.subheader("TraderSpy · " + ("داده زنده بازار" if fa else "Live market data"))
    st.caption(
        "فقط داده‌خوانی؛ بدون ثبت سفارش. این منبع برای بازار کریپتو/فیوچرز است، نه XAUUSD."
        if fa
        else (
            "Read-only market data; no order execution. This provider covers crypto futures, "
            "not XAUUSD."
        )
    )
    api_key = setting("TRADERSPY_API_KEY")
    if not api_key:
        st.warning(
            "کلید API هنوز در Secrets سرور تنظیم نشده است."
            if fa
            else "The API key is not configured in server-side Secrets."
        )
        st.markdown(
            "[ساخت کلید API در TraderSpy](https://traderspy.app/api)"
            if fa
            else "[Create a TraderSpy API key](https://traderspy.app/api)"
        )
        st.code('TRADERSPY_API_KEY = "your_server_side_key"', language="toml")
        st.caption(
            "کلید را در Secrets پروژه Deepnote وارد کن؛ آن را در چت، کد یا GitHub قرار نده."
            if fa
            else (
                "Add the key to Deepnote project Secrets. Do not paste it into chat, source code, "
                "or GitHub."
            )
        )
        return

    controls = st.columns([2, 1, 1])
    symbols_text = controls[0].text_input(
        "نمادها / Symbols",
        value="BTCUSDT,ETHUSDT,SOLUSDT",
        key="traderspy-symbols",
    )
    interval = controls[1].selectbox(
        "بازه / Timeframe",
        ["5m", "15m", "1h", "4h", "1d"],
        index=2,
        key="traderspy-interval",
    )
    limit = controls[2].selectbox(
        "تعداد کندل / Candles", [100, 200, 300, 500], index=1, key="traderspy-limit"
    )
    include_derivatives = st.checkbox(
        "Funding / Open Interest",
        value=False,
        help="Uses one additional TraderSpy API request.",
        key="traderspy-derivatives",
    )
    selected_symbol = st.selectbox(
        "نمودار / Chart symbol",
        [x.strip().upper() for x in symbols_text.split(",") if x.strip()] or ["BTCUSDT"],
        key="traderspy-chart-symbol",
    )
    if st.button(
        "دریافت داده زنده / Fetch live data",
        type="primary",
        key="traderspy-fetch",
    ):
        symbols = [x.strip().upper() for x in symbols_text.split(",") if x.strip()]
        try:
            client = TraderSpyClient(api_key)
            price_payload = client.prices(symbols)
            candle_payload = client.candles(
                selected_symbol, interval=interval, limit=int(limit)
            )
            derivative_payload = (
                client.derivatives(symbols[:5]) if include_derivatives else None
            )
            st.session_state["traderspy_live_result"] = {
                "prices": price_payload,
                "candles": candle_payload,
                "derivatives": derivative_payload,
                "symbol": selected_symbol,
                "interval": interval,
            }
            st.session_state.pop("traderspy_error", None)
        except (TraderSpyError, ValueError) as exc:
            st.session_state["traderspy_error"] = str(exc)

    if st.session_state.get("traderspy_error"):
        st.error(st.session_state["traderspy_error"])
    result = st.session_state.get("traderspy_live_result")
    if not result:
        st.info(
            "برای دریافت قیمت و کندل، دکمه بالا را بزن."
            if fa
            else "Fetch prices and candles using the button above."
        )
        return

    price_data = result["prices"].get("data", [])
    if isinstance(price_data, dict):
        price_data = list(price_data.values())
    if isinstance(price_data, list) and price_data:
        price_frame = pd.DataFrame(price_data)
        st.subheader("قیمت‌های لحظه‌ای / Live prices")
        st.dataframe(price_frame, width="stretch", hide_index=True)
    candle_data = result["candles"].get("data") or result["candles"].get("candles") or []
    if isinstance(candle_data, list) and candle_data:
        candle_frame = pd.DataFrame(candle_data)
        if "close" in candle_frame.columns:
            if "openTime" in candle_frame.columns:
                candle_frame["time"] = pd.to_datetime(
                    candle_frame["openTime"], unit="ms", utc=True, errors="coerce"
                )
                candle_frame = candle_frame.dropna(subset=["time"]).set_index("time")
            st.subheader(
                f"{result['symbol']} · {result['interval']} · "
                + ("نمودار قیمت بسته‌شدن" if fa else "Close-price chart")
            )
            st.line_chart(candle_frame["close"], height=300)
        st.dataframe(candle_frame.tail(50), width="stretch", hide_index=True)
    if result.get("derivatives"):
        derivative_data = result["derivatives"].get("data", [])
        if isinstance(derivative_data, list) and derivative_data:
            st.subheader("مشتقات / Derivatives")
            st.dataframe(
                pd.json_normalize(derivative_data, sep="."),
                width="stretch",
                hide_index=True,
            )
    st.caption(
        (
            "منبع: TraderSpy API · داده‌های فیوچرز ممکن است ناقص یا با تأخیر باشند؛ "
            "پیش از تصمیم معاملاتی مستقل بررسی شوند."
        )
        if fa
        else (
            "Source: TraderSpy API · Futures data may be delayed or incomplete; "
            "independently verify before making trading decisions."
        )
    )


def render_csv_import(t: dict[str, str], workspace_id: str) -> None:
    with st.expander(t["market_import"], expanded=False):
        st.download_button(
            t["download_template"],
            CSV_TEMPLATE,
            file_name="nexus_market_data_template.csv",
            mime="text/csv",
        )
        upload = st.file_uploader(
            t["csv_upload"], type=["csv"], key=f"csv-{workspace_id}"
        )
        if upload is None:
            return
        try:
            observations, report = parse_market_csv(
                upload.getvalue().decode("utf-8-sig")
            )
        except (UnicodeDecodeError, ValueError):
            st.error(t["invalid_csv"])
            return
        cols = st.columns(3)
        cols[0].metric(t["accepted"], report.accepted)
        cols[1].metric(t["rejected"], report.rejected)
        cols[2].metric(t["duplicates"], report.duplicates)
        if report.warnings:
            st.warning(" · ".join(report.warnings[:8]))
        keys = {x.provenance.source_key for x in observations}
        if not observations:
            st.warning(t["no_data"])
            return
        if len(keys) != 1:
            st.error("CSV must contain exactly one source_key per import.")
            return
        preview = pd.DataFrame(
            [
                {
                    "symbol": x.symbol,
                    "asset_class": x.asset_class.value,
                    "price": float(x.price),
                    "currency": x.currency,
                    "observed_at": x.observed_at.isoformat(),
                }
                for x in observations
            ]
        )
        st.dataframe(preview, width="stretch", hide_index=True)
        if st.button(t["import_csv"], key=f"import-{workspace_id}"):
            payload = {
                "source_key": next(iter(keys)),
                "observations": [
                    {
                        "symbol": x.symbol,
                        "asset_class": x.asset_class.value,
                        "price": str(x.price),
                        "currency": x.currency,
                        "observed_at": x.observed_at.isoformat(),
                        "retrieved_at": x.provenance.retrieved_at.isoformat(),
                        "source_uri": x.provenance.source_uri,
                        "license": x.provenance.license,
                        "checksum": x.provenance.checksum,
                        "metadata": x.metadata,
                    }
                    for x in observations
                ],
            }
            result = api_request(
                "POST",
                f"/workspaces/{workspace_id}/market-observations",
                payload,
                INGEST_URL,
            )
            if isinstance(result, dict) and result.get("status") == "succeeded":
                st.success(f"{t['import_success']}: {result.get('records_written', 0)}")
                st.session_state.pop("nexus_last_api_error", None)
                st.rerun()
            else:
                _show_error(t)


def render_workspace(
    t: dict[str, str], workspace: dict[str, Any], language: str
) -> None:
    wid = workspace["id"]
    overview = api_request("GET", f"/workspaces/{wid}/overview")
    if not isinstance(overview, dict):
        _show_error(t)
        return
    source_rows = api_request("GET", f"/workspaces/{wid}/data-sources")
    ingestion_rows = api_request("GET", f"/workspaces/{wid}/ingestion-runs")
    alert_rows = api_request("GET", f"/workspaces/{wid}/alerts")
    market_rows = api_request("GET", f"/workspaces/{wid}/market-observations")
    approval_rows = (
        api_request("GET", f"/workspaces/{wid}/approvals")
        if overview.get("role") in {"owner", "admin"}
        else []
    )
    tabs = st.tabs(
        [
            t["overview"],
            t["market"],
            t["sources"],
            t["ingestions"],
            t["alerts"],
            t["approvals"],
            t["strategy"],
            t["traderspy"],
        ]
    )

    with tabs[0]:
        metrics = st.columns(4)
        metrics[0].metric(t["sources"], sum(overview.get("data_sources", {}).values()))
        metrics[1].metric(
            t["ingestions"], sum(overview.get("ingestion_runs", {}).values())
        )
        metrics[2].metric(
            t["alerts"], sum(overview.get("alerts_by_status", {}).values())
        )
        metrics[3].metric(t["approvals"], sum(overview.get("approvals", {}).values()))
        st.caption(t["role_note"])
        if isinstance(market_rows, list) and market_rows:
            df = _records_frame(market_rows)
            if "market_assets_symbol" in df.columns and "price" in df.columns:
                latest = df.sort_values("observed_at", ascending=False).drop_duplicates(
                    "market_assets_symbol"
                )
                st.subheader(t["latest"])
                st.dataframe(
                    latest[
                        [
                            "market_assets_symbol",
                            "price",
                            "currency",
                            "observed_at",
                            "source_key",
                        ]
                    ].head(12),
                    width="stretch",
                    hide_index=True,
                )
                chart = df.copy()
                chart["observed_at"] = pd.to_datetime(
                    chart["observed_at"], errors="coerce"
                )
                chart["price"] = pd.to_numeric(chart["price"], errors="coerce")
                symbols = sorted(chart["market_assets_symbol"].dropna().unique())
                if symbols:
                    selected = st.selectbox(
                        t["symbol"], symbols, key=f"overview-symbol-{wid}"
                    )
                    series = (
                        chart[chart["market_assets_symbol"] == selected]
                        .dropna(subset=["observed_at", "price"])
                        .sort_values("observed_at")
                        .set_index("observed_at")
                    )
                    if not series.empty:
                        st.line_chart(series["price"])
        else:
            st.info(t["no_data"])
        render_csv_import(t, wid)

    with tabs[1]:
        st.subheader(t["market"])
        if isinstance(market_rows, list) and market_rows:
            df = _records_frame(market_rows)
            if "market_assets_symbol" in df.columns:
                df = df.rename(
                    columns={
                        "market_assets_symbol": t["symbol"],
                        "market_assets_asset_class": "asset_class",
                    }
                )
            st.dataframe(df, width="stretch", hide_index=True)
            st.download_button(
                "CSV",
                df.to_csv(index=False).encode("utf-8-sig"),
                file_name="nexus-market-observations.csv",
                mime="text/csv",
            )
        else:
            st.info(t["no_data"])
        render_csv_import(t, wid)

    with tabs[2]:
        st.subheader(t["sources"])
        df = _records_frame(source_rows)
        if df.empty:
            st.info(t["no_data"])
        else:
            st.dataframe(df, width="stretch", hide_index=True)

    with tabs[3]:
        st.subheader(t["ingestions"])
        df = _records_frame(ingestion_rows)
        if df.empty:
            st.info(t["no_data"])
        else:
            st.dataframe(df, width="stretch", hide_index=True)
            if "status" in df.columns:
                st.bar_chart(df["status"].value_counts())

    with tabs[4]:
        st.subheader(t["alerts"])
        df = _records_frame(alert_rows)
        if df.empty:
            st.info(t["no_data"])
        else:
            status_filter = st.selectbox(
                t["status"],
                [t["all"]] + sorted(df["status"].dropna().unique().tolist()),
                key=f"alerts-filter-{wid}",
            )
            if status_filter != t["all"]:
                df = df[df["status"] == status_filter]
            st.dataframe(df, width="stretch", hide_index=True)

    with tabs[5]:
        st.subheader(t["approvals"])
        if overview.get("role") not in {"owner", "admin"}:
            st.info("Approvals are visible to workspace owners and admins.")
        else:
            df = _records_frame(approval_rows)
            if df.empty:
                st.info(t["no_data"])
            else:
                st.dataframe(df, width="stretch", hide_index=True)

    with tabs[6]:
        render_strategy_lab(
            language,
            wid,
            can_save=overview.get("role") in {"owner", "admin", "analyst"},
        )

    with tabs[7]:
        render_traderspy(language)


def render_demo_workspace(language: str) -> None:
    fa = language == "fa"
    labels = {
        "title": "محیط کاری نمایشی" if fa else "Demo workspace",
        "overview": "نمای کلی" if fa else "Overview",
        "markets": "بازارها" if fa else "Markets",
        "strategy": "آزمایشگاه استراتژی" if fa else "Strategy lab",
        "traderspy": "بازار زنده TraderSpy" if fa else "TraderSpy live markets",
        "data": "مدیریت داده" if fa else "Data management",
        "sources": "منابع داده" if fa else "Data sources",
        "ingestions": "تاریخچه دریافت" if fa else "Ingestion history",
        "alerts": "هشدارها" if fa else "Alerts",
        "approvals": "درخواست‌های تأیید" if fa else "Approvals",
        "activity": "رویدادها" if fa else "Activity",
        "settings": "تنظیمات" if fa else "Settings",
        "note": "داده‌ها نمونه‌اند، زنده نیستند و در پایگاه داده ذخیره نمی‌شوند."
        if fa
        else "Sample data only: not live and not persisted to the database.",
    }
    pages = [
        labels[k]
        for k in (
            "overview",
            "markets",
            "strategy",
            "traderspy",
            "data",
            "sources",
            "ingestions",
            "alerts",
            "approvals",
            "activity",
            "settings",
        )
    ]
    if "nexus_demo_sources" not in st.session_state:
        st.session_state.nexus_demo_sources = [
            {"ID": "SRC-001", "Name": "Manual CSV", "Type": "File", "Status": "Active"},
            {
                "ID": "SRC-002",
                "Name": "Broker export",
                "Type": "File",
                "Status": "Pending",
            },
            {
                "ID": "SRC-003",
                "Name": "Market API",
                "Type": "API",
                "Status": "Not configured",
            },
        ]
    if "nexus_demo_ingestions" not in st.session_state:
        st.session_state.nexus_demo_ingestions = [
            {
                "ID": "ING-001",
                "Source": "Manual CSV",
                "Status": "Completed",
                "Records": 128,
                "Time": "10:15 UTC",
            },
            {
                "ID": "ING-002",
                "Source": "Broker export",
                "Status": "Completed",
                "Records": 64,
                "Time": "09:42 UTC",
            },
            {
                "ID": "ING-003",
                "Source": "Market API",
                "Status": "Pending",
                "Records": 0,
                "Time": "09:10 UTC",
            },
        ]
    if "nexus_demo_alerts" not in st.session_state:
        st.session_state.nexus_demo_alerts = [
            {
                "ID": "ALT-001",
                "Title": "Missing market-data interval",
                "Severity": "Medium",
                "Status": "Open",
            },
            {
                "ID": "ALT-002",
                "Title": "Source response delayed",
                "Severity": "High",
                "Status": "Open",
            },
            {
                "ID": "ALT-003",
                "Title": "CSV schema warning",
                "Severity": "Low",
                "Status": "Resolved",
            },
        ]
    if "nexus_demo_approvals" not in st.session_state:
        st.session_state.nexus_demo_approvals = [
            {
                "ID": "APR-001",
                "Action": "Enable data source",
                "Requested by": "Analyst",
                "Status": "Pending",
            },
            {
                "ID": "APR-002",
                "Action": "Publish strategy report",
                "Requested by": "Research",
                "Status": "Pending",
            },
        ]
    if "nexus_demo_activity" not in st.session_state:
        st.session_state.nexus_demo_activity = [
            {
                "Time": "10:15 UTC",
                "Event": "CSV validation completed",
                "Status": "Completed",
            },
            {
                "Time": "10:12 UTC",
                "Event": "Strategy scenario calculated",
                "Status": "Completed",
            },
            {
                "Time": "10:05 UTC",
                "Event": "Market provider awaiting setup",
                "Status": "Pending",
            },
        ]
    page = st.sidebar.radio("Demo navigation", pages, label_visibility="collapsed")
    st.info("🟡 " + labels["note"])
    st.title("NEXUS OS")
    st.subheader(labels["title"])

    if page == labels["overview"]:
        metric_labels = (
            ["دارایی‌های تحت پایش", "منابع داده", "اجرای تحلیل‌ها", "هشدارهای باز"]
            if fa
            else ["Monitored assets", "Data sources", "Analysis runs", "Open alerts"]
        )
        metrics = st.columns(4)
        values = [
            "04",
            str(len(st.session_state.nexus_demo_sources)),
            "12",
            str(sum(x["Status"] == "Open" for x in st.session_state.nexus_demo_alerts)),
        ]
        for col, label, value in zip(metrics, metric_labels, values, strict=True):
            col.metric(label, value)
        values = [
            2345 + 3.4 * (math.sin(i / 3.2) + 0.42 * math.sin(i / 1.7) + i * 0.012)
            for i in range(48)
        ]
        st.subheader("XAUUSD · Sample series")
        st.line_chart(pd.DataFrame({"Sample price": values}))
        st.dataframe(
            pd.DataFrame(
                [
                    {"Module": "Market data", "State": "Sample", "Records": 48},
                    {"Module": "Strategy lab", "State": "Ready", "Records": 1},
                    {"Module": "CSV validation", "State": "Ready", "Records": 0},
                ]
            ),
            width="stretch",
            hide_index=True,
        )

    elif page == labels["markets"]:
        symbol = st.selectbox("Symbol / نماد", ["XAUUSD", "EURUSD", "BTCUSD", "US500"])
        base = {"XAUUSD": 2345.0, "EURUSD": 1.084, "BTCUSD": 67400.0, "US500": 5280.0}[
            symbol
        ]
        scale = base * (0.008 if symbol == "BTCUSD" else 0.0015)
        values = [
            base + scale * (math.sin(i / 3.2) + 0.42 * math.sin(i / 1.7) + i * 0.012)
            for i in range(48)
        ]
        a, b, d = st.columns(3)
        a.metric(
            "Sample price", f"{values[-1]:,.4f}" if base < 100 else f"{values[-1]:,.2f}"
        )
        b.metric("Sample change", f"{(values[-1] / values[-2] - 1) * 100:+.3f}%")
        d.metric("Samples", "48")
        st.line_chart(pd.DataFrame({symbol + " · sample": values}), height=380)

    elif page == labels["strategy"]:
        render_strategy_lab(language)

    elif page == labels["traderspy"]:
        render_traderspy(language)

    elif page == labels["data"]:
        template = (
            "symbol,asset_class,price,currency,observed_at,source_key,retrieved_at,"
            "source_uri,license,checksum\n"
            "XAUUSD,commodity,2345.50,USD,2026-11-30T10:00:00Z,demo-feed,"
            "2026-11-30T10:01:00Z,,,\n"
        )
        st.download_button(
            "Download CSV template",
            template,
            file_name="nexus_market_template.csv",
            mime="text/csv",
        )
        upload = st.file_uploader("Upload CSV / بارگذاری فایل", type=["csv"])
        if upload is None:
            st.info("Upload a CSV file to validate.")
        else:
            try:
                observations, report = parse_market_csv(
                    upload.getvalue().decode("utf-8-sig")
                )
                a, b, d = st.columns(3)
                a.metric("Accepted", report.accepted)
                b.metric("Rejected", report.rejected)
                d.metric("Duplicates", report.duplicates)
                if report.warnings:
                    st.warning(" · ".join(report.warnings[:8]))
                rows = [
                    {
                        "Symbol": x.symbol,
                        "Asset class": x.asset_class.value,
                        "Price": str(x.price),
                        "Currency": x.currency,
                        "Observed at": x.observed_at.isoformat(),
                        "Source": x.provenance.source_key,
                    }
                    for x in observations
                ]
                if rows:
                    df = pd.DataFrame(rows)
                    st.dataframe(df, width="stretch", hide_index=True)
                    st.download_button(
                        "Download normalized preview",
                        df.to_csv(index=False),
                        file_name="nexus-validated-preview.csv",
                        mime="text/csv",
                    )
            except (UnicodeDecodeError, ValueError) as exc:
                st.error(f"CSV validation failed: {exc}")
        st.caption("Local validation only; nothing is persisted.")

    elif page == labels["sources"]:
        st.dataframe(
            pd.DataFrame(st.session_state.nexus_demo_sources),
            width="stretch",
            hide_index=True,
        )
        with st.form("demo-add-source"):
            name = st.text_input("Source name")
            source_type = st.selectbox("Source type", ["File", "API", "Manual"])
            submitted = st.form_submit_button("Add local source")
        if submitted and name.strip():
            source_id = f"SRC-{len(st.session_state.nexus_demo_sources) + 1:03d}"
            st.session_state.nexus_demo_sources.append(
                {
                    "ID": source_id,
                    "Name": name.strip(),
                    "Type": source_type,
                    "Status": "Draft",
                }
            )
            st.session_state.nexus_demo_activity.insert(
                0,
                {
                    "Time": "Now",
                    "Event": f"Local source created: {name.strip()}",
                    "Status": "Demo",
                },
            )
            st.success("Local demo source added.")
            st.rerun()

    elif page == labels["ingestions"]:
        st.dataframe(
            pd.DataFrame(st.session_state.nexus_demo_ingestions),
            width="stretch",
            hide_index=True,
        )
        if st.button("Simulate CSV ingestion", type="primary"):
            run_id = f"ING-{len(st.session_state.nexus_demo_ingestions) + 1:03d}"
            st.session_state.nexus_demo_ingestions.insert(
                0,
                {
                    "ID": run_id,
                    "Source": "Manual CSV",
                    "Status": "Completed (demo)",
                    "Records": 25,
                    "Time": "Now",
                },
            )
            st.session_state.nexus_demo_activity.insert(
                0,
                {
                    "Time": "Now",
                    "Event": f"Demo ingestion {run_id} completed",
                    "Status": "Demo",
                },
            )
            st.success("Demo ingestion run added to this session.")
            st.rerun()

    elif page == labels["alerts"]:
        alerts = st.session_state.nexus_demo_alerts
        status_filter = st.selectbox("Status", ["All", "Open", "Resolved"])
        visible = (
            alerts
            if status_filter == "All"
            else [x for x in alerts if x["Status"] == status_filter]
        )
        st.dataframe(pd.DataFrame(visible), width="stretch", hide_index=True)
        open_ids = [x["ID"] for x in alerts if x["Status"] == "Open"]
        if open_ids:
            selected = st.selectbox("Select alert to resolve", open_ids)
            if st.button("Mark resolved"):
                for item in alerts:
                    if item["ID"] == selected:
                        item["Status"] = "Resolved"
                st.session_state.nexus_demo_activity.insert(
                    0,
                    {
                        "Time": "Now",
                        "Event": f"Alert {selected} resolved in demo",
                        "Status": "Demo",
                    },
                )
                st.success("Alert updated in this demo session.")
                st.rerun()

    elif page == labels["approvals"]:
        approvals = st.session_state.nexus_demo_approvals
        st.dataframe(pd.DataFrame(approvals), width="stretch", hide_index=True)
        pending = [x["ID"] for x in approvals if x["Status"] == "Pending"]
        if pending:
            selected = st.selectbox("Select request", pending)
            left, right = st.columns(2)
            if left.button("Approve"):
                for item in approvals:
                    if item["ID"] == selected:
                        item["Status"] = "Approved (demo)"
                st.session_state.nexus_demo_activity.insert(
                    0,
                    {
                        "Time": "Now",
                        "Event": f"Approval {selected} approved in demo",
                        "Status": "Demo",
                    },
                )
                st.rerun()
            if right.button("Reject"):
                for item in approvals:
                    if item["ID"] == selected:
                        item["Status"] = "Rejected (demo)"
                st.session_state.nexus_demo_activity.insert(
                    0,
                    {
                        "Time": "Now",
                        "Event": f"Approval {selected} rejected in demo",
                        "Status": "Demo",
                    },
                )
                st.rerun()

    elif page == labels["activity"]:
        st.dataframe(
            pd.DataFrame(st.session_state.nexus_demo_activity),
            width="stretch",
            hide_index=True,
        )

    else:
        st.write("Runtime mode: Demo / Local")
        st.write("Database persistence: Disabled in demo mode")
        st.write("Market feed: Synthetic sample series")
        st.write("CSV workflow: Parse, validate, deduplicate, preview and export")
        st.write(
            "Live workspace: Available from the mode selector; requires configured API "
            "and user session"
        )
    st.caption("NEXUS OS · Demo / Local")


def main() -> None:
    st.set_page_config(
        page_title="NEXUS OS",
        page_icon="◈",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    language = st.sidebar.selectbox(
        "Language / زبان",
        ["fa", "en"],
        format_func=lambda x: "فارسی" if x == "fa" else "English",
    )
    t = TEXT[language]
    mode = st.sidebar.radio(
        "Workspace mode / حالت اجرا",
        ["Demo workspace / محیط نمایشی", "Live workspace / محیط متصل"],
        index=0,
    )
    if mode.startswith("Demo"):
        render_demo_workspace(language)
        return
    handle_auth_callback(t)
    st.title(t["title"])
    st.caption(t["subtitle"])
    if not SUPABASE_URL or not PUBLISHABLE_KEY or not API_URL:
        st.error(t["config_error"])
        return
    if not st.session_state.get("nexus_session", {}).get("access_token"):
        render_auth(t)
        return
    user = st.session_state["nexus_session"].get("user", {})
    with st.sidebar:
        st.caption(user.get("email", "Authenticated user"))
        if st.button(t["logout"], width="stretch"):
            logout_session()
            st.rerun()
        if st.button(t["refresh"], width="stretch"):
            st.rerun()
    workspaces = api_request("GET", "/workspaces")
    if not isinstance(workspaces, list):
        _show_error(t)
        return
    if not workspaces:
        st.info(t["empty"])
    else:
        selected = st.selectbox(
            t["workspaces"],
            workspaces,
            format_func=lambda x: f"{x.get('name', 'Workspace')} · {x.get('slug', '')}",
            key="workspace-select",
        )
        render_workspace(t, selected, language)
    with st.expander(t["create_workspace"], expanded=not workspaces):
        with st.form("nexus-create-workspace"):
            name = st.text_input(t["workspace_name"])
            slug = st.text_input(t["workspace_slug"], help=t["slug_hint"])
            submitted = st.form_submit_button(t["create"], width="stretch")
        if submitted:
            normalized = re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-")
            if not name.strip() or not re.fullmatch(
                r"[a-z0-9][a-z0-9-]{1,62}", normalized
            ):
                st.error(t["slug_hint"])
            else:
                result = api_request(
                    "POST", "/workspaces", {"name": name.strip(), "slug": normalized}
                )
                if isinstance(result, dict) and result.get("id"):
                    st.success(t["created"])
                    st.rerun()
                else:
                    _show_error(t)


if __name__ == "__main__":
    main()
