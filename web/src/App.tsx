import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowLeftRight, Bell, BrainCircuit, CandlestickChart,
  Database, FileUp, FlaskConical, Globe2, LayoutDashboard,
  LogOut, Menu, Plus, RefreshCw, Search, Settings2, ShieldCheck, Wallet, X
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { DEEPNOTE_NOTEBOOK_URL, DEEPNOTE_URL, INGEST_URL, nexusFetch, supabase, type Workspace, type WorkspaceOverview } from "./lib/backend";
import { messages, type Language } from "./lib/i18n";
import { parseCsvText } from "../core.js";
const DashboardMarket = lazy(() => import("./features/dashboard/DashboardMarket"));
const RecentActivity = lazy(() => import("./features/dashboard/RecentActivity"));
const MarketsPage = lazy(() => import("./features/markets/MarketsPage"));
const IntelligencePage = lazy(() => import("./features/intelligence/IntelligencePage"));
import "../market.css";

type Row = Record<string, unknown>;
type AuthMode = "login" | "signup" | "recovery" | "new-password";
type Dictionary = { [K in keyof typeof messages.fa]: string };
const navGroups = [
  { title: "command", items: [{ key: "overview", label: "overview", icon: LayoutDashboard }] },
  { title: "intelligence", items: [{ key: "markets", label: "markets", icon: CandlestickChart }, { key: "intelligence", label: "intelligenceEngine", icon: BrainCircuit }] },
  { title: "research", items: [{ key: "strategy", label: "strategy", icon: FlaskConical }, { key: "backtests", label: "backtests", icon: Activity }] },
  { title: "operations", items: [{ key: "sources", label: "sources", icon: Database }, { key: "ingestion", label: "ingestion", icon: FileUp }, { key: "alerts", label: "alerts", icon: Bell }] },
  { title: "workspace", items: [{ key: "approvals", label: "approvals", icon: ShieldCheck }] },
  { title: "system", items: [{ key: "settings", label: "settings", icon: Settings2 }] }
] as const;

function PixelvaStudioMark() {
  return <svg className="pixelva-studio-mark" viewBox="0 0 48 48" aria-hidden="true">
    <defs><linearGradient id="pixelva-studio-mark-gradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f8f6ff"/><stop offset=".52" stopColor="#b66cff"/><stop offset="1" stopColor="#702cff"/></linearGradient></defs>
    <path d="M8 7h20a13 13 0 0 1 0 26H19L8 43V25l13-13h14" fill="none" stroke="url(#pixelva-studio-mark-gradient)" strokeWidth="7" strokeLinejoin="round"/>
    <path d="M13 19h13L13 32" fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round"/>
    <ellipse cx="25" cy="24" rx="22" ry="10" transform="rotate(-28 25 24)" fill="none" stroke="#a855f7" strokeWidth="1.6"/>
    <path d="M5 8h5v5H5zM38 35h4v4h-4z" fill="#a855f7"/>
  </svg>;
}

function AuthScreen({ lang, onLanguage, onSession, recovery, onRecoveryComplete }: { lang: Language; onLanguage: () => void; onSession: (s: Session) => void; recovery: boolean; onRecoveryComplete: () => void }) {
  const t = messages[lang];
  const [mode, setMode] = useState<AuthMode>(recovery ? "new-password" : "login");
  useEffect(() => { if (recovery) setMode("new-password"); }, [recovery]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const redirect = () => "https://rezamp7027-stack.github.io/NEXUS-OS/";
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setFeedback(""); setError(false);
    try {
      if (mode === "new-password") {
        if (password.length < 8 || password !== confirm) throw new Error(lang === "fa" ? "رمز باید حداقل ۸ نویسه باشد و با تکرار آن یکسان باشد." : "Use at least 8 characters and make sure passwords match.");
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) throw err;
        await supabase.auth.signOut({ scope: "local" });
        setPassword(""); setConfirm(""); setMode("login");
        setFeedback(lang === "fa" ? "رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید." : "Password updated. You can now sign in.");
        onRecoveryComplete();
      } else if (mode === "recovery") {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect() });
        if (err) throw err;
        setFeedback(lang === "fa" ? "در صورت وجود حساب، لینک بازیابی ارسال شد." : "If the account exists, a recovery link has been sent.");
      } else if (mode === "signup") {
        if (password.length < 8 || password !== confirm) throw new Error(lang === "fa" ? "رمز باید حداقل ۸ نویسه باشد و با تکرار آن یکسان باشد." : "Use at least 8 characters and make sure passwords match.");
        const { data, error: err } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect() } });
        if (err) throw err;
        if (data.session) onSession(data.session);
        else setFeedback(lang === "fa" ? "حساب ایجاد شد؛ ایمیل را برای تأیید بررسی کنید." : "Account created. Check your email to confirm it.");
      } else {
        const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        if (!data.session) throw new Error("No authenticated session was returned.");
        onSession(data.session);
      }
    } catch (err) { setError(true); setFeedback(err instanceof Error ? err.message : "Authentication failed."); }
    finally { setBusy(false); }
  };
  return <main className="auth-screen" dir={lang === "fa" ? "rtl" : "ltr"}>
    <div className="auth-art"><div className="orb orb-a" /><div className="orb orb-b" /><div className="auth-grid" />
      <div className="auth-brand"><div className="brand-mark">N</div><span>NEXUS <b>OS</b></span></div>
      <div className="auth-copy"><span className="eyebrow">QUANTITATIVE INTELLIGENCE PLATFORM</span><h1>{t.authSubtitle}</h1><p>{t.authHint}</p><div className="auth-quote"><Activity size={17} /> MARKET DATA · RESEARCH · EXECUTION INTELLIGENCE</div></div>
      <div className="auth-credit"><PixelvaStudioMark/>DESIGNED WITH <b>PIXELVA WEB</b></div>
    </div>
    <section className="auth-panel"><button className="language-toggle" onClick={onLanguage}><Globe2 size={16}/>{t.language}</button>
      <div className="auth-card"><div className="auth-mobile-brand">NEXUS <b>OS</b></div><span className="eyebrow">SECURE WORKSPACE ACCESS</span><h2>{mode === "signup" ? t.signup : mode === "recovery" ? t.reset : mode === "new-password" ? t.savePassword : t.login}</h2><p>{t.authHint}</p>
        <form onSubmit={submit}>{mode !== "new-password" && <label>{t.email}<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>}
          {mode !== "recovery" && <label>{t.password}<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password} onChange={e=>setPassword(e.target.value)} /></label>}
          {(mode === "signup" || mode === "new-password") && <label>{t.confirm}<input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} /></label>}
          <button className="button primary wide" disabled={busy}>{busy ? t.loading : mode === "recovery" ? t.reset : mode === "new-password" ? t.savePassword : mode === "signup" ? t.signup : t.login}</button>
        </form>
        {feedback && <div className={error ? "feedback error" : "feedback success"}>{feedback}</div>}
        <div className="auth-links">{mode !== "login" && <button onClick={()=>{setMode("login");setFeedback("");}}>{t.login}</button>}{mode === "login" && <><button onClick={()=>setMode("signup")}>{t.signup}</button><button onClick={()=>setMode("recovery")}>{t.forgot}</button></>}</div>
      </div>
    </section>
  </main>;
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [apiHealth, setApiHealth] = useState<"checking" | "healthy" | "error">("checking");
  const overviewAbortRef = useRef<AbortController | null>(null);
  const workspaceAbortRef = useRef<AbortController | null>(null);
  const healthAbortRef = useRef<AbortController | null>(null);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const recoveryRef = useRef(false);
  const [lang, setLang] = useState<Language>(() => localStorage.getItem("nexus-lang") === "en" ? "en" : "fa");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState("");
  const t = messages[lang];
  const location = useLocation();
  const navigate = useNavigate();
  const direction = lang === "fa" ? "rtl" : "ltr";
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = direction;
  }, [lang, direction]);

  const loadWorkspaces = useCallback(async () => {
    workspaceAbortRef.current?.abort();
    const controller = new AbortController();
    workspaceAbortRef.current = controller;
    const rows = await nexusFetch<Workspace[]>("/workspaces", { signal: controller.signal });
    if (controller.signal.aborted) return;
    setWorkspaces(rows);
    setWorkspace(current => current && rows.some(w => w.id === current.id) ? rows.find(w => w.id === current.id)! : rows[0] || null);
  }, []);

  const loadOverview = useCallback(async (id: string) => {
    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    setLoading(true); setError(""); setOverview(null);
    try { setOverview(await nexusFetch<WorkspaceOverview>(`/workspaces/${id}/overview`, { signal: controller.signal })); }
    catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : t.error); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [t.error]);

  const checkApiHealth = useCallback(async () => {
    healthAbortRef.current?.abort();
    const controller = new AbortController();
    healthAbortRef.current = controller;
    setApiHealth("checking");
    try {
      await nexusFetch<{status:string;service:string}>("/health", { signal: controller.signal });
      if (!controller.signal.aborted) setApiHealth("healthy");
    } catch {
      if (!controller.signal.aborted) setApiHealth("error");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => { if (alive) { if (!recoveryRef.current) setSession(data.session); setAuthReady(true); if (sessionError) setError(sessionError.message); } }).catch(() => { if (alive) setAuthReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      setAuthReady(true);
      if (event === "PASSWORD_RECOVERY") {
        recoveryRef.current = true;
        setRecoveryPending(true);
        setSession(null);
        return;
      }
      setSession(next);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (session) {
      void loadWorkspaces().catch(e=>{if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e instanceof Error ? e.message : t.error);});
      void checkApiHealth();
    } else {
      setWorkspaces([]); setWorkspace(null); setOverview(null); setApiHealth("checking"); workspaceAbortRef.current?.abort(); healthAbortRef.current?.abort();
    }
  }, [session, loadWorkspaces, checkApiHealth, t.error]);
  useEffect(() => {
    if (workspace) void loadOverview(workspace.id);
    else { overviewAbortRef.current?.abort(); setOverview(null); setLoading(false); }
    return () => overviewAbortRef.current?.abort();
  }, [workspace?.id, loadOverview]);

  const switchLanguage = () => { const next = lang === "fa" ? "en" : "fa"; setLang(next); localStorage.setItem("nexus-lang", next); };
  const logout = async () => { const { error: err } = await supabase.auth.signOut({ scope: "local" }); if (err) setError(err.message); else { setSession(null); setWorkspace(null); setOverview(null); navigate("/"); } };
  const createWorkspace = async (name: string, slug: string) => {
    await nexusFetch<{id:string}>("/workspaces", { method:"POST", body:JSON.stringify({name,slug}) });
    const rows = await nexusFetch<Workspace[]>("/workspaces");
    setWorkspaces(rows);
    const next = rows.find(w=>w.slug===slug);
    if (next) setWorkspace(next);
    setCreateOpen(false);
  };
  const currentKey = location.pathname.split("/").filter(Boolean)[0] || "overview";
  const activeTitle = (messages[lang] as Record<string,string>)[currentKey === "intelligence" ? "intelligenceEngine" : currentKey] || t.overview;

  if (!authReady && !recoveryPending) return <main className="auth-loading" aria-live="polite"><div className="brand-mark">N</div><span>NEXUS OS</span><small>{t.loading}</small></main>;
  const submitGlobalSearch = () => {
    const raw = query.trim();
    if (!raw) return;
    let pagePath: string | null = null;
    for (const group of navGroups) {
      for (const item of group.items) {
        const label = String(t[item.label as keyof typeof t] || item.label).toLowerCase();
        if (label.includes(raw.toLowerCase()) || item.key === raw.toLowerCase()) {
          pagePath = item.key === "overview" ? "/" : `/${item.key}`;
          break;
        }
      }
      if (pagePath) break;
    }
    if (pagePath) navigate(pagePath);
    else {
      const normalized = raw.toUpperCase().replace(/[\s/_-]/g, "");
      const symbol = normalized.endsWith("USDT") ? normalized : `${normalized}USDT`;
      if (/^[A-Z0-9]{2,20}USDT$/.test(symbol)) navigate(`/markets?symbol=${encodeURIComponent(symbol)}`);
      else setError(lang === "fa" ? "صفحه یا جفت‌ارز پشتیبانی‌شده‌ای پیدا نشد." : "No matching page or supported USDT pair was found.");
    }
    setQuery("");
  };
  if (!session) return <AuthScreen lang={lang} onLanguage={switchLanguage} onSession={setSession} recovery={recoveryPending} onRecoveryComplete={()=>{recoveryRef.current=false;setRecoveryPending(false);}} />;
  return <div className="app-shell" dir={direction}>
    <aside className={mobileOpen ? "sidebar open" : "sidebar"}>
      <div className="sidebar-brand"><div className="brand-mark">N</div><div><b>NEXUS <span>OS</span></b><small>INTELLIGENCE TERMINAL</small></div><button className="icon-button mobile-close" onClick={()=>setMobileOpen(false)}><X size={18}/></button></div>
      <div className="workspace-box"><span>{t.workspace}</span><select aria-label={t.selectWorkspace} className="workspace-select" value={workspace?.id || ""} onChange={e=>setWorkspace(workspaces.find(w=>w.id===e.target.value)||null)}><option value="" disabled>{t.selectWorkspace}</option>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select><button className="workspace-create" onClick={()=>setCreateOpen(true)}><Plus size={13}/>{t.createWorkspace}</button></div>
      <nav className="side-nav">{navGroups.map(group=><div className="nav-group" key={group.title}><span className="nav-heading">{t[group.title as keyof typeof t]}</span>{group.items.filter(item=>item.key!=="approvals"||["owner","admin"].includes(overview?.role||"")).map(item=>{const Icon=item.icon;return <Link key={item.key} to={item.key==="overview"?"/":`/${item.key}`} onClick={()=>setMobileOpen(false)} className={currentKey===item.key?"nav-link active":"nav-link"}><Icon size={17}/><span>{t[item.label as keyof typeof t]}</span>{currentKey===item.key&&<i/>}</Link>;})}</div>)}</nav>
      <div className="sidebar-bottom"><div className="profile-chip"><div className="avatar">{(session.user.email||"N").slice(0,1).toUpperCase()}</div><div><b>{session.user.email?.split("@")[0]}</b><small>{overview?.role || "authenticated"}</small></div></div><button className="nav-link logout" onClick={logout}><LogOut size={17}/><span>{t.signout}</span></button><div className="studio-credit"><PixelvaStudioMark/>BY <b>PIXELVA WEB</b></div></div>
    </aside>
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={()=>setMobileOpen(false)}/>}
    <main className="main-area"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={()=>setMobileOpen(true)}><Menu size={19}/></button><div className="breadcrumb"><span>NEXUS OS</span><i>/</i><b>{activeTitle}</b></div></div>
      <div className="topbar-actions"><div className="global-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")submitGlobalSearch();}} placeholder={t.search}/></div><span className={`connection-pill ${apiHealth === "healthy" ? "is-live" : apiHealth === "error" ? "is-error" : "is-checking"}`} title={apiHealth === "healthy" ? "Authenticated /health check passed" : apiHealth === "error" ? "Authenticated API health check failed" : "Checking authenticated API health"}><i/>{apiHealth === "healthy" ? (lang === "fa" ? "API سالم" : "API healthy") : apiHealth === "error" ? (lang === "fa" ? "API در دسترس نیست" : "API unavailable") : (lang === "fa" ? "در حال بررسی API" : "Checking API")}</span><button className="icon-button" title={t.language} onClick={switchLanguage}><Globe2 size={17}/></button><button className="icon-button" title={t.refresh} onClick={()=>{void checkApiHealth();if(workspace)void loadOverview(workspace.id);}}><RefreshCw size={17}/></button></div></header>
      <div className="page-wrap"><AnimatePresence mode="wait"><motion.div key={location.pathname} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.16}}>
        {error && <div className="error-banner"><AlertTriangle size={16}/>{error}<button onClick={()=>setError("")}><X size={15}/></button></div>}
        {!workspace ? <EmptyWorkspace t={t} onCreate={()=>setCreateOpen(true)}/> : <Routes>
          <Route path="/" element={<OverviewPage t={t} overview={overview} workspace={workspace} loading={loading} apiHealth={apiHealth} lang={lang} onRefresh={()=>loadOverview(workspace.id)}/>} />
          <Route path="/markets" element={<Suspense fallback={<div className="loading-state">{t.loading}</div>}><MarketsPage lang={lang} workspace={workspace} role={overview?.role || "viewer"} /></Suspense>} />
          <Route path="/intelligence" element={<Suspense fallback={<div className="loading-state">{t.loading}</div>}><IntelligencePage lang={lang} workspace={workspace} role={overview?.role || "viewer"} /></Suspense>} />
          <Route path="/strategy" element={<ResearchPage t={t} workspace={workspace} kind="strategy-lab-runs"/>} />
          <Route path="/backtests" element={<ResearchPage t={t} workspace={workspace} kind="strategy-backtests"/>} />
          <Route path="/sources" element={<ResourcePage t={t} workspace={workspace} resource="data-sources"/>} />
          <Route path="/ingestion" element={<IngestionPage t={t} workspace={workspace} role={overview?.role || "viewer"} lang={lang}/>} />
          <Route path="/alerts" element={<ResourcePage t={t} workspace={workspace} resource="alerts"/>} />
          <Route path="/approvals" element={overview ? (["owner","admin"].includes(overview.role) ? <ResourcePage t={t} workspace={workspace} resource="approvals"/> : <Navigate to="/" replace/>) : <div className="loading-state">{t.loading}</div>} />
          <Route path="/settings" element={<SettingsPage t={t} session={session} workspace={workspace} overview={overview} apiHealth={apiHealth} onHealthCheck={()=>void checkApiHealth()}/>} />
          <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>}
      </motion.div></AnimatePresence></div>
    </main>
    {createOpen && <CreateWorkspaceModal t={t} onClose={()=>setCreateOpen(false)} onCreate={createWorkspace}/>}
  </div>;
}

function PageHeader({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:ReactNode}) {
  return <div className="page-header"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}
function EmptyWorkspace({t,onCreate}:{t:Dictionary;onCreate:()=>void}) {
  return <section className="empty-workspace"><div className="empty-icon"><Wallet size={25}/></div><h2>{t.noWorkspace}</h2><button className="button primary" onClick={onCreate}><Plus size={16}/>{t.createWorkspace}</button></section>;
}
function OverviewPage({t,overview,workspace,loading,apiHealth,lang,onRefresh}:{t:Dictionary;overview:WorkspaceOverview|null;workspace:Workspace;loading:boolean;apiHealth:"checking"|"healthy"|"error";lang:Language;onRefresh:()=>void}) {
  const total=(v:Record<string,number>|undefined)=>Object.values(v||{}).reduce((a,b)=>a+b,0);
  const open=Object.entries(overview?.alerts_by_status||{}).filter(([k])=>!["resolved","closed"].includes(k)).reduce((a,[,v])=>a+v,0);
  const cards=[{label:t.dataSources,value:overview?.data_sources?.active??0,icon:Database},{label:t.ingestionRuns,value:total(overview?.ingestion_runs),icon:ArrowDownToLine},{label:lang==="fa"?"مشاهدات ذخیره‌شده":"Stored observations",value:overview?.stored_market_observations??0,icon:Activity},{label:t.openAlerts,value:open,icon:Bell},{label:lang==="fa"?"استراتژی‌های ذخیره‌شده":"Saved strategies",value:overview?.saved_strategies??0,icon:FlaskConical},{label:lang==="fa"?"اجرای بک‌تست":"Backtest runs",value:overview?.backtest_runs??0,icon:CandlestickChart},{label:t.approvalsPending,value:overview?.approvals?.pending??0,icon:ShieldCheck}];
  return <><PageHeader eyebrow="COMMAND CENTER / 01" title={t.welcome} description={t.overviewSub} action={<button className="button secondary" onClick={onRefresh}><RefreshCw size={15}/>{t.refresh}</button>}/>
    <div className="workspace-banner"><div><span className="eyebrow">ACTIVE WORKSPACE</span><h3>{workspace.name}</h3><small>{workspace.slug} · {overview?.role || "…"}</small></div><div className="banner-status"><i/>{t.connected}</div></div>
    <div className="metric-grid">{cards.map((c,i)=>{const Icon=c.icon;return <article className="metric-card" key={c.label}><div className="metric-top"><span>{c.label}</span><Icon size={17}/></div><strong>{loading?"—":c.value.toLocaleString()}</strong><small>{t.role}: {overview?.role||"—"}</small><div className="metric-accent" style={{opacity:.45+i*.1}}/></article>;})}</div>
    <Suspense fallback={<div className="loading-state">{t.loading}</div>}><DashboardMarket workspace={workspace} lang={lang}/><RecentActivity workspace={workspace} lang={lang}/></Suspense><section className="panel module-launcher"><div className="panel-heading"><div><span className="eyebrow">NEXUS OS / MODULES</span><h3>{lang === "fa" ? "دسترسی سریع به قابلیت‌ها" : "Quick access to platform modules"}</h3><p className="panel-copy">{lang === "fa" ? "تمام بخش‌های فعال از یک نقطه در دسترس هستند." : "Open any active workspace module from one place."}</p></div><LayoutDashboard size={18}/></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10}}>{[{to:"/markets",label:lang==="fa"?"بازار و نمودارها":"Markets & charts",icon:CandlestickChart},{to:"/intelligence",label:lang==="fa"?"هوشمندی کمی و پیش‌بینی":"Quant intelligence & forecast",icon:BrainCircuit},{to:"/strategy",label:lang==="fa"?"آزمایش استراتژی":"Strategy research",icon:FlaskConical},{to:"/backtests",label:lang==="fa"?"آرشیو بک‌تست":"Backtest archive",icon:Activity},{to:"/sources",label:lang==="fa"?"منابع داده":"Data sources",icon:Database},{to:"/ingestion",label:lang==="fa"?"ورود داده":"Data ingestion",icon:FileUp},{to:"/alerts",label:lang==="fa"?"هشدارها":"Alerts",icon:Bell},{to:"/approvals",label:lang==="fa"?"درخواست‌های تأیید":"Approvals",icon:ShieldCheck},{to:"/settings",label:lang==="fa"?"تنظیمات و سلامت":"Settings & health",icon:Settings2}].map(item=>{const Icon=item.icon;return <Link key={item.to} to={item.to} className="button secondary" style={{justifyContent:"flex-start",minHeight:46,textDecoration:"none"}}><Icon size={16}/>{item.label}</Link>;})}<a className="button secondary" href={DEEPNOTE_NOTEBOOK_URL} target="_blank" rel="noreferrer" style={{justifyContent:"flex-start",minHeight:46,textDecoration:"none"}}><FlaskConical size={16}/>{lang==="fa"?"آزمایشگاه Deepnote":"Deepnote research lab"}</a></div></section><div className="content-grid"><section className="panel"><div className="panel-heading"><div><span className="eyebrow">SYSTEM STATUS</span><h3>{t.diagnostics}</h3></div><span className={`status-tag ${apiHealth === "healthy" ? "is-live" : apiHealth === "error" ? "is-error" : "is-checking"}`}>{apiHealth === "healthy" ? (lang === "fa" ? "سالم" : "Healthy") : apiHealth === "error" ? (lang === "fa" ? "خطا" : "Unavailable") : (lang === "fa" ? "در حال بررسی" : "Checking")}</span></div><div className="status-list"><div><span><Activity size={16}/>NEXUS API /health</span><b className={apiHealth === "healthy" ? "positive" : apiHealth === "error" ? "negative" : "muted"}>{apiHealth === "healthy" ? "200 · Authenticated" : apiHealth === "error" ? "Health check failed" : "Checking…"}</b></div><div><span><Database size={16}/>Supabase Auth</span><b className="positive">Session active</b></div><div><span><ShieldCheck size={16}/>Workspace membership</span><b className={overview ? "positive" : "muted"}>{overview ? "Verified" : "Pending"}</b></div></div></section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">RESEARCH ENVIRONMENT</span><h3>Deepnote</h3></div><FlaskConical size={18}/></div><p className="panel-copy">Quantitative research remains in the connected notebook environment. The browser does not claim to execute notebook cells.</p><div className="deepnote-actions"><a className="button secondary" href={DEEPNOTE_URL} target="_blank" rel="noreferrer">Open project <ArrowLeftRight size={15}/></a><a className="button primary" href={DEEPNOTE_NOTEBOOK_URL} target="_blank" rel="noreferrer">Open research notebook <FlaskConical size={15}/></a></div></section></div>
  </>;
}

function useResource<T extends Row = Row>(path:string) {
  const [rows,setRows]=useState<T[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const controllerRef=useRef<AbortController|null>(null);
  const refresh=useCallback(async()=>{
    controllerRef.current?.abort();
    const controller=new AbortController();controllerRef.current=controller;
    setLoading(true);setError("");setRows([]);
    try{setRows(await nexusFetch<T[]>(path,{signal:controller.signal}));}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Request failed");}
    finally{if(!controller.signal.aborted)setLoading(false);}
  },[path]);
  useEffect(()=>{void refresh();return()=>controllerRef.current?.abort();},[refresh]);
  return {rows,loading,error,refresh};
}
function ResourcePage({t,workspace,resource}:{t:Dictionary;workspace:Workspace;resource:"data-sources"|"alerts"|"approvals"}) {
  const {rows,loading,error,refresh}=useResource(`/workspaces/${workspace.id}/${resource}`);
  const title=resource==="data-sources"?t.sources:resource==="alerts"?t.alerts:t.approvals;
  const cols=resource==="data-sources"?["name","source_type","status","created_at","updated_at"]:resource==="alerts"?["title","body","severity","status","created_at","resolved_at"]:["action_type","action_payload","status","requested_at","reviewed_at"];
  return <><PageHeader eyebrow="DATA OPERATIONS" title={title} description={resource==="approvals"?t.readOnly:"Workspace-scoped records loaded from the authenticated NEXUS API."} action={<button className="button secondary" onClick={refresh}><RefreshCw size={15}/>{t.refresh}</button>}/><DataTable rows={rows} columns={cols} loading={loading} error={error} empty={t.noData}/></>;
}
function ResearchPage({t,workspace,kind}:{t:Dictionary;workspace:Workspace;kind:"strategy-lab-runs"|"strategy-backtests"}) {
  const {rows,loading,error,refresh}=useResource(`/workspaces/${workspace.id}/${kind}`);
  const [selected,setSelected]=useState<Row|null>(null),[trades,setTrades]=useState<Row[]>([]),[tradeLoading,setTradeLoading]=useState(false);
  const isBacktest=kind==="strategy-backtests";
  const openTrades=async(row:Row)=>{setSelected(row);setTradeLoading(true);try{setTrades(await nexusFetch<Row[]>(`/workspaces/${workspace.id}/${kind}/${String(row.id)}/trades`));}catch(e){setTrades([{error:e instanceof Error?e.message:"Could not load ledger"}]);}finally{setTradeLoading(false);}};
  const metrics=(row:Row)=>row.metrics&&typeof row.metrics==="object"?row.metrics as Row:{};
  return <><PageHeader eyebrow={isBacktest?"XAUUSD / BACKTEST ARCHIVE":"QUANTITATIVE RESEARCH"} title={isBacktest?t.backtests:t.strategy} description="Persisted backend runs only. Metrics are displayed only when returned by the API." action={<><a className="button secondary" href={DEEPNOTE_NOTEBOOK_URL} target="_blank" rel="noreferrer"><FlaskConical size={15}/>{t.deepnote}</a><button className="button secondary" onClick={refresh}><RefreshCw size={15}/>{t.refresh}</button></>}/>
    {loading?<div className="loading-state">{t.loading}</div>:error?<div className="error-banner">{error}</div>:rows.length===0?<div className="empty-state">{t.noRuns}</div>:<div className="run-list">{rows.map(row=><article className="run-card" key={String(row.id)}><div className="run-head"><div><span className="eyebrow">{String(row.symbol||"XAUUSD")} · {String(row.strategy_key||"Research")}</span><h3>{String(row.strategy_key||"Strategy run")}</h3></div><span className="status-tag">{String(row.status||"—")}</span></div><div className="run-meta"><span>Entry TF <b>{String(row.entry_timeframe||"—")}</b></span><span>Structure TF <b>{String(row.structure_timeframe||"—")}</b></span><span>Quote <b>{String(row.quote_basis||"—")}</b></span><span>{t.source} <b>{String(row.data_source||"—")}</b></span><span>Range <b>{String(row.data_from||"—")} → {String(row.data_to||"—")}</b></span><span>Created <b>{String(row.created_at||"—")}</b></span></div><div className="run-metrics">{["total_trades","win_rate","profit_factor","expectancy","max_drawdown","net_return"].map(k=><div key={k}><small>{k.replaceAll("_"," ")}</small><b>{metrics(row)[k]===undefined?"—":String(metrics(row)[k])}</b></div>)}</div><button className="button secondary" onClick={()=>void openTrades(row)}>{t.details}<ArrowLeftRight size={14}/></button></article>)}</div>}
    {selected&&<div className="modal-backdrop" onClick={()=>setSelected(null)}><section className="modal ledger-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><h3>{t.details} · {String(selected.strategy_key||selected.id)}</h3><button className="icon-button" onClick={()=>setSelected(null)}><X size={18}/></button></div>{tradeLoading?<div className="loading-state">{t.loading}</div>:<DataTable rows={trades} columns={isBacktest?["setup_id","side","leg","signal_time","entry_time","exit_time","entry_price","stop_price","target_price","exit_price","result_r","result_price","exit_reason","sweep_level","pinbar_time","confirmation_time"]:["strategy_key","side","regime","signal_time","entry_time","exit_time","entry_price","stop_price","target_price","exit_price","result_r","exit_reason"]} loading={false} error="" empty={t.noData}/>}</section></div>}
  </>;
}
function DataTable({rows,columns,loading,error,empty}:{rows:Row[];columns:string[];loading:boolean;error:string;empty:string}) {
  const [filter,setFilter]=useState("");
  const [sort,setSort]=useState<{key:string;direction:"asc"|"desc"}|null>(null);
  if(loading)return <div className="loading-state">Loading records…</div>;
  if(error)return <div className="error-banner">{error}</div>;
  if(!rows.length)return <div className="empty-state">{empty}</div>;
  const value=(row:Row,key:string)=>row[key]===null||row[key]===undefined?"":typeof row[key]==="object"?JSON.stringify(row[key]):String(row[key]);
  const visible=rows.filter(row=>!filter||columns.some(key=>value(row,key).toLowerCase().includes(filter.toLowerCase())));
  if(sort)visible.sort((a,b)=>{const x=value(a,sort.key),y=value(b,sort.key),nx=Number(x),ny=Number(y);const result=x!==""&&y!==""&&Number.isFinite(nx)&&Number.isFinite(ny)?nx-ny:x.localeCompare(y,undefined,{numeric:true,sensitivity:"base"});return sort.direction==="asc"?result:-result;});
  return <section className="data-table-section"><div className="table-tools"><span>{visible.length.toLocaleString()} / {rows.length.toLocaleString()} records</span><input aria-label="Filter records" placeholder="Filter records…" value={filter} onChange={e=>setFilter(e.target.value)}/></div><div className="table-wrap"><table><thead><tr>{columns.map(key=><th key={key} aria-sort={sort?.key===key?(sort.direction==="asc"?"ascending":"descending"):"none"}><button type="button" className="table-sort" onClick={()=>setSort(current=>current?.key===key?{key,direction:current.direction==="asc"?"desc":"asc"}:{key,direction:"asc"})}>{key.replaceAll("_"," ")}{sort?.key===key?(sort.direction==="asc"?" ↑":" ↓"):" ↕"}</button></th>)}</tr></thead><tbody>{visible.map((row,i)=><tr key={String(row.id??i)}>{columns.map(key=><td key={key}>{value(row,key)||"—"}</td>)}</tr>)}</tbody></table>{visible.length===0&&<div className="empty-state">No matching records.</div>}</div></section>;
}
function IngestionPage({t,workspace,role,lang}:{t:Dictionary;workspace:Workspace;role:string;lang:Language}) {
  const {rows,loading,error,refresh}=useResource(`/workspaces/${workspace.id}/ingestion-runs`);
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState<Row[]>([]),[message,setMessage]=useState(""),[messageError,setMessageError]=useState(false),[busy,setBusy]=useState(false),[dragging,setDragging]=useState(false);
  const allowed=["owner","admin","analyst"].includes(role);
  const choose=async(f:File|null)=>{
    setFile(f);setPreview([]);setMessage("");setMessageError(false);
    if(!f)return;
    if(!/\.csv$/i.test(f.name)||f.type&&f.type!=="text/csv"&&f.type!=="application/vnd.ms-excel"){setMessage("Please select a CSV file.");setMessageError(true);return;}
    if(f.size>5_000_000){setMessage("File exceeds the 5 MB limit.");setMessageError(true);return;}
    try{setPreview(parseCsvText(await f.text(),{maxRows:1000}) as Row[]);}
    catch(e){setPreview([]);setMessage(e instanceof Error?e.message:"Invalid CSV");setMessageError(true);}
  };
  const upload=async()=>{if(!file||!preview.length)return;setBusy(true);setMessage("");try{const result=await nexusFetch<Row>(`/workspaces/${workspace.id}/market-observations`,{method:"POST",body:JSON.stringify({source_key:"csv-import",observations:preview})},INGEST_URL);setMessage(`Imported ${String(result.records_written??result.records_accepted??preview.length)} observations. ${result.records_deduplicated!==undefined?String(result.records_deduplicated)+" duplicates removed. ":""}`);setMessageError(false);setFile(null);setPreview([]);await refresh();}catch(e){setMessage(e instanceof Error?e.message:"Import failed");setMessageError(true);}finally{setBusy(false);}};
  return <><PageHeader eyebrow="DATA OPERATIONS / INGESTION" title={t.ingestion} description="CSV import with client preview and authoritative server-side validation." action={<button className="button secondary" onClick={refresh}><RefreshCw size={15}/>{t.refresh}</button>}/>
    <section className="panel import-panel"><div className="panel-heading"><div><span className="eyebrow">CSV PIPELINE</span><h3>{t.upload}</h3><p className="panel-copy">{t.uploadHint}</p></div><FileUp size={20}/></div><label className={dragging?"file-drop is-dragging":"file-drop"} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);void choose(e.dataTransfer.files?.[0]||null);}}><input type="file" accept=".csv,text/csv" onChange={e=>void choose(e.target.files?.[0]||null)}/><FileUp size={22}/><b>{file?.name||t.selectFile}</b><small>{lang==="fa"?"فایل را اینجا رها کنید یا انتخاب کنید":"Drop a CSV here or browse"} · max 5 MB · 1,000 rows</small></label>{message&&<div className={messageError?"feedback error":"feedback"}>{message}</div>}{preview.length>0&&<><p>{preview.length} rows parsed. Server will validate the import.</p><DataTable rows={preview.slice(0,8)} columns={Object.keys(preview[0]||{})} loading={false} error="" empty={t.noData}/></>}<button className="button primary" disabled={!allowed||!preview.length||busy} onClick={()=>void upload()}>{busy?t.loading:t.import}</button>{!allowed&&<p className="muted">{t.noPermission}</p>}</section>
    <PageHeader eyebrow="HISTORY" title="Ingestion history" description="Execution metadata returned by the workspace API."/><DataTable rows={rows} columns={["status","started_at","finished_at","records_seen","records_written","error_summary"]} loading={loading} error={error} empty={t.noData}/>
  </>;
}
function SettingsPage({t,session,workspace,overview,apiHealth,onHealthCheck}:{t:Dictionary;session:Session;workspace:Workspace;overview:WorkspaceOverview|null;apiHealth:"checking"|"healthy"|"error";onHealthCheck:()=>void}) {
  return <><PageHeader eyebrow="SYSTEM / DIAGNOSTICS" title={t.settings} description="Connection state is derived from the current authenticated session and API response."/><div className="settings-grid"><section className="panel"><h3>{t.account}</h3><div className="settings-row"><span>{t.email}</span><b>{session.user.email}</b></div><div className="settings-row"><span>{t.workspace}</span><b>{workspace.name}</b></div><div className="settings-row"><span>{t.role}</span><b>{overview?.role||"—"}</b></div></section><section className="panel"><h3>{t.diagnostics}</h3><div className="settings-row"><span>Supabase Auth</span><b className="positive">Session active</b></div><div className="settings-row"><span>NEXUS API /health</span><b className={apiHealth==="healthy"?"positive":apiHealth==="error"?"negative":"muted"}>{apiHealth==="healthy"?"Healthy":apiHealth==="error"?"Unavailable":"Checking…"}</b></div><div className="settings-row"><span>API diagnostic</span><button className="button secondary" onClick={onHealthCheck}>Run health check</button></div><div className="settings-row"><span>Market provider</span><b>Verify in Markets</b></div><div className="settings-row"><span>{t.version}</span><b>2.0.0</b></div></section></div></>;
}
function CreateWorkspaceModal({t,onClose,onCreate}:{t:Dictionary;onClose:()=>void;onCreate:(name:string,slug:string)=>Promise<void>}) {
  const [name,setName]=useState(""),[slug,setSlug]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError("");try{await onCreate(name,slug);}catch(e){setError(e instanceof Error?e.message:"Workspace creation failed");}finally{setBusy(false);}};
  return <div className="modal-backdrop" onClick={onClose}><section className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><h3>{t.createWorkspace}</h3><button className="icon-button" onClick={onClose}><X size={18}/></button></div><form onSubmit={submit}><label>{t.workspaceName}<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label><label>{t.workspaceSlug}<input required pattern="[a-z0-9][a-z0-9-]{1,62}" value={slug} onChange={e=>setSlug(e.target.value)} placeholder="my-workspace"/></label>{error&&<div className="feedback error">{error}</div>}<div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>{t.cancel}</button><button className="button primary" disabled={busy}>{busy?t.loading:t.create}</button></div></form></section></div>;
}
export default App;
