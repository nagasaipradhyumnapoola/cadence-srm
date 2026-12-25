import React from "react";
import { Check } from "lucide-react";
import type { TaskRow } from "@/lib/personal-rows";
import { cn, daysBetween, formatDay, formatIstTime, istDate } from "@/lib/utils";

export function dueLabel(iso: string, today: string): string {
  const date = istDate(iso);
  const n = daysBetween(today, date);
  const day = n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : formatDay(date);
  const time = formatIstTime(iso);
  // 11:59 pm is what a date without a time gets.
  return /11:59\s?pm/i.test(time) ? day : `${day}, ${time}`;
}

export function TaskItem({ task, today, onToggle, children }: { task: TaskRow; today: string; onToggle: () => void; children?: React.ReactNode }) {
  const done = Boolean(task.done_at);
  const late = !done && task.due_at !== null && istDate(task.due_at) < today;
  return (
    <div className="flex min-h-14 items-center pr-1">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
        onClick={onToggle}
        className="flex h-12 w-13 shrink-0 cursor-pointer items-center justify-center"
      >
        <span className={cn("flex h-6 w-6 items-center justify-center rounded-lg border-2", done ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--surface)]" : "border-[var(--text-muted)]")}>
          {done && <Check className="h-4 w-4" strokeWidth={3} />}
        </span>
      </button>
      <div className="min-w-0 flex-1 py-2.5">
        <p className={cn("break-words text-sm font-semibold", done && "text-[var(--text-muted)] line-through")}>{task.title}</p>
        {(task.due_at || task.course_code || task.important) && (
          <p className={cn("text-xs", late ? "font-semibold text-[var(--danger)]" : "text-[var(--text-muted)]")}>
            {[task.important && "Important", task.due_at && dueLabel(task.due_at, today), task.course_code].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
