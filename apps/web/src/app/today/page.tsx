"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Upload } from "lucide-react";
import { getTodayIsoIST, parseQuickTask, type DerivedClassSession } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { AttendanceItem, type AttendanceRow } from "@/components/attendance";
import { InBrowser } from "@/components/in-browser";
import { useApp } from "@/components/providers";
import { TaskItem, dueLabel } from "@/components/task-item";
import { Button, Card, Input, PageHeader, Skeleton } from "@/components/ui";
import { PREFIX } from "@/lib/clear-rows";
import { examTime, useClassExams } from "@/lib/class-exams";
import { newRow, usePersonalRows, type TaskRow } from "@/lib/personal-rows";
import { createClient } from "@/lib/supabase/client";
import { cn, formatDay, formatIstDateTime, formatIstTime, istDate, relativeDay } from "@/lib/utils";

interface TodayData {
  today: string;
  day_order: number | null;
  status: string;
  title: string | null;
  signed_in: boolean;
  has_courses?: boolean;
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
  const status = data && (data.day_order ? `Day order ${data.day_order}` : data.title || (data.status === "holiday" ? "Holiday" : data.status === "no_classes" ? "No classes" : "No day order today"));

  return (
    <>
      <PageHeader title={formatDay(today, { weekday: "long", day: "numeric", month: "long" })} subtitle={status ?? undefined} />
      {stale && <p role="status" className="-mt-3 mb-4 text-xs text-[var(--text-muted)]">{data ? "Showing your last saved copy. It updates when you are back online." : "Your day did not load. Check your connection."}</p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {!data ? stale ? null : <Skeleton className="h-40" /> : <Classes data={data} now={now} today={today} />}
          <Tasks tasks={openTasks} today={today} save={tasks.save} />
        </div>
        <div className="space-y-6">
          {soonExams.length > 0 && (
            <Block title="Exams" href="/exams">
              <Card className="divide-y divide-[var(--border)] p-0">
                {soonExams.map((e) => (
                  <Link key={e.id} href="/exams" className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--surface-muted)]">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{e.subject}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">{[e.exam_name, formatDay(e.exam_date), examTime(e), e.venue].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-xs font-bold text-[var(--primary-ink)]">{relativeDay(today, e.exam_date)}</span>
                  </Link>
                ))}
              </Card>
            </Block>
          )}
          {data?.attendance && data.attendance.length > 0 && (
            <Block title="Attendance" href="/academics">
              <Card className="divide-y divide-[var(--border)] p-0">
                {data.attendance.slice(0, 4).map((a) => (
                  <AttendanceItem key={`${a.course_code}-${a.title}`} row={a} />
                ))}
              </Card>
            </Block>
          )}
          {(data?.pending_meetings ?? 0) > 0 && (
            <Link href="/meetings" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold hover:border-[var(--primary)]">
              {data?.pending_meetings === 1 ? "1 meeting request needs an answer" : `${data?.pending_meetings} meeting requests need an answer`}
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
          {updates.length > 0 && (
            <Block title="Latest updates" href="/notifications">
              <Card className="divide-y divide-[var(--border)] p-0" aria-live="polite">
                {updates.map((u) => (
                  <Link key={u.id} href={u.deep_link || "/notifications"} className="block px-4 py-3 hover:bg-[var(--surface-muted)]">
                    <span className="block text-sm font-semibold">{u.title}</span>
                    <span className="line-clamp-2 text-xs text-[var(--text-muted)]">{u.body}</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{formatIstDateTime(u.created_at)}</span>
                  </Link>
                ))}
              </Card>
            </Block>
          )}
        </div>
      </div>
    </>
  );
}

function Block({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-sm font-bold">{title}</h2>
        <Link href={href} className="flex h-9 items-center px-1 text-xs font-semibold text-[var(--primary-ink)]">
          See all
        </Link>
      </div>
      {children}
    </section>
  );
}

function Classes({ data, now, today }: { data: TodayData; now: number; today: string }) {
  if (!data.has_courses || !data.has_batch) {
    return (
      <Card className="border-[var(--primary)]">
        <Upload className="h-5 w-5 text-[var(--primary)]" />
        <h2 className="mt-3 text-base font-bold">{data.has_courses ? "Choose your batch" : "Bring in your timetable"}</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {data.has_courses
            ? "Your timetable depends on whether you are in batch 1 or 2."
            : "Copy your Academia page and paste it once. Your classes, attendance and marks then show here."}
        </p>
        <Link href={data.has_courses ? "/settings" : "/connect"} className="mt-4 inline-block">
          <Button>{data.has_courses ? "Open settings" : "Import from SRM"}</Button>
        </Link>
      </Card>
    );
  }

  const classes = data.today === today ? (data.classes ?? []) : [];
  const time = (c: DerivedClassSession) => [Date.parse(c.starts_at), Date.parse(c.ends_at)];
  const current = classes.find((c) => time(c)[0] <= now && now < time(c)[1]);
  const upcoming = classes.find((c) => time(c)[0] > now);
  const main = current ?? upcoming;
  const later = data.next;

  return (
    <section aria-label="Classes">
      {main ? (
        <Card className="border-[var(--primary)] bg-[var(--primary-soft)]">
          <p className="text-sm font-semibold text-[var(--primary-ink)]">
            {current ? `Now, ends in ${minutes(time(current)[1] - now)}` : `Next class in ${minutes(time(main)[0] - now)}`}
          </p>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight">{main.course_title}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>{formatIstTime(main.starts_at)} to {formatIstTime(main.ends_at)}</span>
            {main.room && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" /> {main.room}</span>}
          </p>
          {current && upcoming && <p className="mt-3 border-t border-[var(--border)] pt-3 text-sm">Then {upcoming.course_title} at {formatIstTime(upcoming.starts_at)}{upcoming.room ? `, ${upcoming.room}` : ""}</p>}
        </Card>
      ) : (
        <Card>
          <CalendarDays className="h-5 w-5 text-[var(--primary)]" />
          <h2 className="mt-3 text-base font-bold">{classes.length ? "Classes are over for today" : "No classes today"}</h2>
          {later ? (
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Next: {later.classes[0].course_title}, {relativeDay(today, later.date) === "tomorrow" ? "tomorrow" : formatDay(later.date)} at {formatIstTime(later.classes[0].starts_at)}
              {later.day_order ? `, day order ${later.day_order}` : ""}
            </p>
          ) : (
            <p className="mt-1 text-sm text-[var(--text-muted)]">Nothing on your timetable in the next two weeks.</p>
          )}
        </Card>
      )}
      {classes.length > 0 && <ClassList classes={classes} now={now} />}
      {classes.length === 0 && later && (
        <>
          <h3 className="mb-2 mt-5 text-sm font-bold">{formatDay(later.date, { weekday: "long", day: "numeric", month: "short" })}</h3>
          <ClassList classes={later.classes} now={now} />
        </>
      )}
    </section>
  );
}

function ClassList({ classes, now }: { classes: DerivedClassSession[]; now: number }) {
  return (
    <ol className="mt-3 divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      {classes.map((c) => (
        <li key={`${c.starts_at}-${c.course_code}`} className={cn("flex gap-4 px-4 py-3", Date.parse(c.ends_at) <= now && "text-[var(--text-muted)]")}>
          <span className="w-18 shrink-0 font-mono-tabular text-xs leading-5">{formatIstTime(c.starts_at)}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{c.course_title}</span>
            <span className="block text-xs text-[var(--text-muted)]">{[c.course_code, c.room].filter(Boolean).join(" · ")}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Tasks({ tasks, today, save }: { tasks: TaskRow[]; today: string; save: (t: TaskRow) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const parsed = text.trim() ? parseQuickTask(text) : null;
  // Everything due by tonight, and at least three to pick from.
  const due = tasks.filter((t) => t.due_at && istDate(t.due_at) <= today);
  const shown = due.length >= 3 ? due : tasks.slice(0, Math.max(3, due.length));
  return (
    <Block title="Tasks" href="/tasks">
      <Card className="p-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!parsed) return;
            setText("");
            void save({ ...newRow(), title: parsed.title.slice(0, 300), course_code: parsed.courseCode, due_at: parsed.dueAt, important: parsed.important, done_at: null });
          }}
          className="flex gap-2 p-3"
        >
          <Input aria-label="Add a task" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task, like: record friday 10am" />
          <Button type="submit" variant="secondary" disabled={!parsed}>Add</Button>
        </form>
        {parsed?.dueAt && <p className="px-4 pb-3 text-xs text-[var(--text-muted)]">Due {dueLabel(parsed.dueAt, today)}</p>}
        {shown.length > 0 && (
          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {shown.map((t) => (
              <TaskItem key={t.id} task={t} today={today} onToggle={() => void save({ ...t, done_at: new Date().toISOString() })} />
            ))}
          </div>
        )}
      </Card>
    </Block>
  );
}
