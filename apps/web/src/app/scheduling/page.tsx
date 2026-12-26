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
import { cn } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Textarea } from "@/components/ui";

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

const COLORS = [["Apricot", "#e6bda3"], ["Sand", "#d9c899"], ["Mint", "#a3c9b8"], ["Sky", "#a6c0d6"], ["Pink", "#d3aec6"]] as const;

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
    location_value: "SRM KTR, Java Green / Meet",
    buffer_after_min: 10,
    min_notice_min: 60,
    daily_limit: "",
    visibility: "public" as EventTypeRow["visibility"],
    color: "#e6bda3",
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
      toast("Could not create it", "error", error.message);
      return;
    }
    toast("Meeting type created", "success");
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
    toast("Removed", "info");
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        title="Booking links"
        subtitle="Send a link. People pick a time when you are free."
        actions={
          <>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              New meeting type
            </Button>
          </>
        }
      />

      {profile && (
        <Card className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Everything you offer, on one page</p>
            <p className="mt-1 text-xl break-all sm:text-2xl">/u/{profile.handle}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <a href={`/u/${profile.handle}`} target="_blank" rel="noreferrer">
                Open <ExternalLink />
              </a>
            </Button>
            <Button onClick={() => copyLink("hub", `${window.location.origin}/u/${profile.handle}`)}>
              {copiedId === "hub" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              Copy
            </Button>
          </div>
        </Card>
      )}

      {oneTimeUrl && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 border-(--accent)/40">
          <span className="min-w-0 text-sm break-all">
            This link works once: {oneTimeUrl}
          </span>
          <Button size="sm" variant="default" onClick={() => copyLink("otl", oneTimeUrl)}>
            Copy again
          </Button>
        </Card>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Link2 className="size-6" />}
          title="No meeting types yet"
          description="Make one, like a 15 minute doubt session, and share its link."
          action={<Button onClick={() => setCreateOpen(true)}><Plus className="size-4" /> Create meeting type</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((et) => {
            const url = getPublicUrl(et.slug);
            return (
              <Card key={et.id} style={{ "--hue": et.color } as React.CSSProperties} className={cn("flex flex-col justify-between", et.is_active && "tint")}>
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 text-2xl break-words">{et.title}</h2>
                    <Badge variant={et.is_active ? "success" : "outline"}>
                      {et.is_active ? "Active" : "Paused"}
                    </Badge>
                  </div>
                  {et.description && <p className="mt-3 leading-relaxed">{et.description}</p>}
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    {[`${et.duration_minutes} minutes`, et.location_value, et.kind === "group" ? `up to ${et.max_attendees} people` : null, et.visibility === "private" ? "one-time links only" : et.visibility === "unlisted" ? "not on your page" : null].filter(Boolean).join(", ")}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 pt-1">
                  <Button size="sm" onClick={() => copyLink(et.id, url)}>
                    {copiedId === et.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    Copy link
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setQrItem(et)}>
                    <QrCode className="size-3.5" /> QR
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void generateOneTimeLink(et)}>
                    One-time link
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void toggleActive(et)}>
                    {et.is_active ? "Pause" : "Resume"}
                  </Button>
                  <Button size="icon-sm" variant="ghost" onClick={() => void deleteEventType(et)} aria-label={`Delete ${et.title}`}>
                    <Trash2 className="size-3.5 text-destructive" />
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
        title="New meeting type"
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Title</label>
            <Input
              required
              placeholder="30 Min Hackathon Prep"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Minutes</label>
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
              <label className="mb-2 block text-sm text-muted-foreground">Kind</label>
              <Select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as EventTypeRow["kind"] })}
                
              >
                <option value="one_on_one">One person</option>
                <option value="group">Group</option>
                <option value="one_time">One time</option>
              </Select>
            </div>
          </div>
          {form.kind === "group" && (
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Most people</label>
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
            <label className="mb-2 block text-sm text-muted-foreground">Place or video link</label>
            <Input
              value={form.location_value}
              onChange={(e) => setForm({ ...form, location_value: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Gap after, min</label>
              <Input
                type="number"
                min={0}
                value={form.buffer_after_min}
                onChange={(e) => setForm({ ...form, buffer_after_min: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Notice, min</label>
              <Input
                type="number"
                min={0}
                value={form.min_notice_min}
                onChange={(e) => setForm({ ...form, min_notice_min: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Most a day</label>
              <Input
                type="number"
                min={1}
                placeholder="No limit"
                value={form.daily_limit}
                onChange={(e) => setForm({ ...form, daily_limit: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Who can see it</label>
              <Select
                value={form.visibility}
                onChange={(e) => setForm({ ...form, visibility: e.target.value as EventTypeRow["visibility"] })}
                
              >
                <option value="public">Everyone</option>
                <option value="private">One-time links only</option>
                <option value="unlisted">Not on my page</option>
              </Select>
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Colour</label>
              <div className="flex">
                {COLORS.map(([name, c]) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    aria-pressed={form.color === c}
                    aria-label={name}
                    className="flex h-12 min-w-9 flex-1 cursor-pointer items-center justify-center"
                  >
                    <span className={cn("size-7 rounded-full ring-offset-3 ring-offset-popover", form.color === c && "ring-2 ring-foreground")} style={{ backgroundColor: c }} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Description</label>
            <Textarea
              placeholder="What should people bring?"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create meeting type</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(qrItem)}
        onClose={() => setQrItem(null)}
        title={qrItem?.title || "Share QR"}
        description="Scan it with a phone camera to open the booking page."
      >
        {qrItem && (
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <QRCodeSVG value={getPublicUrl(qrItem.slug)} size={196} />
            </div>
            <p className="break-all text-center tabular-nums text-sm text-muted-foreground">
              {getPublicUrl(qrItem.slug)}
            </p>
            <Button onClick={() => copyLink("qr-copy", getPublicUrl(qrItem.slug))}>
              <Copy className="size-4" /> Copy link
            </Button>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
