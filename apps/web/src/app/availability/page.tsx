"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, PageHeader } from "@/components/ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface RuleRow {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  rule_kind: "preferred" | "unavailable" | "protected_study" | "club";
  label: string | null;
}

export default function AvailabilityPage() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [rules, setRules] = useState<RuleRow[]>([]);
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
    label: "Deep Study Block",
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

  async function removeRule(id: string) {
    const { error } = await supabase.from("availability_rules").delete().eq("id", id);
    if (error) toast("Not removed", "error", error.message);
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        title="Availability"
        subtitle="Set hours you want to keep, and see when you are free."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <h2 className="text-base font-bold">Add hours</h2>
            <form onSubmit={addRule} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  aria-label="Day"
                  value={newRule.day_of_week}
                  onChange={(e) => setNewRule({ ...newRule, day_of_week: Number(e.target.value) })}
                  className="h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
                <select
                  aria-label="Kind"
                  value={newRule.rule_kind}
                  onChange={(e) => setNewRule({ ...newRule, rule_kind: e.target.value as RuleRow["rule_kind"] })}
                  className="h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option value="preferred">Good for meetings</option>
                  <option value="protected_study">Study time</option>
                  <option value="unavailable">Unavailable</option>
                  <option value="club">Club</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Input type="time" aria-label="From" value={newRule.start_time} onChange={(e) => setNewRule({ ...newRule, start_time: e.target.value })} />
                <Input type="time" aria-label="To" value={newRule.end_time} onChange={(e) => setNewRule({ ...newRule, end_time: e.target.value })} />
              </div>
              <Input aria-label="Name" placeholder="Name, like DSA practice" maxLength={120} value={newRule.label} onChange={(e) => setNewRule({ ...newRule, label: e.target.value })} />
              <Button type="submit" className="w-full"><Plus className="h-4 w-4" /> Add</Button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 text-base font-bold">Your hours</h2>
            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl bg-[var(--bg)] px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{DAYS[r.day_of_week]}</span>{" "}
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {String(r.start_time).slice(0, 5)}–{String(r.end_time).slice(0, 5)}
                    </span>
                    <Badge tone={r.rule_kind === "preferred" ? "green" : r.rule_kind === "protected_study" ? "amber" : "neutral"} className="ml-2">
                      {r.rule_kind.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <button type="button" onClick={() => void removeRule(r.id)} className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)]" aria-label={`Remove ${r.label || DAYS[r.day_of_week]}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold">
                <Clock className="h-4 w-4 text-[var(--primary)]" /> Free time on a day
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {!preview ? "Loading" : preview.dayOrder ? `Day order ${preview.dayOrder}` : "No classes this day"}
              </p>
            </div>
            <Input type="date" aria-label="Date" className="w-44" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} />
          </div>

          {preview?.academicState === "unknown" && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-dashed border-[var(--unknown)]/50 bg-[var(--surface-muted)]/60 p-3 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <span>
                Your timetable is not here yet, so class hours show as not known. <Link href="/connect" className="font-semibold underline">Import it from SRM</Link>
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Free</span>
            <span className="flex items-center gap-1 text-[var(--accent)]">■ Busy</span>
            <Badge tone="unknown">Not known</Badge>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {(preview?.slots ?? []).map((slot) => (
              <div
                key={slot.starts_at}
                className={
                  slot.status === "free"
                    ? "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-center font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-300"
                    : slot.status === "busy"
                      ? "rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-2 text-center font-mono-tabular text-xs font-semibold text-[var(--accent)]"
                      : "unknown-hatch rounded-xl border border-dashed border-[var(--unknown)]/50 px-2.5 py-2 text-center font-mono-tabular text-xs text-[var(--text-muted)]"
                }
              >
                {slot.local_start}
                {slot.reasons.length > 0 && (
                  <p className="mt-0.5 truncate text-[11px] font-normal">{slot.reasons[0].replaceAll("_", " ")}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
