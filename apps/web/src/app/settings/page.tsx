"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Save, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Input, Textarea, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";

export default function SettingsPage() {
  const { user, profile, refreshProfile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    handle: "",
    department: "",
    specialization: "",
    semester: "",
    section: "",
    batch: "",
    bio: "",
    pet_name: "Pip",
    pet_theme: "teal",
  });

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name || "",
      handle: profile.handle || "",
      department: profile.department || "",
      specialization: profile.specialization || "",
      semester: profile.semester ? String(profile.semester) : "",
      section: profile.section || "",
      batch: profile.batch ? String(profile.batch) : "",
      bio: profile.bio || "",
      pet_name: profile.pet_name || "Pip",
      pet_theme: profile.pet_theme || "teal",
    });
  }, [profile]);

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
          department: form.department.trim() || null,
          specialization: form.specialization.trim() || null,
          semester: form.semester ? Number(form.semester) : null,
          section: form.section.trim() || null,
          batch: form.batch ? Number(form.batch) : null,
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

  return (
    <AppShell>
      <PageHeader
        eyebrow="Account & Companion"
        title="Settings"
        subtitle="Customize your booking link handle, SRM B.Tech batch scope, and animated companion pet across Web, APK & Windows .exe."
      />

      <form onSubmit={save} className="grid gap-6 lg:grid-cols-12">
        <Card className="space-y-4 lg:col-span-8">
          <h2 className="text-base font-bold">Profile & Academic Scope</h2>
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
              <label className="mb-1 block text-xs font-semibold">Department</label>
              <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="CSE" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Semester (1–8)</label>
              <Input type="number" min={1} max={8} value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} />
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
            <div className="mt-3 flex gap-2">
              {["teal", "amber", "indigo", "coral"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, pet_theme: t })}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-bold capitalize border ${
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
