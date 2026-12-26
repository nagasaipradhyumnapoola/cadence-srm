"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { BookingShell } from "@/components/booking-shell";
import { Button, Card, Chips, Input, Skeleton, Textarea } from "@/components/ui";
import { formatClock, formatIstDateTime } from "@/lib/utils";
import { generateIcsEvent } from "@/lib/ics";

interface SlotItem {
  starts_at: string;
  ends_at: string;
  local_start: string;
  local_end: string;
  status: "free" | "busy" | "unknown";
  reasons: string[];
}

/** "Mon 4 Jan" for a YYYY-MM-DD date. */
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");

export default function BookEventTypePage({
  params,
}: {
  params: Promise<{ handle: string; slug: string }>;
}) {
  const { handle, slug } = use(params);
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [dateIso, setDateIso] = useState(() => getTodayIsoIST(new Date(Date.now() + 86400000)));
  const today = getTodayIsoIST();
  const days = Array.from({ length: 10 }, (_, i) => getTodayIsoIST(new Date(Date.now() + i * 86400000)));
  const [data, setData] = useState<{
    profile: { full_name: string; handle: string };
    selected_event_type: {
      title: string;
      description: string;
      duration_minutes: number;
      location_value: string;
      invitee_questions: Array<{ id: string; label: string; required: boolean }>;
    };
    academic_timetable_connected: boolean;
    availability: { dayOrder: number | null; academicStatus: string; slots: SlotItem[] };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    meeting_id: string;
    title: string;
    host_name: string;
    starts_at: string;
    ends_at: string;
    location: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    setSelectedSlot(null);
    const qs = new URLSearchParams({ slug, date: dateIso });
    if (token) qs.set("token", token);
    fetch(`/api/v1/public/booking/${encodeURIComponent(handle)}?${qs}`)
      .then(async (r) => {
        if (!r.ok) {
          setError("This booking link is unavailable or expired.");
          return;
        }
        const json = await r.json();
        setData(json);
        setError(null);
      })
      .finally(() => setLoading(false));
  }, [handle, slug, dateIso, token]);

  async function confirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlot) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle,
          slug,
          starts_at: selectedSlot.starts_at,
          guest_name: guestName,
          guest_email: guestEmail,
          notes,
          answers,
          token: token || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.replace(" — ", ". ") || "That time could not be booked. Pick another.");
        return;
      }
      setConfirmed(json);
    } finally {
      setSubmitting(false);
    }
  }

  function downloadIcs() {
    if (!confirmed) return;
    const ics = generateIcsEvent({
      uid: confirmed.meeting_id,
      title: `${confirmed.title} with ${confirmed.host_name}`,
      location: confirmed.location,
      startsAt: confirmed.starts_at,
      endsAt: confirmed.ends_at,
    });
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cadence-${slug}.ics`;
    a.click();
  }

  if (confirmed) {
    return (
      <BookingShell>
        <h1 className="text-4xl sm:text-6xl">You are booked</h1>
        <Card className="mt-10 flex max-w-xl flex-col gap-3 sm:p-7">
          <h2 className="text-2xl break-words">{confirmed.title}</h2>
          <p className="text-lg">{formatIstDateTime(confirmed.starts_at)}</p>
          <p className="text-muted-foreground">
            With {confirmed.host_name}, {confirmed.location}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={downloadIcs}>
              <Download /> Save to my calendar
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/u/${handle}`}>Book another time</Link>
            </Button>
          </div>
        </Card>
      </BookingShell>
    );
  }

  const type = data?.selected_event_type;
  if (!data && error)
    return (
      <BookingShell>
        <h1 className="text-4xl">This link does not work</h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-muted-foreground">It may have been used already, or switched off. Ask for a new one.</p>
        <Button className="mt-8" asChild>
          <Link href={`/u/${handle}`}>See other times</Link>
        </Button>
      </BookingShell>
    );

  const slots = data?.availability?.slots ?? [];
  const freeSlots = slots.filter((s) => s.status === "free");
  const unknown = slots.some((s) => s.status === "unknown");

  return (
    <BookingShell>
      <Link href={`/u/${handle}`} className="-ml-1 inline-flex h-11 items-center gap-2 px-1 text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" /> {data?.profile?.full_name || handle}
      </Link>
      <h1 className="mt-2 text-3xl break-words sm:text-5xl">{type?.title ?? "Pick a time"}</h1>
      {type?.description && <p className="mt-4 max-w-xl text-lg leading-relaxed">{type.description}</p>}
      {type && (
        <p className="mt-3 text-muted-foreground">
          {type.duration_minutes} minutes, {type.location_value}
        </p>
      )}

      {!selectedSlot ? (
        <>
          <h2 className="mt-12 text-2xl">Pick a day</h2>
          <Chips
            label="Day"
            className="mt-3"
            value={dateIso}
            onChange={setDateIso}
            options={days.map((d) => ({ value: d, label: dayLabel(d) }))}
          />
          <label className="mt-3 flex w-fit items-center gap-3 text-sm text-muted-foreground">
            Another day
            <Input type="date" min={today} value={dateIso} onChange={(e) => e.target.value && setDateIso(e.target.value)} className="w-auto" />
          </label>

          <h2 className="mt-10 text-2xl">Pick a time</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {dayLabel(dateIso)}
            {data?.availability?.dayOrder ? `, day order ${data.availability.dayOrder}` : ""}. Times are in India.
          </p>
          {loading ? (
            <Skeleton className="mt-4 h-40" />
          ) : (
            <>
              {freeSlots.length > 0 ? (
                <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {freeSlots.map((slot) => (
                    <Button key={slot.starts_at} variant="outline" size="lg" className="px-2" onClick={() => setSelectedSlot(slot)}>
                      {formatClock(slot.local_start)}
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-2xl bg-card/60 p-6 text-muted-foreground">No free times on this day. Try the next one.</p>
              )}
              {unknown && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Class hours are left out, because their timetable is not in Cadence yet.</p>}
            </>
          )}
        </>
      ) : (
        <form onSubmit={confirmBooking} className="mt-10 flex max-w-xl flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl sunlit py-4 pr-4 pl-6 text-primary-foreground">
            <p className="text-lg">
              {dayLabel(dateIso)}, {formatClock(selectedSlot.local_start)} to {formatClock(selectedSlot.local_end)}
            </p>
            <Button type="button" variant="ghost" className="hover:bg-black/10 hover:text-primary-foreground" onClick={() => setSelectedSlot(null)}>
              Change
            </Button>
          </div>
          {error && (
            <p role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-destructive">
              {error}
            </p>
          )}
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            Your name
            <Input required autoComplete="name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            Your email, if you want it on the meeting
            <Input type="email" autoComplete="email" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} />
          </label>
          {(type?.invitee_questions ?? []).map((q) => (
            <label key={q.id} className="flex flex-col gap-2 text-sm text-muted-foreground">
              {q.label}
              <Input required={q.required} value={answers[q.id] ?? ""} onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))} />
            </label>
          ))}
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            What is it about?
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? "Booking" : "Book this time"}
          </Button>
        </form>
      )}
    </BookingShell>
  );
}
