import { createBrowserClient } from "@supabase/ssr";

// Public Supabase project URL & publishable key (safe for client bundles; RLS enforces access control)
const FALLBACK_URL = "https://kxzhwydnzkdqnwzcytqj.supabase.co";
const FALLBACK_PUBLISHABLE_KEY = "sb_publishable_2g9Y7-Q_nDhVByW8nT7u6Q_fkDOGqRl";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY
  );
}
