"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Pause, Play, Square } from "lucide-react";
import { currentTermCourses, getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { clock, setFocus, useFocus } from "@/components/focus-timer";
import { useApp } from "@/components/providers";
import { Sun } from "@/components/brand";
import { Button, Card, Chips, Input, List, PageHeader, Section } from "@/components/ui";
import { hue } from "@/lib/hue";
import { usePersonalRows, type FocusRow, type TaskRow } from "@/lib/personal-rows";
import { createClient } from "@/lib/supabase/client";
import { daysBetween, formatDay, formatIstTime, istDate } from "@/lib/utils";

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

  return (
    <>
      <PageHeader title="Focus" subtitle="The sun goes down as your time runs out." />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
        <div className="flex flex-col items-center">
          {/* The sun stands on the horizon at the start and is gone below it at the end. */}
          <div aria-hidden className="relative h-44 w-full max-w-lg overflow-hidden border-b-2 border-foreground/25 sm:h-72">
            <div className="absolute inset-x-0 bottom-0 flex justify-center transition-transform duration-1000 ease-linear" style={{ transform: `translateY(${(1 - left / total) * 100}%)` }}>
              <Sun turning={Boolean(state?.endsAt)} className="size-42 sm:size-68" />
            </div>
          </div>
          <div className="mt-5 text-center">
            <span role="timer" className="num text-6xl sm:text-8xl">{clock(left)}</span>
            {state && <p className="mt-3 text-muted-foreground">{state.endsAt ? state.label || "Focus" : "Paused"}</p>}
          </div>
          {state ? (
            <div className="mt-6 flex gap-3">
              {state.endsAt ? (
                <Button size="lg" onClick={() => setFocus({ ...state, endsAt: null, leftMs })}><Pause className="size-4" /> Pause</Button>
              ) : (
                <Button size="lg" onClick={() => setFocus({ ...state, endsAt: Date.now() + state.leftMs })}><Play className="size-4" /> Resume</Button>
              )}
              <Button size="lg" variant="outline" onClick={() => setFocus(null)}><Square className="size-4" /> Stop</Button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFocus({ id: crypto.randomUUID(), label: label.trim(), minutes: length, endsAt: Date.now() + total, leftMs: total });
              }}
              className="mt-6 flex w-full max-w-md flex-col gap-4"
            >
              <Chips
                label="Minutes"
                className="mx-0 justify-between px-0 sm:flex-nowrap"
                value={String(length)}
                onChange={(v) => setLength(Number(v))}
                options={LENGTHS.map((n) => ({ value: String(n), label: <span aria-label={`${n} minutes`}>{n}</span> }))}
              />
              <Input list="focus-labels" aria-label="What are you studying?" placeholder="What are you studying?" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
              <datalist id="focus-labels">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
              <Button type="submit" size="lg" className="w-full"><Play className="size-4" /> Start</Button>
            </form>
          )}
        </div>

        <div className="flex flex-col gap-10">
          <Card>
            <dl className="grid grid-cols-3 divide-x divide-border text-center">
              {[["Today", hours(byDay.get(today) ?? 0)], ["Last 7 days", hours(weekMinutes)], ["Streak", `${streak} ${streak === 1 ? "day" : "days"}`]].map(([name, value]) => (
                <div key={name} className="flex flex-col-reverse justify-end">
                  <dt className="text-sm text-muted-foreground">{name}</dt>
                  <dd className="num mb-1.5 text-2xl">{value}</dd>
                </div>
              ))}
            </dl>
            {bySubject.length > 0 && (
              <ul className="mt-6 flex flex-col gap-4">
                {bySubject.slice(0, 6).map(([name, m]) => (
                  <li key={name} style={hue(name)} className="text-sm">
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{name}</span>
                      <span className="shrink-0 text-muted-foreground">{hours(m)}</span>
                    </span>
                    <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-hue" style={{ width: `${(m / bySubject[0][1]) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {rows.length > 0 && (
            <Section title="Recent sessions">
              <List>
                {[...rows].sort((a, b) => b.ended_at.localeCompare(a.ended_at)).slice(0, 8).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-4">
                    <span className="min-w-0"><span className="block truncate leading-snug">{r.label || "Focus"}</span><span className="text-sm text-muted-foreground">{formatDay(istDate(r.ended_at))}, {formatIstTime(r.ended_at)}</span></span>
                    <span className="shrink-0 text-sm">{r.minutes} min</span>
                  </div>
                ))}
              </List>
            </Section>
          )}
          {onDevice && <p className="text-sm text-muted-foreground">Saved on this device for now. Sessions move to your account when the server is reachable.</p>}
        </div>
      </div>
    </>
  );
}
