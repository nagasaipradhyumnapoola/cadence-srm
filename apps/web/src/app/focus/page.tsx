"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, Square } from "lucide-react";
import { currentTermCourses, getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { clock, setFocus, useFocus } from "@/components/focus-timer";
import { useApp } from "@/components/providers";
import { Button, Card, Input, PageHeader } from "@/components/ui";
import { usePersonalRows, type FocusRow, type TaskRow } from "@/lib/personal-rows";
import { createClient } from "@/lib/supabase/client";
import { cn, daysBetween, formatDay, formatIstTime, istDate } from "@/lib/utils";

const LENGTHS = [15, 25, 45, 60, 90];

export default function FocusPage() {
  return (
    <AppShell>
      <Focus />
    </AppShell>
  );
}

const hours = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

function Focus() {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const { state, leftMs } = useFocus();
  const { rows, onDevice } = usePersonalRows<FocusRow>("focus_sessions");
  const tasks = usePersonalRows<TaskRow>("student_tasks");
  const [label, setLabel] = useState("");
  const [length, setLength] = useState(25);
  const [courses, setCourses] = useState<string[]>([]);
  const today = getTodayIsoIST();

  useEffect(() => {
    if (!user) return;
    supabase
      .from("student_enrollments")
      .select("course_title,term")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .then(({ data }) => setCourses([...new Set(currentTermCourses(data ?? [], getTodayIsoIST()).map((c) => c.course_title as string))]));
  }, [supabase, user]);

  const suggestions = [...new Set([...courses, ...tasks.rows.filter((t) => !t.done_at).map((t) => t.title), ...rows.map((r) => r.label)])].filter(Boolean).slice(0, 40);
  const byDay = useMemo(() => {
    const days = new Map<string, number>();
    for (const r of rows) days.set(istDate(r.ended_at), (days.get(istDate(r.ended_at)) ?? 0) + r.minutes);
    return days;
  }, [rows]);
  const week = rows.filter((r) => daysBetween(istDate(r.ended_at), today) < 7);
  const weekMinutes = week.reduce((n, r) => n + r.minutes, 0);
  // A streak still counts this morning, before today's first session.
  const dates = [...byDay.keys()].sort().reverse();
  let streak = 0;
  if (dates[0] && daysBetween(dates[0], today) <= 1) {
    streak = 1;
    while (dates[streak] && daysBetween(dates[streak], dates[streak - 1]) === 1) streak++;
  }
  const bySubject = [...week.reduce((m, r) => m.set(r.label || "No subject", (m.get(r.label || "No subject") ?? 0) + r.minutes), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

  const total = (state?.minutes ?? length) * 60000;
  const left = state ? leftMs : total;
  const RADIUS = 88;
  const around = 2 * Math.PI * RADIUS;

  return (
    <>
      <PageHeader title="Focus" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="flex flex-col items-center py-8">
          <div className="relative">
            <svg viewBox="0 0 200 200" className="h-56 w-56 -rotate-90" aria-hidden>
              <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--surface-muted)" strokeWidth="10" />
              <circle cx="100" cy="100" r={RADIUS} fill="none" stroke="var(--primary)" strokeWidth="10" strokeLinecap="round" strokeDasharray={around} strokeDashoffset={around * (1 - left / total)} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <span role="timer" className="font-mono-tabular text-4xl font-extrabold">{clock(left)}</span>
              {state && <span className="mt-1 line-clamp-2 text-sm text-[var(--text-muted)]">{state.endsAt ? state.label || "Focus" : "Paused"}</span>}
            </div>
          </div>
          {state ? (
            <div className="mt-6 flex gap-3">
              {state.endsAt ? (
                <Button size="lg" onClick={() => setFocus({ ...state, endsAt: null, leftMs })}><Pause className="h-4 w-4" /> Pause</Button>
              ) : (
                <Button size="lg" onClick={() => setFocus({ ...state, endsAt: Date.now() + state.leftMs })}><Play className="h-4 w-4" /> Resume</Button>
              )}
              <Button size="lg" variant="outline" onClick={() => setFocus(null)}><Square className="h-4 w-4" /> Stop</Button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFocus({ id: crypto.randomUUID(), label: label.trim(), minutes: length, endsAt: Date.now() + total, leftMs: total });
              }}
              className="mt-6 w-full max-w-sm space-y-4"
            >
              <div role="group" aria-label="Minutes" className="flex justify-center gap-2">
                {LENGTHS.map((n) => (
                  <button key={n} type="button" aria-pressed={length === n} aria-label={`${n} minutes`} onClick={() => setLength(n)} className={cn("h-11 flex-1 cursor-pointer rounded-xl border text-sm font-semibold", length === n ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "border-[var(--border)] text-[var(--text-muted)]")}>
                    {n}
                  </button>
                ))}
              </div>
              <Input list="focus-labels" aria-label="What are you studying?" placeholder="What are you studying?" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
              <datalist id="focus-labels">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
              <Button type="submit" size="lg" className="w-full"><Play className="h-4 w-4" /> Start</Button>
            </form>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <dl className="grid grid-cols-3 gap-1 text-center">
              {[["Today", hours(byDay.get(today) ?? 0)], ["Last 7 days", hours(weekMinutes)], ["Streak", `${streak} ${streak === 1 ? "day" : "days"}`]].map(([name, value]) => (
                <div key={name} className="flex flex-col-reverse justify-end">
                  <dt className="text-xs text-[var(--text-muted)]">{name}</dt>
                  <dd className="text-lg font-extrabold">{value}</dd>
                </div>
              ))}
            </dl>
            {bySubject.length > 0 && (
              <ul className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-sm">
                {bySubject.slice(0, 6).map(([name, m]) => (
                  <li key={name} className="flex justify-between gap-3"><span className="min-w-0 truncate">{name}</span><span className="shrink-0 text-[var(--text-muted)]">{hours(m)}</span></li>
                ))}
              </ul>
            )}
          </Card>
          {rows.length > 0 && (
            <section>
              <h2 className="mb-2.5 text-sm font-bold">Recent sessions</h2>
              <Card className="divide-y divide-[var(--border)] p-0">
                {[...rows].sort((a, b) => b.ended_at.localeCompare(a.ended_at)).slice(0, 8).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{r.label || "Focus"}</span><span className="text-xs text-[var(--text-muted)]">{formatDay(istDate(r.ended_at))}, {formatIstTime(r.ended_at)}</span></span>
                    <span className="shrink-0 text-sm">{r.minutes} min</span>
                  </div>
                ))}
              </Card>
            </section>
          )}
          {onDevice && <p className="text-xs text-[var(--text-muted)]">Saved on this device for now. Sessions move to your account when the server is reachable.</p>}
        </div>
      </div>
    </>
  );
}
