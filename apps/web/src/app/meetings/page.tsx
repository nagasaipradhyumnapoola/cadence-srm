"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, X, Download, Users, Plus, StickyNote, RefreshCw } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, Modal, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils";

interface MeetingRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  meeting_kind: string;
  status: string;
  starts_at: string;
  ends_at: string;
  guest_name: string | null;
  guest_email: string | null;
  meeting_notes: string | null;
}

export default function MeetingsPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const [rows, setRows] = useState<MeetingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<MeetingRow | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupHandles, setGroupHandles] = useState("");
  const [groupDate, setGroupDate] = useState(getTodayIsoIST());
  const [groupResult, setGroupResult] = useState<{
    participants: Array<{ handle: string; found: boolean; name?: string; free_count?: number }>;
    mutual_slots: Array<{ local_start: string; local_end: string; starts_at: string }>;
  } | null>(null);

  const [newMtg, setNewMtg] = useState({
    title: "",
    guest_name: "",
    guest_email: "",
    date: getTodayIsoIST(),
    start: "17:00",
    duration: 30,
    location: "SRM KTR · Java Green",
  });

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from("meetings")
      .select("*")
      .eq("host_id", user.id)
      .order("starts_at", { ascending: tab !== "past" });
    if (error) toast("Meetings did not load", "error", "Check your connection and try again.");
    else setRows((data ?? []) as MeetingRow[]);
    setLoading(false);
  }, [supabase, user, tab, toast]);

  useEffect(() => {
    if (!user) return;
    void load();
    const channel = supabase
      .channel(`meetings-page-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "meetings", filter: `host_id=eq.${user.id}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load, supabase, user]);

  const now = Date.now();
  const filtered = rows.filter((m) => {
    if (tab === "cancelled") return m.status === "cancelled" || m.status === "declined";
    if (tab === "past") return m.status !== "cancelled" && Date.parse(m.ends_at) < now;
    return m.status !== "cancelled" && m.status !== "declined" && Date.parse(m.ends_at) >= now;
  });

  async function updateStatus(id: string, status: string) {
    const { error } = await supabase.from("meetings").update({ status }).eq("id", id);
    if (error) {
      toast("Update failed", "error", error.message);
      return;
    }
    toast(`Meeting marked ${status}`, "success");
    setSelected(null);
    void load();
  }

  async function saveNotes() {
    if (!selected) return;
    const { error } = await supabase.from("meetings").update({ meeting_notes: notesDraft }).eq("id", selected.id);
    if (error) {
      toast("Could not save notes", "error", error.message);
      return;
    }
    toast("Meeting notes saved", "success");
    void load();
  }

  async function createMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const startsAt = new Date(`${newMtg.date}T${newMtg.start}:00+05:30`);
    const endsAt = new Date(startsAt.getTime() + newMtg.duration * 60000);
    const { error } = await supabase.from("meetings").insert({
      host_id: user.id,
      title: newMtg.title.trim(),
      guest_name: newMtg.guest_name.trim() || null,
      guest_email: newMtg.guest_email.trim() || null,
      location: newMtg.location,
      meeting_kind: "one_on_one",
      status: "confirmed",
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
    });
    if (error) {
      toast(
        error.code === "23P01" ? "That time slot is already booked." : "Could not schedule meeting",
        "error",
        error.message
      );
      return;
    }
    if (newMtg.guest_name.trim()) {
      await supabase.from("contacts").insert({
        owner_id: user.id,
        full_name: newMtg.guest_name.trim(),
        email: newMtg.guest_email.trim() || null,
        relationship_category: "classmate",
        last_interaction_at: new Date().toISOString(),
      });
    }
    toast("Meeting scheduled!", "success");
    setNewOpen(false);
    void load();
  }

  async function findGroupMutual(e: React.FormEvent) {
    e.preventDefault();
    const handles = groupHandles
      .split(",")
      .map((h) => h.trim().replace(/^@/, ""))
      .filter(Boolean);
    if (profile?.handle && !handles.includes(profile.handle)) handles.unshift(profile.handle);
    const res = await fetch("/api/v1/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: groupDate, duration: 45, handles }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast("Lookup failed", "error", json.error);
      return;
    }
    setGroupResult(json);
  }

  return (
    <AppShell>
      <PageHeader
        title="Meetings"
        subtitle="Upcoming, past, and group availability."
        actions={
          <>
            <Button variant="outline" onClick={() => setGroupOpen(true)}>
              <Users className="h-4 w-4" /> Group Finder
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" /> Schedule Meeting
            </Button>
          </>
        }
      />

      <div className="mb-5 flex gap-2 border-b border-[var(--border)] pb-2">
        {(["upcoming", "past", "cancelled"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold capitalize transition-colors ${
              tab === t
                ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title={`No ${tab} meetings`}
          description="Share your Cadence booking link or schedule a quick sync with a classmate directly."
          action={<Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Schedule Meeting</Button>}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <Card key={m.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-[var(--text)]">{m.title}</h3>
                  <Badge tone={m.status === "confirmed" ? "green" : m.status === "pending" ? "amber" : "red"}>
                    {m.status}
                  </Badge>
                </div>
                <p className="mt-1 font-mono-tabular text-xs text-[var(--primary)]">
                  {formatIstDateTime(m.starts_at)} · {m.location || "SRM KTR"}
                </p>
                {m.guest_name && (
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    With {m.guest_name} {m.guest_email ? `(${m.guest_email})` : ""}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a href={`/api/v1/meetings/${m.id}/ics`}>
                  <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5" /> .ics</Button>
                </a>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSelected(m);
                    setNotesDraft(m.meeting_notes || "");
                  }}
                >
                  <StickyNote className="h-3.5 w-3.5" /> Notes
                </Button>
                {m.status === "pending" && (
                  <Button size="sm" onClick={() => void updateStatus(m.id, "confirmed")}>
                    <Check className="h-3.5 w-3.5" /> Accept
                  </Button>
                )}
                {m.status !== "cancelled" && tab === "upcoming" && (
                  <Button size="sm" variant="ghost" onClick={() => void updateStatus(m.id, "cancelled")}>
                    <X className="h-3.5 w-3.5 text-[var(--danger)]" /> Cancel
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Schedule a Meeting" description="Overlapping bookings are automatically blocked.">
        <form onSubmit={createMeeting} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Meeting Title *</label>
            <Input required value={newMtg.title} onChange={(e) => setNewMtg({ ...newMtg, title: e.target.value })} placeholder="Project Review" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Participant Name</label>
              <Input value={newMtg.guest_name} onChange={(e) => setNewMtg({ ...newMtg, guest_name: e.target.value })} placeholder="Classmate or teammate" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Participant Email</label>
              <Input type="email" value={newMtg.guest_email} onChange={(e) => setNewMtg({ ...newMtg, guest_email: e.target.value })} placeholder="name@srmist.edu.in" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Date</label>
              <Input type="date" value={newMtg.date} onChange={(e) => setNewMtg({ ...newMtg, date: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Start (IST)</label>
              <Input type="time" value={newMtg.start} onChange={(e) => setNewMtg({ ...newMtg, start: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Minutes</label>
              <Input type="number" min={10} max={240} value={newMtg.duration} onChange={(e) => setNewMtg({ ...newMtg, duration: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Location</label>
            <Input value={newMtg.location} onChange={(e) => setNewMtg({ ...newMtg, location: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button type="submit">Confirm Meeting</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title || "Meeting Details"}>
        {selected && (
          <div className="space-y-4">
            <p className="font-mono-tabular text-xs text-[var(--primary)]">{formatIstDateTime(selected.starts_at)}</p>
            <div>
              <label className="mb-1 block text-xs font-semibold">Meeting Notes & Action Items</label>
              <Textarea value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} placeholder="Capture decisions, next steps, or links..." />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
              <Button onClick={() => void saveNotes()}>Save Notes</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={groupOpen} onClose={() => setGroupOpen(false)} title="Group Availability Finder" description="Find mutual confirmed-free slots across teammates using their Cadence handles.">
        <form onSubmit={findGroupMutual} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Teammate Handles (comma-separated)</label>
            <Input required value={groupHandles} onChange={(e) => setGroupHandles(e.target.value)} placeholder="handle1, handle2" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Date (IST)</label>
            <Input type="date" value={groupDate} onChange={(e) => setGroupDate(e.target.value)} />
          </div>
          <Button type="submit" className="w-full"><RefreshCw className="h-4 w-4" /> Find Mutual Free Slots</Button>
        </form>
        {groupResult && (
          <div className="mt-5 space-y-3 border-t border-[var(--border)] pt-4">
            <div className="flex flex-wrap gap-2">
              {groupResult.participants.map((p) => (
                <Badge key={p.handle} tone={p.found ? "teal" : "red"}>
                  @{p.handle} {p.found ? `(${p.free_count} free)` : "not found"}
                </Badge>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {groupResult.mutual_slots.length === 0 ? (
                <p className="col-span-3 text-xs text-[var(--text-muted)]">No mutual confirmed-free slots on this date.</p>
              ) : (
                groupResult.mutual_slots.map((s) => (
                  <div key={s.starts_at} className="rounded-xl bg-emerald-500/12 py-2 text-center font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {s.local_start}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
