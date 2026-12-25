"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, CheckCircle2, XCircle, GraduationCap, CalendarDays } from "lucide-react";
import { getTodayIsoIST } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { useApp } from "@/components/providers";
import { createClient } from "@/lib/supabase/client";
import { Button, Card, Badge, Input, Modal, PageHeader } from "@/components/ui";
import { formatIstTime } from "@/lib/utils";

interface CalDay {
  date: string;
  weekday: string;
  term: string;
  day_order: number | null;
  status: string;
  event_title: string | null;
}

interface PersonalEvt {
  id: string;
  title: string;
  category: string;
  starts_at: string;
  ends_at: string;
  location: string | null;
  is_protected: boolean;
}

export default function CalendarPage() {
  const { user, toast } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const todayIso = getTodayIsoIST();
  const [view, setView] = useState<"month" | "day">("month");
  const [month, setMonth] = useState(todayIso.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [calDays, setCalDays] = useState<CalDay[]>([]);
  const [personalEvents, setPersonalEvents] = useState<PersonalEvt[]>([]);
  const [enrolledCodes, setEnrolledCodes] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [attCourse, setAttCourse] = useState("");
  const [attLogs, setAttLogs] = useState<Array<{ id: string; date: string; course_code: string; status: string }>>([]);

  const [evtForm, setEvtForm] = useState({
    title: "",
    category: "personal",
    date: getTodayIsoIST(),
    start: "18:00",
    end: "19:00",
    location: "",
    is_protected: true,
  });

  const load = useCallback(async () => {
    const start = `${month}-01`;
    const end = `${month}-31`;
    const res = await fetch(`/api/v1/calendar?start=${start}&end=${end}&date=${selectedDate}`);
    if (res.ok) {
      const json = await res.json();
      setCalDays(json.calendar_days ?? []);
      setPersonalEvents(json.personal_events ?? []);
    }
    if (user) {
      const [{ data }, { data: enr }] = await Promise.all([
        supabase
          .from("student_attendance_logs")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(12),
        supabase
          .from("student_enrollments")
          .select("course_code")
          .eq("user_id", user.id)
          .eq("is_active", true),
      ]);
      setAttLogs((data ?? []) as Array<{ id: string; date: string; course_code: string; status: string }>);
      const codes = Array.from(new Set((enr ?? []).map((e) => e.course_code).filter(Boolean)));
      setEnrolledCodes(codes);
      setAttCourse((prev) => prev || codes[0] || "");
    }
  }, [month, selectedDate, supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addPersonalEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const { error } = await supabase.from("personal_events").insert({
      user_id: user.id,
      title: evtForm.title.trim(),
      category: evtForm.category,
      starts_at: new Date(`${evtForm.date}T${evtForm.start}:00+05:30`).toISOString(),
      ends_at: new Date(`${evtForm.date}T${evtForm.end}:00+05:30`).toISOString(),
      location: evtForm.location || null,
      is_protected: evtForm.is_protected,
      source: "manual",
    });
    if (error) {
      toast("Failed to add event", "error", error.message);
      return;
    }
    toast("Personal event saved", "success");
    setCreateOpen(false);
    void load();
  }

  async function deletePersonal(id: string) {
    await supabase.from("personal_events").delete().eq("id", id);
    toast("Deleted personal event", "info");
    void load();
  }

  async function logSelfAttendance(status: "present" | "absent") {
    if (!user || !attCourse.trim()) return;
    await supabase.from("student_attendance_logs").insert({
      user_id: user.id,
      date: selectedDate,
      course_code: attCourse.toUpperCase(),
      status,
      source: "student_reported",
    });
    toast(`Logged ${status} (student-reported)`, "success", "Kept separate from official Academia attendance.");
    void load();
  }

  const dayMeta = calDays.find((d) => d.date === selectedDate);
  const dayPersonal = personalEvents.filter((p) => p.starts_at.slice(0, 10) === selectedDate);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Calendar"
        title="Calendar & Planner"
        subtitle="SRM day orders and holidays alongside your personal plans, study blocks, and class attendance log."
        actions={
          <>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-40" />
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Personal Event
            </Button>
          </>
        }
      />

      <div className="mb-4 flex gap-2">
        {(["month", "day"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold capitalize ${
              view === v ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
            }`}
          >
            {v} View
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          {view === "month" ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5">
              {calDays.map((d) => {
                const isSelected = d.date === selectedDate;
                const hasPersonal = personalEvents.some((p) => p.starts_at.slice(0, 10) === d.date);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setSelectedDate(d.date)}
                    className={`cursor-pointer rounded-xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 ring-1 ring-[var(--primary)]"
                        : d.status === "holiday"
                          ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/40"
                          : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--primary)]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-xs font-bold">{d.date.slice(8)}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">{d.weekday}</span>
                    </div>
                    {d.day_order ? (
                      <Badge tone="teal" className="mt-1.5 px-1.5 py-0 text-[10px]">DO {d.day_order}</Badge>
                    ) : d.status === "holiday" ? (
                      <Badge tone="amber" className="mt-1.5 px-1.5 py-0 text-[10px]">Holiday</Badge>
                    ) : (
                      <span className="mt-1.5 block text-[10px] text-[var(--text-muted)]">—</span>
                    )}
                    {d.event_title && (
                      <p className="mt-1 line-clamp-2 text-[10px] text-[var(--text-muted)]">{d.event_title}</p>
                    )}
                    {hasPersonal && <span className="mt-1 inline-block h-1.5 w-1.5 rounded-full bg-[var(--primary)]" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-extrabold">
                  <CalendarDays className="h-5 w-5 text-[var(--primary)]" /> {selectedDate}
                </h2>
                {dayMeta?.day_order && <Badge tone="teal">Day Order {dayMeta.day_order}</Badge>}
              </div>
              {dayMeta?.event_title && (
                <div className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary-soft)]/30 p-3 text-xs">
                  <Badge tone="teal" className="mb-1"><GraduationCap className="h-3 w-3" /> Official SRMIST KTR</Badge>
                  <p className="font-semibold">{dayMeta.event_title}</p>
                </div>
              )}
              {dayPersonal.length === 0 ? (
                <p className="py-6 text-sm text-[var(--text-muted)]">No personal events entered for {selectedDate}.</p>
              ) : (
                dayPersonal.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                    <div>
                      <p className="font-bold">{p.title}</p>
                      <p className="font-mono-tabular text-[var(--text-muted)]">
                        {formatIstTime(p.starts_at)} – {formatIstTime(p.ends_at)} · {p.category} (Manual)
                      </p>
                    </div>
                    <button type="button" onClick={() => void deletePersonal(p.id)} className="cursor-pointer p-1 text-[var(--danger)]" aria-label="Delete event">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </Card>

        <div className="space-y-4 lg:col-span-4">
          <Card>
            <h2 className="text-sm font-extrabold">Selected Day: {selectedDate}</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {dayMeta?.day_order ? `Official Day Order ${dayMeta.day_order}` : dayMeta?.status || "Outside 2026-27 planner"}
            </p>
            {dayMeta?.event_title && <p className="mt-2 rounded-xl bg-[var(--bg)] p-2.5 text-xs">{dayMeta.event_title}</p>}
            <div className="mt-3 space-y-1.5">
              {dayPersonal.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs">
                  <span className="truncate font-semibold">{p.title}</span>
                  <button type="button" onClick={() => void deletePersonal(p.id)} className="cursor-pointer text-[var(--danger)]" aria-label="Delete">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <Badge tone="amber" className="mb-2">Student-Reported Tracker</Badge>
            <h2 className="text-sm font-extrabold">Quick Class Attendance Log</h2>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Self-reported log — kept clearly separate from official Academia attendance.
            </p>
            <div className="mt-3 flex gap-2">
              <Input
                list="enrolled-courses-list"
                value={attCourse}
                onChange={(e) => setAttCourse(e.target.value)}
                placeholder="Course code"
              />
              <datalist id="enrolled-courses-list">
                {enrolledCodes.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button size="sm" onClick={() => void logSelfAttendance("present")}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Present
              </Button>
              <Button size="sm" variant="outline" onClick={() => void logSelfAttendance("absent")}>
                <XCircle className="h-3.5 w-3.5 text-[var(--danger)]" /> Absent
              </Button>
            </div>
            <div className="mt-3 space-y-1">
              {attLogs.slice(0, 5).map((l) => (
                <div key={l.id} className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono-tabular">{l.date} · {l.course_code}</span>
                  <Badge tone={l.status === "present" ? "green" : "red"}>{l.status}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Personal Event">
        <form onSubmit={addPersonalEvent} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold">Title *</label>
            <Input required value={evtForm.title} onChange={(e) => setEvtForm({ ...evtForm, title: e.target.value })} placeholder="Algorithms Revision" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={evtForm.category}
              onChange={(e) => setEvtForm({ ...evtForm, category: e.target.value })}
              className="h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
            >
              <option value="personal">Personal</option>
              <option value="study">Protected Study</option>
              <option value="deadline">Deadline</option>
              <option value="club">Club Event</option>
              <option value="exam_prep">Exam Prep</option>
            </select>
            <Input type="date" value={evtForm.date} onChange={(e) => setEvtForm({ ...evtForm, date: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" value={evtForm.start} onChange={(e) => setEvtForm({ ...evtForm, start: e.target.value })} />
            <Input type="time" value={evtForm.end} onChange={(e) => setEvtForm({ ...evtForm, end: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={evtForm.is_protected} onChange={(e) => setEvtForm({ ...evtForm, is_protected: e.target.checked })} />
            Block this time on my public booking page (protected time)
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Save Event</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
