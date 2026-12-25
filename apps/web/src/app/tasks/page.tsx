"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckSquare, Pencil, Trash2 } from "lucide-react";
import { getTodayIsoIST, parseQuickTask } from "@cadence/shared";
import { AppShell } from "@/components/app-shell";
import { TaskItem, dueLabel } from "@/components/task-item";
import { Button, Card, EmptyState, Input, Modal, PageHeader, Skeleton } from "@/components/ui";
import { newRow, usePersonalRows, type TaskRow } from "@/lib/personal-rows";
import { daysBetween, istDate } from "@/lib/utils";

export default function TasksPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Tasks />
      </Suspense>
    </AppShell>
  );
}

function Tasks() {
  const wantsNew = useSearchParams().get("new");
  const { rows, loading, onDevice, save, remove } = usePersonalRows<TaskRow>("student_tasks");
  const [text, setText] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const today = getTodayIsoIST();
  const preview = useMemo(() => (text.trim() ? parseQuickTask(text) : null), [text]);

  useEffect(() => {
    if (wantsNew) inputRef.current?.focus();
  }, [wantsNew]);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!preview) return;
    setText("");
    void save({ ...newRow(), title: preview.title.slice(0, 300), course_code: preview.courseCode, due_at: preview.dueAt, important: preview.important, done_at: null });
  }

  const groups = useMemo(() => {
    const open = rows
      .filter((t) => !t.done_at)
      .sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9") || Number(b.important) - Number(a.important));
    const away = (t: TaskRow) => (t.due_at ? daysBetween(today, istDate(t.due_at)) : null);
    const pick = (test: (days: number | null) => boolean) => open.filter((t) => test(away(t)));
    return [
      { title: "Late", items: pick((d) => d !== null && d < 0) },
      { title: "Today", items: pick((d) => d === 0) },
      { title: "Next 7 days", items: pick((d) => d !== null && d > 0 && d <= 7) },
      { title: "Later", items: pick((d) => d !== null && d > 7) },
      { title: "No date", items: pick((d) => d === null) },
    ].filter((g) => g.items.length);
  }, [rows, today]);
  const done = rows.filter((t) => t.done_at).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));

  return (
    <>
      <PageHeader title="Tasks" />
      <form onSubmit={add}>
        <div className="flex gap-2">
          <Input ref={inputRef} aria-label="New task" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="DBMS assignment tomorrow 5pm" className="h-12" />
          <Button type="submit" className="h-12" disabled={!preview}>
            Add
          </Button>
        </div>
        <p aria-live="polite" className="mt-2 min-h-5 text-xs text-[var(--text-muted)]">
          {preview
            ? [preview.title, preview.dueAt ? dueLabel(preview.dueAt, today) : "no date", preview.courseCode, preview.important ? "important" : null].filter(Boolean).join(" · ")
            : "Type a day and time to set when it is due. Add ! if it is important, or #21CSC205P for a course."}
        </p>
      </form>
      {onDevice && <p className="mt-2 text-xs text-[var(--text-muted)]">Saved on this device for now. It moves to your account when the server is reachable.</p>}

      {loading && <Skeleton className="mt-6 h-40" />}
      {!loading && groups.length === 0 && (
        <div className="mt-6">
          <EmptyState icon={<CheckSquare className="h-5 w-5" />} title="Nothing to do" description="Add an assignment, a record, or anything you must not forget." />
        </div>
      )}
      {groups.map((g) => (
        <section key={g.title} className="mt-6">
          <h2 className="mb-2.5 text-sm font-bold">{g.title}</h2>
          <Card className="divide-y divide-[var(--border)] p-0">
            {g.items.map((t) => (
              <TaskItem key={t.id} task={t} today={today} onToggle={() => void save({ ...t, done_at: new Date().toISOString() })}>
                <Button variant="ghost" size="icon" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </TaskItem>
            ))}
          </Card>
        </section>
      ))}
      {done.length > 0 && (
        <section className="mt-6">
          <Button variant="ghost" size="sm" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Hide" : "Show"} {done.length} done
          </Button>
          {showDone && (
            <Card className="mt-2 divide-y divide-[var(--border)] p-0">
              {done.slice(0, 50).map((t) => (
                <TaskItem key={t.id} task={t} today={today} onToggle={() => void save({ ...t, done_at: null })}>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${t.title}`} onClick={() => void remove(t.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TaskItem>
              ))}
            </Card>
          )}
        </section>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit task">
        {editing && (
          <EditTask
            key={editing.id}
            task={editing}
            onSave={(t) => {
              void save(t);
              setEditing(null);
            }}
            onDelete={() => {
              void remove(editing.id);
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function EditTask({ task, onSave, onDelete }: { task: TaskRow; onSave: (t: TaskRow) => void; onDelete: () => void }) {
  const ist = task.due_at ? new Date(Date.parse(task.due_at) + 5.5 * 3600000).toISOString() : "";
  const [title, setTitle] = useState(task.title);
  const [date, setDate] = useState(ist.slice(0, 10));
  const [time, setTime] = useState(ist.slice(11, 16));
  const [course, setCourse] = useState(task.course_code ?? "");
  const [important, setImportant] = useState(task.important);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...task,
          title: title.trim(),
          course_code: course.trim().toUpperCase() || null,
          due_at: date ? new Date(`${date}T${time || "23:59"}:00+05:30`).toISOString() : null,
          important,
        });
      }}
      className="space-y-3"
    >
      <label className="block text-xs font-semibold">Task<Input required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold">Due date<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1" /></label>
        <label className="text-xs font-semibold">Time<Input type="time" value={time} disabled={!date} onChange={(e) => setTime(e.target.value)} className="mt-1" /></label>
      </div>
      <label className="block text-xs font-semibold">Course code<Input maxLength={20} value={course} onChange={(e) => setCourse(e.target.value)} className="mt-1" /></label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} className="h-5 w-5 accent-[var(--primary)]" /> Important
      </label>
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={onDelete}><Trash2 className="h-4 w-4" /> Delete</Button>
        <Button type="submit" disabled={!title.trim()}>Save</Button>
      </div>
    </form>
  );
}
