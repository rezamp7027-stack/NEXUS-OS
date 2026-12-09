import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/+esm";
import { parseCsvText, escapeHtml as esc, csvCell } from "./core.js";
import { mountMarketTerminal, unmountMarketTerminal } from "./market.js";

const C={url:"https://zdztrcblgsfkhroupetd.supabase.co",key:"sb_publishable_Wd0xMLkPkwgrCw_MYcrfmw_g_0hmt2j",api:"https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-api",ingest:"https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-ingest",market:"https://zdztrcblgsfkhroupetd.supabase.co/functions/v1/nexus-market",research:"https://deepnote.com/project/20741ccb-845a-4f42-b2a9-89f9c1a99a71",repo:"https://github.com/rezamp7027-stack/NEXUS-OS"};
const sb=createClient(C.url,C.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const S={lang:"fa",page:"overview",session:null,workspaces:[],workspace:null,role:"viewer",data:{},errors:[],search:"",last:null,recovery:false,authMode:"login",pendingEmail:"",busy:false,timer:null};
const L={
fa:{overview:"نمای کلی",markets:"بازارها",strategy:"آزمایشگاه استراتژی",backtests:"بک‌تست‌های XAUUSD",backtestDesc:"نتایج بک‌تست ذخیره‌شده همراه با دفتر معاملات و معیارهای عملکرد",sources:"منابع داده",ingestion:"دریافت داده",alerts:"هشدارها",approvals:"تأییدها",settings:"تنظیمات",subtitle:"مرکز هوشمندی و عملیات سازمانی",workspace:"فضای کاری",choose:"انتخاب فضای کاری",refresh:"به‌روزرسانی",signout:"خروج",search:"جست‌وجو در نماد، منبع و هشدار…",language:"EN",greeting:"مرکز فرماندهی شما",intro:"نمایی یکپارچه از داده‌های بازار، کیفیت دریافت و عملکرد پژوهش‌ها.",create:"ایجاد فضای کاری",name:"نام فضای کاری",slug:"شناسه انگلیسی",dataSources:"منابع داده",ingestions:"فرایندهای دریافت",openAlerts:"هشدارهای باز",observations:"مشاهدات بازار",latest:"آخرین مشاهدات بازار",activity:"فعالیت‌های اخیر",health:"سلامت سامانه",symbol:"نماد",asset:"کلاس دارایی",price:"قیمت",time:"زمان مشاهده",source:"منبع",status:"وضعیت",severity:"شدت",title:"عنوان",created:"زمان ایجاد",records:"رکورد",written:"ثبت‌شده",run:"شناسه اجرا",all:"همه",noData:"داده‌ای برای نمایش وجود ندارد.",noWorkspace:"هنوز فضای کاری در دسترس نیست.",noWorkspaceHint:"برای شروع، یک فضای کاری ایجاد کنید یا از مدیر بخواهید شما را اضافه کند.",marketDesc:"مشاهدات بازار ذخیره‌شده در پایگاه داده NEXUS",strategyDesc:"نتایج بک‌تست ذخیره‌شده و قابل بازبینی",sourcesDesc:"اتصالات و منابع ثبت‌شده در این فضای کاری",ingestionDesc:"تاریخچه دریافت و پردازش داده‌ها",alertsDesc:"رخدادهای عملیاتی و هشدارهای ثبت‌شده",approvalsDesc:"درخواست‌های نیازمند بازبینی مدیران",settingsDesc:"وضعیت اتصال سرویس‌ها و اطلاعات استقرار",uploadTitle:"ورود داده بازار",uploadHint:"فایل CSV را اینجا رها کنید یا برای انتخاب کلیک کنید. حداکثر ۱۰۰۰ ردیف و ۵ مگابایت.",chooseFile:"انتخاب فایل",import:"اعتبارسنجی و ثبت",required:"ستون‌های الزامی",uploadSuccess:"داده‌ها با موفقیت ثبت شدند.",uploadError:"ورود داده ناموفق بود.",accepted:"پذیرفته‌شده",duplicates:"تکراری",rejected:"ردشده",noRuns:"هنوز نتیجه بک‌تستی ذخیره نشده است.",deepnote:"باز کردن محیط Deepnote",trades:"معاملات",winRate:"نرخ برد",pf:"Profit Factor",expectancy:"امید ریاضی (R)",details:"جزئیات",side:"جهت",entry:"ورود",exit:"خروج",stop:"حد ضرر",target:"هدف",resultR:"نتیجه R",reason:"علت خروج",noAlerts:"هشداری ثبت نشده است.",noApprovals:"درخواست تأییدی وجود ندارد.",readOnly:"فقط‌خواندنی",role:"سطح دسترسی",owner:"مالک",admin:"مدیر",analyst:"تحلیل‌گر",viewer:"مشاهده‌گر",connected:"متصل",degraded:"نیازمند بررسی",offline:"قطع ارتباط",checking:"در حال بررسی",database:"پایگاه داده",api:"رابط برنامه‌نویسی",research:"محیط پژوهش",github:"مخزن کد",last:"آخرین به‌روزرسانی",loginTitle:"ورود به NEXUS OS",loginHint:"به فضای کاری امن تحلیل و عملیات خود وارد شوید.",email:"ایمیل سازمانی",password:"رمز عبور",login:"ورود به سامانه",signup:"ایجاد حساب",forgot:"بازیابی رمز عبور",resetTitle:"تنظیم رمز عبور جدید",newPassword:"رمز عبور جدید",savePassword:"ذخیره رمز جدید",passwordUpdated:"رمز عبور تغییر کرد.",signupSent:"حساب ایجاد شد؛ ایمیل خود را برای تأیید بررسی کنید.",loading:"در حال دریافت اطلاعات…",retry:"تلاش دوباره",error:"ارتباط با سرویس برقرار نشد.",authRequired:"برای مشاهده اطلاعات واقعی وارد حساب شوید.",authError:"ورود ناموفق بود؛ اطلاعات و وضعیت تأیید ایمیل را بررسی کنید.",emptySearch:"موردی با این جست‌وجو پیدا نشد.",export:"خروجی CSV",clear:"پاک‌کردن",page:"صفحه",of:"از",previous:"قبلی",next:"بعدی",noPermission:"سطح دسترسی شما اجازه این عملیات را نمی‌دهد.",analystOnly:"ورود داده برای نقش مالک، مدیر یا تحلیل‌گر فعال است.",workspaceCreated:"فضای کاری ایجاد شد.",invalidCsv:"ساختار یا مقادیر CSV معتبر نیست.",maxRows:"حداکثر ۱۰۰۰ ردیف مجاز است.",fileTooLarge:"حجم فایل باید کمتر از ۵ مگابایت باشد.",security:"امنیت و حریم داده",securityHint:"کلید عمومی فقط برای مرورگر است؛ کلیدهای محرمانه سمت سرور باقی می‌مانند.",noLiveOrders:"اجرای سفارش زنده در این نسخه غیرفعال است.",researchNote:"نتایج بک‌تست پژوهشی هستند و توصیه یا سیگنال معاملاتی محسوب نمی‌شوند.",trend:"روند آخرین مشاهدات",distribution:"ترکیب دارایی‌ها",noChart:"برای ترسیم نمودار، داده کافی وجود ندارد.",completed:"تکمیل‌شده",pending:"در انتظار",active:"فعال",failed:"ناموفق",resolved:"برطرف‌شده",acknowledged:"دیده‌شده",marketGroup:"داده بازار",opsGroup:"عملیات",adminGroup:"مدیریت",account:"حساب کاربری",live:"آنلاین",fileReady:"فایل آماده ثبت است.",preview:"پیش‌نمایش فایل",rows:"ردیف",importing:"در حال ثبت…",requestFailed:"درخواست ناموفق بود.",updated:"به‌روزرسانی شد."},
en:{overview:"Overview",markets:"Markets",strategy:"Strategy lab",backtests:"XAUUSD Backtests",backtestDesc:"Persisted XAUUSD backtests with inspectable trade ledgers and performance metrics",sources:"Data sources",ingestion:"Ingestion",alerts:"Alerts",approvals:"Approvals",settings:"Settings",subtitle:"Enterprise intelligence & operations",workspace:"Workspace",choose:"Select workspace",refresh:"Refresh",signout:"Sign out",search:"Search symbols, sources and alerts…",language:"فا",greeting:"Your command center",intro:"A unified view of market data, ingestion quality and research performance.",create:"Create workspace",name:"Workspace name",slug:"Workspace slug",dataSources:"Data sources",ingestions:"Ingestion runs",openAlerts:"Open alerts",observations:"Market observations",latest:"Latest market observations",activity:"Recent activity",health:"System health",symbol:"Symbol",asset:"Asset class",price:"Price",time:"Observed at",source:"Source",severity:"Severity",title:"Title",status:"Status",created:"Created",records:"Records",written:"Written",run:"Run ID",all:"All",noData:"No data available.",noWorkspace:"No workspace available yet.",noWorkspaceHint:"Create a workspace to get started, or ask an administrator to invite you.",marketDesc:"Market observations stored in the NEXUS database",strategyDesc:"Saved backtest results ready for review",sourcesDesc:"Connected and registered data sources",ingestionDesc:"History of data ingestion and processing",alertsDesc:"Operational events and recorded alerts",approvalsDesc:"Requests requiring administrator review",settingsDesc:"Service connectivity and deployment information",uploadTitle:"Import market data",uploadHint:"Drop a CSV file here or browse to select one. Up to 1,000 rows and 5 MB.",chooseFile:"Choose file",import:"Validate & import",required:"Required columns",uploadSuccess:"Data imported successfully.",uploadError:"Data import failed.",accepted:"Accepted",duplicates:"Duplicates",rejected:"Rejected",noRuns:"No saved backtest runs yet.",deepnote:"Open Deepnote workspace",trades:"Trades",winRate:"Win rate",pf:"Profit Factor",expectancy:"Expectancy (R)",details:"Details",side:"Side",entry:"Entry",exit:"Exit",stop:"Stop",target:"Target",resultR:"Result R",reason:"Exit reason",noAlerts:"No alerts recorded.",noApprovals:"No approval requests.",readOnly:"Read only",role:"Access level",owner:"Owner",admin:"Admin",analyst:"Analyst",viewer:"Viewer",connected:"Connected",degraded:"Needs attention",offline:"Offline",checking:"Checking",database:"Database",api:"API",research:"Research",github:"Repository",last:"Last updated",loginTitle:"Sign in to NEXUS OS",loginHint:"Access your secure intelligence and operations workspace.",email:"Work email",password:"Password",login:"Sign in",signup:"Create account",forgot:"Reset password",resetTitle:"Set a new password",newPassword:"New password",savePassword:"Update password",passwordUpdated:"Password updated.",signupSent:"Account created. Check your email to confirm your address.",loading:"Loading data…",retry:"Retry",error:"Unable to connect to the service.",authRequired:"Sign in to access live workspace data.",authError:"Sign-in failed. Check your credentials and email confirmation.",emptySearch:"No matching records found.",export:"Export CSV",clear:"Clear",page:"Page",of:"of",previous:"Previous",next:"Next",noPermission:"Your access level does not permit this action.",analystOnly:"Data import is available to owners, admins and analysts.",workspaceCreated:"Workspace created.",invalidCsv:"CSV structure or values are invalid.",maxRows:"A maximum of 1,000 rows is allowed.",fileTooLarge:"File must be smaller than 5 MB.",security:"Security & data privacy",securityHint:"The publishable key is browser-safe; privileged secrets remain server-side.",noLiveOrders:"Live order execution is disabled in this release.",researchNote:"Backtests are research outputs, not trading advice or live signals.",trend:"Recent observation trend",distribution:"Asset distribution",noChart:"More observations are needed to draw a chart.",completed:"Completed",pending:"Pending",active:"Active",failed:"Failed",resolved:"Resolved",acknowledged:"Acknowledged",marketGroup:"Market data",opsGroup:"Operations",adminGroup:"Administration",account:"Account",live:"Live",fileReady:"File ready to import.",preview:"File preview",rows:"rows",importing:"Importing…",requestFailed:"Request failed.",updated:"Updated."}
};
const t=()=>L[S.lang];
const fmt=(v,d=2)=>v==null||v===""||!Number.isFinite(Number(v))?"—":new Intl.NumberFormat(S.lang==="fa"?"fa-IR":"en-US",{maximumFractionDigits:d}).format(Number(v));
const dt=v=>{if(!v)return"—";const d=new Date(v);return Number.isNaN(d.getTime())?"—":d.toLocaleString(S.lang==="fa"?"fa-IR":"en-GB",{dateStyle:"medium",timeStyle:"short"});};
const ico=n=>{const p={grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',chart:'<path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 6-7"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',upload:'<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',check:'<path d="m5 12 4 4L19 6"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/>',activity:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',logout:'<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',download:'<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',arrow:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',close:'<path d="m18 6-12 12M6 6l12 12"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'};return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(p[n]||p.grid)+'</svg>';};
function toast(msg,type="info"){const el=$("#toast");el.textContent=msg;el.dataset.type=type;el.classList.add("show");clearTimeout(S.timer);S.timer=setTimeout(()=>el.classList.remove("show"),3600);}
function busy(v){S.busy=v;$("#global-loader").classList.toggle("show",v);}
function labelStatus(v){const x=String(v||"").toLowerCase();return t()[x]||v||"—";}
function badge(v){const x=String(v||"").toLowerCase(),cls=/completed|succeeded|active|resolved|approved/.test(x)?"good":/failed|error|critical|rejected/.test(x)?"bad":/pending|warning|processing/.test(x)?"warn":"neutral";return '<span class="badge '+cls+'">'+esc(labelStatus(v))+'</span>';}
async function api(path,method="GET",body=null,base=C.api,retry=true){
 const {data:{session}}=await sb.auth.getSession();if(!session?.access_token)throw new Error("AUTH_REQUIRED");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),base===C.market?120000:20000);
 try{const headers={apikey:C.key,Authorization:"Bearer "+session.access_token,Accept:"application/json"},options={method,headers,signal:controller.signal};if(body!==null){headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
 const response=await fetch(base+path,options),payload=await response.json().catch(()=>({}));
 if(response.status===401&&retry){const fresh=await sb.auth.refreshSession();if(fresh.data.session)return api(path,method,body,base,false);}
 if(!response.ok)throw new Error(payload.error||("HTTP "+response.status));return payload;
 }catch(e){if(e.name==="AbortError")throw new Error(S.lang==="fa"?"زمان پاسخ‌گویی سرویس به پایان رسید.":"Request timed out.");throw e;}finally{clearTimeout(timer);}
}
function openAlerts(){return (S.data.alerts||[]).filter(a=>!["resolved","closed"].includes(String(a.status).toLowerCase())).length;}
function nav(k,ic){return '<button class="nav-item '+(S.page===k?"active":"")+'" data-page="'+k+'">'+ico(ic)+'<span>'+t()[k]+'</span></button>';}
function shell(){
 document.documentElement.lang=S.lang;document.documentElement.dir=S.lang==="fa"?"rtl":"ltr";
 $("#nav-market").innerHTML=nav("overview","grid")+nav("markets","chart")+nav("strategy","activity");
 $("#nav-ops").innerHTML=nav("sources","database")+nav("ingestion","upload")+nav("alerts","bell");
 $("#nav-admin").innerHTML=nav("approvals","check")+nav("settings","settings");
 $$(".nav-item").forEach(b=>b.onclick=()=>go(b.dataset.page));
 $("#mobile-menu").innerHTML=ico("menu");$("#brand-subtitle").textContent=t().subtitle;$("#workspace-label").textContent=t().workspace;$("#workspace-select").innerHTML='<option value="">'+esc(t().choose)+'</option>'+S.workspaces.map(w=>'<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>').join("")+'<option value="__create__">＋ '+esc(t().create)+'</option>';
 if(S.workspace)$("#workspace-select").value=S.workspace.id;
 $("#user-email").textContent=S.session?.user?.email||"—";$("#user-initial").textContent=(S.session?.user?.email||"N").slice(0,1).toUpperCase();$("#user-role").textContent=t()[S.role]||t().viewer;
 $("#lang-btn").textContent=t().language;$("#refresh-btn").textContent=t().refresh;$("#logout-btn").innerHTML=ico("logout")+'<span>'+t().signout+'</span>';$("#logout-btn").setAttribute("aria-label",t().signout);$("#logout-btn").title=t().signout;
 $("#global-search").placeholder=t().search;$("#workspace-pill").textContent=S.workspace?.name||t().choose;$("#last-updated").textContent=S.last?dt(S.last):t().checking;
 $("#market-label").textContent=t().marketGroup;$("#ops-label").textContent=t().opsGroup;$("#admin-label").textContent=t().adminGroup;$("#account-label").textContent=t().account;
}
function go(page){S.page=page;S.search="";$("#global-search").value="";shell();render();$("#sidebar").classList.remove("open");}
async function loadWorkspaces(){
 const fetchWorkspaces=async()=>{const data=await api("/workspaces");return Array.isArray(data)?data:[];};
 S.workspaces=await fetchWorkspaces();
 if(!S.workspaces.length){
  const userId=String(S.session?.user?.id||"").replace(/[^a-f0-9]/gi,"").toLowerCase();
  const suffix=userId.slice(0,8);
  if(suffix.length===8){
   const name=S.lang==="fa"?"فضای کاری من":"My NEXUS Workspace";
   try{await api("/workspaces","POST",{name,slug:"nexus-"+suffix});}
   catch(provisionError){
    S.workspaces=await fetchWorkspaces();
    if(!S.workspaces.length){S.workspace=null;shell();render();throw provisionError;}
   }
   if(!S.workspaces.length)S.workspaces=await fetchWorkspaces();
  }
 }
 if(!S.workspace||!S.workspaces.some(w=>w.id===S.workspace.id))S.workspace=S.workspaces[0]||null;
 S.page=S.workspace&&S.page==="create"?"overview":S.page;
 shell();if(S.workspace)await loadWorkspace();else{S.page="create";render();}
}
async function loadWorkspace(){
 if(!S.workspace){render();return;}busy(true);const id=encodeURIComponent(S.workspace.id);
 const requests={overview:api("/workspaces/"+id+"/overview"),sources:api("/workspaces/"+id+"/data-sources"),ingestions:api("/workspaces/"+id+"/ingestion-runs"),markets:api("/workspaces/"+id+"/market-observations"),alerts:api("/workspaces/"+id+"/alerts"),approvals:api("/workspaces/"+id+"/approvals"),strategy:api("/workspaces/"+id+"/strategy-lab-runs"),backtests:api("/workspaces/"+id+"/strategy-backtests")};
 const results=await Promise.all(Object.entries(requests).map(async pair=>{try{return[pair[0],await pair[1],null];}catch(e){return[pair[0],[],e];}}));
 let errors=[];results.forEach(([key,value,error])=>{S.data[key]=value;if(error&&!(key==="approvals"&&/owner|admin|permission/i.test(error.message)))errors.push({key,error});});S.errors=errors;
 S.role=S.data.overview?.role||"viewer";S.last=new Date().toISOString();busy(false);shell();render();
 if(errors.length)toast(errors.some(x=>x.key==="overview")?errors[0].error.message:errors.length+" "+(S.lang==="fa"?"بخش با خطا مواجه شد":"sections failed to refresh"),"warn");
}
function heading(title,desc,section){return '<div class="page-heading"><div><div class="eyebrow">'+esc(section)+'</div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><div class="heading-actions"><span class="live-label"><i></i>'+t().live+'</span><button class="btn btn-quiet" id="page-refresh">'+ico("clock")+t().refresh+'</button></div></div>';}
function metric(title,value,sub,ic,tone){return '<article class="metric-card"><div class="metric-head"><span>'+esc(title)+'</span><i class="metric-icon '+tone+'">'+ico(ic)+'</i></div><strong>'+value+'</strong><small>'+esc(sub)+'</small></article>';}
function table(heads,rows,empty){if(!rows.length)return '<div class="empty-state">'+ico("database")+'<b>'+esc(empty)+'</b></div>';return '<div class="table-wrap"><table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.join("")+'</tbody></table></div>';}
function toolbar(count,exportable){return '<div class="table-toolbar"><span>'+fmt(count,0)+' '+t().records+'</span><div><input id="table-search" class="table-search" placeholder="'+esc(t().search)+'" value="'+esc(S.search)+'"><button class="btn btn-quiet" id="clear-search">'+t().clear+'</button>'+(exportable?'<button class="btn btn-outline" id="export-table">'+ico("download")+t().export+'</button>':"")+'</div></div>';}
function filtered(rows,fields){const q=S.search.trim().toLowerCase();return q?rows.filter(x=>fields(x).some(v=>String(v??"").toLowerCase().includes(q))):rows;}
function csvDownload(name,heads,rows){const body=[heads,...rows].map(r=>r.map(csvCell).join(",")).join("\r\n"),blob=new Blob(["\uFEFF",body],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function bindTools(rows,name,heads){$("#table-search")?.addEventListener("input",e=>{S.search=e.target.value;render();const i=$("#table-search");i?.focus();i?.setSelectionRange(S.search.length,S.search.length);});$("#clear-search")?.addEventListener("click",()=>{S.search="";render();});$("#export-table")?.addEventListener("click",()=>csvDownload(name,heads,rows));}
function trend(rows){
 const data=rows.filter(x=>Number.isFinite(Number(x.price))).slice(0,36).reverse();if(data.length<2)return '<div class="chart-empty">'+ico("chart")+'<span>'+t().noChart+'</span><button class="link-btn" data-go="markets">'+esc(t().uploadTitle)+' '+ico("arrow")+'</button></div>';
 const vals=data.map(x=>Number(x.price)),min=Math.min(...vals),max=Math.max(...vals),range=max-min||1,points=vals.map((v,i)=>(24+i*612/(vals.length-1))+","+(145-(v-min)/range*110)).join(" "),last=points.split(" ").at(-1).split(",");
 return '<svg class="trend-svg" viewBox="0 0 660 170" role="img" aria-label="'+esc(t().trend)+'"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6558d8" stop-opacity=".2"/><stop offset="1" stop-color="#6558d8" stop-opacity="0"/></linearGradient></defs><path d="M24 35H636M24 90H636M24 145H636" stroke="#e9edf4" stroke-dasharray="3 5"/><polygon points="24,145 '+points+' 636,145" fill="url(#fill)"/><polyline points="'+points+'" fill="none" stroke="#6558d8" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="'+last[0]+'" cy="'+last[1]+'" r="5" fill="#6558d8" stroke="white" stroke-width="2"/></svg><div class="chart-foot"><span>'+esc(data[0].market_assets?.symbol||"")+'</span><b>'+fmt(vals.at(-1),5)+' '+esc(data.at(-1).currency||"")+'</b></div>';
}
function renderOverview(){
 const l=t(),o=S.data.overview||{},m=S.data.markets||[],ing=S.data.ingestions||[],src=S.data.sources||[],alerts=S.data.alerts||[];
 const sum=x=>Object.values(x||{}).reduce((a,b)=>a+Number(b||0),0),sourceCount=sum(o.data_sources),ingestCount=sum(o.ingestion_runs),alertCount=Object.entries(o.alerts_by_status||{}).filter(([k])=>!["resolved","closed"].includes(k)).reduce((a,[,b])=>a+Number(b),0);
 const distribution={};m.forEach(x=>{const k=x.market_assets?.asset_class||"other";distribution[k]=(distribution[k]||0)+1;});
 const dist=Object.entries(distribution).sort((a,b)=>b[1]-a[1]).slice(0,5).map(x=>'<div class="dist-row"><div><span>'+esc(x[0].toUpperCase())+'</span><b>'+fmt(x[1],0)+'</b></div><i><em style="width:'+Math.max(3,x[1]/Math.max(...Object.values(distribution))*100)+'%"></em></i></div>').join("");
 const records=m.slice(0,7).map(x=>'<tr><td><span class="symbol-mark">'+esc((x.market_assets?.symbol||"?").slice(0,2))+'</span><b>'+esc(x.market_assets?.symbol||"—")+'</b></td><td>'+esc(x.market_assets?.asset_class||"—")+'</td><td class="numeric">'+fmt(x.price,5)+' <small>'+esc(x.currency||"")+'</small></td><td>'+dt(x.observed_at)+'</td><td>'+esc(x.source_key||"—")+'</td></tr>');
 const activity=ing.slice(0,4).map(x=>'<div class="activity-row"><span class="activity-icon">'+ico("upload")+'</span><div><b>'+esc(x.data_source_id||"Data ingestion")+'</b><small>'+dt(x.created_at||x.started_at)+'</small></div>'+badge(x.status)+'</div>').join("");
 const alertRows=alerts.filter(x=>!["resolved","closed"].includes(String(x.status).toLowerCase())).slice(0,3).map(x=>'<div class="alert-row"><i class="alert-dot"></i><div><b>'+esc(x.title||x.alert_key||"Alert")+'</b><small>'+esc(x.body||"")+'</small></div></div>').join("");
 $("#page-content").innerHTML='<section class="welcome"><div><span class="welcome-tag">'+ico("shield")+' NEXUS INTELLIGENCE PLATFORM</span><h2>'+esc(S.workspace.name)+'</h2><p>'+esc(l.intro)+'</p><div class="welcome-foot"><span>'+ico("clock")+l.last+': '+dt(S.last)+'</span><span>'+ico("shield")+esc(l[S.role]||l.viewer)+'</span></div></div><div class="welcome-orbit"><div class="orbit o1"></div><div class="orbit o2"></div><div class="orbit-center">N<span>×</span></div><i class="orbit-dot d1"></i><i class="orbit-dot d2"></i></div></section>'+
 '<div class="metric-grid">'+metric(l.dataSources,fmt(sourceCount,0),fmt(o.data_sources?.active||0,0)+" "+l.active,"database","violet")+metric(l.ingestions,fmt(ingestCount,0),fmt(o.ingestion_runs?.completed||o.ingestion_runs?.succeeded||0,0)+" "+l.completed,"upload","blue")+metric(l.openAlerts,fmt(alertCount,0),l.pending,"bell","amber")+metric(l.observations,fmt(m.length,0),l.latest,"chart","green")+'</div>'+
 '<div class="dashboard-grid"><section class="panel"><div class="panel-title"><div><small>MARKET INTELLIGENCE</small><h3>'+l.trend+'</h3><p>'+l.marketDesc+'</p></div><button class="link-btn" data-go="markets">'+l.all+' '+ico("arrow")+'</button></div>'+trend(m)+'</section><section class="panel"><div class="panel-title"><div><small>ASSET MIX</small><h3>'+l.distribution+'</h3></div></div>'+(dist||'<div class="empty-inline">'+l.noData+' <button class="link-btn" data-go="markets">'+esc(l.uploadTitle)+'</button></div>')+'</section></div>'+
 '<div class="dashboard-grid bottom-grid"><section class="panel"><div class="panel-title"><div><small>LATEST RECORDS</small><h3>'+l.latest+'</h3><p>'+fmt(m.length,0)+' '+l.records+'</p></div><button class="link-btn" data-go="markets">'+l.all+' '+ico("arrow")+'</button></div>'+table([l.symbol,l.asset,l.price,l.time,l.source],records,l.noData)+'</section><section class="panel"><div class="panel-title"><div><small>WORKSPACE FEED</small><h3>'+l.activity+'</h3></div></div><div class="activity-list">'+(activity||'<div class="empty-inline">'+l.noData+'</div>')+'</div><div class="panel-separator"></div><div class="panel-title compact"><h3>'+l.openAlerts+'</h3><button class="link-btn" data-go="alerts">'+l.all+'</button></div><div class="alert-list">'+(alertRows||'<div class="empty-inline">'+l.noAlerts+'</div>')+'</div></section></div>';
 $$("[data-go]").forEach(b=>b.onclick=()=>go(b.dataset.go));
}
function renderMarkets(){
 const l=t(),data=S.data.markets||[],rows=filtered(data,x=>[x.market_assets?.symbol,x.market_assets?.asset_class,x.price,x.currency,x.source_key,x.observed_at]);
 const tr=rows.map(x=>'<tr><td><span class="symbol-mark">'+esc((x.market_assets?.symbol||"?").slice(0,2))+'</span><b>'+esc(x.market_assets?.symbol||"—")+'</b></td><td>'+esc(x.market_assets?.asset_class||"—")+'</td><td class="numeric">'+fmt(x.price,6)+' <small>'+esc(x.currency||"")+'</small></td><td>'+dt(x.observed_at)+'</td><td>'+esc(x.source_key||"—")+'</td></tr>');
 const can=["owner","admin","analyst"].includes(S.role);
 $("#page-content").innerHTML=heading(l.markets,l.marketDesc,"NEXUS / DATA")+
 '<div id="market-terminal"></div>'+
 '<section class="panel"><div class="panel-title"><div><h3>'+l.latest+'</h3><p>'+l.readOnly+' · PostgreSQL 17</p></div>'+badge(rows.length+" / "+data.length)+'</div>'+toolbar(rows.length,true)+'<div id="market-record-table">'+table([l.symbol,l.asset,l.price,l.time,l.source],tr,l.emptySearch)+'</div></section>'+
 (can?'<section class="panel import-panel"><div class="panel-title"><div><small>CONTROLLED DATA INGESTION</small><h3>'+l.uploadTitle+'</h3><p>'+l.uploadHint+'</p></div><i class="metric-icon violet">'+ico("upload")+'</i></div><div class="drop-zone" id="drop-zone" tabindex="0"><input type="file" id="csv-file" accept=".csv,text/csv" hidden><div class="drop-symbol">'+ico("upload")+'</div><b id="file-name">'+l.chooseFile+'</b><span>'+l.uploadHint+'</span><button class="btn btn-outline" id="browse-file">'+l.chooseFile+'</button></div><div class="csv-schema"><b>'+l.required+'</b><code>symbol, asset_class, price, currency, observed_at, retrieved_at</code></div><div id="csv-preview" class="csv-preview hidden"></div><div class="import-footer"><span id="import-status"></span><button class="btn btn-primary" id="import-csv" disabled>'+l.import+' '+ico("arrow")+'</button></div></section>':'<div class="notice">'+ico("shield")+l.analystOnly+'</div>');
 const updateMarketTable=()=>{
  const current=filtered(S.data.markets||[],x=>[x.market_assets?.symbol,x.market_assets?.asset_class,x.price,x.currency,x.source_key,x.observed_at]);
  $("#market-record-table").innerHTML=table([l.symbol,l.asset,l.price,l.time,l.source],current.map(x=>'<tr><td><span class="symbol-mark">'+esc((x.market_assets?.symbol||"?").slice(0,2))+'</span><b>'+esc(x.market_assets?.symbol||"—")+'</b></td><td>'+esc(x.market_assets?.asset_class||"—")+'</td><td class="numeric">'+fmt(x.price,6)+' <small>'+esc(x.currency||"")+'</small></td><td>'+dt(x.observed_at)+'</td><td>'+esc(x.source_key||"—")+'</td></tr>'),l.emptySearch);
  const count=$("#page-content .table-toolbar > span");if(count)count.textContent=fmt(current.length,0)+" "+l.records;
 };
 $("#table-search")?.addEventListener("input",e=>{S.search=e.target.value;updateMarketTable();});
 $("#clear-search")?.addEventListener("click",()=>{S.search="";$("#table-search").value="";updateMarketTable();});
 $("#export-table")?.addEventListener("click",()=>{const current=filtered(S.data.markets||[],x=>[x.market_assets?.symbol,x.market_assets?.asset_class,x.price,x.currency,x.source_key,x.observed_at]);csvDownload("nexus-market-observations.csv",[l.symbol,l.asset,l.price,l.time,l.source],current.map(x=>[x.market_assets?.symbol,x.market_assets?.asset_class,x.price,x.observed_at,x.source_key]));});
 if(can)bindUpload();
 mountMarketTerminal($("#market-terminal"),{lang:S.lang,canSync:["owner","admin","analyst"].includes(S.role),onSync:async(symbol,interval)=>{
  const result=await api("", "POST",{workspace_id:S.workspace.id},C.market);
  const history=await api("/workspaces/"+encodeURIComponent(S.workspace.id)+"/market-candles?symbol="+encodeURIComponent(symbol)+"&timeframe="+encodeURIComponent(interval)+"&limit=1000");
  return {...result,history};
 }});
}
function bindUpload(){
 const input=$("#csv-file"),zone=$("#drop-zone"),button=$("#import-csv"),preview=$("#csv-preview");let observations=[];
 async function read(file){if(!file)return;if(file.size>5*1024*1024){toast(t().fileTooLarge,"error");return;}try{observations=parseCsvText(await file.text());$("#file-name").textContent=file.name;preview.classList.remove("hidden");preview.innerHTML='<div class="preview-head"><b>'+t().preview+'</b>'+badge(observations.length+" "+t().rows)+'</div>'+table([t().symbol,t().asset,t().price,t().time],observations.slice(0,4).map(x=>'<tr><td>'+esc(x.symbol)+'</td><td>'+esc(x.asset_class)+'</td><td>'+fmt(x.price,5)+'</td><td>'+dt(x.observed_at)+'</td></tr>'),t().noData);button.disabled=false;$("#import-status").textContent=t().fileReady;}catch(e){observations=[];button.disabled=true;$("#import-status").textContent=e.message==="CSV_LIMIT"?t().maxRows:t().invalidCsv;toast($("#import-status").textContent,"error");}}
 input.onchange=()=>read(input.files[0]);$("#browse-file").onclick=()=>input.click();zone.onclick=e=>{if(!e.target.closest("button"))input.click();};zone.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();input.click();}};
 ["dragenter","dragover"].forEach(n=>zone.addEventListener(n,e=>{e.preventDefault();zone.classList.add("dragover");}));["dragleave","drop"].forEach(n=>zone.addEventListener(n,e=>{e.preventDefault();zone.classList.remove("dragover");}));zone.addEventListener("drop",e=>read(e.dataTransfer.files[0]));
 button.onclick=async()=>{if(!observations.length)return;button.disabled=true;button.textContent=t().importing;try{const result=await api("/workspaces/"+encodeURIComponent(S.workspace.id)+"/market-observations","POST",{source_key:"nexus-csv-upload",observations},C.ingest);$("#import-status").textContent=t().uploadSuccess+" · "+fmt(result.records_written??observations.length,0)+" "+t().written;toast(t().uploadSuccess,"success");input.value="";observations=[];preview.classList.add("hidden");$("#file-name").textContent=t().chooseFile;await loadWorkspace();}catch(e){$("#import-status").textContent=e.message;toast(e.message,"error");}finally{button.disabled=!observations.length;button.innerHTML=t().import+" "+ico("arrow");}};
}
function genericPage(key,desc,heads,rows,fields,name){
 const l=t(),data=S.data[key]||[],filteredRows=filtered(data,fields),body=filteredRows.map(rows);
 $("#page-content").innerHTML=heading(l[key],desc,"NEXUS / OPERATIONS")+'<section class="panel"><div class="panel-title"><div><h3>'+l[key]+'</h3><p>'+desc+'</p></div>'+badge(filteredRows.length)+'</div>'+toolbar(filteredRows.length,key!=="approvals")+table(heads,body,l.emptySearch||l.noData)+'</section>';
 bindTools(filteredRows,name,heads);
}
function renderSources(){const l=t();genericPage("sources",l.sourcesDesc,[l.title,l.status,l.created,"ID"],x=>'<tr><td><b>'+esc(x.name||"—")+'</b><small>'+esc(x.source_type||"—")+'</small></td><td>'+badge(x.status)+'</td><td>'+dt(x.created_at)+'</td><td class="mono">'+esc(x.id?.slice(0,8)||"—")+'</td></tr>',x=>[x.name,x.source_type,x.status,x.id],"nexus-sources.csv");}
function renderIngestion(){const l=t();genericPage("ingestions",l.ingestionDesc,[l.run,l.status,l.records,l.written,l.created,l.details],x=>'<tr><td class="mono">'+esc(x.id?.slice(0,8)||"—")+'</td><td>'+badge(x.status)+'</td><td>'+fmt(x.records_seen,0)+'</td><td>'+fmt(x.records_written,0)+'</td><td>'+dt(x.created_at||x.started_at)+'</td><td>'+esc(x.error_summary||"—")+'</td></tr>',x=>[x.id,x.status,x.data_source_id,x.records_seen,x.records_written,x.error_summary],"nexus-ingestion.csv");}
function renderAlerts(){const l=t();genericPage("alerts",l.alertsDesc,[l.title,l.severity,l.status,l.created],x=>'<tr><td><b>'+esc(x.title||x.alert_key||"—")+'</b><small>'+esc(x.body||"")+'</small></td><td>'+badge(x.severity)+'</td><td>'+badge(x.status)+'</td><td>'+dt(x.created_at)+'</td></tr>',x=>[x.title,x.body,x.severity,x.status,x.alert_key],"nexus-alerts.csv");}
function renderApprovals(){const l=t();genericPage("approvals",l.approvalsDesc,[l.title,l.status,l.created,"Reviewed","User"],x=>'<tr><td><b>'+esc(x.action_type||"—")+'</b><small>'+esc(JSON.stringify(x.action_payload||{}).slice(0,150))+'</small></td><td>'+badge(x.status)+'</td><td>'+dt(x.requested_at)+'</td><td>'+dt(x.reviewed_at)+'</td><td class="mono">'+esc(x.requested_by?.slice(0,8)||"—")+'</td></tr>',x=>[x.action_type,x.status,x.requested_by,JSON.stringify(x.action_payload)],"");}
function renderStrategy(){
 const l=t(),data=S.data.strategy||[],backtests=S.data.backtests||[];
 const rows=filtered(data,x=>[x.id,x.strategy_key,x.symbol,x.entry_timeframe,x.status]).map(x=>{const m=x.metrics||{},wr=m.win_rate_pct??(m.win_rate==null?null:Number(m.win_rate)*100);return '<tr><td class="mono">'+esc(x.id?.slice(0,8)||"—")+'</td><td><b>'+esc(x.strategy_key||"—")+'</b><small>'+esc(x.symbol||"")+' · '+esc(x.entry_timeframe||"")+'</small></td><td>'+fmt(m.trades??m.trade_count,0)+'</td><td>'+fmt(wr,1)+'%</td><td>'+fmt(m.profit_factor,3)+'</td><td>'+fmt(m.expectancy_R??m.expectancy_r??m.expectancy,3)+'</td><td>'+badge(x.status)+'</td><td><button class="icon-btn view-trades" data-id="'+esc(x.id)+'">'+ico("arrow")+'</button></td></tr>';});
 const backtestRows=filtered(backtests,x=>[x.id,x.strategy_key,x.symbol,x.entry_timeframe,x.structure_timeframe,x.status]).map(x=>{const m=x.metrics||{},wr=m.win_rate_pct??(m.win_rate==null?null:Number(m.win_rate)*100);return '<tr><td class="mono">'+esc(x.id?.slice(0,8)||"—")+'</td><td><b>'+esc(x.strategy_key||"—")+'</b><small>'+esc(x.symbol||"XAUUSD")+' · '+esc(x.entry_timeframe||"5m")+' / '+esc(x.structure_timeframe||"1h")+'</small></td><td>'+fmt(m.trades??m.trade_count,0)+'</td><td>'+fmt(wr,1)+'%</td><td>'+fmt(m.profit_factor,3)+'</td><td>'+fmt(m.expectancy_R??m.expectancy_r??m.expectancy,3)+'</td><td>'+badge(x.status)+'</td><td><button class="icon-btn view-backtest-trades" data-id="'+esc(x.id)+'">'+ico("arrow")+'</button></td></tr>';});
 $("#page-content").innerHTML=heading(l.strategy,l.strategyDesc,"NEXUS / RESEARCH")+'<section class="research-banner"><div><small>REPRODUCIBLE QUANTITATIVE RESEARCH</small><h2>'+l.strategy+'</h2><p>'+l.researchNote+'</p><a class="btn btn-primary" href="'+C.research+'" target="_blank" rel="noopener">'+l.deepnote+' '+ico("arrow")+'</a></div><div class="research-glyph">N<span>×</span></div></section><section class="panel"><div class="panel-title"><div><h3>Saved experiments</h3><p>Supabase · strategy_lab_runs</p></div>'+badge(data.length+" runs")+'</div>'+toolbar(rows.length,false)+table([l.run,"Strategy",l.trades,l.winRate,l.pf,l.expectancy,l.status,l.details],rows,l.noRuns)+'</section><section class="panel"><div class="panel-title"><div><h3>'+l.backtests+'</h3><p>'+l.backtestDesc+' · strategy_backtest_runs</p></div>'+badge(backtests.length+" runs")+'</div>'+table([l.run,"Strategy",l.trades,l.winRate,l.pf,l.expectancy,l.status,l.details],backtestRows,l.noRuns)+'</section><div class="notice">'+ico("shield")+l.noLiveOrders+" "+l.researchNote+'</div>';
 bindTools(rows,"",[]);$$(".view-trades").forEach(b=>b.onclick=()=>showTrades(b.dataset.id));$$(".view-backtest-trades").forEach(b=>b.onclick=()=>showBacktestTrades(b.dataset.id));
}
async function showTrades(id){
 $("#detail-modal").classList.remove("hidden");$("#detail-title").textContent=t().details;$("#detail-body").textContent=t().loading;
 try{const trades=await api("/workspaces/"+encodeURIComponent(S.workspace.id)+"/strategy-lab-runs/"+encodeURIComponent(id)+"/trades");const rows=trades.map(x=>'<tr><td>'+esc(x.side||"—")+'</td><td>'+dt(x.entry_time)+'</td><td>'+dt(x.exit_time)+'</td><td>'+fmt(x.entry_price,4)+'</td><td>'+fmt(x.stop_price,4)+'</td><td>'+fmt(x.target_price,4)+'</td><td>'+fmt(x.result_r,3)+'</td><td>'+esc(x.exit_reason||"—")+'</td></tr>');$("#detail-body").innerHTML=table([t().side,t().entry,t().exit,t().entry+" px",t().stop,t().target,t().resultR,t().reason],rows,t().noData);}catch(e){$("#detail-body").textContent=e.message;}
}
async function showBacktestTrades(id){
 $("#detail-modal").classList.remove("hidden");$("#detail-title").textContent=t().backtests+" · "+t().details;$("#detail-body").textContent=t().loading;
 try{const trades=await api("/workspaces/"+encodeURIComponent(S.workspace.id)+"/strategy-backtests/"+encodeURIComponent(id)+"/trades");const rows=trades.map(x=>'<tr><td>'+esc(x.side||"—")+'</td><td>'+esc(x.leg||"—")+'</td><td>'+dt(x.entry_time)+'</td><td>'+dt(x.exit_time)+'</td><td>'+fmt(x.entry_price,4)+'</td><td>'+fmt(x.stop_price,4)+'</td><td>'+fmt(x.target_price,4)+'</td><td>'+fmt(x.result_r,3)+'</td><td>'+esc(x.exit_reason||"—")+'</td></tr>');$("#detail-body").innerHTML=table([t().side,"Leg",t().entry,t().exit,t().entry+" px",t().stop,t().target,t().resultR,t().reason],rows,t().noData);}catch(e){$("#detail-body").textContent=e.message;}
}
async function health(){
 const results=await Promise.all([{name:t().api,p:api("/health")},{name:t().database,p:sb.from("workspaces").select("id",{count:"exact",head:true})}].map(async x=>{try{const r=await x.p;if(r?.error)throw r.error;return{name:x.name,ok:true};}catch{return{name:x.name,ok:false};}}));return results;
}
async function renderSettings(){
 const l=t();$("#page-content").innerHTML=heading(l.settings,l.settingsDesc,"NEXUS / SYSTEM")+'<section class="panel"><div class="panel-title"><div><h3>'+l.health+'</h3><p>Live authenticated connectivity checks</p></div><span class="badge warn" id="health-overall">'+l.checking+'</span></div><div id="health-list" class="health-list"><div>'+l.api+' · '+l.checking+'</div><div>'+l.database+' · '+l.checking+'</div></div></section><section class="panel"><div class="panel-title"><div><h3>'+l.security+'</h3><p>'+l.securityHint+'</p></div><i class="metric-icon green">'+ico("shield")+'</i></div><div class="security-grid"><div><small>'+l.role+'</small><b>'+esc(l[S.role]||l.viewer)+'</b></div><div><small>'+l.workspace+'</small><b>'+esc(S.workspace.name)+'</b></div><div><small>'+l.github+'</small><a href="'+C.repo+'" target="_blank" rel="noopener">NEXUS-OS ↗</a></div><div><small>'+l.research+'</small><a href="'+C.research+'" target="_blank" rel="noopener">Deepnote ↗</a></div></div><div class="security-note">'+ico("shield")+l.securityHint+'</div></section><section class="panel"><div class="panel-title"><div><h3>NEXUS OS</h3><p>'+l.subtitle+'</p></div>'+badge("Web release")+'</div><div class="settings-meta"><span>Frontend</span><b>GitHub Pages · Static</b><span>Backend</span><b>Supabase Edge Functions</b><span>Research</span><b>Deepnote · Python</b><span>Database</span><b>PostgreSQL 17 · RLS</b></div></section>';
 const checks=await health(),ok=checks.every(x=>x.ok);$("#health-overall").className="badge "+(ok?"good":"warn");$("#health-overall").textContent=ok?l.connected:l.degraded;$("#health-list").innerHTML=checks.map(x=>'<div class="health-row"><span>'+esc(x.name)+'</span><b class="'+(x.ok?"health-ok":"health-bad")+'">'+(x.ok?l.connected:l.offline)+'</b></div>').join("");
}
function renderWorkspaceForm(){
 const l=t(),suffix=String(S.session?.user?.id||"").replace(/[^a-f0-9]/gi,"").slice(0,8).toLowerCase()||"nexus001",slug="nexus-"+suffix+"-"+(S.workspaces.length+1),name=S.lang==="fa"?"فضای کاری جدید":"New NEXUS workspace";
 $("#page-content").innerHTML='<section class="empty-workspace"><div class="empty-logo">N</div><h2>'+(S.workspace?esc(l.create):esc(l.noWorkspace))+'</h2><p>'+esc(l.noWorkspaceHint)+'</p><div class="create-form" id="create-form"><label for="workspace-name">'+esc(l.name)+'</label><input id="workspace-name" maxlength="120" value="'+esc(name)+'" placeholder="'+esc(l.name)+'"><label for="workspace-slug">'+esc(l.slug)+'</label><input id="workspace-slug" maxlength="64" value="'+esc(slug)+'" placeholder="my-workspace"><div class="form-actions"><button class="btn btn-primary" id="create-workspace">'+esc(l.create)+'</button>'+(S.workspace?'<button class="btn btn-quiet" id="cancel-workspace-create">'+esc(l.previous)+'</button>':'')+'</div></div></section>';
 $("#create-workspace").onclick=createWorkspace;$("#cancel-workspace-create")?.addEventListener("click",()=>{S.page="overview";render();});
}
function render(){
 shell();if(S.page!=="markets")unmountMarketTerminal();if(!S.workspace||S.page==="create"){renderWorkspaceForm();return;}
 const pages={overview:renderOverview,markets:renderMarkets,strategy:renderStrategy,sources:renderSources,ingestion:renderIngestion,alerts:renderAlerts,approvals:renderApprovals,settings:renderSettings};(pages[S.page]||renderOverview)();if(S.errors.length){$("#page-content").insertAdjacentHTML("afterbegin",'<div class="notice notice-error" id="connection-warning">'+ico("shield")+esc(t().error)+' <button class="btn btn-quiet" id="retry-data">'+esc(t().retry)+'</button></div>');$("#retry-data").onclick=loadWorkspace;}$("#page-refresh")?.addEventListener("click",loadWorkspace);
}
async function createWorkspace(){
 const name=$("#workspace-name").value.trim(),slug=$("#workspace-slug").value.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");if(!name||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)){toast(t().invalidCsv,"error");return;}
 try{const created=await api("/workspaces","POST",{name,slug});toast(t().workspaceCreated,"success");if(created?.id)S.workspace={id:created.id,name,slug};S.page="overview";await loadWorkspaces();}catch(e){toast(e.message,"error");}
}
function authRedirectUrl(){return "https://rezamp7027-stack.github.io/NEXUS-OS/";}
function authFeedback(message,type="info"){
 const el=$("#auth-feedback");if(!el)return;el.textContent=message||"";el.dataset.type=type;el.classList.toggle("hidden",!message);
}
function authErrorMessage(error){
 const code=String(error?.code||error?.name||"");
 const message=String(error?.message||"");
 const map={
  "invalid_credentials":S.lang==="fa"?"ایمیل یا رمز عبور صحیح نیست.":"Email or password is incorrect.",
  "email_not_confirmed":S.lang==="fa"?"ابتدا ایمیل خود را از طریق لینک تأیید کنید.":"Confirm your email address before signing in.",
  "email_address_not_authorized":S.lang==="fa"?"ایمیل پیش‌فرض Supabase فقط به اعضای تیم پروژه ارسال می‌کند. برای ارسال به این نشانی، SMTP اختصاصی را در Authentication → SMTP تنظیم کنید.":"Supabase default email only sends to project team members. Configure custom SMTP under Authentication → SMTP to deliver to this address.",
  "user_already_exists":S.lang==="fa"?"این ایمیل قبلاً ثبت شده است.":"This email is already registered.",
  "weak_password":S.lang==="fa"?"رمز عبور ضعیف است؛ حداقل ۸ نویسه انتخاب کنید.":"Password is too weak. Use at least 8 characters.",
  "over_email_send_rate_limit":S.lang==="fa"?"تعداد درخواست ایمیل زیاد است؛ کمی بعد دوباره تلاش کنید.":"Too many email requests. Please try again later.",
  "over_request_rate_limit":S.lang==="fa"?"درخواست‌های زیادی ارسال شده؛ کمی بعد دوباره تلاش کنید.":"Too many requests. Please try again later.",
  "otp_expired":S.lang==="fa"?"لینک تأیید یا بازیابی منقضی شده است؛ درخواست لینک تازه بدهید.":"This confirmation or recovery link has expired. Request a new one.",
  "same_password":S.lang==="fa"?"رمز جدید باید با رمز قبلی متفاوت باشد.":"Choose a password different from your current password."
 };
 if(map[code])return map[code];
 if(/fetch|network|failed to fetch/i.test(message))return S.lang==="fa"?"ارتباط با سرویس احراز هویت برقرار نشد؛ اتصال اینترنت را بررسی کنید.":"Could not reach the authentication service. Check your connection.";
 return message||t().authError;
}
function showAuth(recovery=false,mode=S.authMode||"login"){
 unmountMarketTerminal();
 S.recovery=recovery;S.authMode=recovery?"recovery":mode;
 $("#auth-view").classList.remove("hidden");$("#app-view").classList.add("hidden");
 $("#auth-title").textContent=recovery?t().resetTitle:(mode==="signup"?(S.lang==="fa"?"ایجاد حساب NEXUS OS":"Create your NEXUS OS account"):t().loginTitle);
 $("#auth-hint").textContent=recovery?(S.lang==="fa"?"رمز عبور جدید را وارد کنید.":"Enter your new password."):(mode==="signup"?(S.lang==="fa"?"برای ساخت حساب، ایمیل معتبر و رمز عبور انتخاب کنید.":"Create an account with a valid email and password."):t().loginHint);
 $("#auth-email-label").textContent=t().email;$("#auth-password-label").textContent=recovery?t().newPassword:t().password;
 $("#auth-password").autocomplete=recovery||mode==="signup"?"new-password":"current-password";
 $("#auth-login").textContent=recovery?t().savePassword:(mode==="signup"?t().signup:t().login);
 $("#auth-signup").textContent=mode==="signup"?(S.lang==="fa"?"بازگشت به ورود":"Back to sign in"):t().signup;
 $("#auth-signup").classList.toggle("hidden",recovery);
 $("#auth-reset").classList.toggle("hidden",recovery||mode==="signup");
 $("#auth-email").disabled=recovery;
 $("#auth-confirm-label").classList.toggle("hidden",!(mode==="signup"||recovery));
 $("#auth-confirm-label").textContent=recovery?(S.lang==="fa"?"تکرار رمز عبور جدید":"Confirm new password"):(S.lang==="fa"?"تکرار رمز عبور":"Confirm password");
 $("#auth-confirm-password").classList.toggle("hidden",!(mode==="signup"||recovery));
 $("#auth-resend").classList.toggle("hidden",recovery||mode==="signup");
 $("#auth-foot").textContent=t().authRequired;
 authFeedback("");
}
function validEmail(email){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);}
async function authLogin(){
 const email=$("#auth-email").value.trim(),password=$("#auth-password").value;
 if(S.recovery){
  if(password.length<8){authFeedback(S.lang==="fa"?"رمز عبور باید حداقل ۸ نویسه باشد.":"Password must contain at least 8 characters.","error");return;}
  if(password!==$("#auth-confirm-password").value){authFeedback(S.lang==="fa"?"تکرار رمز عبور یکسان نیست.":"Passwords do not match.","error");return;}
 }else if(!validEmail(email)||!password){authFeedback(S.lang==="fa"?"ایمیل و رمز عبور معتبر وارد کنید.":"Enter a valid email and password.","error");return;}
 busy(true);$("#auth-login").disabled=true;
 try{
  if(S.recovery){
   const {error}=await sb.auth.updateUser({password});if(error)throw error;
   await sb.auth.signOut();S.session=null;S.recovery=false;S.pendingEmail="";
   $("#auth-password").value="";$("#auth-confirm-password").value="";
   showAuth(false,"login");authFeedback(S.lang==="fa"?"رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید.":"Password updated. You can now sign in.","success");return;
  }
  const {data,error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;
  if(!data.session)throw new Error("No active session returned.");
  S.pendingEmail="";authFeedback("");await enter(data.session);
 }catch(e){authFeedback(authErrorMessage(e),"error");}finally{busy(false);$("#auth-login").disabled=false;}
}
async function authSignup(){
 const email=$("#auth-email").value.trim(),password=$("#auth-password").value,confirm=$("#auth-confirm-password").value;
 if(!validEmail(email)){authFeedback(S.lang==="fa"?"یک نشانی ایمیل معتبر وارد کنید.":"Enter a valid email address.","error");return;}
 if(password.length<8){authFeedback(S.lang==="fa"?"رمز عبور باید حداقل ۸ نویسه باشد.":"Password must contain at least 8 characters.","error");return;}
 if(password!==confirm){authFeedback(S.lang==="fa"?"تکرار رمز عبور یکسان نیست.":"Passwords do not match.","error");return;}
 busy(true);$("#auth-login").disabled=true;
 try{
  const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:authRedirectUrl()}});
  if(error)throw error;
  if(data.session){S.pendingEmail="";authFeedback(S.lang==="fa"?"حساب ایجاد شد.":"Account created.","success");await enter(data.session);}
  else{
   S.pendingEmail=email;S.authMode="login";$("#auth-password").value="";$("#auth-confirm-password").value="";
   showAuth(false,"login");$("#auth-email").value=email;
   $("#auth-resend").classList.remove("hidden");
   authFeedback(S.lang==="fa"?"درخواست ثبت‌نام دریافت شد. برای فعال‌سازی حساب، لینک ارسال‌شده به ایمیل را باز کنید؛ سپس با رمز عبور وارد شوید.":"Sign-up request received. Open the confirmation link sent to your email, then sign in.", "success");
  }
 }catch(e){authFeedback(authErrorMessage(e),"error");}finally{busy(false);$("#auth-login").disabled=false;}
}
async function authResend(){
 const email=$("#auth-email").value.trim()||S.pendingEmail;if(!validEmail(email)){authFeedback(t().email,"error");return;}
 busy(true);$("#auth-resend").disabled=true;
 try{const {error}=await sb.auth.resend({type:"signup",email,options:{emailRedirectTo:authRedirectUrl()}});if(error)throw error;authFeedback(S.lang==="fa"?"اگر حساب قابل تأییدی وجود داشته باشد، لینک تازه ارسال می‌شود.":"If a confirmation can be sent, a new link is on its way.","success");}
 catch(e){authFeedback(authErrorMessage(e),"error");}finally{busy(false);$("#auth-resend").disabled=false;}
}
async function authReset(){
 const email=$("#auth-email").value.trim();if(!validEmail(email)){authFeedback(S.lang==="fa"?"ابتدا ایمیل معتبر خود را وارد کنید.":"Enter a valid email address first.","error");return;}
 busy(true);$("#auth-reset").disabled=true;
 try{const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:authRedirectUrl()});if(error)throw error;authFeedback(S.lang==="fa"?"اگر حسابی با این ایمیل وجود داشته باشد، لینک بازیابی ارسال می‌شود.":"If an account exists for this address, a password reset link has been sent.","success");}
 catch(e){authFeedback(authErrorMessage(e),"error");}finally{busy(false);$("#auth-reset").disabled=false;}
}
async function enter(session){if(S.session?.access_token===session?.access_token&&!$("#app-view").classList.contains("hidden"))return;S.session=session;$("#auth-view").classList.add("hidden");$("#app-view").classList.remove("hidden");shell();try{await loadWorkspaces();}catch(e){toast(e.message,"error");render();}}
async function logout(){
 const button=$("#logout-btn");if(!button||button.disabled)return;
 button.disabled=true;button.classList.add("is-loading");
 try{
  const {error}=await sb.auth.signOut({scope:"local"});if(error)throw error;
  S.session=null;S.workspace=null;S.workspaces=[];S.data={};S.errors=[];S.page="overview";S.search="";
  showAuth(false,"login");toast(S.lang==="fa"?"با موفقیت از حساب خارج شدید.":"You have signed out.","success");
 }catch(error){
  toast(S.lang==="fa"?"خروج انجام نشد. اتصال را بررسی و دوباره تلاش کنید.":"Sign out failed. Check your connection and try again.","error");
 }finally{button.disabled=false;button.classList.remove("is-loading");}
}
function wire(){
 $("#auth-lang-btn").onclick=()=>{S.lang=S.lang==="fa"?"en":"fa";showAuth(S.recovery,S.authMode==="recovery"?"login":S.authMode);if(S.recovery)showAuth(true);$("#auth-lang-btn").textContent=t().language;};$("#auth-lang-btn").textContent=t().language;$("#auth-login").onclick=()=>S.authMode==="signup"?authSignup():authLogin();$("#auth-signup").onclick=()=>{S.pendingEmail="";$("#auth-resend").classList.add("hidden");showAuth(false,S.authMode==="signup"?"login":"signup");};$("#auth-reset").onclick=authReset;$("#auth-resend").onclick=authResend;$("#auth-password").onkeydown=e=>{if(e.key==="Enter")S.authMode==="signup"?authSignup():authLogin();};$("#auth-confirm-password").onkeydown=e=>{if(e.key==="Enter")authSignup();};$("#auth-email").onkeydown=e=>{if(e.key==="Enter")$("#auth-password").focus();};
 $("#logout-btn").onclick=logout;
 $("#workspace-select").onchange=async e=>{if(e.target.value==="__create__"){S.page="create";render();return;}S.workspace=S.workspaces.find(w=>w.id===e.target.value)||null;S.page="overview";shell();await loadWorkspace();};
 $("#refresh-btn").onclick=()=>loadWorkspace();$("#lang-btn").onclick=()=>{S.lang=S.lang==="fa"?"en":"fa";shell();if(S.session)render();else showAuth(S.recovery);};
 $("#mobile-menu").onclick=()=>$("#sidebar").classList.toggle("open");
 $("#global-search").onkeydown=e=>{if(e.key==="Enter"){S.search=e.target.value;if(S.page==="overview")S.page="markets";render();}};
 $("#detail-close").onclick=()=>$("#detail-modal").classList.add("hidden");$("#detail-modal").onclick=e=>{if(e.target.id==="detail-modal")$("#detail-modal").classList.add("hidden");};
 document.addEventListener("keydown",e=>{if(e.key==="Escape"){$("#sidebar").classList.remove("open");$("#detail-modal").classList.add("hidden");}});
}
wire();
sb.auth.onAuthStateChange((event,session)=>{if(event==="PASSWORD_RECOVERY"){queueMicrotask(()=>showAuth(true));return;}if(session&&!S.session){queueMicrotask(()=>enter(session));}if(!session&&S.session){S.session=null;S.workspace=null;S.workspaces=[];S.data={};queueMicrotask(()=>showAuth(false,"login"));}});
const {data:{session}}=await sb.auth.getSession();if(session)await enter(session);else showAuth();
