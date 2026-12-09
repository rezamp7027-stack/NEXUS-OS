import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app=await readFile(new URL("../app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../legacy.html",import.meta.url),"utf8");
const css=await readFile(new URL("../styles.css",import.meta.url),"utf8");

test("frontend uses the live API routes implemented by nexus-api",()=>{
 for(const route of ["/overview","/data-sources","/ingestion-runs","/market-observations","/alerts","/approvals","/strategy-lab-runs"])
  assert.ok(app.includes(route),"Missing API route "+route);
});
test("first login provisions an owner workspace and exposes additional workspace creation",()=>{
 assert.match(app,/async function loadWorkspaces[\s\S]*?api\("\/workspaces","POST"/);
 assert.ok(app.includes('value="__create__"'));
 assert.ok(app.includes("function renderWorkspaceForm"));
 assert.ok(app.includes('slug:"nexus-"+suffix'));
});
test("empty market charts direct users to the CSV ingestion workflow",()=>{
 assert.match(app,/function trend[\s\S]*?data-go="markets"/);
 assert.match(app,/distribution[\s\S]*?data-go="markets"/);
});
test("frontend contains the complete accessible application shell",()=>{
 for(const id of ["auth-view","app-view","sidebar","workspace-select","global-search","page-content","detail-modal","toast","global-loader"])
  assert.ok(html.includes('id="'+id+'"'),"Missing DOM root "+id);
});
test("frontend includes responsive and reduced-motion styles",()=>{
 assert.match(css,/@media\(max-width:900px\)/);
 assert.match(css,/@media\(max-width:620px\)/);
 assert.match(css,/prefers-reduced-motion/);
});
test("frontend never includes privileged Supabase credentials",()=>{
 assert.doesNotMatch(app,/service_role|SUPABASE_SERVICE_ROLE_KEY|postgres(?:ql)?:\/\//i);
});

test("authentication UI includes complete sign-up, confirmation and recovery flows",()=>{
 for(const id of ["auth-confirm-password","auth-feedback","auth-resend"]) assert.ok(html.includes('id="'+id+'"'),"Missing auth control "+id);
 for(const fn of ["authSignup","authResend","authReset","authRedirectUrl","validEmail"]) assert.ok(app.includes(fn),"Missing auth workflow "+fn);
 assert.match(app,/emailRedirectTo:authRedirectUrl\(\)/);\n assert.match(app,/function authRedirectUrl\(\)\\{return "https:\/\/rezamp7027-stack\\.github\\.io\/NEXUS-OS\/";\\}/);\n assert.doesNotMatch(app,/new URL\\("\\.\/",location\\.href\\)/);\n const reactApp=await readFile(new URL("../src/App.tsx",import.meta.url),"utf8");\n assert.match(reactApp,/const redirect = \\(\\) => "https:\/\/rezamp7027-stack\\.github\\.io\/NEXUS-OS\/"/);
 assert.match(app,/PASSWORD_RECOVERY/);
});

test("auth feedback and language switch have presentation hooks",()=>{
 assert.match(css,/\.auth-feedback\[data-type="error"\]/);
 assert.match(css,/\.auth-feedback\[data-type="success"\]/);
 assert.ok(html.includes('id="auth-lang-btn"'));
});

test("auth diagnostics explain Supabase hosted email delivery restrictions",()=>{
 assert.ok(app.includes("email_address_not_authorized"));
 assert.ok(app.includes("SMTP اختصاصی"));
});

test("sign-out is wired to a guarded Supabase local-session logout flow",()=>{
 assert.match(app,/async function logout\(\)[\s\S]*?sb\.auth\.signOut\(\{scope:"local"\}\)/);
 assert.match(app,/\$\("#logout-btn"\)\.onclick=logout/);
 assert.match(app,/Sign out failed/);
 assert.match(app,/S\.data=\{\};S\.errors=\[\]/);
});
test("Pixelva Web brand mark and dark violet theme are present",()=>{
 assert.match(html,/pixelva-mark/);
 const logoIds=[...html.matchAll(/id="(pixelva-mark-[^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(logoIds).size,logoIds.length,"Logo SVG gradient IDs must be unique.");
 assert.match(html,/BY PIXELVA WEB/);
 assert.match(css,/Pixelva Web visual system/);
 assert.match(css,/\.logout-btn:hover/);
});

test("strategy backtest history and trade ledgers are exposed in the web client",()=>{
 assert.ok(app.includes('backtests:api("/workspaces/"+id+"/strategy-backtests")'));
 assert.ok(app.includes("function showBacktestTrades(id)"));
 assert.ok(app.includes("/strategy-backtests/"));
 assert.ok(app.includes("view-backtest-trades"));
});
