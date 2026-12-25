"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
      toast("Invalid rule", "error", error.message);
      return;
    }
    toast("Availability rule saved", "success");
    void load();
  }

  async function removeRule(id: string) {
    await supabase.from("availability_rules").delete().eq("id", id);
    void load();
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 2 · Intelligent Availability"
        title="Availability Engine"
        subtitle="Deterministic interval calculation separating Confirmed Free, Confirmed Busy, and Unknown (missing academic records)."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <h2 className="text-base font-bold">Add Rule</h2>
            <form onSubmit={addRule} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={newRule.day_of_week}
                  onChange={(e) => setNewRule({ ...newRule, day_of_week: Number(e.target.value) })}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
                <select
                  value={newRule.rule_kind}
                  onChange={(e) => setNewRule({ ...newRule, rule_kind: e.target.value as RuleRow["rule_kind"] })}
                  className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option value="preferred">Preferred Free</option>
                  <option value="protected_study">Protected Study</option>
                  <option value="unavailable">Unavailable</option>
                  <option value="club">Club Commitment</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Input type="time" value={newRule.start_time} onChange={(e) => setNewRule({ ...newRule, start_time: e.target.value })} />
                <Input type="time" value={newRule.end_time} onChange={(e) => setNewRule({ ...newRule, end_time: e.target.value })} />
              </div>
              <Input placeholder="Label (e.g. DSA Practice)" value={newRule.label} onChange={(e) => setNewRule({ ...newRule, label: e.target.value })} />
              <Button type="submit" className="w-full"><Plus className="h-4 w-4" /> Add Rule</Button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 text-base font-bold">Configured Rules ({rules.length})</h2>
            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl bg-[var(--bg)] px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{DAYS[r.day_of_week]}</span>{" "}
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {String(r.start_time).slice(0, 5)}–{String(r.end_time).slice(0, 5)}
                    </span>
                    <Badge tone={r.rule_kind === "preferred" ? "green" : r.rule_kind === "protected_study" ? "amber" : "neutral"} className="ml-2">
                      {r.rule_kind.replace("_", " ")}
                    </Badge>
                  </div>
                  <button type="button" onClick={() => void removeRule(r.id)} className="cursor-pointer p-1 text-[var(--text-muted)] hover:text-[var(--danger)]" aria-label="Remove rule">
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
                <Clock className="h-4 w-4 text-[var(--primary)]" /> Live Slot Computation
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {preview?.dayOrder ? `SRM Day Order ${preview.dayOrder}` : "No day order / holiday"} · State:{" "}
                <strong>{preview?.academicState ?? "loading"}</strong>
              </p>
            </div>
            <Input type="date" className="w-44" value={previewDate} onChange={(e) => setPreviewDate(e.target.value)} />
          </div>

          {preview?.academicState === "unknown" && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-dashed border-[var(--unknown)]/50 bg-[var(--surface-muted)]/60 p-3 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <span>
                Your personal class enrollments aren&apos;t connected yet, so teaching hours (08:00–18:10) stay explicitly <strong>Unknown</strong> instead of being falsely advertised as Free. Import your snapshot in Academics.
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Confirmed Free</span>
            <span className="flex items-center gap-1 text-[var(--accent)]">■ Confirmed Busy</span>
            <Badge tone="unknown">Unknown (unverified)</Badge>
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
                  <p className="mt-0.5 truncate text-[9px] font-normal">{slot.reasons[0].replace("_", " ")}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
