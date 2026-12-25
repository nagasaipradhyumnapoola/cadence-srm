"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Compass, RefreshCw, MapPin, Calendar, ExternalLink, Bookmark, CalendarPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, EmptyState, Input, PageHeader, Skeleton } from "@/components/ui";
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
  status: string;
}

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
  const [onlySaved, setOnlySaved] = useState(false);
  const uid = user?.id;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const qs = new URLSearchParams();
      if (scope !== "all") qs.set("scope", scope);
      if (q.trim()) qs.set("q", q.trim());
      try {
        const res = await fetch(`/api/v1/agents/event-discovery?${qs}`, { signal });
        if (!res.ok) throw new Error();
        const json = await res.json();
        if (signal?.aborted) return;
        setEvents(json.events ?? []);
        setFailed(false);
      } catch {
        if (signal?.aborted) return;
        setFailed(true);
      }
      setLoading(false);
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
      description: evt.summary,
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
              <RefreshCw className={cn("h-4 w-4", agentBusy && "animate-spin")} /> {agentBusy ? "Checking" : "Check for new"}
            </Button>
          )
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between">
        <Input type="search" aria-label="Search events" placeholder="Search events" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-64" />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {([["all", "All"], ["internal", "SRM KTR"], ["external", "Chennai"]] as const).map(([id, label]) => (
            <FilterChip key={id} on={scope === id} onClick={() => setScope(id)}>{label}</FilterChip>
          ))}
          {savedIds.size > 0 && <FilterChip on={onlySaved} onClick={() => setOnlySaved((v) => !v)}>Saved</FilterChip>}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : failed ? (
        <EmptyState icon={<Compass className="h-5 w-5" />} title="Events did not load" description="Check your connection and try again." action={<Button onClick={() => void load()}>Try again</Button>} />
      ) : shown.length === 0 ? (
        <EmptyState icon={<Compass className="h-5 w-5" />} title="No events found" description={q ? "Try fewer words." : "New events show here after they are checked against their own page."} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {shown.map((evt) => {
            const isSaved = savedIds.has(evt.id);
            return (
              <Card key={evt.id} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Badge tone={evt.scope === "internal" ? "teal" : "amber"}>{evt.scope === "internal" ? "SRM KTR" : "Chennai"}</Badge>
                      <Badge tone="neutral">{evt.category}</Badge>
                    </div>
                    <Button variant="ghost" size="icon" className="-mr-2 -mt-2" aria-pressed={isSaved} aria-label={isSaved ? `Remove ${evt.title} from saved` : `Save ${evt.title}`} onClick={() => void toggleSave(evt)}>
                      <Bookmark className={cn("h-5 w-5", isSaved && "fill-current text-[var(--primary)]")} />
                    </Button>
                  </div>
                  <h2 className="mt-1 text-base font-bold">{evt.title}</h2>
                  <p className="text-sm text-[var(--text-muted)]">{evt.organizer}</p>
                  {evt.summary && <p className="mt-2 line-clamp-4 text-sm">{evt.summary}</p>}
                  <div className="mt-3 space-y-1.5 text-sm text-[var(--text-muted)]">
                    {evt.starts_at && <p className="flex items-center gap-2"><Calendar className="h-4 w-4 shrink-0" /> {formatIstDateTime(evt.starts_at)}</p>}
                    {evt.venue && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0" /> {evt.venue}</p>}
                    {(evt.fee || evt.eligibility) && <p>{[evt.fee && `Fee: ${evt.fee}`, evt.eligibility].filter(Boolean).join(" · ")}</p>}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4">
                  {evt.starts_at && <Button size="sm" variant="secondary" onClick={() => void addToCalendar(evt)}><CalendarPlus className="h-4 w-4" /> Add to calendar</Button>}
                  <a href={evt.registration_url || evt.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold hover:bg-[var(--surface-muted)]">
                    {evt.registration_url ? "Register" : "Event page"} <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("h-10 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-semibold", on ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "border-[var(--border)] text-[var(--text-muted)]")}>
      {children}
    </button>
  );
}
