"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Save, ShieldCheck, RefreshCw, Upload, CheckCircle2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";
import { formatIstDateTime } from "@/lib/utils";

export default function SettingsPage() {
  const { user, profile, refreshProfile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [localBridge, setLocalBridge] = useState<{ available: boolean; hint: string } | null>(null);
  const [connection, setConnection] = useState<{ sync_status: string; last_sync_at: string | null; alias: string | null } | null>(null);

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

  useEffect(() => {
    fetch("/api/v1/academia/local-sync")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setLocalBridge({ available: Boolean(d.local_bridge_available), hint: d.hint || "" });
      })
      .catch(() => {});

    if (user) {
      supabase
        .from("academia_connections")
        .select("sync_status,last_sync_at,alias")
        .eq("user_id", user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setConnection(data);
        });
    }
  }, [supabase, user]);

  async function autoFillFromLocalAcademia() {
    setSyncing(true);
    try {
      const res = await fetch("/api/v1/academia/local-sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast("Academia sync failed", "error", json.error);
        return;
      }
      await refreshProfile();
      setConnection({ sync_status: "synced", last_sync_at: new Date().toISOString(), alias: "student-1" });
      toast(
        "Auto-filled from Academia & eVarsity!",
        "success",
        `${json.imported_enrollments} course(s), ${json.imported_records} new record(s), ${(json.updated_profile_fields ?? []).length} profile field(s) synced.`
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleSnapshotUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSyncing(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await fetch("/api/v1/academia/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast("Import failed", "error", json.error);
        return;
      }
      await refreshProfile();
      setConnection({ sync_status: "synced", last_sync_at: new Date().toISOString(), alias: payload.account_alias || null });
      toast(
        "Profile auto-filled from snapshot!",
        "success",
        `${json.imported_enrollments} course(s) & ${json.imported_records} new eVarsity record(s) imported.`
      );
    } catch {
      toast("Invalid snapshot JSON", "error", "Choose the academia_snapshot.json file exported by scripts/academia_sync_bridge.py.");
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
      toast("Profile & Pip companion saved!", "success");
    } finally {
      setSaving(false);
    }
  }

  const isVerified = connection?.sync_status === "synced";

  return (
    <AppShell>
      <PageHeader
        eyebrow="Account & Companion"
        title="Settings"
        subtitle="Auto-fill your SRM campus, program, department, semester, section, batch, courses, marks & exams directly from Academia & eVarsity — or customize manually."
      />

      {/* One-Click Academia Auto-Fill Banner */}
      <Card className="mb-6 flex flex-col gap-4 border-[var(--primary)]/35 bg-[var(--primary-soft)]/25 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isVerified ? "green" : "amber"}>
              {isVerified ? (
                <><CheckCircle2 className="h-3 w-3" /> Academia Synced</>
              ) : (
                <><Sparkles className="h-3 w-3" /> Auto-Fill Ready</>
              )}
            </Badge>
            {connection?.last_sync_at && (
              <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                Last synced {formatIstDateTime(connection.last_sync_at)}
              </span>
            )}
          </div>
          <h2 className="text-base font-extrabold text-[var(--text)]">Pull all profile & academic details from Academia</h2>
          <p className="max-w-xl text-xs text-[var(--text-muted)]">
            {localBridge?.hint || "Pulls campus, program, department, semester, section, batch, enrolled courses, eVarsity marks, exam listings & course status — zero passwords leave your Windows device."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {localBridge?.available && (
            <Button onClick={() => void autoFillFromLocalAcademia()} disabled={syncing}>
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Auto-Fill from Academia"}
            </Button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSnapshotUpload(e)}
            className="hidden"
          />
          <Button
            variant={localBridge?.available ? "outline" : "primary"}
            onClick={() => fileRef.current?.click()}
            disabled={syncing}
          >
            <Upload className="h-4 w-4" />
            Upload Snapshot JSON
          </Button>
        </div>
      </Card>

      <form onSubmit={save} className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Profile & Academic Scope</h2>
            {isVerified && <Badge tone="teal">Verified · Academia</Badge>}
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
              <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="Computer Science and Engineering" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Specialization (optional)</label>
              <Input value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} placeholder="Core / AI & ML / Cyber Security" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Semester (1–8)</label>
              <Input type="number" min={1} max={8} value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Section</label>
              <Input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="e.g. K2" />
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
            <Textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="B.Tech CSE @ SRM KTR · Building cool stuff" />
          </div>

          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Changes"}
          </Button>
        </Card>

        <div className="space-y-4 lg:col-span-4">
          <Card className="flex flex-col items-center text-center">
            <PipAvatar mood="happy" theme={form.pet_theme} size={86} />
            <h2 className="mt-3 text-base font-extrabold">{form.pet_name || "Pip"}</h2>
            <p className="text-xs text-[var(--text-muted)]">Synced across Web, APK & Windows .exe</p>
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
              Your Academia credentials and cookie vaults never leave your Windows device. Cadence only stores sanitized academic snapshots with Row-Level Security enabled.
            </span>
          </Card>
        </div>
      </form>
    </AppShell>
  );
}
