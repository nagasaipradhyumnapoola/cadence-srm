"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Compass, Sparkles, MapPin, Calendar, ExternalLink, Bookmark, CalendarPlus, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, PageHeader, Skeleton } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils";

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
  const [agentBrief, setAgentBrief] = useState<{ summary: string; steps: Array<{ label: string; detail: string; status: string }> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (scope !== "all") qs.set("scope", scope);
    if (q.trim()) qs.set("q", q.trim());
    const res = await fetch(`/api/v1/agents/event-discovery?${qs}`);
    if (res.ok) {
      const json = await res.json();
      setEvents(json.events ?? []);
    }
    if (user) {
      const { data } = await supabase.from("saved_events").select("event_id").eq("user_id", user.id);
      setSavedIds(new Set((data ?? []).map((x) => x.event_id)));
    }
    setLoading(false);
  }, [scope, q, supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runDiscoveryAgent() {
    setAgentBusy(true);
    try {
      const res = await fetch("/api/v1/agents/event-discovery", { method: "POST" });
      const json = await res.json();
      if (res.ok) {
        setAgentBrief({ summary: json.output?.summary || "", steps: json.steps ?? [] });
        toast("Event Discovery Agent completed!", "success", `${json.output?.upcoming_count ?? 0} upcoming verified events.`);
        void load();
      }
    } finally {
      setAgentBusy(false);
    }
  }

  async function toggleSave(evt: EventRow) {
    if (!user) {
      toast("Sign in to save events", "info");
      return;
    }
    if (savedIds.has(evt.id)) {
      await supabase.from("saved_events").delete().eq("user_id", user.id).eq("event_id", evt.id);
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(evt.id);
        return next;
      });
    } else {
      await supabase.from("saved_events").insert({ user_id: user.id, event_id: evt.id });
      setSavedIds((prev) => new Set(prev).add(evt.id));
      toast("Event saved!", "success");
    }
  }

  async function addToCalendar(evt: EventRow) {
    if (!user || !evt.starts_at) {
      toast("Sign in to add events to Calendar", "info");
      return;
    }
    const endIso = evt.ends_at || new Date(Date.parse(evt.starts_at) + 2 * 3600000).toISOString();
    await supabase.from("personal_events").insert({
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
    toast("Added to Calendar!", "success", evt.title);
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 4 · AI Agent 1"
        title="Discover Campus & Chennai Events"
        subtitle="Verified hackathons, workshops, conferences & fests from 17 official SRMIST, club, IITM, Devfolio & Unstop sources."
        actions={
          <Button variant="accent" onClick={() => void runDiscoveryAgent()} disabled={agentBusy}>
            <Sparkles className="h-4 w-4" /> {agentBusy ? "Scanning sources..." : "Run Discovery Agent"}
          </Button>
        }
      />

      {agentBrief && (
        <Card className="mb-6 border-[var(--accent)]/40 bg-[var(--accent-soft)]/30">
          <Badge tone="amber">Live Event Discovery Run</Badge>
          <p className="mt-2 text-sm text-[var(--text)]">{agentBrief.summary}</p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--text-muted)]">
            {agentBrief.steps.map((s, i) => (
              <span key={i} className="flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" /> {s.label}: {s.detail}
              </span>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5">
          {(["all", "internal", "external"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold capitalize transition-colors ${
                scope === s ? "bg-[var(--primary)] text-white dark:text-[#042f2e]" : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
              }`}
            >
              {s === "all" ? "All Events" : s === "internal" ? "SRM KTR" : "Chennai External"}
            </button>
          ))}
        </div>
        <Input placeholder="Search hackathons, workshops..." value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-64" />
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {events.map((evt) => {
            const isSaved = savedIds.has(evt.id);
            return (
              <Card key={evt.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={evt.scope === "internal" ? "teal" : "amber"}>
                        {evt.scope === "internal" ? "SRM KTR" : "Chennai"}
                      </Badge>
                      <Badge tone="neutral">{evt.category}</Badge>
                      <Badge tone="green">Verified</Badge>
                    </div>
                    <button
                      type="button"
                      aria-label="Save event"
                      onClick={() => void toggleSave(evt)}
                      className="cursor-pointer rounded-lg p-1.5 hover:bg-[var(--surface-muted)]"
                    >
                      <Bookmark className={`h-4 w-4 ${isSaved ? "fill-[var(--primary)] text-[var(--primary)]" : "text-[var(--text-muted)]"}`} />
                    </button>
                  </div>
                  <h3 className="mt-3 text-base font-extrabold">{evt.title}</h3>
                  <p className="text-xs font-semibold text-[var(--primary)]">{evt.organizer}</p>
                  {evt.summary && <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">{evt.summary}</p>}
                  <div className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                    {evt.starts_at && (
                      <p className="flex items-center gap-1.5 font-mono-tabular">
                        <Calendar className="h-3.5 w-3.5" /> {formatIstDateTime(evt.starts_at)}
                      </p>
                    )}
                    {evt.venue && <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {evt.venue}</p>}
                    {evt.fee && <p className="text-[11px]">Fee: {evt.fee} · Eligibility: {evt.eligibility || "Open"}</p>}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                  <Button size="sm" variant="secondary" onClick={() => void addToCalendar(evt)}>
                    <CalendarPlus className="h-3.5 w-3.5" /> Add to Calendar
                  </Button>
                  {evt.registration_url && (
                    <a href={evt.registration_url} target="_blank" rel="noreferrer">
                      <Button size="sm" variant="outline">
                        Register / Source <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && events.length === 0 && (
        <Card className="p-8 text-center text-sm text-[var(--text-muted)]">
          <Compass className="mx-auto mb-2 h-6 w-6 text-[var(--primary)]" />
          No verified events match your filter.
        </Card>
      )}
    </AppShell>
  );
}
