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
import { useApp } from "@/components/providers";
import { Badge, Button, Card } from "@/components/ui";
import { useSrm } from "@/components/srm-connect";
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

/** For browsers, and for the Student Portal, which does not allow apps to read it. The student copies a page and pastes it. */
export function SrmPaste() {
  // Where the app reads Academia by itself, a link out to it only leads people away.
  const { supported, result: synced } = useSrm();
  const unread = synced?.ok === false && synced.problem === "changed";
  const portals = PORTALS.filter((p) => !supported || unread || p.name !== "Academia");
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-4">
          {portals.map((portal) => (
            <Card key={portal.name}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl">{portal.name}</h2>
                <Button variant="outline" asChild>
                  <a href={portal.signIn} target="_blank" rel="noreferrer" aria-label={`Sign in to ${portal.name}`}>
                    Sign in <ExternalLink />
                  </a>
                </Button>
              </div>
              <ul className="mt-2 divide-y divide-border">
                {portal.pages.map((page) => {
                  const done = pageDone(page);
                  return (
                    <li key={page.label} className="flex min-h-14 items-center gap-3 py-2">
                      <span
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-full border",
                          done ? "border-transparent bg-(--success) text-primary-foreground" : "border-border"
                        )}
                      >
                        {done && <Check className="size-4" aria-hidden />}
                        <span className="sr-only">{done ? "Added" : "Not added yet"}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="leading-snug">{page.label}</p>
                        <p className="text-sm text-muted-foreground">Page: {page.where}</p>
                      </div>
                      {page.href && (
                        <Button variant="ghost" asChild>
                          <a href={page.href} target="_blank" rel="noreferrer" aria-label={`Open ${page.where} on ${portal.name}`}>
                            Open
                          </a>
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-24">
          <Card>
            <h2 className="text-2xl">
              <label htmlFor="portal-paste">Paste here</label>
            </h2>
            <p id="portal-paste-help" className="mt-1 text-sm text-muted-foreground">
              <span className="hidden pointer-fine:inline">SRM opens in a new tab. On its page press Ctrl+A, then Ctrl+C. Come back here and press Ctrl+V.</span>
              <span className="pointer-fine:hidden">SRM opens outside Cadence. On its page, press and hold, tap Select all, then Copy. Come back here and paste.</span>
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
              className="mt-4 h-40 w-full resize-none rounded-2xl border-2 border-dashed border-foreground/15 bg-background p-5 text-lg placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void pasteFromClipboard()}>
                <ClipboardPaste className="size-4" aria-hidden /> Paste
              </Button>
              <Button variant="ghost" onClick={() => fileRef.current?.click()}>
                <FileUp className="size-4" aria-hidden /> Use a saved page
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
                message?.tone === "error" ? "text-destructive" : "text-(--success)"
              )}
            >
              {message?.text}
            </p>
          </Card>

          {ready && (
            <Card>
              <h2 className="text-2xl">Ready to save</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {result.sections.map((s) => (
                  <Badge key={s} variant="secondary" className="text-xs">
                    {counts[s]} {SECTION_LABEL[s][counts[s] === 1 ? 0 : 1]}
                  </Badge>
                ))}
                {result.profile.batch && <Badge className="text-xs">Batch {result.profile.batch}</Badge>}
                {result.profile.semester && <Badge className="text-xs">Semester {result.profile.semester}</Badge>}
              </div>
              <ul className="mt-3 max-h-52 flex flex-col gap-1 overflow-y-auto text-sm">
                {result.enrollments.map((e) => (
                  <li key={`${e.term}${e.course_code}${e.slot_label}`} className="flex justify-between gap-3">
                    <span className="truncate">{e.course_title}</span>
                    <span className="shrink-0 text-muted-foreground">Slot {e.slot_label}</span>
                  </li>
                ))}
                {result.records.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="truncate">
                      {r.title}
                      {r.metadata.assessment ? `, ${r.metadata.assessment}` : ""}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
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
                <p className="mt-3 text-sm text-(--accent)">
                  {result.skipped === 1 ? "1 row was" : `${result.skipped} rows were`} unclear and will not be saved.
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <Button size="lg" className="flex-1" onClick={() => void save()} disabled={saving}>
                  {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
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
                  <RotateCcw className="size-4" aria-hidden />
                </Button>
              </div>
            </Card>
          )}

          {saved && (
            <Card className="border-(--success)">
              <h2 className="text-2xl">Saved</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">
                {saved.imported_enrollments} classes, {saved.new_records} new and {saved.updated_records} changed records
                {saved.dropped_enrollments > 0 ? `, ${saved.dropped_enrollments} dropped classes removed` : ""}.
              </p>
              {saved.changes.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1 text-sm">
                  {saved.changes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
              <Button className="mt-4" asChild>
                <Link href="/today">See your day</Link>
              </Button>
            </Card>
          )}

          <p className="flex items-start gap-2 px-1 text-sm text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-(--success)" aria-hidden />
            You copy these pages yourself. Cadence never reads your register number or phone number.
          </p>
        </div>
      </div>
  );
}
