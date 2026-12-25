"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ClipboardPaste, ExternalLink, FileUp, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import {
  getCalendarDay,
  getTodayIsoIST,
  parsePortalGrids,
  type PortalGrid,
  type PortalSection,
} from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import { extractGrids } from "@/lib/portal-capture";
import { cn } from "@/lib/utils";

const PORTALS: Array<{
  name: string;
  signIn: string;
  pages: Array<{ sections: PortalSection[]; label: string; where: string; href?: string }>;
}> = [
  {
    name: "Academia",
    signIn: "https://academia.srmist.edu.in/",
    pages: [
      {
        sections: ["timetable"],
        label: "Timetable",
        where: "My Time Table",
        href: "https://academia.srmist.edu.in/#Page:My_Time_Table_2023_24",
      },
      {
        sections: ["attendance", "marks"],
        label: "Attendance and test marks",
        where: "My Attendance",
        href: "https://academia.srmist.edu.in/#Page:My_Attendance",
      },
    ],
  },
  {
    name: "Student Portal",
    signIn: "https://sp.srmist.edu.in/srmiststudentportal/students/loginManager/youLogin.jsp",
    pages: [
      { sections: ["exam"], label: "Exam timetable", where: "Exam Time Table" },
      { sections: ["marks"], label: "Internal mark totals", where: "Internal Mark Details" },
      { sections: ["course_status"], label: "Results and credits", where: "Course Status" },
    ],
  },
];

const SECTION_LABEL: Record<PortalSection, [string, string]> = {
  timetable: ["class", "classes"],
  attendance: ["attendance record", "attendance records"],
  marks: ["mark", "marks"],
  exam: ["exam", "exams"],
  course_status: ["result", "results"],
};

interface SaveSummary {
  imported_enrollments: number;
  dropped_enrollments: number;
  new_records: number;
  updated_records: number;
  changes: string[];
}

export default function ConnectPage() {
  const { toast, refreshProfile } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [grids, setGrids] = useState<PortalGrid[]>([]);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<SaveSummary | null>(null);

  const defaultTerm = useMemo(() => getCalendarDay(getTodayIsoIST())?.term ?? "2026-27-odd", []);
  // Re-read every page together so marks can pick up course names from the attendance page.
  const result = useMemo(() => parsePortalGrids(grids, defaultTerm), [grids, defaultTerm]);

  const counts = useMemo(() => {
    const c: Record<PortalSection, number> = { timetable: result.enrollments.length, attendance: 0, marks: 0, exam: 0, course_status: 0 };
    for (const r of result.records) c[r.record_type]++;
    return c;
  }, [result]);

  const ready = result.sections.length > 0 || Object.keys(result.profile).length > 0;
  const hasInternalTotals = result.records.some((r) => r.metadata.assessment === "Internal total");
  const pageDone = (page: (typeof PORTALS)[number]["pages"][number]) => {
    if (page.where === "Internal Mark Details") return hasInternalTotals;
    if (page.where === "My Attendance") return counts.attendance > 0;
    return page.sections.some((s) => counts[s] > 0);
  };

  const receive = useCallback(
    (input: { html?: string; text?: string }) => {
      setSaved(null);
      try {
        const next = extractGrids(input);
        if (next.length === 0) {
          setMessage({
            tone: "error",
            text: "No SRM tables in that copy. Open one of the pages listed here, select everything, copy, then paste again.",
          });
          return;
        }
        const found = parsePortalGrids(next, defaultTerm);
        setGrids((prev) => [...prev, ...next]);
        const parts = found.sections.map((s) => {
          const n = s === "timetable" ? found.enrollments.length : found.records.filter((r) => r.record_type === s).length;
          return `${n} ${SECTION_LABEL[s][n === 1 ? 0 : 1]}`;
        });
        setMessage({ tone: "ok", text: parts.length > 0 ? `Found ${parts.join(" and ")}.` : "Found your profile details." });
      } catch (err) {
        setMessage({ tone: "error", text: err instanceof Error ? err.message : "That copy could not be read." });
      }
    },
    [defaultTerm]
  );

  async function pasteFromClipboard() {
    try {
      const items = await navigator.clipboard.read();
      const read = async (type: string) => {
        const item = items.find((i) => i.types.includes(type));
        return item ? (await item.getType(type)).text() : undefined;
      };
      receive({ html: await read("text/html"), text: await read("text/plain") });
    } catch {
      setMessage({ tone: "error", text: "Your browser blocked the button. Tap the box above, then paste there." });
    }
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/v1/academia/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: "student_copy",
          // A partly read timetable must not retire the courses it missed.
          complete_sections: result.sections.filter((s) => s !== "timetable" || result.skipped === 0),
          profile: result.profile,
          enrollments: result.enrollments.map((e) => ({ ...e, source_type: "academia_snapshot" })),
          records: result.records,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setMessage({ tone: "error", text: json?.error ?? "Saving failed. Your pages are still here, so try again." });
        return;
      }
      setSaved(json as SaveSummary);
      setGrids([]);
      setMessage(null);
      toast("Saved to Cadence", "success");
      await refreshProfile();
    } catch {
      setMessage({ tone: "error", text: "You appear to be offline. Your pages are still here, so try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <PageHeader title="Connect SRM" subtitle="Sign in on SRM's site, copy a page, paste it here. Do as many pages as you like." />

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          {PORTALS.map((portal) => (
            <Card key={portal.name} className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold">{portal.name}</h2>
                <a
                  href={portal.signIn}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 text-sm font-semibold hover:bg-[var(--surface-muted)]"
                >
                  Sign in <ExternalLink className="h-4 w-4" aria-hidden />
                </a>
              </div>
              <ul className="mt-2 divide-y divide-[var(--border)]">
                {portal.pages.map((page) => {
                  const done = pageDone(page);
                  return (
                    <li key={page.label} className="flex min-h-14 items-center gap-3 py-2">
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                          done ? "border-transparent bg-[var(--success)] text-white dark:text-[#042f2e]" : "border-[var(--border)]"
                        )}
                      >
                        {done && <Check className="h-4 w-4" aria-hidden />}
                        <span className="sr-only">{done ? "Added" : "Not added yet"}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{page.label}</p>
                        <p className="text-xs text-[var(--text-muted)]">Page: {page.where}</p>
                      </div>
                      {page.href && (
                        <a
                          href={page.href}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${page.where} on ${portal.name}`}
                          className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[var(--primary)] hover:underline"
                        >
                          Open
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-4 sm:p-5">
            <label htmlFor="portal-paste" className="text-base font-bold">
              Paste here
            </label>
            <p id="portal-paste-help" className="mt-1 text-sm text-[var(--text-muted)]">
              <span className="hidden pointer-fine:inline">On the SRM page press Ctrl+A, then Ctrl+C. Come back and press Ctrl+V.</span>
              <span className="pointer-fine:hidden">On the SRM page, press and hold, tap Select all, then Copy.</span>
            </p>
            <textarea
              id="portal-paste"
              aria-describedby="portal-paste-help"
              value=""
              onChange={(e) => receive({ text: e.target.value })}
              onPaste={(e) => {
                e.preventDefault();
                receive({ html: e.clipboardData.getData("text/html"), text: e.clipboardData.getData("text/plain") });
              }}
              placeholder="Tap here and paste"
              className="mt-3 h-28 w-full resize-none rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--bg)] p-4 text-base placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" className="min-h-11" onClick={() => void pasteFromClipboard()}>
                <ClipboardPaste className="h-4 w-4" aria-hidden /> Paste
              </Button>
              <Button variant="ghost" className="min-h-11" onClick={() => fileRef.current?.click()}>
                <FileUp className="h-4 w-4" aria-hidden /> Use a saved page
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".html,.htm,text/html"
                aria-label="Choose a saved SRM page"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) receive({ html: await file.text() });
                }}
              />
            </div>
            <p
              role="status"
              className={cn(
                "mt-3 text-sm font-medium empty:hidden",
                message?.tone === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
              )}
            >
              {message?.text}
            </p>
          </Card>

          {ready && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-base font-bold">Ready to save</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {result.sections.map((s) => (
                  <Badge key={s} tone="teal" className="text-xs">
                    {counts[s]} {SECTION_LABEL[s][counts[s] === 1 ? 0 : 1]}
                  </Badge>
                ))}
                {result.profile.batch && <Badge className="text-xs">Batch {result.profile.batch}</Badge>}
                {result.profile.semester && <Badge className="text-xs">Semester {result.profile.semester}</Badge>}
              </div>
              <ul className="mt-3 max-h-52 space-y-1 overflow-y-auto text-sm">
                {result.enrollments.map((e) => (
                  <li key={`${e.term}${e.course_code}${e.slot_label}`} className="flex justify-between gap-3">
                    <span className="truncate">{e.course_title}</span>
                    <span className="shrink-0 text-[var(--text-muted)]">Slot {e.slot_label}</span>
                  </li>
                ))}
                {result.records.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="truncate">
                      {r.title}
                      {r.metadata.assessment ? ` · ${r.metadata.assessment}` : ""}
                    </span>
                    <span className="shrink-0 text-[var(--text-muted)]">
                      {r.record_type === "exam"
                        ? (r.exam_date ?? "No date yet")
                        : r.record_type === "course_status"
                          ? (r.grade ?? "In progress")
                          : r.metric_value === null
                            ? "Absent"
                            : `${r.metric_value}/${r.metric_max}`}
                    </span>
                  </li>
                ))}
              </ul>
              {result.skipped > 0 && (
                <p className="mt-3 text-sm text-[var(--accent)]">
                  {result.skipped === 1 ? "1 row was" : `${result.skipped} rows were`} unclear and will not be saved.
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <Button size="lg" className="flex-1" onClick={() => void save()} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {saving ? "Saving" : "Save to Cadence"}
                </Button>
                <Button
                  size="lg"
                  variant="ghost"
                  aria-label="Clear pasted pages"
                  onClick={() => {
                    setGrids([]);
                    setMessage(null);
                  }}
                  disabled={saving}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </Card>
          )}

          {saved && (
            <Card className="border-[var(--success)] p-4 sm:p-5">
              <h2 className="text-base font-bold">Saved</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {saved.imported_enrollments} classes, {saved.new_records} new and {saved.updated_records} changed records
                {saved.dropped_enrollments > 0 ? `, ${saved.dropped_enrollments} dropped classes removed` : ""}.
              </p>
              {saved.changes.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {saved.changes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
              <Link href="/today" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--primary)] hover:underline">
                See your day
              </Link>
            </Card>
          )}

          <p className="flex items-start gap-2 px-1 text-sm text-[var(--text-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden />
            Your SRM password stays on SRM&apos;s site. Cadence never reads your register number or phone number.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
