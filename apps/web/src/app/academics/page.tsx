"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarPlus, GraduationCap, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { attendanceOutlook, currentAttendance, currentTermCourses, getTodayIsoIST, onePerCourse, semesterState } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { attendanceAdvice, AttendanceCard, type AttendanceRow } from "@/components/attendance";
import { Markdown } from "@/components/markdown";
import { useApp } from "@/components/providers";
import { SrmStale } from "@/components/srm-connect";
import { Button, Card, EmptyState, Input, List, PageHeader, Section, Select, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { hue } from "@/lib/hue";
import { cn, formatClock, formatDay, formatIstDateTime } from "@/lib/utils";

interface Course {
  id: string;
  course_code: string;
  course_title: string;
  slot_label: string;
  room: string | null;
  faculty_name: string | null;
  credits: number | null;
}

interface AcademicRecord {
  id: string;
  record_type: string;
  course_code: string | null;
  title: string;
  metric_value: number | null;
  metric_max: number | null;
  percentage: number | null;
  grade: string | null;
  exam_date: string | null;
  start_time: string | null;
  hall: string | null;
  verified_at: string;
  metadata: { assessment?: string } | null;
}

interface StudyPlan {
  id: string;
  course_code: string;
  recommended_topic: string;
  reason: string;
  proposed_starts_at: string | null;
  proposed_ends_at: string | null;
  status: string;
}

const GRADE_POINTS: Record<string, number> = { O: 10, "A+": 9, A: 8, "B+": 7, B: 6, C: 5, F: 0 };
const TABS = [
  { id: "courses", label: "Courses" },
  { id: "marks", label: "Marks" },
  { id: "tools", label: "Calculators" },
  { id: "curriculum", label: "Curriculum" },
] as const;

export default function AcademicsPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Academics />
      </Suspense>
    </AppShell>
  );
}

function Academics() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const uid = user?.id;
  const asked = useSearchParams().get("tab");
  const tab = TABS.find((t) => t.id === asked)?.id ?? "courses";
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [records, setRecords] = useState<AcademicRecord[]>([]);
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    const [c, r, p] = await Promise.all([
      supabase.from("student_enrollments").select("*").eq("user_id", uid).eq("is_active", true).order("course_code").order("slot_label"),
      supabase.from("student_academic_records").select("*").eq("user_id", uid).order("course_code"),
      supabase.from("study_plans").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(6),
    ]);
    if (c.error || r.error) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setCourses(onePerCourse(currentTermCourses((c.data ?? []) as Array<Course & { term: string | null }>, getTodayIsoIST())));
    setRecords((r.data ?? []) as AcademicRecord[]);
    setPlans((p.data ?? []) as StudyPlan[]);
  }, [supabase, uid]);

  useEffect(() => {
    if (!uid) return;
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 800);
    };
    const channel = supabase.channel(`academics-${uid}`);
    for (const table of ["student_enrollments", "student_academic_records", "study_plans"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${uid}` }, soon);
    }
    channel.subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [supabase, uid, load]);

  async function addToCalendar(plan: StudyPlan) {
    if (!uid || !plan.proposed_starts_at || !plan.proposed_ends_at) return;
    const added = await supabase.from("personal_events").insert({
      user_id: uid,
      title: `Study ${plan.course_code}: ${plan.recommended_topic}`,
      category: "study",
      starts_at: plan.proposed_starts_at,
      ends_at: plan.proposed_ends_at,
      is_protected: true,
      source: "academic_agent",
    });
    const error = added.error ?? (await supabase.from("study_plans").update({ status: "accepted" }).eq("id", plan.id)).error;
    if (error) toast("Not added", "error", error.message);
    else toast("Added to your calendar", "success");
    void load();
  }

  const updated = records.reduce<string | null>((max, r) => (!max || r.verified_at > max ? r.verified_at : max), null);

  return (
    <>
      <PageHeader
        title="Courses"
        subtitle={updated ? `Updated ${formatIstDateTime(updated)}` : undefined}
        actions={<Button variant="outline" asChild><Link href="/connect"><Upload className="size-4" /> Update from SRM</Link></Button>}
      />
      <SrmStale />
      <Tabs value={tab} onValueChange={(id) => window.history.replaceState(null, "", id === "courses" ? "/academics" : `/academics?tab=${id}`)}>
        <TabsList variant="line" aria-label="Courses">
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab} className="pt-2">
      {tab === "tools" ? (
        <Calculators key={(courses ?? []).map((c) => c.id).join()} courses={courses ?? []} />
      ) : tab === "curriculum" ? (
        <Curriculum />
      ) : failed ? (
        <EmptyState icon={<GraduationCap className="size-5" />} title="Your courses did not load" description="Check your connection and try again." action={<Button onClick={() => void load()}>Try again</Button>} />
      ) : !courses ? (
        <Skeleton className="h-64" />
      ) : courses.length === 0 && records.length === 0 ? (
        <EmptyState icon={<GraduationCap className="size-5" />} title="No courses yet" description="Connect SRM once. Courses, attendance and marks fill in together." action={<Button asChild><Link href="/connect">Connect SRM</Link></Button>} />
      ) : tab === "marks" ? (
        <Marks records={records} />
      ) : (
        <Courses courses={courses} records={records} plans={plans} onPlan={load} onAdd={addToCalendar} />
      )}
        </TabsContent>
      </Tabs>
    </>
  );
}

function Courses({ courses, records, plans, onPlan, onAdd }: { courses: Array<Course & { source_type?: string; verified_at?: string }>; records: AcademicRecord[]; plans: StudyPlan[]; onPlan: () => Promise<void>; onAdd: (p: StudyPlan) => Promise<void> }) {
  const { toast, profile } = useApp();
  const state = semesterState(profile?.semester, getTodayIsoIST());
  const checked = courses.filter((c) => c.source_type === "academia_snapshot" && c.verified_at).map((c) => c.verified_at!).sort().at(-1);
  const start = state?.phase === "upcoming" ? state.starts_on : state?.next_start;
  const about = [
    checked && `From Academia, checked ${formatDay(new Date(checked).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), { day: "numeric", month: "short" })}.`,
    state?.phase === "ended" && `Classes ended on ${formatDay(state.ended_on!)}.`,
    start && `${state?.phase === "upcoming" ? "Classes" : "Next semester's classes"} start on ${formatDay(start)}.`,
    checked && state?.phase === "ended" && "Your semester and courses change here when Academia changes them.",
  ].filter(Boolean).join(" ");
  const [slugs, setSlugs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [advice, setAdvice] = useState<string | null>(null);

  useEffect(() => {
    if (!courses.length) return;
    const qs = new URLSearchParams();
    for (const c of courses) qs.append("course", `${c.course_code}|${c.course_title}`);
    fetch(`/api/v1/library?${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => json && setSlugs(Object.fromEntries((json.matches as Array<{ code: string; subject: { slug: string } | null }>).flatMap((m) => (m.subject ? [[m.code, m.subject.slug]] : [])))))
      .catch(() => {});
  }, [courses]);

  const attendance: AttendanceRow[] = currentAttendance(records, courses)
    .filter((r) => r.record_type === "attendance" && Number(r.metric_max) > 0)
    .map((r) => {
      const present = Number(r.metric_value);
      const conducted = Number(r.metric_max);
      return { course_code: r.course_code, title: r.title, present, conducted, percentage: Math.round((present / conducted) * 1000) / 10, ...attendanceOutlook(present, conducted) };
    })
    .sort((a, b) => a.percentage - b.percentage);
  const exams = records.filter((r) => r.record_type === "exam");

  async function plan() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/agents/academic-intelligence", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setAdvice(json.recommendation);
      await onPlan();
    } catch (err) {
      toast("No plan this time", "error", err instanceof Error && err.message ? err.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-12">
      {attendance.length > 0 && (
        <Section title="Attendance">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attendance.map((a) => (
              <AttendanceCard key={`${a.course_code}-${a.title}`} row={a} />
            ))}
          </div>
        </Section>
      )}
      <Section title={state ? `Semester ${state.semester}` : "This semester"}>
        {about && <p className="-mt-1 mb-4 text-muted-foreground">{about}</p>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <Card key={c.id} style={hue(c.course_title)} className="flex flex-col">
              <h3 className="font-sans leading-snug font-normal">{c.course_title}</h3>
              <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">{[c.course_code, `slot ${c.slot_label}`, c.room, c.faculty_name, c.credits && `${c.credits} credits`].filter(Boolean).join(", ")}</p>
              <Button size="sm" variant="outline" className="mt-auto self-start text-hue" asChild>
                <Link href={slugs[c.course_code] ? `/study?subject=${slugs[c.course_code]}` : `/study?code=${encodeURIComponent(c.course_code)}`} aria-label={`${slugs[c.course_code] ? "Notes" : "Papers"} for ${c.course_title}`}>
                  {slugs[c.course_code] ? "Notes and papers" : "Past papers"}
                </Link>
              </Button>
            </Card>
          ))}
        </div>
      </Section>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-8">
        {exams.length > 0 && (
          <section>
            <h2 className="mb-3 text-2xl">Exam timetable from the portal</h2>
            <List>
              {exams.map((r) => (
                <div key={r.id} className="px-5 py-4">
                  <p className="leading-snug">{r.title}</p>
                  <p className="text-sm text-muted-foreground">{[r.exam_date ? formatDay(r.exam_date) : "Date not announced", r.start_time && formatClock(r.start_time), r.hall && `Hall ${r.hall}`].filter(Boolean).join(", ")}</p>
                </div>
              ))}
            </List>
          </section>
        )}
        <section>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl">Study plan</h2>
            <Button size="sm" variant="outline" onClick={() => void plan()} disabled={busy}><Sparkles className="size-4" /> {busy ? "Planning" : "Plan my study time"}</Button>
          </div>
          {advice && <Card className="mb-3 text-sm"><Markdown text={advice} /></Card>}
          {plans.length > 0 && (
            <List>
              {plans.map((p) => (
                <div key={p.id} className="flex items-start justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="leading-snug">{p.course_code}: {p.recommended_topic}</p>
                    <p className="text-sm text-muted-foreground">{[p.proposed_starts_at && formatIstDateTime(p.proposed_starts_at), p.reason].filter(Boolean).join(", ")}</p>
                  </div>
                  {p.status === "proposed" && p.proposed_starts_at ? (
                    <Button size="sm" variant="secondary" className="shrink-0" onClick={() => void onAdd(p)}><CalendarPlus className="size-4" /> Add</Button>
                  ) : (
                    p.status === "accepted" && <span className="shrink-0 text-sm text-muted-foreground">In calendar</span>
                  )}
                </div>
              ))}
            </List>
          )}
        </section>
      </div>
    </div>
  );
}

function Marks({ records }: { records: AcademicRecord[] }) {
  const marks = records.filter((r) => r.record_type === "marks");
  const history = records.filter((r) => r.record_type === "course_status");
  const byCourse = new Map<string, AcademicRecord[]>();
  for (const m of marks) byCourse.set(m.title, [...(byCourse.get(m.title) ?? []), m]);
  if (!marks.length && !history.length) return <EmptyState icon={<GraduationCap className="size-5" />} title="No marks yet" description="They show here after you import a page that has them." action={<Button asChild><Link href="/connect">Import from SRM</Link></Button>} />;
  const n = (x: number) => Math.round(x * 100) / 100;
  return (
    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
      {[...byCourse].map(([title, list]) => {
        const scored = list.filter((m) => m.metric_value !== null && Number(m.metric_max) > 0);
        const got = scored.reduce((t, m) => t + Number(m.metric_value), 0);
        const max = scored.reduce((t, m) => t + Number(m.metric_max), 0);
        return (
          <Card key={title} className="p-0">
            <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-4">
              <h2 className="min-w-0 leading-snug">{title}</h2>
              {max > 0 && <p className="shrink-0 leading-snug">{n(got)} / {n(max)}</p>}
            </div>
            <ul className="px-4 pb-3">
              {list.map((m, i) => (
                <li key={m.id} className="flex justify-between gap-3 py-1.5 text-sm">
                  <span className="text-muted-foreground">{m.metadata?.assessment ?? `Test ${i + 1}`}</span>
                  <span>{m.metric_value === null ? "Absent" : `${n(Number(m.metric_value))} / ${n(Number(m.metric_max))}`}</span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      {history.length > 0 && (
        <Card className="p-0 md:col-span-2">
          <h2 className="px-4 pb-2 pt-4 leading-snug">Grades so far</h2>
          <ul className="divide-y divide-border">
            {history.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span className="min-w-0">{r.title}</span><span className="shrink-0 font-semibold">{r.grade || "Ongoing"}</span></li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Calculators({ courses }: { courses: Course[] }) {
  const [present, setPresent] = useState("");
  const [total, setTotal] = useState("");
  const [target, setTarget] = useState("75");
  const [rows, setRows] = useState<Array<{ id: string; name: string; credits: string; grade: string }>>(() =>
    courses.length
      ? courses.map((c) => ({ id: c.id, name: c.course_title, credits: String(c.credits ?? ""), grade: "" }))
      : [1, 2, 3].map((n) => ({ id: String(n), name: "", credits: "", grade: "" }))
  );
  const counted = present !== "" && Number(total) > 0;
  const conducted = Math.max(1, Math.floor(Number(total) || 1));
  const attended = Math.min(conducted, Math.max(0, Math.floor(Number(present) || 0)));
  const outlook = attendanceOutlook(attended, conducted, Math.min(99, Math.max(1, Number(target) || 75)) / 100);
  const graded = rows.filter((r) => r.grade);
  const credits = graded.reduce((t, r) => t + (Number(r.credits) || 0), 0);
  const points = graded.reduce((t, r) => t + (Number(r.credits) || 0) * GRADE_POINTS[r.grade], 0);
  const edit = (id: string, part: Partial<(typeof rows)[number]>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...part } : r)));

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="text-2xl">Attendance</h2>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <label className="text-sm text-muted-foreground">Attended<Input type="number" inputMode="numeric" min={0} className="mt-1.5" value={present} onChange={(e) => setPresent(e.target.value)} /></label>
          <label className="text-sm text-muted-foreground">Held<Input type="number" inputMode="numeric" min={1} className="mt-1.5" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
          <label className="text-sm text-muted-foreground">Need %<Input type="number" inputMode="numeric" min={1} max={99} className="mt-1.5" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        </div>
        {counted ? (
          <>
            <p className="num mt-7 text-6xl">{((attended / conducted) * 100).toFixed(1)}%</p>
            <p className={cn("mt-1 leading-snug", outlook.mustAttend ? "text-destructive" : "text-(--success)")}>{attendanceAdvice(outlook).replace("75%", `${target || 75}%`)}</p>
          </>
        ) : (
          <p className="mt-7 text-muted-foreground">Type the classes you attended and the classes held.</p>
        )}
      </Card>
      <Card>
        <div className="flex items-baseline justify-between"><h2 className="text-2xl">SGPA</h2>{credits > 0 && <p className="text-sm text-muted-foreground">{credits} credits</p>}</div>
        <ul className="mt-4 flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[5rem_minmax(0,1fr)_2.75rem] items-center gap-2 max-sm:mb-3 sm:grid-cols-[minmax(0,1fr)_3.75rem_6.5rem_2.75rem]">
              <Input aria-label="Course" placeholder="Course" className="max-sm:col-span-full" value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} />
              <Input aria-label={`Credits for ${r.name || "this course"}`} placeholder="Cr" type="number" inputMode="decimal" min={0} max={20} step="0.5" className="px-1 text-center" value={r.credits} onChange={(e) => edit(r.id, { credits: e.target.value })} />
              <Select aria-label={`Grade for ${r.name || "this course"}`} value={r.grade} onChange={(e) => edit(r.id, { grade: e.target.value })}><option value="">Grade</option>{Object.keys(GRADE_POINTS).map((g) => <option key={g}>{g}</option>)}</Select>
              <Button variant="ghost" size="icon" aria-label={`Remove ${r.name || "this course"}`} onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <Button variant="outline" size="sm" onClick={() => setRows((prev) => [...prev, { id: crypto.randomUUID(), name: "", credits: "", grade: "" }])}><Plus className="size-4" /> Add course</Button>
          {credits > 0 ? <p className="num text-5xl sm:text-6xl">{(points / credits).toFixed(2)}</p> : <p className="text-sm text-muted-foreground">Choose your grades</p>}
        </div>
      </Card>
    </div>
  );
}

function Curriculum() {
  const [rows, setRows] = useState<Array<{ specialization: string; semester: number; title: string; credits: number | null }> | null>(null);
  const [total, setTotal] = useState(0);
  const [specs, setSpecs] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [spec, setSpec] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const control = new AbortController();
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ section: "curriculum", q: query.trim(), specialization: spec });
      fetch(`/api/v1/academics/catalog?${qs}`, { signal: control.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((d) => {
          setRows(d.rows ?? []);
          setTotal(d.total ?? 0);
          setSpecs(d.specializations ?? []);
          setFailed(false);
        })
        .catch(() => !control.signal.aborted && setFailed(true));
    }, 250);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [query, spec]);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input type="search" aria-label="Search the curriculum" placeholder="Search a course" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Specialization" value={spec} onChange={(e) => setSpec(e.target.value)} className="sm:w-72">
          <option value="">All specializations</option>
          {specs.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      {failed ? (
        <p role="alert" className="mt-6 leading-snug text-destructive">The curriculum did not load. Try again.</p>
      ) : !rows ? (
        <Skeleton className="mt-4 h-64" />
      ) : (
        <>
          <p className="mt-3 text-sm text-muted-foreground">2026 regulation, {total.toLocaleString("en-IN")} courses{total > rows.length ? `, first ${rows.length} shown` : ""}</p>
          <List className="mt-3">
            {rows.map((r, i) => (
              <div key={i} className="flex justify-between gap-3 px-5 py-4">
                <div className="min-w-0"><p className="leading-snug">{r.title}</p><p className="text-sm text-muted-foreground">{r.specialization}, Semester {r.semester}</p></div>
                {r.credits !== null && <p className="shrink-0 text-sm text-muted-foreground">{r.credits} credits</p>}
              </div>
            ))}
          </List>
        </>
      )}
    </>
  );
}
