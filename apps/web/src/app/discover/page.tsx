"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Compass, RefreshCw, MapPin, Calendar, ExternalLink, Bookmark, CalendarPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card, Chips, EmptyState, Input, PageHeader, Skeleton } from "@/components/ui";
import { Toggle } from "@/components/ui/toggle";
import { hue } from "@/lib/hue";
import { cn, formatIstDateTime } from "@/lib/utils";

interface EventRow {
  id: string;
  title: string;
  organizer: string;
  scope: "internal" | "external";
  category: string;
  starts_at: string | null;
  ends_at: string | null;
  venue: string | null;
  registration_url: string | null;
  eligibility: string | null;
  fee: string | null;
  source_url: string;
  summary: string | null;
  status?: string;
  /** Found on the web: only the day is known, and it cannot be saved. */
  date_only?: boolean;
  own_page?: boolean;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const eventDays = (evt: EventRow) => [...new Set([evt.starts_at, evt.ends_at].filter((d): d is string => Boolean(d)).map(day))].join(" to ");

export default function DiscoverPage() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [scope, setScope] = useState<"all" | "internal" | "external">("all");
  const [q, setQ] = useState("");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [agentBusy, setAgentBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const uid = user?.id;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const qs = new URLSearchParams();
      if (scope !== "all") qs.set("scope", scope);
      if (q.trim()) qs.set("q", q.trim());
      const get = async () => {
        const res = await fetch(`/api/v1/agents/event-discovery?${qs}`, { signal });
        if (!res.ok) throw new Error();
        const json = await res.json();
        if (!signal?.aborted) setEvents(json.events ?? []);
      };
      try {
        await get();
        if (signal?.aborted) return;
        setFailed(false);
      } catch {
        if (signal?.aborted) return;
        setFailed(true);
      }
      setLoading(false);
      // The web search can take some seconds, so the known events show first.
      qs.set("fresh", "1");
      setSearching(true);
      await get().catch(() => {});
      if (!signal?.aborted) setSearching(false);
    },
    [scope, q]
  );

  // Wait until typing stops, and drop answers to older searches.
  useEffect(() => {
    const control = new AbortController();
    const timer = setTimeout(() => void load(control.signal), 250);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [load]);

  useEffect(() => {
    if (!uid) return;
    supabase
      .from("saved_events")
      .select("event_id")
      .eq("user_id", uid)
      .then(({ data }) => setSavedIds(new Set((data ?? []).map((x) => x.event_id))));
  }, [supabase, uid]);

  async function refresh() {
    setAgentBusy(true);
    try {
      const res = await fetch("/api/v1/agents/event-discovery", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast("Events checked", "success", json.output?.summary || undefined);
      await load();
    } catch (err) {
      toast("Could not check for new events", "error", err instanceof Error && err.message ? err.message : "Try again later.");
    } finally {
      setAgentBusy(false);
    }
  }

  async function toggleSave(evt: EventRow) {
    if (!uid) {
      toast("Sign in to save events", "info");
      return;
    }
    const was = savedIds.has(evt.id);
    const set = (on: boolean) =>
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (on) next.add(evt.id);
        else next.delete(evt.id);
        return next;
      });
    set(!was);
    const { error } = was
      ? await supabase.from("saved_events").delete().eq("user_id", uid).eq("event_id", evt.id)
      : await supabase.from("saved_events").insert({ user_id: uid, event_id: evt.id });
    if (error) {
      set(was);
      toast("Not saved", "error", error.message);
    }
  }

  async function addToCalendar(evt: EventRow) {
    if (!evt.starts_at) return;
    if (!user) {
      toast("Sign in to add events to your calendar", "info");
      return;
    }
    const endIso = evt.ends_at || new Date(Date.parse(evt.starts_at) + 2 * 3600000).toISOString();
    const { error } = await supabase.from("personal_events").insert({
      user_id: user.id,
      title: evt.title,
      description: [evt.summary, evt.date_only && `The start time was not given. Check ${evt.source_url}`].filter(Boolean).join("\n") || null,
      category: "saved_event",
      starts_at: evt.starts_at,
      ends_at: endIso,
      location: evt.venue,
      is_protected: false,
      source: "discovered_event",
    });
    if (error) toast("Not added", "error", error.message);
    else toast("Added to your calendar", "success", evt.title);
  }

  const shown = onlySaved ? events.filter((e) => savedIds.has(e.id)) : events;

  return (
    <AppShell allowGuest>
      <PageHeader
        title="Events"
        subtitle="Hackathons, workshops and fests at SRM KTR and around Chennai."
        actions={
          user && (
            <Button variant="outline" onClick={() => void refresh()} disabled={agentBusy}>
              <RefreshCw className={cn("size-4", agentBusy && "animate-spin")} /> {agentBusy ? "Checking" : "Check for new"}
            </Button>
          )
        }
      />

      <div className="mb-7 flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between">
        <Input type="search" aria-label="Search events" placeholder="Search events" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-64" />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Chips
            label="Where"
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "All" },
              { value: "internal", label: "SRM KTR" },
              { value: "external", label: "Chennai" },
            ]}
          />
          {savedIds.size > 0 && (
            <Toggle variant="outline" pressed={onlySaved} onPressedChange={setOnlySaved}>
              Saved
            </Toggle>
          )}
        </div>
      </div>

      <p role="status" className="-mt-3 mb-4 min-h-5 text-sm text-muted-foreground">{!loading && searching ? "Looking for new events on the web" : ""}</p>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : failed ? (
        <EmptyState icon={<Compass className="size-5" />} title="Events did not load" description="Check your connection and try again." action={<Button onClick={() => void load()}>Try again</Button>} />
      ) : shown.length === 0 ? (
        <EmptyState icon={<Compass className="size-5" />} title="No events found" description={q ? "Try fewer words." : "New events show here after they are checked against their own page."} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {shown.map((evt) => {
            const isSaved = savedIds.has(evt.id);
            return (
              <Card key={evt.id} style={hue(evt.title)} className="tint flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Badge variant={evt.scope === "internal" ? "secondary" : "warning"}>{evt.scope === "internal" ? "SRM KTR" : "Chennai"}</Badge>
                      <Badge variant="outline">{evt.category}</Badge>
                    </div>
                    {!evt.date_only && (
                      <Button variant="ghost" size="icon" className="-mr-2 -mt-2" aria-pressed={isSaved} aria-label={isSaved ? `Remove ${evt.title} from saved` : `Save ${evt.title}`} onClick={() => void toggleSave(evt)}>
                        <Bookmark className={cn("size-5", isSaved && "fill-current text-primary")} />
                      </Button>
                    )}
                  </div>
                  <h2 className="mt-2 text-2xl break-words">{evt.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{evt.organizer}</p>
                  {evt.summary && <p className="mt-3 line-clamp-4 leading-relaxed">{evt.summary}</p>}
                  <div className="mt-3 flex flex-col gap-1.5 text-sm text-muted-foreground">
                    {evt.starts_at && <p className="flex items-center gap-2"><Calendar className="size-4 shrink-0" /> {evt.date_only ? eventDays(evt) : formatIstDateTime(evt.starts_at)}</p>}
                    {evt.venue && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0" /> {evt.venue}</p>}
                    {(evt.fee || evt.eligibility) && <p>{[evt.fee && `Fee: ${evt.fee}`, evt.eligibility].filter(Boolean).join(", ")}</p>}
                  </div>
                </div>
                <div className="mt-6 flex flex-wrap gap-2">
                  {evt.starts_at && <Button onClick={() => void addToCalendar(evt)}><CalendarPlus className="size-4" /> Add to calendar</Button>}
                  <Button variant="outline" asChild>
                    <a href={evt.registration_url || evt.source_url} target="_blank" rel="noopener noreferrer">
                      {evt.date_only || evt.own_page ? "Event page" : evt.registration_url && evt.registration_url !== evt.source_url ? "Register" : "Organiser's site"} <ExternalLink />
                    </a>
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
