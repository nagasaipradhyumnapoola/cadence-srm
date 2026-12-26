"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AddToCalendar } from "@/components/add-to-calendar";
import { BookingShell } from "@/components/booking-shell";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { Stats } from "@/components/poster";
import { TimePicker, clockIn, visitorZone, zoneName } from "@/components/time-picker";
import { Button, Card, Input, Skeleton, Textarea } from "@/components/ui";
import type { BookingType, OpenTime } from "@/lib/booking";
import { formatDay, formatIstDateTime } from "@/lib/utils";

interface Booked {
  meeting_id: string;
  manage_token?: string;
  status?: string;
  emailed?: boolean;
  title: string;
  host_name: string;
  starts_at: string;
  ends_at: string;
  location: string;
}

function Booking({ handle, slug }: { handle: string; slug: string }) {
  const token = useSearchParams().get("token") || "";
  const { user, profile, toast } = useApp();
  const [page, setPage] = useState<{ profile: { full_name: string }; selected_event_type: BookingType } | null>(null);
  const [broken, setBroken] = useState<"gone" | "offline" | null>(null);
  const [zone, setZone] = useState(visitorZone);
  const [time, setTime] = useState<OpenTime | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booked | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams({ slug });
    if (token) qs.set("token", token);
    fetch(`/api/v1/public/booking/${encodeURIComponent(handle)}?${qs}`)
      .then(async (r) => (r.ok ? setPage(await r.json()) : setBroken(r.status === 404 ? "gone" : "offline")))
      .catch(() => setBroken("offline"));
  }, [handle, slug, token]);

  const guestName = name ?? profile?.full_name ?? "";
  const guestEmail = email ?? user?.email ?? "";

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!time) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle, slug, starts_at: time.starts_at, guest_name: guestName, guest_email: guestEmail, notes, answers, token: token || undefined }),
      });
      const json = await res.json();
      if (res.ok) setBooked(json);
      else setError(json.error || "That time could not be booked. Pick another.");
    } catch {
      setError("No connection. Check your internet, then try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (booked) {
    const waiting = booked.status === "pending";
    const manage = booked.manage_token ? `${window.location.origin}/m/${booked.manage_token}` : null;
    return (
      <BookingShell>
        <h1 className="text-4xl sm:text-6xl">{waiting ? "Request sent" : "You are booked"}</h1>
        {waiting && <p className="mt-4 max-w-xl text-lg leading-relaxed">{booked.host_name} has to accept first. The time is held for you until then.</p>}
        <Card className="mt-10 flex max-w-xl flex-col gap-3 sm:p-7">
          <h2 className="text-2xl break-words">{booked.title}</h2>
          <p className="text-lg">{formatIstDateTime(booked.starts_at)}</p>
          <p className="text-muted-foreground">
            With {booked.host_name}, {booked.location}
          </p>
          {!waiting && (
            <div className="mt-3">
              <AddToCalendar id={booked.meeting_id} title={`${booked.title} with ${booked.host_name}`} location={booked.location} startsAt={booked.starts_at} endsAt={booked.ends_at} />
            </div>
          )}
        </Card>
        {manage && (
          <div className="mt-8 max-w-xl">
            <h2 className="text-xl">Need to change it later?</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">
              {booked.emailed ? "We emailed you this link too." : "Keep this link."} It lets you move or cancel, without an account.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  void navigator.clipboard?.writeText(manage);
                  toast("Link copied", "success");
                }}
              >
                Copy my link
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/m/${booked.manage_token}`}>Open it</Link>
              </Button>
            </div>
          </div>
        )}
      </BookingShell>
    );
  }

  if (broken)
    return (
      <BookingShell>
        <h1 className="text-4xl">{broken === "gone" ? "This link does not work" : "This page did not load"}</h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-muted-foreground">
          {broken === "gone" ? "It may have been used already, or switched off. Ask for a new one." : "Check your internet, then try again."}
        </p>
        {broken === "gone" ? (
          <Button className="mt-8" asChild>
            <Link href={`/u/${handle}`}>See other times</Link>
          </Button>
        ) : (
          <Button className="mt-8" onClick={() => window.location.reload()}>Try again</Button>
        )}
      </BookingShell>
    );

  const type = page?.selected_event_type;
  const day = time && new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(time.starts_at));

  return (
    <BookingShell>
      <Link href={`/u/${handle}`} className="-ml-1 inline-flex h-11 items-center gap-2 px-1 text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" /> {page?.profile.full_name || handle}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0">
          <h1 className="mt-1 text-4xl break-words sm:text-5xl">{type?.title ?? "Pick a time"}</h1>
          {type?.description && <p className="mt-2 max-w-xl leading-relaxed">{type.description}</p>}
        </div>
      {type && (
        <Stats
          className="w-full lg:w-auto lg:min-w-md lg:max-w-xl [&_dd]:text-lg sm:[&_dd]:text-xl"
          items={[
            { label: "Length", value: type.duration_minutes, unit: "min" },
            ...(type.location_value ? [{ label: "Where", value: type.location_value }] : []),
            ...(type.requires_approval ? [{ label: "After you ask", value: "They reply" }] : []),
          ]}
        />
      )}
      </div>

      {!type ? (
        <Skeleton className="mt-12 h-80" />
      ) : !time ? (
        <div className="mt-6">
          <TimePicker handle={handle} slug={slug} token={token || undefined} zone={zone} onZone={setZone} onPick={setTime} />
        </div>
      ) : (
        <form onSubmit={confirm} className="mt-10 flex max-w-xl flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-full sunlit py-2.5 pr-3 pl-6 text-primary-foreground">
            <p className="text-lg">
              {formatDay(day!)}, {clockIn(time.starts_at, zone)} to {clockIn(time.ends_at, zone)}
              {zone !== "Asia/Kolkata" && ` in ${zoneName(zone)}`}
            </p>
            <Button
              type="button"
              variant="ghost"
              className="hover:bg-black/10 hover:text-primary-foreground"
              onClick={() => {
                setTime(null);
                setError(null);
              }}
            >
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
            <Input required minLength={2} maxLength={120} autoComplete="name" value={guestName} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            Your email, if you want it on the meeting
            <Input type="email" autoComplete="email" value={guestEmail} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {(type.invitee_questions ?? []).map((q) => (
            <label key={q.id} className="flex flex-col gap-2 text-sm text-muted-foreground">
              {q.label}
              {!q.required && " (if you like)"}
              <Input required={q.required} maxLength={1000} value={answers[q.id] ?? ""} onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))} />
            </label>
          ))}
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            What is it about?
            <Textarea maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? "Booking" : type.requires_approval ? "Ask for this time" : "Book this time"}
          </Button>
        </form>
      )}
    </BookingShell>
  );
}

export default function BookEventTypePage({ params }: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = use(params);
  return (
    <InBrowser>
      <Booking handle={handle} slug={slug} />
    </InBrowser>
  );
}
