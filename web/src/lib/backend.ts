import { createClient } from "@supabase/supabase-js";

const fallbackUrl = "https://zdztrcblgsfkhroupetd.supabase.co";
const fallbackPublishableKey = "sb_publishable_Wd0xMLkPkwgrCw_MYcrfmw_g_0hmt2j";
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || fallbackUrl;
export const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || fallbackPublishableKey;
export const API_URL = import.meta.env.VITE_NEXUS_API_URL || `${SUPABASE_URL}/functions/v1/nexus-api`;
export const INGEST_URL = import.meta.env.VITE_NEXUS_INGEST_URL || `${SUPABASE_URL}/functions/v1/nexus-ingest`;
export const MARKET_URL = import.meta.env.VITE_NEXUS_MARKET_URL || `${SUPABASE_URL}/functions/v1/nexus-market`;
export const INTELLIGENCE_URL = import.meta.env.VITE_NEXUS_INTELLIGENCE_URL || `${SUPABASE_URL}/functions/v1/nexus-intelligence`;
export const DEEPNOTE_URL = import.meta.env.VITE_DEEPNOTE_PROJECT_URL || "https://deepnote.com/project/20741ccb-845a-4f42-b2a9-89f9c1a99a71";
export const DEEPNOTE_NOTEBOOK_URL = "https://deepnote.com/workspace/pixelva-abb193cd-d79d-48f0-b4f7-a55c31d7da2e/project/NEXUS-OS-20741ccb-845a-4f42-b2a9-89f9c1a99a71/notebook/NEXUS-OS-872018206ac54353a363793ab3dee701?utm_content=20741ccb-845a-4f42-b2a9-89f9c1a99a71";

export const supabase = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

export async function nexusFetch<T>(path: string, options: RequestInit = {}, base = API_URL): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("AUTH_REQUIRED");
  const headers = new Headers(options.headers);
  headers.set("apikey", PUBLISHABLE_KEY);
  headers.set("Authorization", `Bearer ${session.access_token}`);
  headers.set("Accept", "application/json");
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${base}${path}`, { ...options, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as { error?: string };
  if (response.status === 401) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.data.session) {
      const retryHeaders = new Headers(headers);
      retryHeaders.set("Authorization", `Bearer ${refreshed.data.session.access_token}`);
      const retry = await fetch(`${base}${path}`, { ...options, headers: retryHeaders, cache: "no-store" });
      const retryBody = await retry.json().catch(() => ({}));
      if (!retry.ok) throw new Error(retryBody.error || `HTTP ${retry.status}`);
      return retryBody as T;
    }
  }
  if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
  return payload as T;
}

export type Workspace = { id: string; name: string; slug: string; created_at: string };
export type WorkspaceOverview = {
  workspace_id: string; role: "owner" | "admin" | "analyst" | "viewer";
  data_sources: Record<string, number>;
  ingestion_runs: Record<string, number>;
  alerts_by_status: Record<string, number>;
  alerts_by_severity: Record<string, number>;
  approvals: Record<string, number>;
  saved_strategies: number; backtest_runs: number; stored_market_observations: number;
};
