"""NEXUS OS — bilingual interactive command center.

The demo workspace is intentionally local and non-persistent. It enables the product
UI and analytical workflows to be exercised while live identity/API integration is
being completed separately.
"""
from __future__ import annotations

import math
from datetime import datetime, timezone
from io import StringIO

import pandas as pd
import streamlit as st

from nexus.data.csv_ingest import parse_market_csv

st.set_page_config(page_title="NEXUS OS", page_icon="◈", layout="wide", initial_sidebar_state="expanded")

TEXT = {
    "fa": {
        "nav": "ناوبری", "overview": "داشبورد", "markets": "بازارها", "strategy": "آزمایشگاه استراتژی",
        "data": "مدیریت داده", "activity": "رویدادها", "settings": "تنظیمات",
        "subtitle": "سامانه یکپارچه هوشمندی، تحلیل و عملیات", "demo": "محیط نمایشی",
        "demo_note": "این محیط با داده نمونه و محاسبات محلی کار می‌کند؛ هیچ قیمت یا سیگنال زنده‌ای نمایش داده نمی‌شود.",
        "overview_title": "نمای کلی سامانه", "overview_sub": "وضعیت عملیاتی و شاخص‌های کلیدی محیط کاری",
        "assets": "دارایی‌های تحت پایش", "sources": "منابع داده", "runs": "اجرای تحلیل‌ها", "alerts": "هشدارهای باز",
        "market_title": "مرکز پایش بازار", "market_sub": "نمودار نمونه برای بررسی تجربه کاربری؛ داده‌ها ساختگی هستند.",
        "symbol": "نماد", "period": "بازه زمانی", "price": "قیمت نمونه", "change": "تغییر روزانه",
        "strategy_title": "آزمایشگاه استراتژی", "strategy_sub": "محاسبه سناریوی ریسک و بازده؛ خروجی، پیش‌بینی یا توصیه معاملاتی نیست.",
        "capital": "سرمایه اولیه", "risk": "ریسک هر معامله (%)", "win": "نرخ برد (%)", "rr": "نسبت سود به زیان",
        "trades": "تعداد معاملات", "expectancy": "امید ریاضی هر معامله (R)", "profit_factor": "Profit Factor تقریبی",
        "ending": "سرمایه پایانی سناریو", "risk_amount": "مبلغ ریسک هر معامله", "run": "محاسبه سناریو",
        "data_title": "ورود و اعتبارسنجی داده", "data_sub": "فایل CSV را بارگذاری کن؛ ابتدا کیفیت داده بررسی و سپس پیش‌نمایش می‌شود.",
        "template": "دانلود قالب CSV", "upload": "بارگذاری فایل CSV", "accepted": "پذیرفته‌شده",
        "rejected": "ردشده", "duplicates": "تکراری", "preview": "پیش‌نمایش داده نرمال‌شده",
        "no_file": "برای شروع، یک فایل CSV بارگذاری کن.", "invalid": "فایل قابل پردازش نیست:",
        "local_only": "در این نسخه، ورود فایل فقط در همین نشست بررسی می‌شود و در پایگاه داده ذخیره نمی‌شود.",
        "activity_title": "مرکز رویدادها", "activity_sub": "رویدادهای نمایشی محیط؛ هنوز داده عملیاتی واقعی متصل نشده است.",
        "event": "رویداد", "status": "وضعیت", "time": "زمان", "settings_title": "تنظیمات محیط",
        "language": "زبان رابط", "workspace": "فضای کاری", "mode": "حالت اجرا", "mode_value": "Demo / Local",
        "connection": "اتصال سرویس‌ها", "not_connected": "در انتظار اتصال API عملیاتی",
        "footer": "NEXUS OS · نسخه رابط تعاملی", "positive": "مثبت", "negative": "منفی",
        "risk_warning": "مدل ساده‌سازی‌شده است؛ کارمزد، لغزش قیمت، توالی برد/باخت و محدودیت نقدشوندگی لحاظ نشده‌اند.",
        "no_trades": "برای محاسبه، تعداد معاملات باید بیشتر از صفر باشد.",
    },
    "en": {
        "nav": "Navigation", "overview": "Dashboard", "markets": "Markets", "strategy": "Strategy Lab",
        "data": "Data Management", "activity": "Activity", "settings": "Settings",
        "subtitle": "Unified intelligence, analytics and operations platform", "demo": "Demo environment",
        "demo_note": "This environment uses sample data and local calculations. No live prices or trading signals are shown.",
        "overview_title": "System overview", "overview_sub": "Operational snapshot and key workspace indicators",
        "assets": "Monitored assets", "sources": "Data sources", "runs": "Analysis runs", "alerts": "Open alerts",
        "market_title": "Market monitor", "market_sub": "Sample chart for UI testing; all values are synthetic.",
        "symbol": "Symbol", "period": "Time range", "price": "Sample price", "change": "Daily change",
        "strategy_title": "Strategy lab", "strategy_sub": "Risk/reward scenario calculator; not a forecast or trading recommendation.",
        "capital": "Starting capital", "risk": "Risk per trade (%)", "win": "Win rate (%)", "rr": "Reward/risk ratio",
        "trades": "Number of trades", "expectancy": "Trade expectancy (R)", "profit_factor": "Approx. profit factor",
        "ending": "Scenario ending capital", "risk_amount": "Cash risk per trade", "run": "Calculate scenario",
        "data_title": "Data ingestion & validation", "data_sub": "Upload a CSV; data quality is checked before a normalized preview is shown.",
        "template": "Download CSV template", "upload": "Upload CSV file", "accepted": "Accepted",
        "rejected": "Rejected", "duplicates": "Duplicates", "preview": "Normalized data preview",
        "no_file": "Upload a CSV file to begin.", "invalid": "Unable to process file:",
        "local_only": "In this version, file validation is session-only. No records are persisted to the database.",
        "activity_title": "Activity center", "activity_sub": "Sample environment events; no live operational feed is connected yet.",
        "event": "Event", "status": "Status", "time": "Time", "settings_title": "Environment settings",
        "language": "Interface language", "workspace": "Workspace", "mode": "Runtime mode", "mode_value": "Demo / Local",
        "connection": "Service connection", "not_connected": "Waiting for live API integration",
        "footer": "NEXUS OS · Interactive UI release", "positive": "Positive", "negative": "Negative",
        "risk_warning": "Simplified model: fees, slippage, win/loss sequence and liquidity constraints are excluded.",
        "no_trades": "Trade count must be greater than zero.",
    },
}

if "nexus_language" not in st.session_state:
    st.session_state.nexus_language = "fa"

with st.sidebar:
    st.markdown("## ◈ NEXUS OS")
    st.caption("INTELLIGENCE · ANALYTICS · OPERATIONS")
    lang = st.selectbox("زبان / Language", ["fa", "en"], format_func=lambda x: "فارسی" if x == "fa" else "English", index=0 if st.session_state.nexus_language == "fa" else 1)
    st.session_state.nexus_language = lang
    t = TEXT[lang]
    page = st.radio(t["nav"], [t["overview"], t["markets"], t["strategy"], t["data"], t["activity"], t["settings"]], label_visibility="collapsed")
    st.divider()
    st.markdown("🟡 **" + t["demo"] + "**")
    st.caption(t["mode_value"])

t = TEXT[st.session_state.nexus_language]
st.markdown("""
<style>
.block-container {padding-top: 1.7rem; padding-bottom: 2rem; max-width: 1440px;}
[data-testid="stSidebar"] {border-right: 1px solid rgba(128,128,128,.18);}
.nexus-kicker {letter-spacing: .16em; font-size: .72rem; opacity: .65; font-weight: 700;}
.nexus-panel {border: 1px solid rgba(128,128,128,.22); border-radius: 14px; padding: 1rem 1.1rem; background: rgba(128,128,128,.035);}
.nexus-muted {opacity: .68; font-size: .9rem;}
</style>
""", unsafe_allow_html=True)

def header(title: str, subtitle: str) -> None:
    st.markdown('<div class="nexus-kicker">N E X U S  /  O S</div>', unsafe_allow_html=True)
    st.title(title)
    st.caption(subtitle)

def sample_market(symbol: str) -> pd.DataFrame:
    base = {"XAUUSD": 2345.0, "EURUSD": 1.084, "BTCUSD": 67400.0, "US500": 5280.0}[symbol]
    scale = base * (0.0015 if symbol != "BTCUSD" else 0.008)
    values = [base + scale * (math.sin(i / 3.2) + 0.42 * math.sin(i / 1.7) + i * 0.012) for i in range(48)]
    return pd.DataFrame({"Sample index": range(len(values)), "Sample price": values}).set_index("Sample index")

def render_overview() -> None:
    header(t["overview_title"], t["overview_sub"])
    st.info("ℹ️ " + t["demo_note"])
    cols = st.columns(4)
    for col, label, value, delta in zip(cols, [t["assets"], t["sources"], t["runs"], t["alerts"]], ["04", "03", "12", "02"], ["XAUUSD · EURUSD", "CSV · API · Manual", "+3 this week", "1 high · 1 medium"]):
        col.metric(label, value, delta)
    st.subheader(t["markets"])
    left, right = st.columns([1.7, 1])
    with left:
        st.markdown('<div class="nexus-panel">', unsafe_allow_html=True)
        st.markdown("**XAUUSD · Sample series**")
        st.line_chart(sample_market("XAUUSD"), height=260)
        st.caption(t["market_sub"])
        st.markdown("</div>", unsafe_allow_html=True)
    with right:
        st.markdown('<div class="nexus-panel">', unsafe_allow_html=True)
        st.markdown("**" + t["activity_title"] + "**")
        st.write("• CSV validation completed")
        st.write("• Strategy scenario recalculated")
        st.write("• Market provider awaiting configuration")
        st.markdown("</div>", unsafe_allow_html=True)
    st.subheader(t["activity"])
    st.dataframe(pd.DataFrame([
        {"Module": "Market Data", "State": "Sample", "Records": 48},
        {"Module": "Strategy Lab", "State": "Ready", "Records": 1},
        {"Module": "CSV Validation", "State": "Ready", "Records": 0},
    ]), use_container_width=True, hide_index=True)

def render_markets() -> None:
    header(t["market_title"], t["market_sub"])
    symbol = st.selectbox(t["symbol"], ["XAUUSD", "EURUSD", "BTCUSD", "US500"])
    data = sample_market(symbol)
    current = float(data.iloc[-1, 0])
    previous = float(data.iloc[-2, 0])
    delta = (current / previous - 1) * 100
    a, b, c = st.columns(3)
    a.metric(t["price"], f"{current:,.4f}" if current < 100 else f"{current:,.2f}")
    b.metric(t["change"], f"{delta:+.3f}%", delta=f"{delta:+.3f}%")
    c.metric(t["period"], "48 samples")
    st.line_chart(data, height=380)
    st.warning(t["demo_note"])

def render_strategy() -> None:
    header(t["strategy_title"], t["strategy_sub"])
    left, right = st.columns([1, 1.25])
    with left:
        capital = st.number_input(t["capital"], min_value=100.0, value=10000.0, step=500.0)
        risk = st.slider(t["risk"], min_value=0.1, max_value=5.0, value=1.0, step=0.1)
        win = st.slider(t["win"], min_value=1, max_value=99, value=45, step=1)
        rr = st.number_input(t["rr"], min_value=0.1, max_value=10.0, value=2.0, step=0.1)
        trades = st.number_input(t["trades"], min_value=1, max_value=1000, value=100, step=10)
        calculate = st.button(t["run"], type="primary", use_container_width=True)
    expectancy = (win / 100) * rr - (1 - win / 100)
    loss_rate = 1 - win / 100
    pf = ((win / 100) * rr) / loss_rate if loss_rate else float("inf")
    risk_cash = capital * risk / 100
    expected_r = expectancy * trades
    ending = capital + risk_cash * expected_r
    with right:
        st.markdown("### " + t["strategy_title"])
        x, y = st.columns(2)
        x.metric(t["expectancy"], f"{expectancy:.3f}R")
        y.metric(t["profit_factor"], "∞" if math.isinf(pf) else f"{pf:.2f}")
        x, y = st.columns(2)
        x.metric(t["risk_amount"], f"{risk_cash:,.2f}")
        y.metric(t["ending"], f"{ending:,.2f}", delta=f"{ending-capital:+,.2f}")
        st.progress(max(0.0, min(1.0, win / 100)))
        st.caption(f"{t['win']}: {win}% · {t['trades']}: {trades}")
    st.warning(t["risk_warning"])
    if calculate:
        st.success(f"{t['expectancy']}: {expectancy:.3f}R  |  {t['ending']}: {ending:,.2f}")

def render_data() -> None:
    header(t["data_title"], t["data_sub"])
    template = "symbol,asset_class,price,currency,observed_at,source_key,retrieved_at,source_uri,license,checksum\nXAUUSD,commodity,2345.50,USD,2026-11-30T10:00:00Z,demo-feed,2026-11-30T10:01:00Z,,,\n"
    st.download_button(t["template"], template, file_name="nexus_market_template.csv", mime="text/csv")
    uploaded = st.file_uploader(t["upload"], type=["csv"])
    if uploaded is None:
        st.info(t["no_file"])
        st.caption(t["local_only"])
        return
    try:
        raw = uploaded.getvalue().decode("utf-8-sig")
        observations, report = parse_market_csv(raw)
    except (UnicodeDecodeError, ValueError) as exc:
        st.error(f"{t['invalid']} {exc}")
        return
    a, b, c = st.columns(3)
    a.metric(t["accepted"], report.accepted)
    b.metric(t["rejected"], report.rejected)
    c.metric(t["duplicates"], report.duplicates)
    if report.warnings:
        st.warning(" · ".join(report.warnings[:10]))
    if observations:
        rows = []
        for item in observations:
            rows.append({
                "Symbol": item.symbol, "Asset class": item.asset_class.value,
                "Price": str(item.price), "Currency": item.currency,
                "Observed at": item.observed_at.isoformat(),
                "Source": item.provenance.source_key,
            })
        st.subheader(t["preview"])
        st.dataframe(pd.DataFrame(rows), use_container_width=True, hide_index=True)
        st.download_button("Download normalized preview", pd.DataFrame(rows).to_csv(index=False), file_name="nexus_validated_preview.csv", mime="text/csv")
    st.info(t["local_only"])

def render_activity() -> None:
    header(t["activity_title"], t["activity_sub"])
    events = pd.DataFrame([
        {"Time": "2026-11-30 10:15 UTC", "Event": "CSV validation module ready", "Status": "Completed"},
        {"Time": "2026-11-30 10:12 UTC", "Event": "Strategy Lab calculation", "Status": "Completed"},
        {"Time": "2026-11-30 10:05 UTC", "Event": "Market data provider connection", "Status": "Pending"},
        {"Time": "2026-11-30 09:58 UTC", "Event": "Command Center UI smoke test", "Status": "Passed"},
    ])
    st.dataframe(events, use_container_width=True, hide_index=True)

def render_settings() -> None:
    header(t["settings_title"], t["subtitle"])
    st.text_input(t["workspace"], value="NEXUS OS — Main Workspace", disabled=True)
    st.text_input(t["mode"], value=t["mode_value"], disabled=True)
    st.text_input(t["connection"], value=t["not_connected"], disabled=True)
    st.caption(t["demo_note"])
    st.markdown("**Available modules**")
    st.write("• Dashboard and workspace overview")
    st.write("• Market monitor (synthetic sample series)")
    st.write("• Strategy expectancy and risk calculator")
    st.write("• CSV parsing, validation, deduplication and preview")
    st.write("• Activity log and bilingual interface")

if page == t["overview"]:
    render_overview()
elif page == t["markets"]:
    render_markets()
elif page == t["strategy"]:
    render_strategy()
elif page == t["data"]:
    render_data()
elif page == t["activity"]:
    render_activity()
else:
    render_settings()

st.divider()
st.caption(t["footer"] + " · " + datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"))
