"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { clearSyncedRows } from "@/lib/clear-rows";
import { linkDevice, unlinkDevice } from "@/lib/device";
import { autoSyncSrm, disconnectSrm, forgetSrm, SRM_STALE, srmStore } from "@/lib/srm-sync";
import { toast as notify } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { useMediaQuery } from "@/lib/use-media-query";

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

type ToastKind = "success" | "error" | "info";

interface AppContextValue {
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  loadingAuth: boolean;
  unreadNotifications: number;
  refreshProfile: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  signOut: () => Promise<void>;
  toast: (title: string, kind?: ToastKind, detail?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const wide = useMediaQuery("(min-width: 768px)");
  const signedInAs = useRef<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const toast = useCallback((title: string, kind: ToastKind = "success", detail?: string) => {
    notify[kind](title, { description: detail });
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

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Later, because the library must finish signing out before it takes another call.
      if (event === "SIGNED_OUT") {
        const left = signedInAs.current;
        // The next person on this device must not get this student's SRM pages.
        if (left) void forgetSrm(left);
        setTimeout(() => void unlinkDevice(supabase), 0);
      }
      // A new password switches every device off. This one belongs to the person who just changed it.
      if (event === "USER_UPDATED" && nextSession) setTimeout(() => void linkDevice(supabase, nextSession.user.id), 0);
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

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    signedInAs.current = userId;
    void linkDevice(supabase, userId);
    const sync = () => {
      if (document.visibilityState === "visible") void autoSyncSrm(supabase, userId);
    };
    sync();
    const timer = setInterval(sync, SRM_STALE);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [supabase, userId]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  const refreshNotifications = useCallback(async () => {
    if (user) await fetchUnread(user.id);
  }, [user, fetchUnread]);

  const signOut = useCallback(async () => {
    if (user && srmStore.get().connected) await disconnectSrm(supabase, user.id, false).catch(() => false);
    clearSyncedRows();
    await supabase.auth.signOut();
    toast("Signed out", "info");
  }, [supabase, toast, user]);

  return (
    <AppContext.Provider
      value={{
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
      <Toaster position={wide ? "bottom-right" : "top-center"} mobileOffset={{ top: "calc(env(safe-area-inset-top) + 0.75rem)", left: 16, right: 16 }} />
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}
