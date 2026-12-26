"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Trash2 } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Badge, Button, Card, Input, List, PageHeader, Section, Select } from "@/components/ui";
import { formatClock, formatDay } from "@/lib/utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface DateRow {
  id: string;
  date: string;
  kind: "off" | "hours";
  start_time: string | null;
  end_time: string | null;
  label: string | null;
}

interface RuleRow {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  rule_kind: "preferred" | "unavailable" | "protected_study" | "club";
  label: string | null;
}

const KIND: Record<RuleRow["rule_kind"], string> = { preferred: "Good for meetings", protected_study: "Study time", unavailable: "Unavailable", club: "Club" };

export default function AvailabilityPage() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [rules, setRules] = useState<RuleRow[]>([]);
  /** Null until loaded, or when the database does not have this table yet. */
  const [dates, setDates] = useState<DateRow[] | null>(null);
  const [newDate, setNewDate] = useState({ date: getTodayIsoIST(new Date(Date.now() + 86400000)), kind: "off" as DateRow["kind"], start_time: "10:00", end_time: "16:00" });
  const [previewDate, setPreviewDate] = useState(getTodayIsoIST());
  const [preview, setPreview] = useState<{
    dayOrder: number | null;
    academicState: "verified" | "no_classes" | "unknown";
    slots: Array<{ starts_at: string; local_start: string; local_end: string; status: "free" | "busy" | "unknown"; reasons: string[] }>;
  } | null>(null);

  const [newRule, setNewRule] = useState({
    day_of_week: 1,
    start_time: "18:00",
    end_time: "20:00",
    rule_kind: "protected_study" as RuleRow["rule_kind"],
    label: "Study",
  });

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("availability_rules")
      .select("*")
      .eq("user_id", user.id)
      .order("day_of_week")
      .order("start_time");
    setRules((data ?? []) as RuleRow[]);
    const special = await supabase.from("availability_dates").select("*").eq("user_id", user.id).gte("date", getTodayIsoIST()).order("date");
    setDates(special.error ? null : (special.data as DateRow[]));

    const res = await fetch(`/api/v1/availability?date=${previewDate}&duration=30`);
    if (res.ok) setPreview(await res.json());
  }, [supabase, user, previewDate]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addRule(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from("availability_rules").insert({
      user_id: user.id,
      day_of_week: Number(newRule.day_of_week),
      start_time: newRule.start_time,
      end_time: newRule.end_time,
      rule_kind: newRule.rule_kind,
      label: newRule.label,
    });
    if (error) {
      toast("Not saved", "error", newRule.end_time <= newRule.start_time ? "The end must be after the start." : error.message);
      return;
    }
    toast("Saved", "success");
    void load();
  }

  async function addDate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const hours = newDate.kind === "hours";
    if (hours && newDate.end_time <= newDate.start_time) {
      toast("Not saved", "error", "The end must be after the start.");
      return;
    }
    const { error } = await supabase
      .from("availability_dates")
      .upsert({ user_id: user.id, date: newDate.date, kind: newDate.kind, start_time: hours ? newDate.start_time : null, end_time: hours ? newDate.end_time : null }, { onConflict: "user_id,date" });
    if (error) {
      toast("Not saved", "error", error.message);
      return;
    }
    toast("Saved", "success", hours ? "Only these hours are open that day." : "No one can book that day.");
    void load();
  }

  async function removeDate(id: string) {
    const { error } = await supabase.from("availability_dates").delete().eq("id", id);
    if (error) toast("Not removed", "error", error.message);
    void load();
  }

  async function removeRule(id: string) {
    const { error } = await supabase.from("availability_rules").delete().eq("id", id);
    if (error) toast("Not removed", "error", error.message);
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        title="Free hours"
        subtitle="Set hours you want to keep, and see when you are free."
      />

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        <div className="flex flex-col gap-10 lg:col-span-5">
          <Card>
            <h2 className="text-2xl">Add hours</h2>
            <form onSubmit={addRule} className="mt-4 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2.5">
                <Select
                  aria-label="Day"
                  value={newRule.day_of_week}
                  onChange={(e) => setNewRule({ ...newRule, day_of_week: Number(e.target.value) })}
                >
                  {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </Select>
                <Select
                  aria-label="Kind"
                  value={newRule.rule_kind}
                  onChange={(e) => setNewRule({ ...newRule, rule_kind: e.target.value as RuleRow["rule_kind"] })}
                >
                  {Object.entries(KIND).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Input type="time" aria-label="From" value={newRule.start_time} onChange={(e) => setNewRule({ ...newRule, start_time: e.target.value })} />
                <Input type="time" aria-label="To" value={newRule.end_time} onChange={(e) => setNewRule({ ...newRule, end_time: e.target.value })} />
              </div>
              <Input aria-label="Name" placeholder="Name, like DSA practice" maxLength={120} value={newRule.label} onChange={(e) => setNewRule({ ...newRule, label: e.target.value })} />
              <Button type="submit" className="w-full">Add hours</Button>
            </form>
          </Card>

          {dates && (
            <Card>
              <h2 className="text-2xl">One day is different</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Going home or busy with a fest? Change just that date.</p>
              <form onSubmit={addDate} className="mt-4 flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <Input type="date" required aria-label="Date to change" min={getTodayIsoIST()} value={newDate.date} onChange={(e) => setNewDate({ ...newDate, date: e.target.value })} />
                  <Select aria-label="What changes" value={newDate.kind} onChange={(e) => setNewDate({ ...newDate, kind: e.target.value as DateRow["kind"] })}>
                    <option value="off">Day off</option>
                    <option value="hours">Other hours</option>
                  </Select>
                  {newDate.kind === "hours" && (
                    <>
                      <Input type="time" required aria-label="Open from" value={newDate.start_time} onChange={(e) => setNewDate({ ...newDate, start_time: e.target.value })} />
                      <Input type="time" required aria-label="Open until" value={newDate.end_time} onChange={(e) => setNewDate({ ...newDate, end_time: e.target.value })} />
                    </>
                  )}
                </div>
                <Button type="submit" variant="outline" className="w-full">Save this date</Button>
              </form>
              {dates.length > 0 && (
                <ul className="mt-4 divide-y divide-foreground/[0.06]">
                  {dates.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-1">
                      <span>
                        {formatDay(d.date)}
                        <span className="block text-sm text-muted-foreground">{d.kind === "off" ? "Day off" : `${formatClock(String(d.start_time))} to ${formatClock(String(d.end_time))}`}</span>
                      </span>
                      <Button variant="ghost" size="icon" aria-label={`Remove ${formatDay(d.date)}`} onClick={() => void removeDate(d.id)}>
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {rules.length > 0 && (
            <Section title="Your hours">
              <List>
                {rules.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2 pr-2 pl-5">
                    <div className="min-w-0">
                      <p>{r.label || KIND[r.rule_kind]}</p>
                      <p className="text-sm text-muted-foreground">
                        {DAYS[r.day_of_week]}, {formatClock(String(r.start_time))} to {formatClock(String(r.end_time))}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <Badge variant={r.rule_kind === "preferred" ? "success" : r.rule_kind === "protected_study" ? "warning" : "outline"}>{KIND[r.rule_kind]}</Badge>
                      <Button variant="ghost" size="icon" onClick={() => void removeRule(r.id)} aria-label={`Remove ${r.label || DAYS[r.day_of_week]}`}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </List>
            </Section>
          )}
        </div>

        <Card className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl">Free time on a day</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {!preview ? "Loading" : preview.dayOrder ? `Day order ${preview.dayOrder}` : "No classes this day"}
              </p>
            </div>
            <Input type="date" aria-label="Date" className="w-auto" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} />
          </div>

          {preview?.academicState === "unknown" && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-dashed border-(--unknown)/50 bg-muted/60 p-4 text-sm leading-relaxed">
              <AlertTriangle aria-hidden className="mt-1 size-4 shrink-0 text-(--warning)" />
              <span>
                Your timetable is not here yet, so class hours show as not known. <Link href="/connect" className="font-semibold underline">Import it from SRM</Link>
              </span>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Badge variant="success">Free</Badge>
            <Badge variant="outline">Busy</Badge>
            <Badge variant="unknown">Not known</Badge>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {(preview?.slots ?? []).map((slot) => (
              <div
                key={slot.starts_at}
                className={
                  slot.status === "free"
                    ? "rounded-xl border border-(--success)/30 bg-(--success)/12 px-2.5 py-2 text-center tabular-nums text-sm text-(--success)"
                    : slot.status === "busy"
                      ? "rounded-xl border border-border px-2.5 py-2 text-center tabular-nums text-sm text-muted-foreground"
                      : "unknown-hatch rounded-xl border border-dashed border-(--unknown)/50 px-2.5 py-2 text-center tabular-nums text-sm text-muted-foreground"
                }
              >
                {formatClock(slot.local_start)}
                {slot.reasons.length > 0 && (
                  <p className="mt-0.5 truncate text-xs font-normal">{slot.reasons[0].replaceAll("_", " ")}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
