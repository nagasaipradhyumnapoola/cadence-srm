"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { clearSyncedRows } from "@/lib/clear-rows";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

export interface ProfileRow {
  id: string;
  handle: string;
  full_name: string;
  email: string | null;
  campus: string;
  program: string;
  department: string | null;
  specialization: string | null;
  semester: number | null;
  section: string | null;
  batch: number | null;
  regulation: string;
  timezone: string;
  bio: string | null;
  onboarding_completed: boolean;
  notification_prefs: Record<string, boolean>;
  quiet_hours: { enabled: boolean; start: string; end: string };
}

interface ToastItem {
  id: string;
  kind: "success" | "error" | "info";
  title: string;
  detail?: string;
}

interface AppContextValue {
  theme: "light" | "dark";
  toggleTheme: () => void;
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  loadingAuth: boolean;
  unreadNotifications: number;
  refreshProfile: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  signOut: () => Promise<void>;
  toast: (title: string, kind?: ToastItem["kind"], detail?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("cadence-theme") : null;
    const prefersDark =
      typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      localStorage.setItem("cadence-theme", next);
      return next;
    });
  }, []);

  const toast = useCallback((title: string, kind: ToastItem["kind"] = "success", detail?: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const fetchProfile = useCallback(
    async (uid: string) => {
      const { data } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
      if (data) setProfile(data as ProfileRow);
    },
    [supabase]
  );

  const fetchUnread = useCallback(
    async (uid: string) => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("delivery_status", "unread");
      setUnreadNotifications(count ?? 0);
    },
    [supabase]
  );

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        void fetchProfile(data.session.user.id);
        void fetchUnread(data.session.user.id);
      }
      setLoadingAuth(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        void fetchProfile(nextSession.user.id);
        void fetchUnread(nextSession.user.id);
      } else {
        setProfile(null);
        setUnreadNotifications(0);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, fetchProfile, fetchUnread]);

  // Realtime updates for notifications, profile, enrollments, marks, exams & conflicts
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`live-sync-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        () => {
          void fetchUnread(user.id);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles", filter: `id=eq.${user.id}` },
        () => {
          void fetchProfile(user.id);
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "academic_change_events", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const summary = (payload.new as { summary?: string })?.summary;
          if (summary) toast("Schedule updated from SRM portal", "info", summary);
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, user, fetchUnread, fetchProfile, toast]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  const refreshNotifications = useCallback(async () => {
    if (user) await fetchUnread(user.id);
  }, [user, fetchUnread]);

  const signOut = useCallback(async () => {
    // Older versions could remember an SRM portal login on this PC. Always wipe it.
    try {
      await fetch("/api/v1/academia/session", { method: "DELETE" });
    } catch {
      // continue sign-out cleanly
    }
    clearSyncedRows();
    await supabase.auth.signOut();
    toast("Signed out", "info");
  }, [supabase, toast]);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        session,
        user,
        profile,
        loadingAuth,
        unreadNotifications,
        refreshProfile,
        refreshNotifications,
        signOut,
        toast,
      }}
    >
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-[90] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 md:bottom-5"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[var(--surface)] p-3.5 shadow-lg"
            >
              {t.kind === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />}
              {t.kind === "error" && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />}
              {t.kind === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--text)]">{t.title}</p>
                {t.detail && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.detail}</p>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="cursor-pointer rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}
