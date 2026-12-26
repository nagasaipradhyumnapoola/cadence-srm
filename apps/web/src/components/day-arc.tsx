"use client";

import React from "react";
import type { DerivedClassSession } from "@cadence/shared";
import { Sun } from "@/components/brand";
import { hueFor } from "@/lib/hue";
import { cn, formatIstTime } from "@/lib/utils";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const STEP = 10 * MINUTE;
const MIDDLE = 200;
const HORIZON = 196;
const RADIUS = 172;

const at = (share: number, radius: number) => {
  const angle = Math.PI * (1 - share);
  return { x: +(MIDDLE + radius * Math.cos(angle)).toFixed(2), y: +(HORIZON - radius * Math.sin(angle)).toFixed(2) };
};

/**
 * The day as the path of the sun. Each tick is ten minutes, coloured by the class held then, and the sun stands
 * at the time it is now.
 */
export function DayArc({ classes, now, className, children }: { classes: DerivedClassSession[]; now: number; className?: string; children: React.ReactNode }) {
  const spans = classes.map((c) => ({ from: Date.parse(c.starts_at), to: Date.parse(c.ends_at), color: hueFor(c.course_title) }));
  const start = Math.floor(Math.min(...spans.map((s) => s.from)) / HOUR) * HOUR - HOUR / 2;
  const end = Math.ceil(Math.max(...spans.map((s) => s.to)) / HOUR) * HOUR + HOUR / 2;
  const share = Math.min(1, Math.max(0, (now - start) / (end - start)));
  const sun = at(share, RADIUS);
  const ticks = Math.round((end - start) / STEP);

  return (
    <div className={cn("relative mx-auto w-full max-w-md", className)}>
      <svg viewBox="0 0 400 222" className="w-full" role="img" aria-label={`Classes from ${formatIstTime(classes[0].starts_at)} to ${formatIstTime(classes[classes.length - 1].ends_at)}`}>
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const time = start + i * STEP;
          const held = spans.find((s) => s.from <= time && time < s.to);
          const past = time < now;
          const inner = at(i / ticks, held ? RADIUS - 14 : RADIUS - 5);
          const outer = at(i / ticks, held ? RADIUS + 14 : RADIUS + 5);
          return (
            <line
              key={i}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={held?.color ?? "var(--text-muted)"}
              strokeWidth={held ? 4 : 2}
              strokeLinecap="round"
              opacity={held ? (past ? 0.38 : 1) : 0.45}
            />
          );
        })}
        <circle cx={sun.x} cy={sun.y} r={25} fill="var(--bg)" />
        <Sun x={sun.x - 21} y={sun.y - 21} width={42} height={42} className="size-auto" />
      </svg>
      <div className="absolute inset-x-[17%] bottom-0 text-center">{children}</div>
    </div>
  );
}
