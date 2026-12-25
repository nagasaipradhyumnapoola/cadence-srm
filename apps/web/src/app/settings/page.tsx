"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Save,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  KeyRound,
  Unlink,
  ExternalLink,
  Eye,
  EyeOff,
  Radio,
  AlertTriangle,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";
import { formatIstDateTime } from "@/lib/utils";

interface PortalSessionStatus {
  portal: string;
  netid_masked: string | null;
  has_credentials: boolean;
  has_cookies: boolean;
  remember_until_logout: boolean;
  poll_interval_seconds: number;
  session_status: string;
  last_checked_at: string | null;
  last_change_at: string | null;
  last_error: string | null;
}

interface ConnectionInfo {
  sync_status: string;
  last_sync_at: string | null;
  last_checked_at: string | null;
  last_change_at: string | null;
  poll_interval_seconds: number;
  live_watch_enabled: boolean;
  needs_user_action: string | null;
  sync_error: string | null;
  alias: string | null;
}

export default function SettingsPage() {
  const { user, profile, refreshProfile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const [sessions, setSessions] = useState<PortalSessionStatus[]>([]);
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [watcherSupported, setWatcherSupported] = useState(false);
  const [portalForm, setPortalForm] = useState({
    netid: "",
    password: "",
    remember_until_logout: true,
    poll_interval_seconds: 30,
  });

  const [form, setForm] = useState({
    full_name: "",
    handle: "",
    campus: "KTR",
    program: "B.Tech",
    department: "",
    specialization: "",
    semester: "",
    section: "",
    batch: "",
    regulation: "2026",
    bio: "",
    pet_name: "Pip",
    pet_theme: "teal",
  });

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name || "",
      handle: profile.handle || "",
      campus: profile.campus || "KTR",
      program: profile.program || "B.Tech",
      department: profile.department || "",
      specialization: profile.specialization || "",
      semester: profile.semester ? String(profile.semester) : "",
      section: profile.section || "",
      batch: profile.batch ? String(profile.batch) : "",
      regulation: profile.regulation || "2026",
      bio: profile.bio || "",
      pet_name: profile.pet_name || "Pip",
      pet_theme: profile.pet_theme || "teal",
    });
  }, [profile]);

  const loadPortalStatus = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/v1/academia/session");
      if (res.ok) {
        const json = await res.json();
        setSessions(json.sessions ?? []);
        setConnection(json.connection ?? null);
        setWatcherSupported(Boolean(json.local_watcher_supported));
        if (json.connection?.poll_interval_seconds) {
          setPortalForm((prev) => ({
            ...prev,
            poll_interval_seconds: json.connection.poll_interval_seconds,
          }));
        }
      }
    } catch {
      // ignore transient status load issue
    }
  }, [user]);

  useEffect(() => {
    void loadPortalStatus();
  }, [loadPortalStatus]);

  // Live updates when Academia / Student Portal connection status changes
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`conn-live-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "academia_connections", filter: `user_id=eq.${user.id}` },
        () => {
          void loadPortalStatus();
          void refreshProfile();
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, user, loadPortalStatus, refreshProfile]);

  async function runLiveSync(interactive = false) {
    setSyncing(true);
    try {
      const res = await fetch("/api/v1/academia/live-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interactive }),
      });
      const json = await res.json();
      await loadPortalStatus();
      await refreshProfile();
      if (!res.ok) {
        toast("Could not sync right now", "error", json.error || json.message);
        return;
      }
      if (json.needs_user_action === "captcha") {
        toast(
          "Quick verification needed",
          "info",
          "Click 'Open Sign-In Window' to finish verification directly with SRM."
        );
        return;
      }
      if (json.import) {
        toast(
          "Synced from SRM portals!",
          "success",
          `${json.import.imported_enrollments} course(s) & ${json.import.imported_records} academic record(s) updated.`
        );
      } else {
        toast("Sync checked", "info", json.message || "Waiting for next update.");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function connectPortal(e: React.FormEvent) {
    e.preventDefault();
    if (!portalForm.netid.trim() || !portalForm.password) return;
    setConnecting(true);
    try {
      const res = await fetch("/api/v1/academia/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: "both",
          netid: portalForm.netid.trim(),
          password: portalForm.password,
          remember_until_logout: portalForm.remember_until_logout,
          poll_interval_seconds: Number(portalForm.poll_interval_seconds),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast("Could not save portal login", "error", json.error);
        return;
      }
      setPortalForm((prev) => ({ ...prev, password: "" }));
      toast(
        "SRM Portal connected!",
        "success",
        "Saved until you log out. Checking for your latest classes, marks & exams now."
      );
      await loadPortalStatus();
      if (watcherSupported) {
        void runLiveSync(false);
      }
    } finally {
      setConnecting(false);
    }
  }

  async function disconnectPortal() {
    setSyncing(true);
    try {
      await fetch("/api/v1/academia/session", { method: "DELETE" });
      toast("Portal disconnected", "info", "Your saved password and session were cleared.");
      await loadPortalStatus();
    } finally {
      setSyncing(false);
    }
  }

  async function updatePollInterval(seconds: number) {
    setPortalForm((prev) => ({ ...prev, poll_interval_seconds: seconds }));
    const res = await fetch("/api/v1/academia/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poll_interval_seconds: seconds }),
    });
    if (res.ok) {
      toast("Auto-check frequency updated", "success");
    }
  }

  async function handleSnapshotUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSyncing(true);
    try {
      const payload = JSON.parse(await file.text());
      const res = await fetch("/api/v1/academia/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast("Upload failed", "error", json.error);
        return;
      }
      await refreshProfile();
      await loadPortalStatus();
      toast("Profile & academics updated!", "success");
    } catch {
      toast("Could not read file", "error", "Please choose a valid export file.");
    } finally {
      setSyncing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: form.full_name.trim(),
          handle: form.handle.trim().toLowerCase(),
          campus: form.campus.trim() || "KTR",
          program: form.program.trim() || "B.Tech",
          department: form.department.trim() || null,
          specialization: form.specialization.trim() || null,
          semester: form.semester ? Number(form.semester) : null,
          section: form.section.trim() || null,
          batch: form.batch ? Number(form.batch) : null,
          regulation: form.regulation.trim() || "2026",
          bio: form.bio.trim() || null,
          pet_name: form.pet_name.trim() || "Pip",
          pet_theme: form.pet_theme,
        })
        .eq("id", user.id);
      if (error) {
        toast("Could not save settings", "error", error.message);
        return;
      }
      await refreshProfile();
      toast("Settings saved!", "success");
    } finally {
      setSaving(false);
    }
  }

  const hasSavedLogin = sessions.some((s) => s.has_credentials || s.has_cookies);
  const isSynced = connection?.sync_status === "synced";
  const needsCaptcha = connection?.needs_user_action === "captcha";

  return (
    <AppShell>
      <PageHeader
        eyebrow="Settings"
        title="Settings"
        subtitle="Connect your SRM Academia & Student Portal to keep your profile, classes, marks, and exams updated automatically."
      />

      {/* Direct SRM Academia & Student Portal Connection */}
      <Card className="mb-6 border-[var(--primary)]/35 bg-[var(--primary-soft)]/15 p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isSynced ? "green" : needsCaptcha ? "amber" : hasSavedLogin ? "teal" : "neutral"}>
                {isSynced ? (
                  <><CheckCircle2 className="h-3 w-3" /> Connected & Live</>
                ) : needsCaptcha ? (
                  <><AlertTriangle className="h-3 w-3" /> Sign-in Verification Needed</>
                ) : hasSavedLogin ? (
                  <><Radio className="h-3 w-3" /> Monitoring Live</>
                ) : (
                  <><KeyRound className="h-3 w-3" /> Not Connected</>
                )}
              </Badge>
              {connection?.alias && (
                <span className="font-mono-tabular text-xs font-semibold text-[var(--text-muted)]">
                  {connection.alias}
                </span>
              )}
              {connection?.last_sync_at && (
                <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  Updated {formatIstDateTime(connection.last_sync_at)}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-extrabold text-[var(--text)]">
              SRM Academia & Student Portal
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-[var(--text-muted)]">
              Sign in once to pull your courses, timetable, day orders, internal marks, exams, and profile details automatically — and watch for changes continuously while you&apos;re logged in.
            </p>
          </div>

          {(hasSavedLogin || isSynced) && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button size="sm" onClick={() => void runLiveSync(false)} disabled={syncing}>
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Checking..." : "Check for Updates"}
              </Button>
              {watcherSupported && (
                <Button size="sm" variant="outline" onClick={() => void runLiveSync(true)} disabled={syncing}>
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Sign-In Window
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => void disconnectPortal()} disabled={syncing}>
                <Unlink className="h-3.5 w-3.5 text-[var(--danger)]" />
                Disconnect
              </Button>
            </div>
          )}
        </div>

        {needsCaptcha && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <span>
              SRM&apos;s Student Portal asked for a quick human verification step. Open the sign-in window to complete it directly.
            </span>
            {watcherSupported && (
              <Button size="sm" variant="accent" onClick={() => void runLiveSync(true)} disabled={syncing}>
                Open Sign-In Window
              </Button>
            )}
          </div>
        )}

        <form onSubmit={connectPortal} className="mt-5 grid gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-semibold">SRM NetID / Email</label>
            <Input
              required={!hasSavedLogin}
              value={portalForm.netid}
              onChange={(e) => setPortalForm({ ...portalForm, netid: e.target.value })}
              placeholder="your.netid@srmist.edu.in"
              autoComplete="username"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-semibold">Portal Password</label>
            <div className="relative">
              <Input
                required={!hasSavedLogin}
                type={showPw ? "text" : "password"}
                value={portalForm.password}
                onChange={(e) => setPortalForm({ ...portalForm, password: e.target.value })}
                placeholder={hasSavedLogin ? "Saved until you log out" : "Enter password"}
                autoComplete="current-password"
                className="pr-10"
              />
              <button
                type="button"
                aria-label={showPw ? "Hide password" : "Show password"}
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-2.5 cursor-pointer text-[var(--text-muted)]"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold">Auto-check</label>
            <select
              value={portalForm.poll_interval_seconds}
              onChange={(e) => void updatePollInterval(Number(e.target.value))}
              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold"
            >
              <option value={15}>Every 15s</option>
              <option value={30}>Every 30s</option>
              <option value={60}>Every 1m</option>
              <option value={300}>Every 5m</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" className="w-full" disabled={connecting}>
              {connecting ? "Saving..." : hasSavedLogin ? "Update" : "Connect"}
            </Button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={portalForm.remember_until_logout}
              onChange={(e) => setPortalForm({ ...portalForm, remember_until_logout: e.target.checked })}
            />
            Remember my login until I log out (automatically cleared on sign-out)
          </label>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSnapshotUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="cursor-pointer font-semibold text-[var(--primary)] hover:underline"
          >
            Or upload an export file
          </button>
        </div>
      </Card>

      <form onSubmit={save} className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Profile & Academic Details</h2>
            {isSynced && <Badge tone="teal">Synced</Badge>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Full Name</label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Booking Handle</label>
              <Input value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Campus</label>
              <Input value={form.campus} onChange={(e) => setForm({ ...form, campus: e.target.value })} placeholder="KTR" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Program</label>
              <Input value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} placeholder="B.Tech" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Regulation</label>
              <Input value={form.regulation} onChange={(e) => setForm({ ...form, regulation: e.target.value })} placeholder="2026" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Department</label>
              <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="Auto-filled from portal" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Specialization (optional)</label>
              <Input value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="e.g. Core / AI & ML" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Semester (1–8)</label>
              <Input type="number" min={1} max={8} value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Section</label>
              <Input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="Auto-filled" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Batch (1 or 2)</label>
              <select
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="">Not set</option>
                <option value="1">Batch 1</option>
                <option value="2">Batch 2</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Bio (shown on booking page)</label>
            <Textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="Tell people a bit about yourself" />
          </div>

          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Changes"}
          </Button>
        </Card>

        <div className="space-y-4 lg:col-span-4">
          <Card className="flex flex-col items-center text-center">
            <PipAvatar mood="happy" theme={form.pet_theme} size={86} />
            <h2 className="mt-3 text-base font-extrabold">{form.pet_name || "Pip"}</h2>
            <p className="text-xs text-[var(--text-muted)]">Your companion across web, phone & desktop</p>
            <div className="mt-4 w-full text-left">
              <label className="mb-1 block text-xs font-semibold">Pet Name</label>
              <Input value={form.pet_name} onChange={(e) => setForm({ ...form, pet_name: e.target.value })} />
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {["teal", "amber", "indigo", "coral"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, pet_theme: t })}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-bold capitalize ${
                    form.pet_theme === t ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]" : "border-[var(--border)]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </Card>

          <Card className="flex items-start gap-2.5 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]" />
            <span>
              Your portal login stays strictly private to your account, is kept only until you sign out, and is cleared automatically on logout.
            </span>
          </Card>
        </div>
      </form>
    </AppShell>
  );
}
