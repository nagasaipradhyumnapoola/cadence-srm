"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  GraduationCap,
  Sparkles,
  BookOpen,
  ExternalLink,
  Search,
  Database,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Textarea, Modal, PageHeader } from "@/components/ui";
import { PipAvatar } from "@/components/pip-pet";

type Tab = "overview" | "pyq" | "resources" | "catalog";

export default function AcademicsPage() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("overview");

  const [resources, setResources] = useState<Array<{ id: string; title: string; platform: string; url: string; resource_type: string; regulation: string | null; description: string | null }>>([]);
  const [enrollments, setEnrollments] = useState<Array<{ id: string; course_code: string; course_title: string; slot_label: string; room: string | null; term: string; faculty_name?: string | null; credits?: number | null }>>([]);
  const [acadRecords, setAcadRecords] = useState<Array<{ id: string; record_type: string; course_code: string | null; title: string; metric_value: number | null; metric_max: number | null; percentage: number | null; grade: string | null; exam_date: string | null; start_time: string | null; hall: string | null }>>([]);
  const [plans, setPlans] = useState<Array<{ id: string; course_code: string; recommended_topic: string; reason: string; duration_minutes: number; proposed_starts_at: string | null; proposed_ends_at: string | null; status: string }>>([]);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentOutput, setAgentOutput] = useState<{ recommendation: string; steps: Array<{ label: string; status: string; detail: string }> } | null>(null);

  // PYQ state
  const [pyqQuery, setPyqQuery] = useState("21CSC");
  const [pyqCourses, setPyqCourses] = useState<Array<{ id: string; course_code: string; course_name: string }>>([]);
  const [pyqBusy, setPyqBusy] = useState(false);
  const [pyqDetail, setPyqDetail] = useState<{
    course_code: string;
    papers: Array<{ id: string; title?: string; exam_type?: string; year?: string | number }>;
    analysis: { totalPapers: number; topics: Array<{ topic: string; appearance_count: number; priority_score: number }>; disclaimer: string };
  } | null>(null);

  // Scraper Catalog & CSV Diffs state
  const [catalogSummary, setCatalogSummary] = useState<{
    counts: Record<string, number>;
    faculty_directory_stats: { total_records: number; distinct_urls: number };
    coverage_gaps: Array<{ id: string; priority: number; status: string }>;
    reconciliation_diffs: Array<{ date: string; field: string; canonical_value: string; secondary_value: string; resolution: string }>;
  } | null>(null);
  const [currRows, setCurrRows] = useState<Array<{ specialization: string; semester: number; title: string; credits: number; entry_type: string }>>([]);
  const [currQuery, setCurrQuery] = useState("");
  const [currSpec, setCurrSpec] = useState("");
  const [specs, setSpecs] = useState<string[]>([]);

  // Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");

  const loadBase = useCallback(async () => {
    const [resQ, catRes] = await Promise.all([
      supabase.from("study_resources").select("*").order("platform"),
      fetch("/api/v1/academics/catalog?section=summary").then((r) => (r.ok ? r.json() : null)),
    ]);
    setResources((resQ.data ?? []) as typeof resources);
    setCatalogSummary(catRes);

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

  useEffect(() => {
    if (tab !== "catalog") return;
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

  async function runAcademicAgent() {
    setAgentBusy(true);
    try {
      const res = await fetch("/api/v1/agents/academic-intelligence", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        toast("Academic agent notice", "error", json.error);
        return;
      }
      setAgentOutput({ recommendation: json.recommendation, steps: json.steps ?? [] });
      toast("Study plan generated!", "success");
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
    toast("Added protected study block to Calendar!", "success");
    void loadBase();
  }

  async function searchPyqCourses() {
    setPyqBusy(true);
    try {
      const res = await fetch(`/api/v1/academics/pyq?mode=courses&limit=50&q=${encodeURIComponent(pyqQuery)}`);
      const json = await res.json();
      setPyqCourses(json.courses ?? []);
      if (json.error) toast("PYQ API notice", "info", json.error);
    } finally {
      setPyqBusy(false);
    }
  }

  async function loadCoursePapers(code: string) {
    setPyqBusy(true);
    try {
      const res = await fetch(`/api/v1/academics/pyq?mode=papers&course_code=${encodeURIComponent(code)}`);
      const json = await res.json();
      setPyqDetail(json);
    } finally {
      setPyqBusy(false);
    }
  }

  async function importSnapshot(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = JSON.parse(importJson);
      const res = await fetch("/api/v1/academia/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        toast("Import failed", "error", json.error);
        return;
      }
      toast(
        `Imported ${json.imported_enrollments} course(s)`,
        "success",
        json.conflicts_detected ? `${json.conflicts_detected} meeting conflict(s) detected!` : "No schedule conflicts."
      );
      setImportOpen(false);
      setImportJson("");
      void loadBase();
    } catch {
      toast("Invalid JSON snapshot", "error", "Paste the sanitized JSON generated by scripts/academia_sync_bridge.py");
    }
  }

  return (
    <AppShell>
      <PageHeader
        eyebrow="Phase 1, 3 & 5 · Academic Intelligence"
        title="Academics & PYQ Engine"
        subtitle="Verified 2026–27 SRM data, gocal_rows.csv reconciliation, live PYQ API analysis, curated study resources & AI study planning."
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import Academia Snapshot
            </Button>
            <Button onClick={() => void runAcademicAgent()} disabled={agentBusy}>
              <Sparkles className="h-4 w-4" /> {agentBusy ? "Analyzing..." : "Run Study Agent"}
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap gap-2 border-b border-[var(--border)] pb-2">
        {[
          { id: "overview", label: "Study Agent & Courses" },
          { id: "pyq", label: "Live SRM PYQ Explorer" },
          { id: "resources", label: "Resource Connectors (11)" },
          { id: "catalog", label: "Scraper Audit & CSV Diffs" },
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

      {tab === "overview" && (
        <div className="space-y-6">
          {agentOutput && (
            <Card className="border-[var(--primary)]/40 bg-[var(--primary-soft)]/25">
              <div className="flex items-start gap-4">
                <PipAvatar mood="studying" size={58} />
                <div className="flex-1">
                  <Badge tone="teal">Academic Intelligence Agent Run</Badge>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
                    {agentOutput.recommendation}
                  </p>
                  <div className="mt-3 space-y-1.5">
                    {agentOutput.steps.map((s, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        {s.status === "done" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning)]" />
                        )}
                        <span className="font-semibold text-[var(--text)]">{s.label}:</span> {s.detail}
                      </div>
                    ))}
                  </div>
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
                <p className="mt-3 text-xs text-[var(--text-muted)]">
                  No personal enrollments imported yet. Go to <strong>Settings → Auto-Fill from Academia</strong> (1-click locally) or upload <code className="rounded bg-[var(--surface-muted)] px-1">academia_snapshot.json</code>. Zero passwords are ever stored here.
                </p>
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
                      <Badge tone="teal">{e.term}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="text-base font-bold">Proposed Study Sessions ({plans.length})</h2>
              <div className="mt-3 space-y-2">
                {plans.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Click <strong>Run Study Agent</strong> to analyze your schedule and propose protected study sessions.</p>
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
                          Accept & Block on Calendar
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
                <h3 className="mb-3 text-sm font-extrabold">eVarsity Internal Marks ({acadRecords.filter((r) => r.record_type === "marks").length})</h3>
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
                <h3 className="mb-3 text-sm font-extrabold">eVarsity Exam Listings ({acadRecords.filter((r) => r.record_type === "exam").length})</h3>
                <div className="space-y-1.5 text-xs">
                  {acadRecords.filter((r) => r.record_type === "exam").map((r) => (
                    <div key={r.id} className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
                      <p className="truncate font-semibold">{r.course_code} · {r.title}</p>
                      <p className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        {r.exam_date ? `${r.exam_date} ${r.start_time || ""}` : "Date not published in report"} {r.hall ? `· Hall ${r.hall}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-sm font-extrabold">Course Status History ({acadRecords.filter((r) => r.record_type === "course_status").length})</h3>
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

      {tab === "pyq" && (
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]" />
                <Input
                  value={pyqQuery}
                  onChange={(e) => setPyqQuery(e.target.value)}
                  placeholder="Search course code or name (e.g. 21CSC, 18CSC)"
                  className="pl-9"
                />
              </div>
              <Button onClick={() => void searchPyqCourses()} disabled={pyqBusy}>
                {pyqBusy ? "Searching live API..." : "Query SRM PYQ API"}
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Connected live to <code className="rounded bg-[var(--surface-muted)] px-1">https://srm-pyq-api.onrender.com</code> · Docs: srm-pyq-api.vercel.app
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
                <h2 className="text-base font-extrabold">{pyqDetail.course_code} — Historical Paper Coverage ({pyqDetail.analysis.totalPapers})</h2>
                <Badge tone="amber">{pyqDetail.analysis.disclaimer}</Badge>
              </div>
              {pyqDetail.analysis.topics.length > 0 && (
                <div className="mt-4 h-56 w-full">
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
              <div className="mt-4 space-y-2">
                {pyqDetail.papers.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No indexed papers returned for this code yet.</p>
                ) : (
                  pyqDetail.papers.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl bg-[var(--bg)] px-3 py-2 text-xs">
                      <span className="flex items-center gap-2 font-semibold"><FileText className="h-3.5 w-3.5 text-[var(--primary)]" /> {p.title || p.id}</span>
                      <Badge tone="neutral">{p.exam_type || "Paper"} {p.year ? `· ${p.year}` : ""}</Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "resources" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => (
            <a key={r.id} href={r.url} target="_blank" rel="noreferrer">
              <Card className="flex h-full flex-col justify-between p-5 transition-all hover:border-[var(--primary)]">
                <div>
                  <div className="flex items-center justify-between">
                    <Badge tone="teal">{r.resource_type}</Badge>
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold">{r.platform}</h3>
                  <p className="mt-0.5 text-xs font-medium text-[var(--primary)]">{r.title}</p>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">{r.description}</p>
                </div>
                <p className="mt-3 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                  Regulation: {r.regulation || "All"}
                </p>
              </Card>
            </a>
          ))}
        </div>
      )}

      {tab === "catalog" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Curriculum 2026 Rows", val: catalogSummary?.counts?.curriculum_2026_rows ?? 1091 },
              { label: "Admissions Programs", val: catalogSummary?.counts?.programs ?? 122 },
              { label: "Dept Coverage CSV", val: catalogSummary?.counts?.departments_csv_rows ?? 82 },
              { label: "Faculty Profile URLs", val: catalogSummary?.faculty_directory_stats?.distinct_urls ?? 872 },
            ].map((stat) => (
              <Card key={stat.label} className="p-4">
                <p className="font-mono-tabular text-2xl font-extrabold text-[var(--primary)]">{stat.val}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{stat.label}</p>
              </Card>
            ))}
          </div>

          <Card>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Database className="h-4 w-4 text-[var(--accent)]" />
              Reconciliation Diffs: Official Academia CSV vs gocal_rows.csv ({catalogSummary?.reconciliation_diffs?.length ?? 0})
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Verified newer official Academia planner values take precedence; all 12 diffs are preserved for full provenance.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Field</th>
                    <th className="py-2 pr-3">Official Academia (Used)</th>
                    <th className="py-2">gocal_rows.csv</th>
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

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <BookOpen className="h-4 w-4 text-[var(--primary)]" /> Search 2026 Regulation Curriculum (1,091 rows)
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
                <Input className="h-9 w-48" placeholder="Filter title..." value={currQuery} onChange={(e) => setCurrQuery(e.target.value)} />
              </div>
            </div>
            <div className="mt-4 max-h-80 overflow-y-auto space-y-1.5">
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
        </div>
      )}

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Sanitized Academia / eVarsity Snapshot"
        description="Paste JSON exported by scripts/academia_sync_bridge.py. Never enter your Academia password here."
      >
        <form onSubmit={importSnapshot} className="space-y-4">
          <Textarea
            required
            className="min-h-[180px] font-mono-tabular text-xs"
            placeholder='{"batch":1,"semester":4,"enrollments":[{"term":"2026-27-even","course_code":"21CSC202J","course_title":"Operating Systems","slot_label":"A","room":"TP 501"}]}'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button type="submit">Import & Check Conflicts</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
