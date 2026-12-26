"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, CalendarPlus, Check, Copy, Mail, MoreHorizontal, Plus, StickyNote, UserX, Users, Vote, X } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import type { GuestBooking } from "@/app/m/[token]/page";
import { AppShell } from "@/components/app-shell";
import { Polls } from "@/components/polls";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card, Chips, EmptyState, Input, Modal, PageHeader, Section, Skeleton, Textarea } from "@/components/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { hue } from "@/lib/hue";
import { cn, formatClock, formatIstDateTime, istDate, meetingName } from "@/lib/utils";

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
  invitee_answers: Record<string, string> | null;
  cancellation_reason: string | null;
  /** These three are missing until the database has the booking update. */
  manage_token?: string;
  cancelled_by?: "host" | "guest" | null;
  no_show?: boolean;
}

type Change = { action: "confirm" } | { action: "decline" | "cancel"; reason: string } | { action: "move"; starts_at: string } | { action: "no_show"; value: boolean };

const STATUS: Record<string, string> = { pending: "Waiting for you", confirmed: "Confirmed", cancelled: "Cancelled", declined: "Declined" };

export default function MeetingsPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const [rows, setRows] = useState<MeetingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<MeetingRow | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [ending, setEnding] = useState<{ meeting: MeetingRow; action: "cancel" | "decline" } | null>(null);
  const [reason, setReason] = useState("");
  const [moving, setMoving] = useState<MeetingRow | null>(null);
  const [moveTo, setMoveTo] = useState({ date: "", start: "" });
  const [busy, setBusy] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [mine, setMine] = useState<GuestBooking[]>([]);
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
    const booked = await supabase.rpc("my_bookings");
    setMine(Array.isArray(booked.data) ? (booked.data as GuestBooking[]) : []);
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
    if (tab === "past") return m.status !== "cancelled" && m.status !== "declined" && Date.parse(m.ends_at) < now;
    return m.status !== "cancelled" && m.status !== "declined" && Date.parse(m.ends_at) >= now;
  });

  const withOthers = tab === "upcoming" ? mine.filter((b) => Date.parse(b.ends_at) > now && b.status !== "declined") : [];

  async function change(m: MeetingRow, body: Change, done: string) {
    setBusy(true);
    const res = await fetch(`/api/v1/meetings/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast("Not changed", "error", json?.error ?? "Check your connection and try again.");
      return;
    }
    toast(done, "success", json.emailed ? `${m.guest_name ?? "Your guest"} got an email.` : undefined);
    setEnding(null);
    setMoving(null);
    setReason("");
    void load();
  }

  const guestLink = (m: MeetingRow) => `${window.location.origin}/m/${m.manage_token}`;
  const mailTo = (m: MeetingRow) =>
    `mailto:${m.guest_email}?subject=${encodeURIComponent(meetingName(m.title))}&body=${encodeURIComponent(`Hi ${m.guest_name ?? ""},\n\n${meetingName(m.title)}, ${formatIstDateTime(m.starts_at)}.${m.manage_token ? `\n\nSee, move or cancel it here: ${guestLink(m)}` : ""}\n`)}`;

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
            <Button variant="outline" onClick={() => setPollOpen(true)}>
              <Vote /> Ask by poll
            </Button>
            <Button variant="outline" onClick={() => setGroupOpen(true)}>
              <Users /> Find a group time
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <Plus /> Add meeting
            </Button>
          </>
        }
      />

      <Polls open={pollOpen} onOpen={() => setPollOpen(true)} onClose={() => setPollOpen(false)} onMeeting={() => void load()} />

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

      {withOthers.length > 0 && (
        <Section title="Booked with others" className="mb-10">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {withOthers.map((b) => (
                <Link key={b.meeting_id} href={`/m/${b.manage_token}`} className="press block rounded-2xl">
                  <Card>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xl break-words">{b.title}</h3>
                      {b.status !== "confirmed" && <Badge variant={b.status === "pending" ? "warning" : "destructive"}>{b.status === "pending" ? "Not accepted yet" : "Cancelled"}</Badge>}
                    </div>
                    <p className="mt-1.5 text-sm">{formatIstDateTime(b.starts_at)}</p>
                    <p className="mt-1 text-sm text-muted-foreground">With {b.host_name}. Open to move or cancel.</p>
                  </Card>
                </Link>
              ))}
          </div>
        </Section>
      )}

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : filtered.length === 0 && withOthers.length > 0 ? null : filtered.length === 0 ? (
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
                  <p className="mt-1 text-sm break-words text-muted-foreground">
                    With {m.guest_name} {m.guest_email ? `(${m.guest_email})` : ""}
                    {m.no_show ? ", did not come" : ""}
                  </p>
                )}
                {m.cancellation_reason && <p className="mt-2 text-sm leading-relaxed">{m.cancelled_by === "guest" ? `${m.guest_name} wrote` : "Reason"}: {m.cancellation_reason}</p>}
                {m.invitee_answers && Object.keys(m.invitee_answers).length > 0 && (
                  <dl className="mt-3 flex flex-col gap-2 text-sm">
                    {Object.entries(m.invitee_answers).map(([q, a]) => (
                      <div key={q}>
                        <dt className="text-muted-foreground">{q}</dt>
                        <dd className="break-words">{String(a)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {m.status === "pending" && Date.parse(m.ends_at) > now && (
                  <>
                    <Button disabled={busy} onClick={() => void change(m, { action: "confirm" }, "Accepted")}>
                      <Check /> Accept
                    </Button>
                    <Button variant="outline" onClick={() => setEnding({ meeting: m, action: "decline" })}>
                      <X /> Decline
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelected(m);
                    setNotesDraft(m.meeting_notes || "");
                  }}
                >
                  <StickyNote /> Notes
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label={`More for ${meetingName(m.title)}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-52">
                    {(m.status === "confirmed" || m.status === "pending") && tab === "upcoming" && (
                      <DropdownMenuItem
                        onSelect={() => {
                          setMoving(m);
                          setMoveTo({ date: istDate(m.starts_at), start: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date(m.starts_at)) });
                        }}
                      >
                        <CalendarClock /> Move
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem asChild>
                      <a href={`/api/v1/meetings/${m.id}/ics`}><CalendarPlus /> Calendar file</a>
                    </DropdownMenuItem>
                    {m.guest_email && (
                      <DropdownMenuItem asChild>
                        <a href={mailTo(m)}><Mail /> Email {m.guest_name}</a>
                      </DropdownMenuItem>
                    )}
                    {m.manage_token && m.guest_name && tab === "upcoming" && (
                      <DropdownMenuItem
                        onSelect={() => {
                          void navigator.clipboard?.writeText(guestLink(m));
                          toast("Guest link copied", "success", "They can move or cancel with it.");
                        }}
                      >
                        <Copy /> Copy guest link
                      </DropdownMenuItem>
                    )}
                    {tab === "past" && m.no_show !== undefined && m.guest_name && (
                      <DropdownMenuItem onSelect={() => void change(m, { action: "no_show", value: !m.no_show }, "Saved")}>
                        <UserX /> {m.no_show ? "They did come" : "Did not come"}
                      </DropdownMenuItem>
                    )}
                    {m.status === "confirmed" && tab === "upcoming" && (
                      <DropdownMenuItem variant="destructive" onSelect={() => setEnding({ meeting: m, action: "cancel" })}>
                        <X /> Cancel meeting
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(ending)}
        onClose={() => setEnding(null)}
        title={ending?.action === "decline" ? "Decline this request?" : "Cancel this meeting?"}
        description={ending ? `${meetingName(ending.meeting.title)}, ${formatIstDateTime(ending.meeting.starts_at)}` : undefined}
      >
        {ending && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-sm text-muted-foreground">
              Why, if you want to say. Your guest can read this.
              <Textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setEnding(null)}>Keep it</Button>
              <Button variant="destructive" disabled={busy} onClick={() => void change(ending.meeting, { action: ending.action, reason }, ending.action === "cancel" ? "Meeting cancelled" : "Declined")}>
                {ending.action === "cancel" ? "Cancel meeting" : "Decline"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(moving)} onClose={() => setMoving(null)} title="Move this meeting" description={moving ? `${meetingName(moving.title)} is on ${formatIstDateTime(moving.starts_at)}` : undefined}>
        {moving && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void change(moving, { action: "move", starts_at: new Date(`${moveTo.date}T${moveTo.start}:00+05:30`).toISOString() }, "Meeting moved");
            }}
            className="flex flex-col gap-4"
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2 text-sm text-muted-foreground">
                New date
                <Input type="date" required min={getTodayIsoIST()} value={moveTo.date} onChange={(e) => setMoveTo({ ...moveTo, date: e.target.value })} />
              </label>
              <label className="flex flex-col gap-2 text-sm text-muted-foreground">
                Starts
                <Input type="time" required value={moveTo.start} onChange={(e) => setMoveTo({ ...moveTo, start: e.target.value })} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMoving(null)}>Keep the old time</Button>
              <Button type="submit" disabled={busy}>Move meeting</Button>
            </div>
          </form>
        )}
      </Modal>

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
                  <Button
                    key={s.starts_at}
                    type="button"
                    variant="outline"
                    className="px-2"
                    aria-label={`Add a meeting at ${formatClock(s.local_start)}`}
                    onClick={() => {
                      const others = groupResult.participants.filter((p) => p.found && p.handle !== profile?.handle);
                      setNewMtg({ ...newMtg, date: groupDate, start: s.local_start, duration: 45, title: newMtg.title || "Group meeting", guest_name: others.map((p) => p.name ?? p.handle).join(", ").slice(0, 120) });
                      setGroupOpen(false);
                      setNewOpen(true);
                    }}
                  >
                    {formatClock(s.local_start)}
                  </Button>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
