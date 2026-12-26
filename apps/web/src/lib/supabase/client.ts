import { createBrowserClient } from "@supabase/ssr";
import { createClient as createPlainClient } from "@supabase/supabase-js";

// Public Supabase project URL & publishable key (safe for client bundles; RLS enforces access control)
const FALLBACK_URL = "https://kxzhwydnzkdqnwzcytqj.supabase.co";
const FALLBACK_PUBLISHABLE_KEY = "sb_publishable_2g9Y7-Q_nDhVByW8nT7u6Q_fkDOGqRl";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY
  );
}

/**
 * For calls that send an email. Their links carry the sign-in themselves, so they also work when the email opens in another
 * browser than the one that asked, as it does on a phone with the app.
 */
export function createEmailLinkClient() {
  return createPlainClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY,
    { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "cadence-email-link" } }
  );
}
