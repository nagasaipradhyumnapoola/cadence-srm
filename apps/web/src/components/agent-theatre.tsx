"use client";

import React from "react";
import { Compass, GraduationCap, MessageSquareText } from "lucide-react";

const ITEMS = [
  {
    id: "events",
    name: "Events",
    icon: Compass,
    accent: "text-[var(--accent)]",
    detail: "Hackathons, workshops, and fests refreshed daily.",
  },
  {
    id: "study",
    name: "Study Plan",
    icon: GraduationCap,
    accent: "text-[var(--primary)]",
    detail: "Marks, exams, and free-time study blocks.",
  },
  {
    id: "ask",
    name: "Ask Cadence",
    icon: MessageSquareText,
    accent: "text-emerald-600 dark:text-emerald-400",
    detail: "Day orders, notes, papers, and schedules.",
  },
];

export function AgentTheatre() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.id}
            className="flex items-start gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${item.accent}`} />
            <div>
              <h3 className="text-sm font-bold">{item.name}</h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.detail}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
