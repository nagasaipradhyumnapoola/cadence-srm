import React from "react";
import { hue } from "@/lib/hue";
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

const MOST_DOTS = 90;

/** One dot per class held. Lit dots are the ones attended. */
export function AttendanceCard({ row }: { row: AttendanceRow }) {
  const low = row.mustAttend > 0;
  const dots = Math.min(row.conducted, MOST_DOTS);
  const lit = Math.round((row.present / Math.max(1, row.conducted)) * dots);
  return (
    <article style={hue(row.title)} className="tint flex flex-col rounded-2xl border p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <h3 className="line-clamp-2 min-w-0 font-sans text-sm leading-snug font-normal">{row.title}</h3>
        <p className="num shrink-0 text-3xl text-hue">{row.percentage}%</p>
      </div>
      <div aria-hidden className="mt-4 mb-4 flex flex-wrap gap-1">
        {Array.from({ length: dots }, (_, i) => (
          <span key={i} className={cn("size-2 rounded-[3px]", i < lit ? "bg-hue" : "bg-foreground/12")} />
        ))}
      </div>
      <p className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className={cn(low && "text-destructive")}>{attendanceAdvice(row)}</span>
        <span>
          {row.present} of {row.conducted} classes
        </span>
      </p>
    </article>
  );
}
