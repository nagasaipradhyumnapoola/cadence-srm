"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Plus,
  Copy,
  QrCode,
  ExternalLink,
  Clock,
  MapPin,
  Users,
  Sparkles,
  Trash2,
  Link2,
  Check,
  Shield,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, Modal, EmptyState, PageHeader, Skeleton } from "@/components/ui";

interface EventTypeRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  duration_minutes: number;
  kind: "one_on_one" | "group" | "collective" | "one_time";
  max_attendees: number;
  location_type: string;
  location_value: string;
  buffer_before_min: number;
  buffer_after_min: number;
  min_notice_min: number;
  daily_limit: number | null;
  visibility: "public" | "private" | "unlisted";
  color: string;
  is_active: boolean;
}

export default function SchedulingPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<EventTypeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [qrItem, setQrItem] = useState<EventTypeRow | null>(null);
  const [oneTimeUrl, setOneTimeUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: "",
    slug: "",
    description: "",
    duration_minutes: 30,
    kind: "one_on_one" as EventTypeRow["kind"],
    max_attendees: 1,
    location_value: "SRM KTR · Java Green / Meet",
    buffer_after_min: 10,
    min_notice_min: 60,
    daily_limit: "",
    visibility: "public" as EventTypeRow["visibility"],
    color: "#0D9488",
  });

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase
      .from("event_types")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });
    setItems((data ?? []) as EventTypeRow[]);
    setLoading(false);
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  function getPublicUrl(slug: string) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/u/${profile?.handle || "me"}/${slug}`;
  }

  function copyLink(id: string, url: string) {
    navigator.clipboard?.writeText(url);
    setCopiedId(id);
    toast("Booking link copied!", "success", url);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const slug = (form.slug || form.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);

    const { error } = await supabase.from("event_types").insert({
      owner_id: user.id,
      slug: slug || `event-${Date.now()}`,
      title: form.title.trim(),
      description: form.description.trim(),
      duration_minutes: Number(form.duration_minutes),
      kind: form.kind,
      max_attendees: form.kind === "group" ? Math.max(2, Number(form.max_attendees)) : 1,
      location_value: form.location_value.trim() || "SRM KTR Campus",
      buffer_after_min: Number(form.buffer_after_min),
      min_notice_min: Number(form.min_notice_min),
      daily_limit: form.daily_limit ? Number(form.daily_limit) : null,
      visibility: form.visibility,
      color: form.color,
    });
    if (error) {
      toast("Could not create event type", "error", error.message);
      return;
    }
    toast("Event type created!", "success");
    setCreateOpen(false);
    setForm({ ...form, title: "", slug: "", description: "" });
    void load();
  }

  async function generateOneTimeLink(et: EventTypeRow) {
    if (!user) return;
    const token = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    const expires = new Date(Date.now() + 7 * 86400000).toISOString();
    const { error } = await supabase.from("one_time_links").insert({
      event_type_id: et.id,
      owner_id: user.id,
      token,
      expires_at: expires,
    });
    if (error) {
      toast("Could not create one-time link", "error", error.message);
      return;
    }
    const url = `${getPublicUrl(et.slug)}?token=${token}`;
    setOneTimeUrl(url);
    navigator.clipboard?.writeText(url);
    toast("One-time single-use link copied!", "success", "Expires in 7 days or after 1 booking.");
  }

  async function toggleActive(et: EventTypeRow) {
    const { error } = await supabase.from("event_types").update({ is_active: !et.is_active }).eq("id", et.id);
    if (error) {
      toast("Update failed", "error", error.message);
      return;
    }
    void load();
  }

  async function deleteEventType(et: EventTypeRow) {
    const { error } = await supabase.from("event_types").delete().eq("id", et.id);
    if (error) {
      toast("Delete failed", "error", error.message);
      return;
    }
    toast("Removed event type", "info");
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 2 · Core Scheduling"
        title="Scheduling Links"
        subtitle="Create shareable 1:1, group, and one-time links backed by atomic double-booking locks and SRM day orders."
        actions={
          <>
            {profile && (
              <Button
                variant="outline"
                onClick={() => copyLink("profile", `${window.location.origin}/u/${profile.handle}`)}
              >
                <Copy className="h-4 w-4" />
                Copy My Hub Link
              </Button>
            )}
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Event Type
            </Button>
          </>
        }
      />

      {profile && (
        <Card className="mb-6 flex flex-col gap-3 border-[var(--primary)]/30 bg-[var(--primary-soft)]/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-white dark:text-[#042f2e]">
              <Link2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[var(--text-muted)]">Your personal booking page</p>
              <p className="font-mono-tabular text-sm font-bold text-[var(--text)]">
                /u/{profile.handle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a href={`/u/${profile.handle}`} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm">
                <ExternalLink className="h-3.5 w-3.5" /> Preview
              </Button>
            </a>
            <Button size="sm" onClick={() => copyLink("hub", `${window.location.origin}/u/${profile.handle}`)}>
              {copiedId === "hub" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </Button>
          </div>
        </Card>
      )}

      {oneTimeUrl && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-2 border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 p-3.5 text-xs">
          <span className="truncate font-mono-tabular font-semibold">
            Single-use link ready: {oneTimeUrl}
          </span>
          <Button size="sm" variant="accent" onClick={() => copyLink("otl", oneTimeUrl)}>
            Copy again
          </Button>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Link2 className="h-6 w-6" />}
          title="No event types yet"
          description="Create your first shareable meeting type so classmates, teammates, or mentors can book you cleanly."
          action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create Event Type</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((et) => {
            const url = getPublicUrl(et.slug);
            return (
              <Card key={et.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: et.color }} />
                      <div>
                        <h3 className="text-base font-bold text-[var(--text)]">{et.title}</h3>
                        <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">/{et.slug}</p>
                      </div>
                    </div>
                    <Badge tone={et.is_active ? "green" : "neutral"}>
                      {et.is_active ? "Active" : "Paused"}
                    </Badge>
                  </div>
                  {et.description && <p className="mt-2.5 text-sm text-[var(--text-muted)]">{et.description}</p>}
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--text-muted)]">
                    <span className="flex items-center gap-1 font-mono-tabular">
                      <Clock className="h-3.5 w-3.5 text-[var(--primary)]" /> {et.duration_minutes}m
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[var(--primary)]" /> {et.location_value}
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {et.kind.replace("_", " ")} ({et.max_attendees})
                    </span>
                    <span className="flex items-center gap-1">
                      <Shield className="h-3.5 w-3.5" /> {et.visibility}
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3.5">
                  <Button size="sm" onClick={() => copyLink(et.id, url)}>
                    {copiedId === et.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy Link
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setQrItem(et)}>
                    <QrCode className="h-3.5 w-3.5" /> QR
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void generateOneTimeLink(et)}>
                    <Sparkles className="h-3.5 w-3.5" /> 1-Time Link
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void toggleActive(et)}>
                    {et.is_active ? "Pause" : "Resume"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void deleteEventType(et)} aria-label="Delete event type">
                    <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Event Type"
        description="Configure duration, buffers, notice period, booking limits & visibility."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Title *</label>
            <Input
              required
              placeholder="30 Min Hackathon Prep"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Duration (min) *</label>
              <Input
                type="number"
                min={10}
                max={480}
                required
                value={form.duration_minutes}
                onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Kind</label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as EventTypeRow["kind"] })}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="one_on_one">One-on-One</option>
                <option value="group">Group</option>
                <option value="one_time">One-Time</option>
              </select>
            </div>
          </div>
          {form.kind === "group" && (
            <div>
              <label className="mb-1 block text-xs font-semibold">Max attendees</label>
              <Input
                type="number"
                min={2}
                max={200}
                value={form.max_attendees}
                onChange={(e) => setForm({ ...form, max_attendees: Number(e.target.value) })}
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold">Location / Meet Link</label>
            <Input
              value={form.location_value}
              onChange={(e) => setForm({ ...form, location_value: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Buffer (min)</label>
              <Input
                type="number"
                min={0}
                value={form.buffer_after_min}
                onChange={(e) => setForm({ ...form, buffer_after_min: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Notice (min)</label>
              <Input
                type="number"
                min={0}
                value={form.min_notice_min}
                onChange={(e) => setForm({ ...form, min_notice_min: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Daily limit</label>
              <Input
                type="number"
                min={1}
                placeholder="∞"
                value={form.daily_limit}
                onChange={(e) => setForm({ ...form, daily_limit: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Visibility</label>
              <select
                value={form.visibility}
                onChange={(e) => setForm({ ...form, visibility: e.target.value as EventTypeRow["visibility"] })}
                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="public">Public</option>
                <option value="private">Private (token only)</option>
                <option value="unlisted">Unlisted</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Color Accent</label>
              <div className="flex h-10 items-center gap-2">
                {["#0D9488", "#EA580C", "#2563EB", "#7C3AED", "#059669"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                      form.color === c ? "border-[var(--text)] scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description</label>
            <Textarea
              placeholder="What should invitees prepare before joining?"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Event Type</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrItem)}
        onClose={() => setQrItem(null)}
        title={qrItem?.title || "Share QR"}
        description="Scan with any phone camera to open your live SRM-aware booking page."
      >
        {qrItem && (
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <QRCodeSVG value={getPublicUrl(qrItem.slug)} size={196} />
            </div>
            <p className="break-all text-center font-mono-tabular text-xs text-[var(--text-muted)]">
              {getPublicUrl(qrItem.slug)}
            </p>
            <Button onClick={() => copyLink("qr-copy", getPublicUrl(qrItem.slug))}>
              <Copy className="h-4 w-4" /> Copy Booking URL
            </Button>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
