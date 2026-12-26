"use client";

import React, { useRef } from "react";
import { Checkbox } from "@/components/ui";
import ClickSpark, { type ClickSparkHandle } from "@/components/ui/click-spark";
import { hueFor } from "@/lib/hue";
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
  const spark = useRef<ClickSparkHandle>(null);
  const done = Boolean(task.done_at);
  const late = !done && task.due_at !== null && istDate(task.due_at) < today;
  return (
    <div className="flex min-h-15 items-center pr-1.5">
      <ClickSpark ref={spark} disabled={done} sparkColor={hueFor(task.course_code ?? task.title)} sparkCount={12} sparkRadius={26} sparkSize={9} className="!size-auto shrink-0">
        {/* The label makes the whole square around the box count as the box. */}
        <label className="flex size-13 cursor-pointer items-center justify-center">
          <Checkbox checked={done} onCheckedChange={onToggle} aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`} />
        </label>
      </ClickSpark>
      <div className="min-w-0 flex-1 py-3">
        <p className={cn("leading-snug break-words", done && "text-muted-foreground line-through")}>{task.title}</p>
        {(task.due_at || task.course_code || task.important) && (
          <p className={cn("mt-1 text-xs", late ? "text-destructive" : "text-muted-foreground")}>
            {[task.important && "Important", task.due_at && (late ? `Was due ${dueLabel(task.due_at, today)}` : dueLabel(task.due_at, today)), task.course_code].filter(Boolean).join(", ")}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
