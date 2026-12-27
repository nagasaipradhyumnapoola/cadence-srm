"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarDays, MapPin } from "lucide-react";
import { getTodayIsoIST, parseQuickTask, type DerivedClassSession, type SemesterState } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { AttendanceCard, type AttendanceRow } from "@/components/attendance";
import { Sun } from "@/components/brand";
import { Sheet, Stats } from "@/components/poster";
import { DayArc } from "@/components/day-arc";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { TaskItem, dueLabel } from "@/components/task-item";
import { Button, Card, Input, List, PageHeader, Section, Skeleton } from "@/components/ui";
import { BorderBeam } from "@/components/ui/border-beam";
import { PREFIX } from "@/lib/clear-rows";
import { examTime, useClassExams } from "@/lib/class-exams";
import { hue } from "@/lib/hue";
import { newRow, usePersonalRows, type TaskRow } from "@/lib/personal-rows";
import { createClient } from "@/lib/supabase/client";
import { cn, daysBetween, formatDay, formatIstDateTime, formatIstTime, istDate, relativeDay } from "@/lib/utils";

interface TodayData {
  today: string;
  day_order: number | null;
  status: string;
  title: string | null;
  signed_in: boolean;
  has_courses?: boolean;
  semester?: SemesterState | null;
  has_batch?: boolean;
  classes?: DerivedClassSession[];
  next?: { date: string; day_order: number | null; classes: DerivedClassSession[] } | null;
  attendance?: AttendanceRow[];
  pending_meetings?: number;
}

interface Update {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  created_at: string;
}

export default function TodayPage() {
  return (
    <AppShell>
      <InBrowser>
        <Today />
      </InBrowser>
    </AppShell>
  );
}

/** Today's data, shown from the last visit at once and refreshed when anything changes. */
function useToday() {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const uid = user?.id ?? null;
  const [data, setData] = useState<TodayData | null>(null);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    const key = `${PREFIX}:${uid}:today`;
    supabase
      .from("notifications")
      .select("id,title,body,deep_link,created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false })
      .limit(4)
      .then(({ data: rows }) => rows && setUpdates(rows as Update[]));
    try {
      const res = await fetch("/api/v1/today");
      const json = await res.json();
      if (!res.ok || !json.signed_in) throw new Error(json.error);
      setData(json);
      setStale(false);
      localStorage.setItem(key, JSON.stringify([json]));
    } catch {
      setStale(true);
    }
  }, [supabase, uid]);

  useEffect(() => {
    if (!uid) return;
    try {
      const [kept] = JSON.parse(localStorage.getItem(`${PREFIX}:${uid}:today`) ?? "[]") as TodayData[];
      if (kept?.today === getTodayIsoIST()) setData(kept);
    } catch {
      // No saved copy.
    }
    void load();
    // An import writes many rows at once, so wait for it to settle.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 800);
    };
    const mine = { event: "*" as const, schema: "public", filter: `user_id=eq.${uid}` };
    const channel = supabase
      .channel(`today-${uid}`)
      .on("postgres_changes", { ...mine, table: "student_enrollments" }, soon)
      .on("postgres_changes", { ...mine, table: "student_academic_records" }, soon)
      .on("postgres_changes", { ...mine, table: "notifications" }, soon)
      .subscribe();
    const visible = () => document.visibilityState === "visible" && soon();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", soon);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", soon);
      void supabase.removeChannel(channel);
    };
  }, [supabase, uid, load]);

  return { data, updates, stale, reload: load };
}

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

const minutes = (ms: number) => {
  const m = Math.max(1, Math.ceil(ms / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

function Today() {
  const { data, updates, stale, reload } = useToday();
  const { exams } = useClassExams();
  const tasks = usePersonalRows<TaskRow>("student_tasks");
  const now = useNow(20000);
  const today = getTodayIsoIST(new Date(now));

  // The page stays open past midnight on some phones.
  useEffect(() => {
    if (data && data.today !== today) void reload();
  }, [data, today, reload]);

  const soonExams = exams.filter((e) => e.exam_date >= today).slice(0, 4);
  const openTasks = tasks.rows
    .filter((t) => !t.done_at)
    .sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9") || Number(b.important) - Number(a.important));
  const status = data && !data.day_order && (data.title || (data.status === "holiday" ? "holiday" : data.status === "no_classes" ? "no classes" : "no day order today"));
  const pending = data?.pending_meetings ?? 0;
  const stats = [
    { label: "Day order", value: data?.day_order ?? "None" },
    { label: "Classes left", value: (data?.today === today ? (data.classes ?? []) : []).filter((c) => Date.parse(c.ends_at) > now).length },
    { label: "Open tasks", value: openTasks.length },
  ];

  return (
    <>
      <PageHeader title={formatDay(today, { weekday: "long" })} subtitle={[formatDay(today, { day: "numeric", month: "long" }), status].filter(Boolean).join(", ")} stats={data ? stats : undefined} />
      {stale && (
        <p role="status" className="-mt-4 mb-6 text-sm text-muted-foreground">
          {data ? "Showing your last saved copy. It updates when you are back online." : "Your day did not load. Check your connection."}
        </p>
      )}

      <div className="flex flex-col gap-9 lg:gap-12">
        {data ? <Classes data={data} now={now} today={today} /> : !stale && <Skeleton className="h-80" />}

        {pending > 0 && (
          <Link href="/meetings" className="press flex min-h-16 items-center justify-between gap-4 rounded-2xl bg-primary px-5 py-3 text-primary-foreground">
            {pending === 1 ? "1 meeting request needs an answer" : `${pending} meeting requests need an answer`}
            <span className="font-bold">Answer</span>
          </Link>
        )}

        <div className={cn("grid grid-cols-1 gap-9 lg:gap-12", soonExams.length > 0 && "lg:grid-cols-2")}>
          <Tasks tasks={openTasks} today={today} save={tasks.save} />
          {soonExams.length > 0 && (
            <Section title="Exams" href="/exams">
              <div className="grid grid-cols-2 gap-3">
                {soonExams.map((e) => {
                  const days = daysBetween(today, e.exam_date);
                  return (
                    <Link key={e.id} href="/exams" style={hue(e.subject)} className="tint press flex min-h-36 flex-col rounded-2xl border p-4">
                      <span className="num text-5xl text-hue">{days}</span>
                      <span className="mt-1 text-xs text-muted-foreground">{days === 0 ? "days, it is today" : days === 1 ? "day, tomorrow" : `days, ${formatDay(e.exam_date)}`}</span>
                      <span className="mt-auto line-clamp-2 pt-4 text-sm leading-snug">{e.subject}</span>
                      <span className="mt-1 truncate text-xs text-muted-foreground">{[e.exam_name, examTime(e), e.venue].filter(Boolean).join(", ")}</span>
                    </Link>
                  );
                })}
              </div>
            </Section>
          )}
        </div>

        {data?.attendance && data.attendance.length > 0 && (
          <Section title="Attendance" href="/academics">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.attendance.slice(0, 4).map((a) => (
                <AttendanceCard key={`${a.course_code}-${a.title}`} row={a} />
              ))}
            </div>
          </Section>
        )}

        {updates.length > 0 && (
          <Section title="Latest updates" href="/notifications">
            <List aria-live="polite">
              {updates.map((u) => (
                <Link key={u.id} href={u.deep_link || "/notifications"} className="block px-5 py-4 hover:bg-muted">
                  <span className="block leading-snug">{u.title}</span>
                  <span className="mt-1 line-clamp-2 text-sm text-muted-foreground">{u.body}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{formatIstDateTime(u.created_at)}</span>
                </Link>
              ))}
            </List>
          </Section>
        )}
      </div>
    </>
  );
}

function Classes({ data, now, today }: { data: TodayData; now: number; today: string }) {
  if (!data.has_courses || !data.has_batch) {
    return (
      <Card className="relative overflow-hidden p-7 sm:p-10">
        <h2 className="text-2xl sm:text-3xl">{data.has_courses ? "Choose your batch" : "Bring in your timetable"}</h2>
        <p className="mt-3 max-w-xl leading-relaxed text-muted-foreground">
          {data.has_courses
            ? "Your timetable depends on whether you are in batch 1 or 2."
            : "Connect SRM once. Your classes, attendance and marks then show here."}
        </p>
        <Button size="lg" className="mt-6" asChild>
          <Link href={data.has_courses ? "/settings" : "/connect"}>{data.has_courses ? "Open settings" : "Connect SRM"}</Link>
        </Button>
        <BorderBeam size={120} duration={9} colorFrom="#f5f5f4" colorTo="#47f55a" />
      </Card>
    );
  }

  const classes = data.today === today ? (data.classes ?? []) : [];
  const starts = (c: DerivedClassSession) => Date.parse(c.starts_at);
  const ends = (c: DerivedClassSession) => Date.parse(c.ends_at);
  const current = classes.find((c) => starts(c) <= now && now < ends(c));
  const upcoming = classes.find((c) => starts(c) > now);
  const later = data.next;
  const main = current ?? upcoming;
  const shown = classes.length ? classes : (later?.classes ?? []);

  const classesStart = data.semester?.phase === "upcoming" ? data.semester.starts_on : data.semester?.next_start;
  if (!shown.length) {
    return (
      <Card className="p-7 sm:p-10">
        <h2 className="text-2xl sm:text-3xl">No classes today</h2>
        <p className="mt-3 text-muted-foreground">
          {classesStart
            ? `${data.semester?.phase === "upcoming" ? `Semester ${data.semester.semester}` : "Next semester's"} classes start on ${formatDay(classesStart)}. Your new timetable shows up here once Academia has it.`
            : "Nothing on your timetable in the next two weeks."}
        </p>
      </Card>
    );
  }

  const laterDay = later && (relativeDay(today, later.date) === "tomorrow" ? "tomorrow" : formatDay(later.date, { weekday: "long" }));
  const lead = main ?? later?.classes[0];
  const after = main && classes[classes.indexOf(main) + 1];
  return (
    <section aria-label="Classes" className="flex flex-col gap-3 sm:gap-5">
      <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-12">
        <DayArc classes={shown} now={now} className="max-w-60 sm:max-w-sm">
          <Sun turning clay className="mx-auto size-[56%]" />
        </DayArc>
        <Sheet
          corner={
            <>
              <Link href="/calendar" aria-label="Open the calendar" className="press flex size-12 items-center justify-center rounded-full bg-(--green) text-black">
                <CalendarDays aria-hidden className="size-5" />
              </Link>
              <Link href="/study" aria-label="Open the library" className="press flex size-12 items-center justify-center rounded-full text-white">
                <BookOpen aria-hidden className="size-5" />
              </Link>
            </>
          }
        >
          <p className="max-w-[60%] font-light italic">
            {current ? `Ends in ${minutes(ends(current) - now)}` : main ? `Starts in ${minutes(starts(main) - now)}` : classes.length ? "Classes are over" : "No classes today"}
          </p>
          <h2 className="mt-4 line-clamp-3 text-[1.75rem] break-words sm:text-4xl">{lead?.course_title ?? "Rest of the day is free"}</h2>
          {lead && (
            <Stats
              className="mt-4 [&_dd]:text-xl sm:[&_dd]:text-2xl"
              items={[
                { label: "Room", value: lead.room || "None" },
                { label: "Starts", value: shortTime(lead.starts_at) },
                main ? { label: "Ends", value: shortTime(main.ends_at) } : { label: "Day", value: formatDay(later!.date, { weekday: "short" }) },
              ]}
            />
          )}
          {(after || (!main && lead)) && (
            <p className="mt-5 flex min-h-12 items-center justify-between gap-4 rounded-full border border-foreground/50 px-5 py-1.5 text-sm">
              <span className="line-clamp-2 min-w-0 leading-snug font-semibold">{after ? `Next, ${after.course_title}` : `First class ${laterDay}`}</span>
              <span className="shrink-0 font-light italic">{formatIstTime((after ?? lead!).starts_at)}</span>
            </p>
          )}
        </Sheet>
      </div>
      <div>
        {!classes.length && later && (
          <h3 className="mb-4 text-2xl">{formatDay(later.date, { weekday: "long", day: "numeric", month: "short" })}</h3>
        )}
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((c) => (
            <ClassTile key={`${c.starts_at}-${c.course_code}`} item={c} state={c === current ? "now" : ends(c) <= now ? "over" : "ahead"} progress={(now - starts(c)) / (ends(c) - starts(c))} />
          ))}
        </ol>
      </div>
    </section>
  );
}

const shortTime = (iso: string) => formatIstTime(iso).replace(/\s?[ap]m/i, "");

function ClassTile({ item, state, progress }: { item: DerivedClassSession; state: "now" | "over" | "ahead"; progress: number }) {
  return (
    <li
      style={hue(item.course_title)}
      aria-current={state === "now" ? "time" : undefined}
      className={cn("relative flex min-h-32 flex-col overflow-hidden rounded-2xl border p-4", state === "now" ? "lit" : state === "over" ? "border-border/60 text-muted-foreground" : "tint")}
    >
      <span className={cn("num text-xl", state === "ahead" && "text-hue")}>{shortTime(item.starts_at)}</span>
      <span className={cn("mt-2 line-clamp-3 text-sm leading-snug", state === "now" && "font-bold")}>{item.course_title}</span>
      <span className="mt-auto flex items-center gap-1 pt-3 text-xs text-muted-foreground">
        {item.room ? (
          <>
            <MapPin aria-hidden className="size-3.5 shrink-0" /> <span className="truncate">{item.room}</span>
          </>
        ) : (
          `Until ${formatIstTime(item.ends_at)}`
        )}
      </span>
      {state === "now" && (
        <span aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/20">
          <span className="block h-full origin-left rounded-full bg-ink" style={{ transform: `scaleX(${progress})` }} />
        </span>
      )}
    </li>
  );
}

function Tasks({ tasks, today, save }: { tasks: TaskRow[]; today: string; save: (t: TaskRow) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const parsed = text.trim() ? parseQuickTask(text) : null;
  // Everything due by tonight, and at least three to pick from.
  const due = tasks.filter((t) => t.due_at && istDate(t.due_at) <= today);
  const shown = due.length >= 3 ? due : tasks.slice(0, Math.max(3, due.length));
  return (
    <Section title="Tasks" href="/tasks">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!parsed) return;
          setText("");
          void save({ ...newRow(), title: parsed.title.slice(0, 300), course_code: parsed.courseCode, due_at: parsed.dueAt, important: parsed.important, done_at: null });
        }}
        className="flex gap-2"
      >
        <Input aria-label="Add a task" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Lab record friday 10am" />
        <Button type="submit" className="h-12" disabled={!parsed}>
          Add
        </Button>
      </form>
      {parsed?.dueAt && <p className="mt-2 px-1 text-sm text-muted-foreground">Due {dueLabel(parsed.dueAt, today)}</p>}
      {shown.length > 0 && (
        <List className="mt-3">
          {shown.map((t) => (
            <TaskItem key={t.id} task={t} today={today} onToggle={() => void save({ ...t, done_at: new Date().toISOString() })} />
          ))}
        </List>
      )}
    </Section>
  );
}
