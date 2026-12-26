"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BookingShell } from "@/components/booking-shell";
import { typeHue } from "@/lib/hue";
import { Button, Card, Skeleton, Title } from "@/components/ui";

interface PublicEventType {
  id: string;
  slug: string;
  title: string;
  description: string;
  duration_minutes: number;
  kind: string;
  max_attendees: number;
  location_value: string;
  color: string;
}

interface PublicProfile {
  handle: string;
  full_name: string;
  campus: string;
  program: string;
  department: string | null;
  bio: string | null;
}

export default function PublicProfileBookingPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = use(params);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [eventTypes, setEventTypes] = useState<PublicEventType[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    fetch(`/api/v1/public/booking/${encodeURIComponent(handle)}`)
      .then(async (r) => {
        if (!r.ok) {
          setNotFound(true);
          return;
        }
        const d = await r.json();
        setProfile(d.profile);
        setEventTypes(d.event_types ?? []);
      })
      .finally(() => setLoading(false));
  }, [handle]);

  if (loading) {
    return (
      <BookingShell>
        <Skeleton className="h-20 w-2/3" />
        <Skeleton className="mt-10 h-40 w-full" />
        <Skeleton className="mt-4 h-40 w-full" />
      </BookingShell>
    );
  }

  if (notFound || !profile) {
    return (
      <BookingShell>
        <h1 className="text-4xl">No one here</h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-muted-foreground">There is no booking page called {handle}. Check the link with the person who sent it.</p>
        <Button className="mt-8" asChild>
          <Link href="/">Go to Cadence</Link>
        </Button>
      </BookingShell>
    );
  }

  return (
    <BookingShell>
      <h1 className="text-5xl break-words sm:text-8xl"><Title text={profile.full_name || profile.handle} /></h1>
      <p className="mt-4 text-lg text-muted-foreground">{[profile.program, profile.department, profile.campus].filter(Boolean).join(", ")}</p>
      {profile.bio && <p className="mt-4 max-w-xl text-lg leading-relaxed">{profile.bio}</p>}

      <h2 className="mt-16 text-3xl">{eventTypes.length ? "Pick what you need" : "Nothing to book right now"}</h2>
      {eventTypes.length === 0 && <p className="mt-2 text-muted-foreground">Ask them to open a meeting time, then come back to this page.</p>}
      <div className="mt-4 grid gap-4">
        {eventTypes.map((et) => (
          <Link key={et.id} href={`/u/${profile.handle}/${et.slug}`} className="press block rounded-2xl">
            <Card style={typeHue(et)} className="lit flex items-center justify-between gap-5 p-7 sm:p-10">
              <div className="min-w-0">
                <h3 className="text-3xl break-words sm:text-5xl">{et.title}</h3>
                {et.description && <p className="mt-2 leading-relaxed">{et.description}</p>}
                <p className="mt-3 text-sm text-muted-foreground">
                  {[`${et.duration_minutes} minutes`, et.location_value, et.kind === "group" ? `${et.max_attendees} seats` : null].filter(Boolean).join(", ")}
                </p>
              </div>
              <ArrowRight aria-hidden className="size-6 shrink-0" />
            </Card>
          </Link>
        ))}
      </div>
    </BookingShell>
  );
}
