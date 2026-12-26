"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, X, Users, Plus, StickyNote } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card, Chips, EmptyState, Input, Modal, PageHeader, Skeleton, Textarea } from "@/components/ui";
import { hue } from "@/lib/hue";
import { cn, formatClock, formatIstDateTime, meetingName } from "@/lib/utils";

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

const STATUS: Record<string, string> = { pending: "Waiting for you", confirmed: "Confirmed", cancelled: "Cancelled" };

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
    location: "SRM KTR, Java Green",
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
    toast("Meeting added", "success");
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
        subtitle="What is booked, and when everyone is free."
        actions={
          <>
            <Button variant="outline" onClick={() => setGroupOpen(true)}>
              <Users /> Find a group time
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> Add meeting
            </Button>
          </>
        }
      />

      <Chips
        label="Which meetings"
        className="mb-6"
        value={tab}
        onChange={setTab}
        options={[
          { value: "upcoming", label: "Upcoming" },
          { value: "past", label: "Past" },
          { value: "cancelled", label: "Cancelled" },
        ]}
      />

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-6" />}
          title={`No ${tab} meetings`}
          description="Share your booking link, or add a meeting yourself."
          action={<Button onClick={() => setNewOpen(true)}><Plus /> Add meeting</Button>}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((m) => (
            <Card key={m.id} style={hue(m.title.split(" · ")[0])} className={cn("flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between", m.status !== "cancelled" && tab === "upcoming" && "tint")}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl break-words">{meetingName(m.title)}</h2>
                  <Badge variant={m.status === "confirmed" ? "success" : m.status === "pending" ? "warning" : "destructive"}>
                    {STATUS[m.status] ?? m.status}
                  </Badge>
                </div>
                <p className="mt-1.5 text-sm">
                  {formatIstDateTime(m.starts_at)}, {m.location || "SRM KTR"}
                </p>
                {m.guest_name && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    With {m.guest_name} {m.guest_email ? `(${m.guest_email})` : ""}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" asChild>
                  <a href={`/api/v1/meetings/${m.id}/ics`}>Calendar file</a>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSelected(m);
                    setNotesDraft(m.meeting_notes || "");
                  }}
                >
                  <StickyNote className="size-3.5" /> Notes
                </Button>
                {m.status === "pending" && (
                  <Button size="sm" onClick={() => void updateStatus(m.id, "confirmed")}>
                    <Check className="size-3.5" /> Accept
                  </Button>
                )}
                {m.status !== "cancelled" && tab === "upcoming" && (
                  <Button size="sm" variant="ghost" onClick={() => void updateStatus(m.id, "cancelled")}>
                    <X className="size-3.5 text-destructive" /> Cancel
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Add a meeting" description="Times that overlap another booking are refused.">
        <form onSubmit={createMeeting} className="flex flex-col gap-4">
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Title</label>
            <Input required value={newMtg.title} onChange={(e) => setNewMtg({ ...newMtg, title: e.target.value })} placeholder="Project Review" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Who with</label>
              <Input value={newMtg.guest_name} onChange={(e) => setNewMtg({ ...newMtg, guest_name: e.target.value })} placeholder="Classmate or teammate" />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Their email</label>
              <Input type="email" value={newMtg.guest_email} onChange={(e) => setNewMtg({ ...newMtg, guest_email: e.target.value })} placeholder="name@srmist.edu.in" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Date</label>
              <Input type="date" value={newMtg.date} onChange={(e) => setNewMtg({ ...newMtg, date: e.target.value })} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Starts</label>
              <Input type="time" value={newMtg.start} onChange={(e) => setNewMtg({ ...newMtg, start: e.target.value })} />
            </div>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Minutes</label>
              <Input type="number" min={10} max={240} value={newMtg.duration} onChange={(e) => setNewMtg({ ...newMtg, duration: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Place</label>
            <Input value={newMtg.location} onChange={(e) => setNewMtg({ ...newMtg, location: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button type="submit">Add meeting</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? meetingName(selected.title) : "Meeting"}>
        {selected && (
          <div className="flex flex-col gap-4">
            <p className="text-muted-foreground">{formatIstDateTime(selected.starts_at)}</p>
            <div>
              <label className="mb-2 block text-sm text-muted-foreground">Notes</label>
              <Textarea value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} placeholder="What was decided, and what is next" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
              <Button onClick={() => void saveNotes()}>Save notes</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={groupOpen} onClose={() => setGroupOpen(false)} title="Find a group time" description="See when everyone is free, using their Cadence booking names.">
        <form onSubmit={findGroupMutual} className="flex flex-col gap-4">
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Booking names, with commas between</label>
            <Input required value={groupHandles} onChange={(e) => setGroupHandles(e.target.value)} placeholder="asha, rohit" />
          </div>
          <div>
            <label className="mb-2 block text-sm text-muted-foreground">Date</label>
            <Input type="date" value={groupDate} onChange={(e) => setGroupDate(e.target.value)} />
          </div>
          <Button type="submit" className="w-full">Find free times</Button>
        </form>
        {groupResult && (
          <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap gap-2">
              {groupResult.participants.map((p) => (
                <Badge key={p.handle} variant={p.found ? "secondary" : "destructive"}>
                  @{p.handle} {p.found ? `(${p.free_count} free)` : "not found"}
                </Badge>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {groupResult.mutual_slots.length === 0 ? (
                <p className="col-span-3 text-sm text-muted-foreground">No time works for everyone on this day.</p>
              ) : (
                groupResult.mutual_slots.map((s) => (
                  <div key={s.starts_at} className="rounded-xl bg-(--success)/12 py-2 text-center tabular-nums text-sm text-(--success)">
                    {formatClock(s.local_start)}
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
