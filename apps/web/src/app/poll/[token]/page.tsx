"use client";

import React, { useEffect, useMemo, useState, use } from "react";
import { Check } from "lucide-react";
import { BookingShell } from "@/components/booking-shell";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { Button, Card, Input, Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { cn, formatDay, formatIstDateTime, formatIstTime, istDate } from "@/lib/utils";

interface Poll {
  title: string;
  host_name: string;
  location: string | null;
  duration_minutes: number;
  options: string[];
  chosen_at: string | null;
  votes: Array<{ name: string; picks: string[] }>;
}

const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** A random id kept in this browser, so voting again changes the old vote. */
function voterKey(token: string): { key: string; name: string; picks: string[] } {
  try {
    const saved = JSON.parse(localStorage.getItem(`poll-${token}`) ?? "null");
    if (saved?.key) return saved;
  } catch {
    // Private windows may refuse storage; the vote still counts, it just cannot be changed later.
  }
  return { key: crypto.randomUUID(), name: "", picks: [] };
}

function Vote({ token }: { token: string }) {
  const { profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [me] = useState(() => voterKey(token));
  const [poll, setPoll] = useState<Poll | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "offline">("loading");
  const [name, setName] = useState<string | null>(me.name || null);
  const [picks, setPicks] = useState<string[]>(me.picks);
  const [busy, setBusy] = useState(false);
  const voter = name ?? profile?.full_name ?? "";

  useEffect(() => {
    void supabase.rpc("get_poll", { p_token: token }).then(({ data, error }) => {
      setPoll(data as Poll | null);
      setState(error ? "offline" : data ? "ready" : "missing");
    });
  }, [supabase, token]);

  async function vote(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc("vote_in_poll", { p_token: token, p_key: me.key, p_name: voter, p_picks: picks });
    setBusy(false);
    if (error || !data || data.error) {
      toast("Vote not saved", "error", data?.error ?? "Check your internet, then try again.");
      return;
    }
    setPoll(data as Poll);
    try {
      localStorage.setItem(`poll-${token}`, JSON.stringify({ key: me.key, name: voter, picks }));
    } catch {
      // See voterKey.
    }
    toast("Vote saved", "success", "Open this link again to change it.");
  }

  if (state === "loading")
    return (
      <BookingShell>
        <Skeleton className="h-14 w-2/3" />
        <Skeleton className="mt-10 h-72" />
      </BookingShell>
    );
  if (!poll)
    return (
      <BookingShell>
        <h1 className="text-[2.75rem] break-words sm:text-7xl">{state === "missing" ? "No poll here" : "This page did not load"}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{state === "missing" ? "It may have been removed. Ask for a new link." : "Check your internet, then try again."}</p>
      </BookingShell>
    );

  return (
    <BookingShell>
      <p className="text-lg text-muted-foreground">{poll.host_name} asks when you are free</p>
      <h1 className="mt-2 text-[2.75rem] break-words sm:text-7xl">{poll.title}</h1>
      <p className="mt-3 text-muted-foreground">{[`${poll.duration_minutes} minutes`, poll.location].filter(Boolean).join(", ")}</p>

      {poll.chosen_at ? (
        <Card className="mt-10 max-w-xl sm:p-7">
          <h2 className="text-2xl">The time is set</h2>
          <p className="mt-2 text-lg">{formatIstDateTime(poll.chosen_at)}</p>
        </Card>
      ) : (
        <form onSubmit={vote} className="mt-10 flex max-w-xl flex-col gap-6">
          <fieldset className="min-w-0">
            <legend className="mb-3 text-2xl">Tick every time that works</legend>
            <div className="flex flex-col gap-2">
              {poll.options.map((o) => {
                const on = picks.some((p) => same(p, o));
                const names = poll.votes.filter((v) => v.picks.some((p) => same(p, o))).map((v) => v.name);
                return (
                  <label key={o} className={cn("flex min-h-16 cursor-pointer items-center gap-4 rounded-2xl bg-card px-5 py-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring", on && "bg-(--primary-soft)")}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setPicks(on ? picks.filter((p) => !same(p, o)) : [...picks, o])} />
                    <span aria-hidden className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border border-border", on && "sunlit border-transparent text-primary-foreground")}>
                      {on && <Check className="size-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block">
                        {formatDay(istDate(o), { weekday: "long", day: "numeric", month: "short" })}, {formatIstTime(o)}
                      </span>
                      <span className="block text-sm break-words text-muted-foreground">{names.length ? names.join(", ") : "No votes yet"}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="flex flex-col gap-2 text-sm text-muted-foreground">
            Your name. Everyone with this link can see it.
            <Input required minLength={2} maxLength={80} autoComplete="name" value={voter} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button type="submit" size="lg" disabled={busy}>
            {me.name ? "Change my vote" : picks.length ? "Send my vote" : "None of these work"}
          </Button>
        </form>
      )}
    </BookingShell>
  );
}

export default function PollPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  return (
    <InBrowser>
      <Vote token={token} />
    </InBrowser>
  );
}
