"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  GraduationCap,
  Sparkles,
  BookOpen,
  Search,
  CheckCircle2,
  FileText,
  Eye,
  Download,
  RefreshCw,
  Calculator,
  Plus,
  Trash2,
  ExternalLink,
  Lightbulb,
  FolderOpen,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Modal, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";

type Tab = "overview" | "studyhub" | "pyq" | "tools" | "curriculum";

interface PyqFileItem {
  id: string;
  filename?: string;
  proxy_url: string;
  download_url: string;
}

interface PyqPaperItem {
  id: string;
  title?: string;
  exam_type?: string;
  year?: string | number;
  files?: PyqFileItem[];
}

interface HelperItem {
  label: string;
  url: string;
  embedUrl: string | null;
  kind: string;
}

interface HelperSubject {
  name: string;
  semester: number;
  pyqs: HelperItem[];
  notes: HelperItem[];
  strategies: string[];
  tip: string | null;
}

interface ViewerDoc {
  title: string;
  embedUrl: string;
  downloadUrl?: string;
  externalUrl?: string;
}

const GRADE_POINTS: Record<string, number> = {
  O: 10,
  "A+": 9,
  A: 8,
  "B+": 7,
  B: 6,
  C: 5,
  F: 0,
};

export default function AcademicsPage() {
  const { user, profile, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("overview");

  const [enrollments, setEnrollments] = useState<Array<{ id: string; course_code: string; course_title: string; slot_label: string; room: string | null; term: string; faculty_name?: string | null; credits?: number | null }>>([]);
  const [acadRecords, setAcadRecords] = useState<Array<{ id: string; record_type: string; course_code: string | null; title: string; metric_value: number | null; metric_max: number | null; percentage: number | null; grade: string | null; exam_date: string | null; start_time: string | null; hall: string | null }>>([]);
  const [plans, setPlans] = useState<Array<{ id: string; course_code: string; recommended_topic: string; reason: string; duration_minutes: number; proposed_starts_at: string | null; proposed_ends_at: string | null; status: string }>>([]);
  const [agentBusy, setAgentBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [agentOutput, setAgentOutput] = useState<{ recommendation: string } | null>(null);

  // Built-in Document / PDF Viewer Modal
  const [viewerDoc, setViewerDoc] = useState<ViewerDoc | null>(null);

  // Study Hub (Semesters 1–8)
  const [hubSemester, setHubSemester] = useState<number>(profile?.semester && profile.semester >= 1 && profile.semester <= 8 ? profile.semester : 1);
  const [hubQuery, setHubQuery] = useState("");
  const [hubSubjects, setHubSubjects] = useState<HelperSubject[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<HelperSubject | null>(null);
  const [hubTotals, setHubTotals] = useState<{ subjects: number; pyqs: number; notes: number; strategies: number } | null>(null);

  // PYQ Library (5,745 Courses)
  const [pyqQuery, setPyqQuery] = useState("");
  const [pyqCourses, setPyqCourses] = useState<Array<{ id: string; course_code: string; course_name: string }>>([]);
  const [pyqMeta, setPyqMeta] = useState<{ total_indexed: number; total_matching: number }>({ total_indexed: 5745, total_matching: 0 });
  const [pyqBusy, setPyqBusy] = useState(false);
  const [pyqYearFilter, setPyqYearFilter] = useState("");
  const [pyqDetail, setPyqDetail] = useState<{
    course_code: string;
    course?: { course_name?: string } | null;
    papers: PyqPaperItem[];
    analysis: { totalPapers: number; topics: Array<{ topic: string; appearance_count: number; priority_score: number }>; disclaimer: string };
  } | null>(null);

  // Curriculum & Calendar updates
  const [catalogSummary, setCatalogSummary] = useState<{
    counts: Record<string, number>;
    reconciliation_diffs: Array<{ date: string; field: string; canonical_value: string; secondary_value: string }>;
  } | null>(null);
  const [currRows, setCurrRows] = useState<Array<{ specialization: string; semester: number; title: string; credits: number }>>([]);
  const [currQuery, setCurrQuery] = useState("");
  const [currSpec, setCurrSpec] = useState("");
  const [specs, setSpecs] = useState<string[]>([]);

  // Built-in Calculators (Attendance Margin + SGPA)
  const [attPresent, setAttPresent] = useState("42");
  const [attTotal, setAttTotal] = useState("50");
  const [attTarget, setAttTarget] = useState("75");
  const [sgpaRows, setSgpaRows] = useState<Array<{ id: number; name: string; credits: string; grade: string }>>([
    { id: 1, name: "Course 1", credits: "4", grade: "O" },
    { id: 2, name: "Course 2", credits: "3", grade: "A+" },
    { id: 3, name: "Course 3", credits: "3", grade: "A" },
  ]);

  const loadBase = useCallback(async () => {
    const catRes = await fetch("/api/v1/academics/catalog?section=summary").then((r) => (r.ok ? r.json() : null));
    if (catRes) setCatalogSummary(catRes);

    if (user) {
      const [enrQ, plQ, recQ] = await Promise.all([
        supabase.from("student_enrollments").select("*").eq("user_id", user.id).eq("is_active", true),
        supabase.from("study_plans").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
        supabase.from("student_academic_records").select("*").eq("user_id", user.id).order("record_type"),
      ]);
      setEnrollments((enrQ.data ?? []) as typeof enrollments);
      setPlans((plQ.data ?? []) as typeof plans);
      setAcadRecords((recQ.data ?? []) as typeof acadRecords);
    }
  }, [supabase, user]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  // Live Realtime updates whenever Academia / Student Portal sync changes courses, marks, exams, or study plans
  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`academics-live-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "student_enrollments", filter: `user_id=eq.${user.id}` }, () => void loadBase())
      .on("postgres_changes", { event: "*", schema: "public", table: "student_academic_records", filter: `user_id=eq.${user.id}` }, () => void loadBase())
      .on("postgres_changes", { event: "*", schema: "public", table: "study_plans", filter: `user_id=eq.${user.id}` }, () => void loadBase())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, user, loadBase]);

  // Load Study Hub semester
  useEffect(() => {
    if (tab !== "studyhub") return;
    const qs = new URLSearchParams({ semester: hubQuery.trim() ? "all" : String(hubSemester) });
    if (hubQuery.trim()) qs.set("q", hubQuery.trim());
    fetch(`/api/v1/academics/helper?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setHubTotals(d.totals ?? null);
        const flat: HelperSubject[] = (d.semesters ?? []).flatMap((s: { subjects: HelperSubject[] }) => s.subjects);
        setHubSubjects(flat);
        setSelectedSubject((prev) => (prev && flat.some((x) => x.name === prev.name && x.semester === prev.semester) ? prev : flat[0] ?? null));
      });
  }, [tab, hubSemester, hubQuery]);

  // Load initial PYQ courses slice when opening tab
  const searchPyqCourses = useCallback(async (overrideQuery?: string) => {
    setPyqBusy(true);
    try {
      const q = overrideQuery !== undefined ? overrideQuery : pyqQuery;
      const res = await fetch(`/api/v1/academics/pyq?mode=courses&limit=45&q=${encodeURIComponent(q)}`);
      const json = await res.json();
      setPyqCourses(json.courses ?? []);
      setPyqMeta({ total_indexed: json.total_indexed ?? 5745, total_matching: json.total_matching ?? 0 });
    } finally {
      setPyqBusy(false);
    }
  }, [pyqQuery]);

  useEffect(() => {
    if (tab === "pyq" && pyqCourses.length === 0) {
      void searchPyqCourses("");
    }
  }, [tab, pyqCourses.length, searchPyqCourses]);

  // Curriculum tab loader
  useEffect(() => {
    if (tab !== "curriculum") return;
    const qs = new URLSearchParams({ section: "curriculum" });
    if (currQuery.trim()) qs.set("q", currQuery.trim());
    if (currSpec) qs.set("specialization", currSpec);
    fetch(`/api/v1/academics/catalog?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setCurrRows(d.rows ?? []);
          if (d.specializations?.length) setSpecs(d.specializations);
        }
      });
  }, [tab, currQuery, currSpec]);

  async function syncFromPortal() {
    setSyncing(true);
    try {
      const res = await fetch("/api/v1/academia/live-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interactive: false }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast("Connect portal in Settings first", "info", json.error || json.message);
        return;
      }
      if (json.needs_user_action === "captcha") {
        toast("Verification needed", "info", "Open Settings to finish SRM sign-in verification.");
        return;
      }
      toast("Checked for updates!", "success", json.import ? `${json.import.imported_enrollments} course(s) synced.` : json.message);
      void loadBase();
    } finally {
      setSyncing(false);
    }
  }

  async function runStudyPlan() {
    setAgentBusy(true);
    try {
      const res = await fetch("/api/v1/agents/academic-intelligence", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast("Could not build study plan", "error", json.error);
        return;
      }
      setAgentOutput({ recommendation: json.recommendation });
      toast("Study plan updated!", "success");
      void loadBase();
    } finally {
      setAgentBusy(false);
    }
  }

  async function acceptPlanToCalendar(plan: typeof plans[0]) {
    if (!user || !plan.proposed_starts_at || !plan.proposed_ends_at) return;
    await supabase.from("personal_events").insert({
      user_id: user.id,
      title: `Study: ${plan.course_code} — ${plan.recommended_topic}`,
      category: "study",
      starts_at: plan.proposed_starts_at,
      ends_at: plan.proposed_ends_at,
      is_protected: true,
      source: "academic_agent",
    });
    await supabase.from("study_plans").update({ status: "accepted" }).eq("id", plan.id);
    toast("Added to your Calendar!", "success");
    void loadBase();
  }

  async function loadCoursePapers(code: string) {
    setPyqBusy(true);
    setPyqYearFilter("");
    try {
      const res = await fetch(`/api/v1/academics/pyq?mode=papers&course_code=${encodeURIComponent(code)}`);
      const json = await res.json();
      setPyqDetail(json);
    } finally {
      setPyqBusy(false);
    }
  }

  function jumpToPyqForSubject(subjectName: string) {
    const clean = subjectName.replace(/\(.*?\)/g, "").trim();
    setTab("pyq");
    setPyqQuery(clean);
    void searchPyqCourses(clean);
  }

  // Attendance margin math
  const attStats = useMemo(() => {
    const present = Math.max(0, Number(attPresent) || 0);
    const total = Math.max(1, Number(attTotal) || 1);
    const target = Math.min(99, Math.max(50, Number(attTarget) || 75)) / 100;
    const clampedPresent = Math.min(present, total);
    const pct = (clampedPresent / total) * 100;
    if (clampedPresent / total >= target) {
      const canMiss = Math.floor(clampedPresent / target - total);
      return { pct, status: "safe" as const, message: `You can miss ${Math.max(0, canMiss)} more class(es) and stay at or above ${Math.round(target * 100)}%.` };
    }
    const needAttend = Math.ceil((target * total - clampedPresent) / (1 - target));
    return { pct, status: "risk" as const, message: `Attend the next ${Math.max(1, needAttend)} consecutive class(es) to reach ${Math.round(target * 100)}%.` };
  }, [attPresent, attTotal, attTarget]);

  // SGPA math
  const sgpaStats = useMemo(() => {
    let totalCred = 0;
    let totalPts = 0;
    for (const r of sgpaRows) {
      const cr = Math.max(0, Number(r.credits) || 0);
      totalCred += cr;
      totalPts += cr * (GRADE_POINTS[r.grade] ?? 0);
    }
    return { credits: totalCred, sgpa: totalCred > 0 ? totalPts / totalCred : 0 };
  }, [sgpaRows]);

  const filteredPapers = useMemo(() => {
    if (!pyqDetail) return [];
    if (!pyqYearFilter) return pyqDetail.papers;
    return pyqDetail.papers.filter((p) => String(p.year || "") === pyqYearFilter);
  }, [pyqDetail, pyqYearFilter]);

  const uniqueYears = useMemo(() => {
    if (!pyqDetail) return [];
    return Array.from(new Set(pyqDetail.papers.map((p) => String(p.year || "")).filter(Boolean))).sort().reverse();
  }, [pyqDetail]);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Academics"
        title="Academics & Study Hub"
        subtitle="Your live courses, marks, exams, semester-wise notes, past papers, and calculators — all inside Cadence."
        actions={
          <>
            <Button variant="outline" onClick={() => void syncFromPortal()} disabled={syncing}>
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing..." : "Sync Portal"}
            </Button>
            <Button onClick={() => void runStudyPlan()} disabled={agentBusy}>
              <Sparkles className="h-4 w-4" /> {agentBusy ? "Planning..." : "Update Study Plan"}
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap gap-2 border-b border-[var(--border)] pb-2">
        {[
          { id: "overview", label: "My Courses & Marks" },
          { id: "studyhub", label: "Study Hub (Sem 1–8)" },
          { id: "pyq", label: `PYQ Library (${pyqMeta.total_indexed.toLocaleString()})` },
          { id: "tools", label: "GPA & Attendance" },
          { id: "curriculum", label: "Curriculum & Updates" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as Tab)}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              tab === t.id ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: MY COURSES & MARKS */}
      {tab === "overview" && (
        <div className="space-y-6">
          {agentOutput && (
            <Card className="border-[var(--primary)]/40 bg-[var(--primary-soft)]/25">
              <div className="flex items-start gap-4">
                <PipAvatar mood="studying" theme={profile?.pet_theme || "teal"} size={56} />
                <div className="flex-1">
                  <Badge tone="teal">Suggested Study Plan</Badge>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                    {agentOutput.recommendation}
                  </p>
                </div>
              </div>
            </Card>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <h2 className="flex items-center gap-2 text-base font-bold">
                <GraduationCap className="h-4 w-4 text-[var(--primary)]" /> Enrolled Courses ({enrollments.length})
              </h2>
              {enrollments.length === 0 ? (
                <div className="mt-3 space-y-3 rounded-xl bg-[var(--bg)] p-4 text-xs text-[var(--text-muted)]">
                  <p>No courses synced yet. Connect your SRM Academia & Student Portal in Settings to load your timetable, marks, and exams automatically.</p>
                  <Link href="/settings">
                    <Button size="sm">Connect SRM Portal</Button>
                  </Link>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {enrollments.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-bold">{e.course_code} · {e.course_title}</p>
                        <p className="font-mono-tabular text-[var(--text-muted)]">
                          Slot {e.slot_label} {e.credits ? `· ${e.credits} cr` : ""} {e.faculty_name ? `· ${e.faculty_name}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTab("pyq");
                          setPyqQuery(e.course_code);
                          void searchPyqCourses(e.course_code);
                          void loadCoursePapers(e.course_code);
                        }}
                        className="shrink-0 cursor-pointer rounded-lg bg-[var(--primary-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--primary)]"
                      >
                        PYQs
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="text-base font-bold">Study Sessions ({plans.length})</h2>
              <div className="mt-3 space-y-2">
                {plans.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Tap <strong>Update Study Plan</strong> to get conflict-free study blocks based on your courses and free hours.</p>
                ) : (
                  plans.map((p) => (
                    <div key={p.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{p.course_code} — {p.recommended_topic}</span>
                        <Badge tone={p.status === "accepted" ? "green" : "amber"}>{p.status}</Badge>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">{p.reason}</p>
                      {p.status === "proposed" && p.proposed_starts_at && (
                        <Button size="sm" className="mt-2.5" onClick={() => void acceptPlanToCalendar(p)}>
                          Add to Calendar
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {acadRecords.length > 0 && (
            <div className="grid gap-6 md:grid-cols-3">
              <Card>
                <h3 className="mb-3 text-sm font-extrabold">Internal Marks ({acadRecords.filter((r) => r.record_type === "marks").length})</h3>
                <div className="space-y-1.5 text-xs">
                  {acadRecords.filter((r) => r.record_type === "marks").map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
                      <span className="truncate pr-2 font-medium">{r.course_code} · {r.title}</span>
                      <Badge tone={typeof r.percentage === "number" && r.percentage >= 70 ? "green" : "amber"}>
                        {r.metric_value}/{r.metric_max}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-sm font-extrabold">Exam Timetable ({acadRecords.filter((r) => r.record_type === "exam").length})</h3>
                <div className="space-y-1.5 text-xs">
                  {acadRecords.filter((r) => r.record_type === "exam").map((r) => (
                    <div key={r.id} className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
                      <p className="truncate font-semibold">{r.course_code} · {r.title}</p>
                      <p className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {r.exam_date ? `${r.exam_date} ${r.start_time || ""}` : "Date TBA"} {r.hall ? `· Hall ${r.hall}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-sm font-extrabold">Course History ({acadRecords.filter((r) => r.record_type === "course_status").length})</h3>
                <div className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
                  {acadRecords.filter((r) => r.record_type === "course_status").map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
                      <span className="truncate pr-2 font-medium">{r.course_code} · {r.title}</span>
                      <Badge tone={r.grade ? "teal" : "neutral"}>{r.grade || "Ongoing"}</Badge>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: IN-APP STUDY HUB (SEMESTERS 1–8, ZERO REDIRECTS) */}
      {tab === "studyhub" && (
        <div className="space-y-5">
          <Card className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => { setHubSemester(sem); setHubQuery(""); }}
                    className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      !hubQuery.trim() && hubSemester === sem
                        ? "bg-[var(--primary)] text-white dark:text-[#042f2e]"
                        : "bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    Sem {sem}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
                <Input
                  value={hubQuery}
                  onChange={(e) => setHubQuery(e.target.value)}
                  placeholder="Search all semesters..."
                  className="h-9 pl-9 text-xs"
                />
              </div>
            </div>
            {hubTotals && (
              <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
                {hubTotals.subjects} subjects · {hubTotals.pyqs} past papers · {hubTotals.notes} note packs · {hubTotals.strategies} exam guides — opens right inside Cadence.
              </p>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-4">
              {hubSubjects.map((sub) => {
                const isSel = selectedSubject?.name === sub.name && selectedSubject?.semester === sub.semester;
                return (
                  <button
                    key={`${sub.semester}-${sub.name}`}
                    type="button"
                    onClick={() => setSelectedSubject(sub)}
                    className={`w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all ${
                      isSel
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/40"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50"
                    }`}
                  >
                    <p className="text-sm font-bold text-[var(--text)]">{sub.name}</p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Sem {sub.semester} · {sub.pyqs.length} PYQs · {sub.notes.length} Notes
                    </p>
                  </button>
                );
              })}
              {hubSubjects.length === 0 && (
                <Card className="p-5 text-xs text-[var(--text-muted)]">No subjects match your search.</Card>
              )}
            </div>

            <div className="lg:col-span-8">
              {selectedSubject ? (
                <Card className="space-y-6 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div>
                      <Badge tone="teal">Semester {selectedSubject.semester}</Badge>
                      <h2 className="mt-2 text-xl font-extrabold">{selectedSubject.name}</h2>
                      {selectedSubject.tip && (
                        <p className="mt-1 text-xs italic text-[var(--text-muted)]">&ldquo;{selectedSubject.tip}&rdquo;</p>
                      )}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => jumpToPyqForSubject(selectedSubject.name)}>
                      <Search className="h-3.5 w-3.5" /> Find More Papers
                    </Button>
                  </div>

                  {/* Past Question Papers */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold">
                      <FileText className="h-4 w-4 text-[var(--primary)]" /> Previous Year Papers ({selectedSubject.pyqs.length})
                    </h3>
                    {selectedSubject.pyqs.length === 0 ? (
                      <div className="rounded-xl bg-[var(--bg)] p-4 text-xs text-[var(--text-muted)]">
                        No semester folder attached for this subject yet. Click <strong>Find More Papers</strong> to search the full 5,745-course paper library right inside Cadence.
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {selectedSubject.pyqs.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                title: `${selectedSubject.name} — ${item.label}`,
                                embedUrl: item.embedUrl || item.url,
                                externalUrl: item.url,
                              })
                            }
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-left text-xs font-semibold transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
                          >
                            <span className="flex items-center gap-2 truncate">
                              {item.kind === "gdrive_folder" ? <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" /> : <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                              <span className="truncate">{item.label}</span>
                            </span>
                            <Eye className="h-3.5 w-3.5 shrink-0 opacity-60" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Study Notes & Resources */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold">
                      <BookOpen className="h-4 w-4 text-[var(--accent)]" /> Notes & Guides ({selectedSubject.notes.length})
                    </h3>
                    {selectedSubject.notes.length === 0 ? (
                      <p className="rounded-xl bg-[var(--bg)] p-4 text-xs text-[var(--text-muted)]">
                        No note packs attached to this semester entry yet.
                      </p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {selectedSubject.notes.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              setViewerDoc({
                                title: `${selectedSubject.name} — ${item.label}`,
                                embedUrl: item.embedUrl || item.url,
                                externalUrl: item.url,
                              })
                            }
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-left text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            <span className="flex items-center gap-2 truncate">
                              {item.kind === "gdrive_folder" ? <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" /> : <BookOpen className="h-4 w-4 shrink-0 text-[var(--primary)]" />}
                              <span className="truncate">{item.label}</span>
                            </span>
                            <Eye className="h-3.5 w-3.5 shrink-0 opacity-60" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Exam Strategies */}
                  {selectedSubject.strategies.length > 0 && (
                    <div>
                      <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold">
                        <Lightbulb className="h-4 w-4 text-amber-500" /> Exam Preparation Tips
                      </h3>
                      <ul className="space-y-2 rounded-2xl bg-[var(--accent-soft)]/35 p-4 text-xs leading-relaxed text-[var(--text)]">
                        {selectedSubject.strategies.map((s, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              ) : (
                <Card className="p-8 text-center text-sm text-[var(--text-muted)]">Select a subject to view papers, notes & tips inside Cadence.</Card>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FULL 5,745-COURSE PYQ LIBRARY WITH IN-APP PDF READER */}
      {tab === "pyq" && (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]" />
                <Input
                  value={pyqQuery}
                  onChange={(e) => setPyqQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void searchPyqCourses(); }}
                  placeholder="Search course code or subject name..."
                  className="pl-9"
                />
              </div>
              <Button onClick={() => void searchPyqCourses()} disabled={pyqBusy}>
                {pyqBusy ? "Searching..." : "Search Papers"}
              </Button>
            </div>

            {enrollments.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">Your courses:</span>
                {enrollments.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => {
                      setPyqQuery(e.course_code);
                      void searchPyqCourses(e.course_code);
                      void loadCoursePapers(e.course_code);
                    }}
                    className="cursor-pointer rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--primary)] hover:opacity-80"
                  >
                    {e.course_code}
                  </button>
                ))}
              </div>
            )}

            <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
              Showing {pyqCourses.length} of {pyqMeta.total_matching || pyqMeta.total_indexed} matching courses ({pyqMeta.total_indexed.toLocaleString()} indexed total). Every paper opens directly inside Cadence.
            </p>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {pyqCourses.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void loadCoursePapers(c.course_code)}
                  className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-left transition-colors hover:border-[var(--primary)]"
                >
                  <p className="font-mono-tabular text-xs font-bold text-[var(--primary)]">{c.course_code}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs font-medium">{c.course_name}</p>
                </button>
              ))}
            </div>
          </Card>

          {pyqDetail && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold">
                    {pyqDetail.course_code} {pyqDetail.course?.course_name ? `· ${pyqDetail.course.course_name}` : ""} ({filteredPapers.length})
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">{pyqDetail.analysis.disclaimer}</p>
                </div>
                {uniqueYears.length > 1 && (
                  <select
                    value={pyqYearFilter}
                    onChange={(e) => setPyqYearFilter(e.target.value)}
                    className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                  >
                    <option value="">All years</option>
                    {uniqueYears.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                )}
              </div>

              {pyqDetail.analysis.topics.length > 0 && (
                <div className="mt-4 h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pyqDetail.analysis.topics.slice(0, 8)}>
                      <XAxis dataKey="topic" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="appearance_count" fill="#0D9488" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="mt-4 space-y-2.5">
                {filteredPapers.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No papers found for this course yet.</p>
                ) : (
                  filteredPapers.map((p) => (
                    <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-bold">
                          <FileText className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                          <span className="truncate">{p.title || pyqDetail.course_code}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {p.exam_type || "Exam"} {p.year ? `· ${p.year}` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {(p.files ?? []).length > 0 ? (
                          (p.files ?? []).map((f) => (
                            <React.Fragment key={f.id}>
                              <Button
                                size="sm"
                                onClick={() =>
                                  setViewerDoc({
                                    title: `${pyqDetail.course_code} — ${p.title || "Question Paper"}`,
                                    embedUrl: f.proxy_url,
                                    downloadUrl: f.download_url,
                                  })
                                }
                              >
                                <Eye className="h-3.5 w-3.5" /> Open Paper
                              </Button>
                              <a href={f.download_url} download>
                                <Button size="sm" variant="outline">
                                  <Download className="h-3.5 w-3.5" /> Save PDF
                                </Button>
                              </a>
                            </React.Fragment>
                          ))
                        ) : (
                          <Badge tone="neutral">Metadata only</Badge>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 4: BUILT-IN ATTENDANCE MARGIN & SGPA CALCULATORS */}
      {tab === "tools" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-base font-extrabold">
              <Calculator className="h-4 w-4 text-[var(--primary)]" /> Attendance Margin Calculator
            </h2>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Present</label>
                <Input type="number" min={0} value={attPresent} onChange={(e) => setAttPresent(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Total Classes</label>
                <Input type="number" min={1} value={attTotal} onChange={(e) => setAttTotal(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Target %</label>
                <Input type="number" min={50} max={99} value={attTarget} onChange={(e) => setAttTarget(e.target.value)} />
              </div>
            </div>
            <div className={`rounded-2xl p-4 ${attStats.status === "safe" ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200" : "bg-amber-500/12 text-amber-800 dark:text-amber-200"}`}>
              <p className="font-mono-tabular text-3xl font-extrabold">{attStats.pct.toFixed(1)}%</p>
              <p className="mt-1 text-xs font-semibold">{attStats.message}</p>
            </div>
          </Card>

          <Card className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold">
                <GraduationCap className="h-4 w-4 text-[var(--accent)]" /> SGPA Calculator
              </h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSgpaRows((prev) => [...prev, { id: Date.now(), name: `Course ${prev.length + 1}`, credits: "3", grade: "A+" }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add Course
              </Button>
            </div>
            <div className="space-y-2">
              {sgpaRows.map((row) => (
                <div key={row.id} className="grid grid-cols-12 items-center gap-2">
                  <Input
                    className="col-span-5 h-9 text-xs"
                    value={row.name}
                    onChange={(e) => setSgpaRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, name: e.target.value } : x)))}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    className="col-span-3 h-9 text-xs"
                    value={row.credits}
                    onChange={(e) => setSgpaRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, credits: e.target.value } : x)))}
                  />
                  <select
                    value={row.grade}
                    onChange={(e) => setSgpaRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, grade: e.target.value } : x)))}
                    className="col-span-3 h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-bold"
                  >
                    {Object.keys(GRADE_POINTS).map((g) => <option key={g} value={g}>{g} ({GRADE_POINTS[g]})</option>)}
                  </select>
                  <button
                    type="button"
                    aria-label="Remove course"
                    onClick={() => setSgpaRows((prev) => prev.filter((x) => x.id !== row.id))}
                    className="col-span-1 flex cursor-pointer justify-center text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-[var(--primary-soft)]/45 p-4">
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)]">Estimated SGPA</p>
                <p className="font-mono-tabular text-3xl font-extrabold text-[var(--primary)]">{sgpaStats.sgpa.toFixed(2)}</p>
              </div>
              <Badge tone="teal">{sgpaStats.credits} Total Credits</Badge>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 5: CURRICULUM & PLANNER UPDATES */}
      {tab === "curriculum" && (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <BookOpen className="h-4 w-4 text-[var(--primary)]" /> 2026 Curriculum Explorer ({catalogSummary?.counts?.curriculum_2026_rows ?? 1091} courses)
              </h2>
              <div className="flex flex-wrap gap-2">
                <select
                  value={currSpec}
                  onChange={(e) => setCurrSpec(e.target.value)}
                  className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                >
                  <option value="">All specializations</option>
                  {specs.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <Input className="h-9 w-48" placeholder="Filter course..." value={currQuery} onChange={(e) => setCurrQuery(e.target.value)} />
              </div>
            </div>
            <div className="mt-4 max-h-96 space-y-1.5 overflow-y-auto">
              {currRows.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg)] px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.title}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{r.specialization} · Sem {r.semester}</p>
                  </div>
                  <Badge tone="neutral">{r.credits ?? "?"} cr</Badge>
                </div>
              ))}
            </div>
          </Card>

          {(catalogSummary?.reconciliation_diffs?.length ?? 0) > 0 && (
            <Card>
              <h2 className="text-base font-bold">Calendar Updates</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Dates automatically updated to match the latest official SRM academic planner.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Field</th>
                      <th className="py-2 pr-3">Current Official</th>
                      <th className="py-2">Previous</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(catalogSummary?.reconciliation_diffs ?? []).map((d, i) => (
                      <tr key={i} className="border-b border-[var(--border)]/60">
                        <td className="py-2 pr-3 font-mono-tabular font-semibold whitespace-nowrap">{d.date}</td>
                        <td className="py-2 pr-3"><Badge tone="neutral">{d.field}</Badge></td>
                        <td className="py-2 pr-3 font-medium text-[var(--primary)]">{d.canonical_value}</td>
                        <td className="py-2 text-[var(--text-muted)]">{d.secondary_value || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* IN-APP PDF & DOCUMENT READER MODAL (ZERO REDIRECTS) */}
      <Modal
        open={Boolean(viewerDoc)}
        onClose={() => setViewerDoc(null)}
        title={viewerDoc?.title || "Document Viewer"}
        maxWidth="max-w-5xl"
      >
        {viewerDoc && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)]">
              <iframe
                src={viewerDoc.embedUrl}
                title={viewerDoc.title}
                className="h-[72dvh] w-full bg-white"
                allow="autoplay"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">Viewing inside Cadence</span>
              <div className="flex items-center gap-2">
                {viewerDoc.downloadUrl && (
                  <a href={viewerDoc.downloadUrl} download>
                    <Button size="sm">
                      <Download className="h-3.5 w-3.5" /> Save PDF
                    </Button>
                  </a>
                )}
                {viewerDoc.externalUrl && (
                  <a href={viewerDoc.externalUrl} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline">
                      <ExternalLink className="h-3.5 w-3.5" /> Open Fullscreen
                    </Button>
                  </a>
                )}
                <Button size="sm" variant="ghost" onClick={() => setViewerDoc(null)}>Close</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
