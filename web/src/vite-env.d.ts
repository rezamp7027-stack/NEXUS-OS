/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_NEXUS_API_URL?: string;
  readonly VITE_NEXUS_INGEST_URL?: string;
  readonly VITE_NEXUS_MARKET_URL?: string;
  readonly VITE_DEEPNOTE_PROJECT_URL?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }