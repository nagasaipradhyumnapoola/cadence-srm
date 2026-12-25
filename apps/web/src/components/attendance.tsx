import React from "react";
import { cn } from "@/lib/utils";

export interface AttendanceRow {
  course_code: string | null;
  title: string;
  present: number;
  conducted: number;
  percentage: number;
  canMiss: number;
  mustAttend: number;
}

/** What the number means for the next classes, against the 75% rule. */
export function attendanceAdvice(a: Pick<AttendanceRow, "canMiss" | "mustAttend">): string {
  if (a.mustAttend > 0) return `Attend the next ${a.mustAttend} to reach 75%`;
  if (a.canMiss > 0) return `Can miss ${a.canMiss}`;
  return "Cannot miss any";
}

export function AttendanceItem({ row }: { row: AttendanceRow }) {
  const low = row.mustAttend > 0;
  const tight = !low && row.canMiss < 3;
  const color = low ? "var(--danger)" : tight ? "var(--warning)" : "var(--success)";
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold">{row.title}</p>
        <p className="shrink-0 font-mono-tabular text-sm font-bold">{row.percentage}%</p>
      </div>
      <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, row.percentage)}%`, background: color }} />
        <span className="absolute inset-y-0 left-3/4 w-0.5 bg-[var(--text)]" />
      </div>
      <p className="mt-1.5 text-xs text-[var(--text-muted)]">
        <span className={cn(low && "font-semibold text-[var(--danger)]")}>{attendanceAdvice(row)}</span> · {row.present} of {row.conducted} classes
      </p>
    </div>
  );
}
