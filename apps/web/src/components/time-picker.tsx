"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { Button, Chips, Skeleton } from "@/components/ui";
import type { BookingDay, OpenTime } from "@/lib/booking";
import { cn, formatDay } from "@/lib/utils";

const INDIA = "Asia/Kolkata";
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dateIn = (iso: string, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(iso));
export const clockIn = (iso: string, zone: string) => new Intl.DateTimeFormat("en-IN", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
export const zoneName = (zone: string) => (zone === INDIA ? "India" : zone.split("/").pop()!.replaceAll("_", " "));

/** The visitor's own time zone, or India when it cannot be told or shows the same clock. */
export function visitorZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const now = new Date().toISOString();
    return zone && clockIn(now, zone) + dateIn(now, zone) !== clockIn(now, INDIA) + dateIn(now, INDIA) ? zone : INDIA;
  } catch {
    return INDIA;
  }
}

const monthOf = (date: string) => date.slice(0, 7);
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();

/** A month with the open days marked, then the open times on the chosen day. */
export function TimePicker({
  handle,
  slug,
  token,
  manage,
  zone,
  onZone,
  onPick,
}: {
  handle: string;
  slug: string;
  token?: string;
  /** The guest's own booking, so its current time counts as free while moving it. */
  manage?: string;
  zone: string;
  onZone: (zone: string) => void;
  onPick: (time: OpenTime) => void;
}) {
  const today = getTodayIsoIST();
  const own = useMemo(visitorZone, []);
  const [month, setMonth] = useState(monthOf(today));
  const [day, setDay] = useState<string | null>(null);
  const [data, setData] = useState<{ month: string; days: BookingDay[]; last_day: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const timesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    const first = `${month}-01` > today ? `${month}-01` : today;
    // One extra day, because the last evening in India can be the next day somewhere else.
    const count = daysIn(month) - Number(first.slice(8)) + 2;
    const query = new URLSearchParams({ slug, from: first, days: String(count) });
    if (token) query.set("token", token);
    if (manage) query.set("manage", manage);
    setFailed(false);
    fetch(`/api/v1/public/booking/${encodeURIComponent(handle)}?${query}`, { signal: stop.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setData({ month, ...(await r.json()) });
      })
      .catch((e) => e.name !== "AbortError" && setFailed(true));
    return () => stop.abort();
  }, [handle, slug, token, manage, month, today, attempt]);

  const loading = data?.month !== month;
  const byDay = useMemo(() => {
    const map = new Map<string, OpenTime[]>();
    if (!loading)
      for (const t of data!.days.flatMap((d) => d.times)) {
        const date = dateIn(t.starts_at, zone);
        map.set(date, [...(map.get(date) ?? []), t]);
      }
    return map;
  }, [data, loading, zone]);

  const open = [...byDay.keys()].filter((d) => monthOf(d) === month).sort();
  const shown = day && byDay.has(day) ? day : (open[0] ?? null);
  const times = shown ? byDay.get(shown)! : [];
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const nextMonth = shiftMonth(month, 1);
  const hasNext = !data || monthOf(data.last_day) >= nextMonth;
  const monthTitle = formatDay(`${month}-01`, { month: "long", year: "numeric" });

  return (
    <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl" aria-live="polite">{monthTitle}</h2>
          <div className="flex gap-2">
            <Button variant="outline" size="icon" aria-label="Month before" disabled={month <= monthOf(today)} onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon" aria-label="Next month" disabled={!hasNext} onClick={() => setMonth(nextMonth)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
        {failed ? (
          <div className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl bg-card/60 p-6">
            <p className="text-muted-foreground">Free times did not load.</p>
            <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>Try again</Button>
          </div>
        ) : (
          <>
            <div aria-hidden className="mt-5 grid grid-cols-7 text-center text-xs text-muted-foreground">
              {WEEK.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className={cn("mt-2 grid grid-cols-7 gap-1 transition-opacity", loading && "opacity-40")} role="group" aria-label="Days with free times" aria-busy={loading}>
              {Array.from({ length: daysIn(month) }, (_, i) => {
                const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                const free = byDay.has(date);
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={!free}
                    aria-pressed={shown === date}
                    aria-label={`${formatDay(date, { weekday: "long", day: "numeric", month: "long" })}${free ? "" : ", no free times"}`}
                    style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}
                    onClick={() => {
                      setDay(date);
                      // On phones the times are under the month, so bring them into view.
                      if (window.matchMedia("(max-width: 767px)").matches) timesRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
                    }}
                    className={cn(
                      "num flex h-11 items-center justify-center rounded-xl transition-colors",
                      shown === date ? "sunlit text-primary-foreground" : free ? "cursor-pointer bg-(--primary-soft) text-(--primary-ink) hover:bg-accent" : "text-muted-foreground/60"
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {own !== INDIA && (
          <div className="mt-5">
            <p className="mb-2 text-sm text-muted-foreground">Show times in</p>
            <Chips label="Time zone" value={zone} onChange={onZone} options={[own, INDIA].map((z) => ({ value: z, label: zoneName(z) }))} />
          </div>
        )}
      </div>

      <div ref={timesRef} className="min-w-0 scroll-mt-6">
        <h2 className="text-2xl">{shown ? formatDay(shown, { weekday: "long", day: "numeric", month: "short" }) : "Times"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{zone === INDIA ? "Times in India." : `Times in ${zoneName(zone)}.`}</p>
        {loading && !failed ? (
          <Skeleton className="mt-4 h-52" />
        ) : times.length > 0 ? (
          <div className="mt-4 grid max-h-[21rem] grid-cols-2 gap-2 overflow-y-auto pr-1">
            {times.map((t) => (
              <Button key={t.starts_at} variant="outline" size="lg" className="h-auto min-h-12 flex-col gap-0 px-2 py-2" onClick={() => onPick(t)}>
                {clockIn(t.starts_at, zone)}
                {t.seats_left !== undefined && <span className="text-xs text-muted-foreground">{t.seats_left === 1 ? "1 seat left" : `${t.seats_left} seats left`}</span>}
              </Button>
            ))}
          </div>
        ) : (
          !failed && (
            <div className="mt-4 flex flex-col items-start gap-4 rounded-2xl bg-card/60 p-6">
              <p className="text-muted-foreground">No free times in {formatDay(`${month}-01`, { month: "long" })}.</p>
              {hasNext && (
                <Button variant="outline" onClick={() => setMonth(nextMonth)}>
                  See {formatDay(`${nextMonth}-01`, { month: "long" })}
                </Button>
              )}
            </div>
          )
        )}
        {!loading && data?.days.some((d) => d.classes_unknown) && (
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Class hours are left out, because their timetable is not in Cadence yet.</p>
        )}
      </div>
    </div>
  );
}
