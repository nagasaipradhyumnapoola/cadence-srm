"use client";

import React, { useCallback, useEffect, useMemo, useState, use } from "react";
import Link from "next/link";
import { AddToCalendar } from "@/components/add-to-calendar";
import { BookingShell } from "@/components/booking-shell";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { TimePicker, visitorZone } from "@/components/time-picker";
import { Badge, Button, Card, Modal, Skeleton, Textarea } from "@/components/ui";
import type { OpenTime } from "@/lib/booking";
import { createClient } from "@/lib/supabase/client";
import { formatIstDateTime } from "@/lib/utils";

export interface GuestBooking {
  meeting_id: string;
  manage_token: string;
  title: string;
  host_name: string;
  handle: string;
  slug: string | null;
  starts_at: string;
  ends_at: string;
  location: string | null;
  status: string;
  reason: string | null;
  cancelled_by: "host" | "guest" | null;
  can_cancel: boolean;
  can_move: boolean;
}

const HEAD: Record<string, string> = { confirmed: "Your booking", pending: "Waiting for an answer", cancelled: "This was cancelled", declined: "They could not make it" };

/** A guest's own booking. Anyone with this link can move or cancel it, so it needs no account. */
function Manage({ token }: { token: string }) {
  const { toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [booking, setBooking] = useState<GuestBooking | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "offline">("loading");
  const [moving, setMoving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [zone, setZone] = useState(visitorZone);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_managed_booking", { p_manage: token });
    setBooking(data as GuestBooking | null);
    setState(error ? "offline" : data ? "ready" : "missing");
  }, [supabase, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(fn: "cancel_managed_booking" | "move_managed_booking", args: Record<string, unknown>, done: string) {
    setBusy(true);
    const { data, error } = await supabase.rpc(fn, { p_manage: token, ...args });
    setBusy(false);
    if (error || !data || data.error) {
      toast("Not changed", "error", data?.error ?? "Check your internet, then try again.");
      return;
    }
    setBooking(data as GuestBooking);
    setMoving(false);
    setCancelling(false);
    toast(done, "success");
  }

  if (state === "loading")
    return (
      <BookingShell>
        <Skeleton className="h-14 w-2/3" />
        <Skeleton className="mt-10 h-56" />
      </BookingShell>
    );

  if (!booking)
    return (
      <BookingShell>
        <h1 className="text-[2.75rem] break-words sm:text-7xl">{state === "missing" ? "No booking here" : "This page did not load"}</h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-muted-foreground">
          {state === "missing" ? "Check that you opened the whole link." : "Check your internet, then try again."}
        </p>
        <Button className="mt-8" onClick={() => void load()}>Try again</Button>
      </BookingShell>
    );

  const over = Date.parse(booking.ends_at) < Date.now();
  const live = booking.status === "confirmed" || booking.status === "pending";
  return (
    <BookingShell>
      <h1 className="text-[2.75rem] break-words sm:text-7xl">{live && over ? "This has passed" : (HEAD[booking.status] ?? "Your booking")}</h1>
      <Card className="mt-10 flex max-w-xl flex-col gap-3 sm:p-7">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl break-words">{booking.title}</h2>
          {booking.status === "pending" && <Badge variant="warning">Not accepted yet</Badge>}
        </div>
        <p className={live ? "text-lg" : "text-lg text-muted-foreground line-through"}>{formatIstDateTime(booking.starts_at)}</p>
        <p className="text-muted-foreground">
          With {booking.host_name}
          {booking.location ? `, ${booking.location}` : ""}
        </p>
        {booking.reason && <p className="leading-relaxed">{booking.cancelled_by === "guest" ? "You wrote: " : "They wrote: "}{booking.reason}</p>}
        {booking.status === "confirmed" && !over && (
          <div className="mt-3">
            <AddToCalendar id={booking.meeting_id} title={`${booking.title} with ${booking.host_name}`} location={booking.location ?? ""} startsAt={booking.starts_at} endsAt={booking.ends_at} />
          </div>
        )}
      </Card>

      {booking.can_cancel && !moving && (
        <div className="mt-8 flex flex-wrap gap-2">
          {booking.can_move && booking.slug && <Button onClick={() => setMoving(true)}>Pick another time</Button>}
          <Button variant="outline" onClick={() => setCancelling(true)}>Cancel booking</Button>
        </div>
      )}
      {(!live || over) && (
        <Button className="mt-8" asChild>
          <Link href={`/u/${booking.handle}`}>Book again</Link>
        </Button>
      )}

      {moving && booking.slug && (
        <section className="mt-12">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl">Pick another time</h2>
            <Button variant="ghost" onClick={() => setMoving(false)}>Keep the old time</Button>
          </div>
          <fieldset disabled={busy} className="min-w-0">
            <TimePicker
              handle={booking.handle}
              slug={booking.slug}
              manage={token}
              zone={zone}
              onZone={setZone}
              onPick={(t: OpenTime) => void change("move_managed_booking", { p_starts_at: t.starts_at }, `Moved to ${formatIstDateTime(t.starts_at)}`)}
            />
          </fieldset>
        </section>
      )}

      <Modal open={cancelling} onClose={() => setCancelling(false)} title="Cancel this booking?" description={`${booking.host_name} will be told.`}>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            Why, if you want to say
            <Textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelling(false)}>Keep it</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void change("cancel_managed_booking", { p_reason: reason }, "Booking cancelled")}>
              Cancel booking
            </Button>
          </div>
        </div>
      </Modal>
    </BookingShell>
  );
}

export default function ManageBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <InBrowser>
      <Manage token={token} />
    </InBrowser>
  );
}
