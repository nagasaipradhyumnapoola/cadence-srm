import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

// Public Supabase project URL & publishable key (safe public identifiers; RLS enforces access control)
const FALLBACK_URL = "https://kxzhwydnzkdqnwzcytqj.supabase.co";
const FALLBACK_PUBLISHABLE_KEY = "sb_publishable_2g9Y7-Q_nDhVByW8nT7u6Q_fkDOGqRl";

function getSupabasePublicConfig() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY,
  };
}

export async function createServerSupabase() {
  const cookieStore = await cookies();
  const { url, key } = getSupabasePublicConfig();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Ignored inside Server Components
        }
      },
    },
  });
}

/**
 * Supports mobile/desktop Bearer token auth as well as web cookie auth.
 */
export async function createRequestSupabase(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { url, key } = getSupabasePublicConfig();
      return createSupabaseClient(url, key, {
        global: {
          headers: { Authorization: `Bearer ${token}` },
        },
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }
  return createServerSupabase();
}

export function createAnonSupabase() {
  const { url, key } = getSupabasePublicConfig();
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createAdminSupabaseIfConfigured() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  const { url } = getSupabasePublicConfig();
  return createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
