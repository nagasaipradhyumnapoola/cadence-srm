"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { getTodayIsoIST, type DerivedClassSession } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { Button, Checkbox, Input, List, Modal, PageHeader, Select, Skeleton } from "@/components/ui";
import { examTime, useClassExams } from "@/lib/class-exams";
import { usePersonalRows, type TaskRow } from "@/lib/personal-rows";
import { createClient } from "@/lib/supabase/client";
import { cn, formatClock, formatDay, formatIstTime, istDate, meetingName, relativeDay } from "@/lib/utils";

interface CalDay {
  date: string;
  day_order: number | null;
  status: string;
  event_title: string | null;
}

interface PersonalEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string | null;
}

interface Meeting {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
}

interface PortalExam {
  id: string;
  title: string;
  course_code: string | null;
  exam_date: string;
  start_time: string | null;
  hall: string | null;
}

type Mark = "present" | "absent";
type Kind = "exam" | "class" | "event" | "meeting" | "task";

interface Entry {
  id: string;
  kind: Kind;
  title: string;
  detail: string;
  /** Orders the day. Entries without a time come first. */
  sort: string;
  href?: string;
  event?: PersonalEvent;
  session?: DerivedClassSession;
}

const COLOR: Record<Kind, string> = { exam: "var(--danger)", class: "#8f8dff", event: "var(--accent)", meeting: "var(--success)", task: "var(--warning)" };
const KIND_NAME: Record<Kind, string> = { exam: "Exam", class: "Class", event: "Event", meeting: "Meeting", task: "Task" };

const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
const shiftMonth = (month: string, by: number) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
const range = (from: string, to: string) => `${formatIstTime(from)} to ${formatIstTime(to)}`;
const codeOf = (c: DerivedClassSession) => c.course_code.split(" / ")[0];

export default function CalendarPage() {
  return (
    <AppShell>
      <InBrowser>
        <Calendar />
      </InBrowser>
    </AppShell>
  );
}

function Calendar() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const today = getTodayIsoIST();
  const [selected, setSelected] = useState(today);
  const month = selected.slice(0, 7);
  const [days, setDays] = useState<CalDay[] | null>(null);
  const [events, setEvents] = useState<PersonalEvent[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [portalExams, setPortalExams] = useState<PortalExam[]>([]);
  const [classes, setClasses] = useState<{ date: string; list: DerivedClassSession[]; known: boolean } | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const { exams } = useClassExams();
  const tasks = usePersonalRows<TaskRow>("student_tasks");
  const uid = user?.id;

  const loadMonth = useCallback(async () => {
    if (!uid) return;
    const start = `${month}-01`;
    const end = `${month}-${daysIn(month)}`;
    try {
      const [res, met, ex] = await Promise.all([
        fetch(`/api/v1/calendar?start=${start}&end=${end}`),
        supabase.from("meetings").select("id,title,starts_at,ends_at,status").eq("host_id", uid).in("status", ["pending", "confirmed"]).gte("starts_at", `${start}T00:00:00+05:30`).lte("starts_at", `${end}T23:59:59+05:30`),
        supabase.from("student_academic_records").select("id,title,course_code,exam_date,start_time,hall").eq("user_id", uid).eq("record_type", "exam").gte("exam_date", start).lte("exam_date", end),
      ]);
      if (!res.ok || met.error || ex.error) throw new Error();
      const json = await res.json();
      setDays(json.calendar_days ?? []);
      setEvents(json.personal_events ?? []);
      setMeetings(met.data ?? []);
      setPortalExams((ex.data ?? []) as PortalExam[]);
      setFailed(false);
    } catch {
      setFailed(true);
      setDays((prev) => prev ?? []);
    }
  }, [month, supabase, uid]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  useEffect(() => {
    if (!uid) return;
    let live = true;
    fetch(`/api/v1/calendar?start=${selected}&end=${selected}&date=${selected}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((json) => live && setClasses({ date: selected, list: json.derived_classes_for_date ?? [], known: Boolean(json.academic_timetable_known) }))
      .catch(() => live && setFailed(true));
    supabase
      .from("student_attendance_logs")
      .select("course_code,period,status")
      .eq("user_id", uid)
      .eq("date", selected)
      .order("created_at")
      .then(({ data }) => live && setMarks(Object.fromEntries((data ?? []).map((l) => [`${l.course_code}-${l.period ?? ""}`, l.status as Mark]))));
    return () => {
      live = false;
    };
  }, [selected, supabase, uid]);

  const byDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    const add = (date: string, entry: Entry) => map.set(date, [...(map.get(date) ?? []), entry]);
    for (const e of exams) add(e.exam_date, { id: e.id, kind: "exam", title: `${e.exam_name}: ${e.subject}`, detail: [examTime(e), e.venue].filter(Boolean).join(", "), sort: e.start_time ?? "", href: "/exams" });
    for (const e of portalExams) add(e.exam_date, { id: e.id, kind: "exam", title: e.title, detail: [e.start_time && formatClock(e.start_time), e.hall && `Hall ${e.hall}`].filter(Boolean).join(", "), sort: e.start_time ?? "" });
    const clockOf = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600000).toISOString().slice(11, 16);
    for (const e of events) add(istDate(e.starts_at), { id: e.id, kind: "event", title: e.title, detail: [range(e.starts_at, e.ends_at), e.location].filter(Boolean).join(", "), sort: clockOf(e.starts_at), event: e });
    for (const m of meetings) add(istDate(m.starts_at), { id: m.id, kind: "meeting", title: meetingName(m.title), detail: `${range(m.starts_at, m.ends_at)}${m.status === "pending" ? ", waiting for your answer" : ""}`, sort: clockOf(m.starts_at), href: "/meetings" });
    for (const t of tasks.rows) if (t.due_at && !t.done_at) add(istDate(t.due_at), { id: t.id, kind: "task", title: t.title, detail: `Due ${formatIstTime(t.due_at)}`, sort: clockOf(t.due_at), href: "/tasks" });
    return map;
  }, [exams, portalExams, events, meetings, tasks.rows]);

  const info = new Map((days ?? []).map((d) => [d.date, d]));
  const day = info.get(selected);
  const dayClasses = classes?.date === selected ? classes : null;
  const entries: Entry[] = [
    ...(byDate.get(selected) ?? []),
    ...(dayClasses?.list ?? []).map((c): Entry => ({ id: `${c.starts_at}-${c.course_code}`, kind: "class", title: c.course_title, detail: [range(c.starts_at, c.ends_at), c.room].filter(Boolean).join(", "), sort: c.starts_at.slice(11, 16), session: c })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));
  const blanks = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;

  function goTo(next: string) {
    setDays(null);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  }

  async function removeEvent(e: PersonalEvent) {
    const { error } = await supabase.from("personal_events").delete().eq("id", e.id);
    if (error) return toast("Not deleted", "error", error.message);
    setEvents((prev) => prev.filter((x) => x.id !== e.id));
    toast("Event deleted", "success", e.title);
  }

  async function mark(c: DerivedClassSession, status: Mark) {
    if (!uid) return;
    const code = codeOf(c);
    const key = `${code}-${c.period}`;
    const before = marks[key];
    const next = before === status ? undefined : status;
    const set = (value: Mark | undefined) =>
      setMarks(({ [key]: _old, ...rest }) => (value ? { ...rest, [key]: value } : rest));
    set(next);
    const old = await supabase.from("student_attendance_logs").delete().eq("user_id", uid).eq("date", selected).eq("course_code", code).eq("period", c.period);
    const error = old.error ?? (next ? (await supabase.from("student_attendance_logs").insert({ user_id: uid, date: selected, course_code: code, period: c.period, status: next, source: "student_reported" })).error : null);
    if (error) {
      set(before);
      toast("Not saved", "error", error.message);
    }
  }

  return (
    <>
      <PageHeader
        title={formatDay(`${month}-01`, { month: "long", year: "numeric" })}
        actions={
          <>
            {selected !== today && <Button variant="ghost" size="sm" onClick={() => (month === today.slice(0, 7) ? setSelected(today) : goTo(today.slice(0, 7)))}>Today</Button>}
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => goTo(shiftMonth(month, -1))}><ChevronLeft className="size-5" /></Button>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => goTo(shiftMonth(month, 1))}><ChevronRight className="size-5" /></Button>
            <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add event</Button>
          </>
        }
      />
      {failed && <p role="alert" className="mb-4 leading-snug text-destructive">The calendar did not load fully. <button type="button" className="min-h-11 cursor-pointer underline" onClick={() => void loadMonth()}>Try again</button></p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] lg:gap-10">
        <div>
          {!days ? (
            <Skeleton className="h-96" />
          ) : (
            <div>
              <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-xs text-muted-foreground">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="py-1.5">{d}</span>)}
              </div>
              <div style={{ "--weeks": Math.ceil((blanks + daysIn(month)) / 7) } as React.CSSProperties} className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
                {Array.from({ length: daysIn(month) }, (_, i) => {
                  const date = `${month}-${pad(i + 1)}`;
                  const d = info.get(date);
                  const list = byDate.get(date) ?? [];
                  const off = d?.status === "holiday";
                  const label = [formatDay(date, { weekday: "long", day: "numeric", month: "long" }), d?.day_order && `day order ${d.day_order}`, off && "holiday", d?.event_title, ...list.map((e) => `${KIND_NAME[e.kind]}: ${e.title}`)].filter(Boolean).join(", ");
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-label={label}
                      aria-pressed={date === selected}
                      onClick={() => setSelected(date)}
                      className={cn("flex min-h-14 cursor-pointer flex-col items-center gap-0.5 rounded-xl border p-1 transition-colors sm:min-h-[clamp(3.5rem,calc((100dvh-21rem)/var(--weeks)),6.5rem)] sm:items-stretch sm:p-2", date === selected ? "border-primary bg-(--primary-soft)" : off ? "border-transparent bg-(--accent-soft)" : "border-transparent bg-card hover:bg-muted")}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span className={cn("flex size-6 items-center justify-center rounded-full text-sm tabular-nums", date === today && "bg-primary font-bold text-primary-foreground")}>{i + 1}</span>
                        {d?.day_order && <span className="hidden text-xs whitespace-nowrap text-muted-foreground sm:inline">D{d.day_order}</span>}
                      </span>
                      <span className="hidden min-w-0 flex flex-col gap-0.5 text-left sm:block">
                        {list.slice(0, 2).map((e) => (
                          <span key={e.id} className="flex items-center gap-1 text-xs"><span className="size-1.5 shrink-0 rounded-full" style={{ background: COLOR[e.kind] }} /><span className="truncate">{e.title}</span></span>
                        ))}
                        {list.length > 2 ? <span className="text-sm text-muted-foreground">{list.length - 2} more</span> : list.length === 0 && d?.event_title && <span className="line-clamp-2 text-xs text-muted-foreground">{d.event_title}</span>}
                      </span>
                      <span className="flex h-2 items-center gap-0.5 sm:hidden">
                        {[...new Set(list.map((e) => e.kind))].map((k) => <span key={k} className="size-1.5 rounded-full" style={{ background: COLOR[k] }} />)}
                      </span>
                      {d?.day_order && <span className="text-xs leading-none text-muted-foreground sm:hidden">D{d.day_order}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <section aria-live="polite">
          <h2 className="text-3xl">{formatDay(selected, { weekday: "long", day: "numeric", month: "long" })}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {[relativeDay(today, selected), day?.day_order ? `day order ${day.day_order}` : day?.status === "holiday" && !/holiday/i.test(day.event_title ?? "") ? "holiday" : null, day?.event_title].filter(Boolean).join(", ")}
          </p>
          {entries.length > 0 ? (
            <List className="mt-4">
              {entries.map((e) => (
                <div key={e.id} className="flex items-start gap-3 px-5 py-4">
                  <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: COLOR[e.kind] }} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words leading-snug">{e.href ? <Link href={e.href} className="hover:underline">{e.title}</Link> : e.title}</p>
                    <p className="text-sm text-muted-foreground">{[KIND_NAME[e.kind], e.detail].filter(Boolean).join(", ")}</p>
                    {e.session && selected <= today && (
                      <div role="group" aria-label={`My attendance for ${e.title}`} className="mt-2 flex gap-2">
                        {(["present", "absent"] as const).map((s) => {
                          const on = marks[`${codeOf(e.session!)}-${e.session!.period}`] === s;
                          return (
                            <button key={s} type="button" aria-pressed={on} onClick={() => void mark(e.session!, s)} className={cn("press h-10 cursor-pointer rounded-full border px-4 text-sm", on ? "border-transparent bg-primary text-primary-foreground" : "border-border text-muted-foreground")}>
                              {s === "present" ? "I was there" : "I missed it"}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {e.event && <Button variant="ghost" size="icon" className="-my-1.5 -mr-2" aria-label={`Delete ${e.title}`} onClick={() => void removeEvent(e.event!)}><Trash2 className="size-4" /></Button>}
                </div>
              ))}
            </List>
          ) : (
            dayClasses && <p className="mt-5 rounded-2xl bg-card/60 px-4 py-10 text-center text-muted-foreground">Nothing planned.</p>
          )}
          {dayClasses && !dayClasses.known && day?.day_order && (
            <p className="mt-3 text-sm text-muted-foreground">
              Classes are not shown yet. <Link href="/connect" className="font-semibold text-foreground underline">Import your timetable</Link>
            </p>
          )}
        </section>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add event">
        {adding && uid && (
          <AddEvent
            date={selected}
            uid={uid}
            onSaved={(date) => {
              setAdding(false);
              setSelected(date);
              if (date.slice(0, 7) === month) void loadMonth();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function AddEvent({ date, uid, onSaved }: { date: string; uid: string; onSaved: (date: string) => void }) {
  const { toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const [form, setForm] = useState({ title: "", category: "personal", date, start: "18:00", end: "19:00", location: "", is_protected: true });
  const [busy, setBusy] = useState(false);
  const backwards = form.end <= form.start;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (backwards) return;
    setBusy(true);
    const { error } = await supabase.from("personal_events").insert({
      user_id: uid,
      title: form.title.trim(),
      category: form.category,
      starts_at: new Date(`${form.date}T${form.start}:00+05:30`).toISOString(),
      ends_at: new Date(`${form.date}T${form.end}:00+05:30`).toISOString(),
      location: form.location.trim() || null,
      is_protected: form.is_protected,
      source: "manual",
    });
    setBusy(false);
    if (error) return toast("Not saved", "error", error.message);
    toast("Event added", "success");
    onSaved(form.date);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="block text-sm text-muted-foreground">Title<Input required maxLength={200} className="mt-1" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted-foreground">
          Kind
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1">
            <option value="personal">Personal</option>
            <option value="study">Study</option>
            <option value="deadline">Deadline</option>
            <option value="club">Club</option>
            <option value="exam_prep">Exam preparation</option>
          </Select>
        </label>
        <label className="text-sm text-muted-foreground">Date<Input required type="date" className="mt-1" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <label className="text-sm text-muted-foreground">Starts<Input required type="time" className="mt-1" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
        <label className="text-sm text-muted-foreground">Ends<Input required type="time" className="mt-1" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label>
      </div>
      {backwards && <p role="alert" className="text-sm text-destructive">The end must be after the start.</p>}
      <label className="block text-sm text-muted-foreground">Place<Input maxLength={200} className="mt-1" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={form.is_protected} onCheckedChange={(v) => setForm({ ...form, is_protected: v === true })} /> Nobody can book me at this time
      </label>
      <Button type="submit" className="w-full" disabled={busy || backwards}>{busy ? "Saving" : "Save event"}</Button>
    </form>
  );
}
