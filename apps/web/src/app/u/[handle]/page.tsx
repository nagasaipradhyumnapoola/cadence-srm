"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { Clock, MapPin, Users, ArrowRight, Sparkles } from "lucide-react";
import { Card, Badge, Skeleton } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";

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
  pet_name: string;
  pet_theme: string;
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
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-16">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] p-6 text-center">
        <PipAvatar mood="thinking" size={80} />
        <h1 className="mt-4 text-2xl font-extrabold">Booking page not found</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">No Cadence student found for @{handle}.</p>
        <Link href="/" className="mt-5 text-sm font-semibold text-[var(--primary)] hover:underline">
          Go to Cadence
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--bg)] px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <Card className="p-7 text-center">
          <PipAvatar mood="wave" theme={profile.pet_theme || "teal"} size={66} />
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight">{profile.full_name || profile.handle}</h1>
          <p className="mt-1 font-mono-tabular text-xs text-[var(--primary)]">
            @{profile.handle} · {profile.campus} {profile.program}
            {profile.department ? ` · ${profile.department}` : ""}
          </p>
          {profile.bio && <p className="mx-auto mt-3 max-w-md text-sm text-[var(--text-muted)]">{profile.bio}</p>}
          <div className="mt-4 flex justify-center gap-2">
            <Badge tone="teal"><Sparkles className="h-3 w-3" /> SRM Day-Order Aware</Badge>
          </div>
        </Card>

        <div className="mt-6 grid gap-3">
          {eventTypes.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[var(--text-muted)]">
              No public event types are active right now.
            </Card>
          ) : (
            eventTypes.map((et) => (
              <Link key={et.id} href={`/u/${profile.handle}/${et.slug}`}>
                <Card className="group flex items-center justify-between gap-4 p-5 transition-all hover:border-[var(--primary)] hover:shadow-md">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: et.color }} />
                      <h2 className="text-base font-bold">{et.title}</h2>
                      <Badge tone="neutral">{et.kind.replace("_", " ")}</Badge>
                    </div>
                    {et.description && <p className="mt-1 text-sm text-[var(--text-muted)]">{et.description}</p>}
                    <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
                      <span className="flex items-center gap-1 font-mono-tabular">
                        <Clock className="h-3.5 w-3.5" /> {et.duration_minutes} min
                      </span>
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" /> {et.location_value}
                      </span>
                      {et.kind === "group" && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" /> Up to {et.max_attendees}
                        </span>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-1 group-hover:text-[var(--primary)]" />
                </Card>
              </Link>
            ))
          )}
        </div>

        <p className="mt-8 text-center text-xs text-[var(--text-muted)]">
          Powered by <Link href="/" className="font-semibold text-[var(--primary)] hover:underline">Cadence</Link>
        </p>
      </div>
    </div>
  );
}
