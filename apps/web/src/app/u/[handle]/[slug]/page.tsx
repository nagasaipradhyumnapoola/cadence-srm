"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Calendar, CheckCircle2, Clock, MapPin, Download, AlertTriangle } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { Button, Card, Badge, Input, Textarea } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";
import { formatIstDateTime } from "@/lib/utils";
import { generateIcsEvent } from "@/lib/ics";

interface SlotItem {
  starts_at: string;
  ends_at: string;
  local_start: string;
  local_end: string;
  status: "free" | "busy" | "unknown";
  reasons: string[];
}

export default function BookEventTypePage({
  params,
}: {
  params: Promise<{ handle: string; slug: string }>;
}) {
  const { handle, slug } = use(params);
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [dateIso, setDateIso] = useState(() => {
    const d = new Date(Date.parse(`${getTodayIsoIST()}T00:00:00+05:30`) + 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [data, setData] = useState<{
    profile: { full_name: string; handle: string; pet_theme: string };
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
        setError(json.error || "Could not book slot");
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
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <PipAvatar mood="happy" size={76} />
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> Confirmed & locked
          </div>
          <h1 className="mt-3 text-2xl font-extrabold">{confirmed.title}</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">with {confirmed.host_name}</p>
          <div className="mt-5 space-y-2 rounded-2xl bg-[var(--bg)] p-4 text-left text-xs">
            <p className="flex items-center gap-2 font-semibold">
              <Calendar className="h-4 w-4 text-[var(--primary)]" /> {formatIstDateTime(confirmed.starts_at)}
            </p>
            <p className="flex items-center gap-2 text-[var(--text-muted)]">
              <MapPin className="h-4 w-4" /> {confirmed.location}
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={downloadIcs}>
              <Download className="h-4 w-4" /> Download .ics Calendar Invite
            </Button>
            <Link href={`/u/${handle}`}>
              <Button variant="outline" className="w-full">Book another time</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const slots = data?.availability?.slots ?? [];
  const freeSlots = slots.filter((s) => s.status === "free");
  const unknownSlots = slots.filter((s) => s.status === "unknown");

  return (
    <div className="min-h-dvh bg-[var(--bg)] px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <Link href={`/u/${handle}`} className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to @{handle}
        </Link>

        <div className="grid gap-6 md:grid-cols-12">
          <Card className="p-6 md:col-span-5">
            <PipAvatar mood="idle" theme={data?.profile?.pet_theme || "teal"} size={56} />
            <p className="mt-3 font-mono-tabular text-xs font-semibold text-[var(--primary)]">
              {data?.profile?.full_name || `@${handle}`}
            </p>
            <h1 className="mt-1 text-xl font-extrabold">{data?.selected_event_type?.title || slug}</h1>
            <p className="mt-2 text-sm text-[var(--text-muted)]">{data?.selected_event_type?.description}</p>
            <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--text-muted)]">
              <p className="flex items-center gap-2 font-mono-tabular">
                <Clock className="h-4 w-4 text-[var(--primary)]" /> {data?.selected_event_type?.duration_minutes ?? "—"} min
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[var(--primary)]" /> {data?.selected_event_type?.location_value ?? "SRM KTR"}
              </p>
              {data?.availability?.dayOrder && (
                <Badge tone="amber">SRM Day Order {data.availability.dayOrder}</Badge>
              )}
              {data && !data.academic_timetable_connected && (
                <div className="mt-2 flex items-start gap-2 rounded-xl border border-dashed border-[var(--unknown)]/50 p-2.5 text-[11px]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                  <span>Host academic timetable isn&apos;t connected yet — teaching hours (08:00–18:10) are marked Unknown rather than assumed free.</span>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6 md:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">Select a date & time (IST)</h2>
              <Input
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="w-44"
              />
            </div>

            {error && (
              <div role="alert" className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {loading ? (
              <p className="py-10 text-center text-sm text-[var(--text-muted)]">Checking live availability...</p>
            ) : !selectedSlot ? (
              <div className="mt-4 space-y-4">
                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                    Confirmed Free ({freeSlots.length})
                  </p>
                  {freeSlots.length === 0 ? (
                    <p className="rounded-xl bg-[var(--surface-muted)] p-4 text-xs text-[var(--text-muted)]">
                      No confirmed free slots on this date. Try another day!
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {freeSlots.map((slot) => (
                        <button
                          key={slot.starts_at}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          className="cursor-pointer rounded-xl border border-[var(--primary)]/40 bg-[var(--surface)] py-2.5 font-mono-tabular text-xs font-bold text-[var(--primary)] transition-all hover:bg-[var(--primary)] hover:text-white dark:hover:text-[#042f2e]"
                        >
                          {slot.local_start}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {unknownSlots.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                      Unknown (unverified academic hours — {unknownSlots.length})
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {unknownSlots.slice(0, 8).map((slot) => (
                        <div
                          key={slot.starts_at}
                          className="unknown-hatch rounded-xl border border-dashed border-[var(--unknown)]/50 py-2 text-center font-mono-tabular text-[11px] text-[var(--text-muted)]"
                          title="Host timetable missing — cannot confirm availability"
                        >
                          {slot.local_start}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={confirmBooking} className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-xl bg-[var(--primary-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--primary)]">
                  <span>Selected: {dateIso} · {selectedSlot.local_start}–{selectedSlot.local_end} IST</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSlot(null)}
                    className="cursor-pointer underline"
                  >
                    Change
                  </button>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Your name *</label>
                  <Input required value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Aarav Sharma" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Your email (optional)</label>
                  <Input type="email" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} placeholder="aarav@srmist.edu.in" />
                </div>
                {(data?.selected_event_type?.invitee_questions ?? []).map((q) => (
                  <div key={q.id}>
                    <label className="mb-1 block text-xs font-semibold">
                      {q.label} {q.required ? "*" : ""}
                    </label>
                    <Input
                      required={q.required}
                      value={answers[q.id] ?? ""}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    />
                  </div>
                ))}
                <div>
                  <label className="mb-1 block text-xs font-semibold">Agenda / Notes</label>
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What should we cover?" />
                </div>
                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? "Confirming atomically..." : "Confirm Booking"}
                </Button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
