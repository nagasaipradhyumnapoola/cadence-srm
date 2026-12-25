"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Moon, Save, Sun, Unlink, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Textarea, PageHeader } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils";

interface Connection {
  last_sync_at: string | null;
  has_saved_login: boolean;
}

const SELECT = "mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";

export default function SettingsPage() {
  return (
    <AppShell>
      <Settings />
    </AppShell>
  );
}

function Settings() {
  const { user, profile, theme, toggleTheme, refreshProfile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);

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
    });
  }, [profile]);

  const loadConnection = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/v1/academia/session");
      if (!res.ok) return;
      const json = await res.json();
      setConnection({
        last_sync_at: json.connection?.last_sync_at ?? null,
        has_saved_login: (json.sessions ?? []).some((s: { has_credentials: boolean; has_cookies: boolean }) => s.has_credentials || s.has_cookies),
      });
    } catch {
      // The last import time is extra information. The page works without it.
    }
  }, [user]);

  useEffect(() => {
    void loadConnection();
  }, [loadConnection]);

  async function deleteSavedLogin() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/academia/session", { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast("Saved SRM login deleted", "success");
      await loadConnection();
    } catch {
      toast("Not deleted", "error", "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSnapshotUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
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
      await loadConnection();
      toast("Import done", "success", `${json.imported_enrollments ?? 0} courses and ${json.imported_records ?? 0} records.`);
    } catch {
      toast("Could not read file", "error", "Please choose a valid export file.");
    } finally {
      setBusy(false);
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
        })
        .eq("id", user.id);
      if (error) {
        toast("Not saved", "error", error.code === "23505" ? "That booking name is taken. Choose another." : error.message);
        return;
      }
      await refreshProfile();
      toast("Settings saved", "success");
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof typeof form, label: string, props: React.ComponentProps<"input"> = {}) => (
    <label className="text-xs font-semibold">
      {label}
      <Input className="mt-1" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </label>
  );

  return (
    <>
      <PageHeader title="Settings" />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <form onSubmit={save} className="space-y-4">
            <h2 className="text-base font-bold">Profile</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("full_name", "Name", { required: true, maxLength: 120, autoComplete: "name" })}
              {field("handle", "Booking name", { required: true, minLength: 3, maxLength: 40, pattern: "[A-Za-z0-9_\\-]+", title: "Letters, numbers, - and _", autoCapitalize: "none" })}
              <label className="text-xs font-semibold">
                Semester
                <select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className={SELECT}>
                  <option value="">Not set</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Batch
                <select value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} className={SELECT}>
                  <option value="">Not set</option>
                  <option value="1">Batch 1</option>
                  <option value="2">Batch 2</option>
                </select>
              </label>
              {field("department", "Department", { maxLength: 160 })}
              {field("section", "Section", { maxLength: 12 })}
              {field("specialization", "Specialization", { maxLength: 160 })}
              {field("program", "Program", { maxLength: 120 })}
              {field("campus", "Campus", { maxLength: 60 })}
              {field("regulation", "Regulation", { maxLength: 20 })}
            </div>
            <p className="text-xs text-[var(--text-muted)]">Your batch decides which classes show on each day order.</p>
            <label className="block text-xs font-semibold">
              About you, shown on your booking page
              <Textarea className="mt-1" maxLength={500} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </label>
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" /> {saving ? "Saving" : "Save"}
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          <Card>
            <h2 className="text-base font-bold">SRM data</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {connection?.last_sync_at ? `Last import ${formatIstDateTime(connection.last_sync_at)}.` : "Nothing imported yet."} You sign in on SRM&apos;s own site. Cadence never asks for your SRM password.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/connect">
                <Button><Upload className="h-4 w-4" /> Import from SRM</Button>
              </Link>
              <Button variant="ghost" disabled={busy} onClick={() => fileRef.current?.click()}>Use an export file</Button>
              <input ref={fileRef} type="file" aria-label="Export file" accept=".json,application/json" onChange={(e) => void handleSnapshotUpload(e)} className="hidden" />
            </div>
            {connection?.has_saved_login && (
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <p className="text-sm">An SRM login from an older version is still saved.</p>
                <Button variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => void deleteSavedLogin()}>
                  <Unlink className="h-4 w-4" /> Delete it
                </Button>
              </div>
            )}
          </Card>
          <Card className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold">Appearance</h2>
            <Button variant="outline" size="sm" onClick={toggleTheme}>
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {theme === "dark" ? "Use light" : "Use dark"}
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
